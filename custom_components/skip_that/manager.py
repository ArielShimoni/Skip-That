"""Core logic: skip the next run of an automation.

How it works
------------
When a skip is armed for an automation we:

1. attach a private copy of the automation's own triggers (same config),
2. turn the automation off (without stopping runs already in progress).

The first time any of those triggers fires, the run is "swallowed": our
private listener is removed and the automation is turned back on. From then on
it behaves exactly as before. Because we listen to the automation's real
triggers, this works for time triggers, sun, state, template etc.

The armed state is stored on disk, so a restart of Home Assistant keeps the
skip pending.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
import logging
from typing import Any

from homeassistant.const import (
    ATTR_ENTITY_ID,
    EVENT_STATE_CHANGED,
    STATE_OFF,
    STATE_ON,
)
from homeassistant.core import CALLBACK_TYPE, Context, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.helpers.trigger import (
    async_initialize_triggers,
    async_validate_trigger_config,
)
from homeassistant.util import dt as dt_util

from .const import (
    ATTR_ARMED_AT,
    DOMAIN,
    EVENT_SKIPPED,
    SIGNAL_UPDATE,
    STORAGE_KEY,
    STORAGE_VERSION,
)

_LOGGER = logging.getLogger(__name__)

AUTOMATION_DOMAIN = "automation"
CONSUMED = "consumed"
REENABLE_DELAY = 2  # seconds


class SkipManager:
    """Keeps track of armed skips."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        # automation entity_id -> {"armed_at": iso string}
        self._armed: dict[str, dict[str, Any]] = {}
        self._trigger_unsubs: dict[str, CALLBACK_TYPE] = {}
        self._refs: dict[str, list[str]] = {}
        self._self_changing: set[str] = set()
        self._unsubs: list[Callable[[], None]] = []

    # ------------------------------------------------------------------ setup

    async def async_load(self) -> None:
        """Load stored state and start listening."""
        data = await self._store.async_load() or {}
        self._armed = dict(data.get("armed", {}))

        self._unsubs.append(
            self.hass.bus.async_listen(EVENT_STATE_CHANGED, self._handle_state_changed)
        )
        self._unsubs.append(
            self.hass.bus.async_listen(
                er.EVENT_ENTITY_REGISTRY_UPDATED, self._handle_registry_updated
            )
        )

    async def async_restore(self) -> None:
        """Re-attach listeners for skips that were armed before a restart.

        Called once Home Assistant has started, so automations exist.
        """
        for entity_id in list(self._armed):
            state = self.hass.states.get(entity_id)
            if state is None:
                _LOGGER.warning(
                    "Automation %s no longer exists, dropping pending skip", entity_id
                )
                self._armed.pop(entity_id, None)
                continue
            if self._armed[entity_id].get(CONSUMED):
                # Restarted right after the skip happened: just turn it back on.
                self._armed.pop(entity_id, None)
                await self._async_set_automation(entity_id, True)
                continue
            try:
                await self._async_attach(entity_id)
            except HomeAssistantError as err:
                _LOGGER.error("Could not restore skip for %s: %s", entity_id, err)
                self._armed.pop(entity_id, None)
                continue
            # An automation with `initial_state: true` turns itself on at boot.
            if state.state == STATE_ON:
                await self._async_set_automation(entity_id, False)
        self._async_save()
        self._async_notify()

    async def async_unload(self) -> None:
        """Stop everything (armed state stays on disk)."""
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        for unsub in self._trigger_unsubs.values():
            unsub()
        self._trigger_unsubs.clear()

    # ------------------------------------------------------------- public API

    def is_armed(self, entity_id: str) -> bool:
        """Return True if a skip is pending for this automation."""
        return entity_id in self._armed

    def armed_at(self, entity_id: str) -> str | None:
        """Return when the skip was armed."""
        info = self._armed.get(entity_id)
        return info.get(ATTR_ARMED_AT) if info else None

    async def async_arm(self, entity_id: str) -> None:
        """Skip the next run of an automation."""
        if entity_id in self._armed:
            return
        state = self.hass.states.get(entity_id)
        if state is None or not entity_id.startswith(f"{AUTOMATION_DOMAIN}."):
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="not_automation",
                translation_placeholders={"entity_id": entity_id},
            )
        if state.state != STATE_ON:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="automation_off",
                translation_placeholders={"entity_id": entity_id},
            )

        # Listen first, then disable, so no trigger slips through in between.
        await self._async_attach(entity_id)
        self._armed[entity_id] = {ATTR_ARMED_AT: dt_util.utcnow().isoformat()}
        self._async_save()
        await self._async_set_automation(entity_id, False)
        _LOGGER.info("Next run of %s will be skipped", entity_id)
        self._async_notify()

    async def async_cancel(self, entity_id: str, restore: bool = True) -> None:
        """Cancel a pending skip."""
        if entity_id not in self._armed:
            return
        self._detach(entity_id)
        self._armed.pop(entity_id, None)
        self._async_save()
        if restore and self.hass.states.get(entity_id) is not None:
            await self._async_set_automation(entity_id, True)
        _LOGGER.info("Skip for %s cancelled", entity_id)
        self._async_notify()

    # --------------------------------------------------------------- internals

    def _get_automation_entity(self, entity_id: str) -> Any:
        component = self.hass.data.get(AUTOMATION_DOMAIN)
        if component is None or not hasattr(component, "get_entity"):
            return None
        return component.get_entity(entity_id)

    async def _async_get_trigger_config(self, entity_id: str) -> list[dict[str, Any]]:
        entity = self._get_automation_entity(entity_id)
        if entity is None:
            raise HomeAssistantError(f"Automation {entity_id} is not loaded")

        # Already validated by the automation integration.
        trigger_config = getattr(entity, "_trigger_config", None)
        if trigger_config:
            return list(trigger_config)

        raw = getattr(entity, "raw_config", None) or {}
        raw_triggers = raw.get("triggers", raw.get("trigger"))
        if not raw_triggers:
            raise HomeAssistantError(f"Automation {entity_id} has no triggers")
        if not isinstance(raw_triggers, list):
            raw_triggers = [raw_triggers]
        return await async_validate_trigger_config(self.hass, raw_triggers)

    def _trigger_variables(self, entity_id: str) -> dict[str, Any]:
        variables: dict[str, Any] = {}
        state = self.hass.states.get(entity_id)
        if state is not None:
            variables["this"] = state.as_dict()
        entity = self._get_automation_entity(entity_id)
        trigger_vars = getattr(entity, "_trigger_variables", None)
        if trigger_vars is not None:
            try:
                variables = trigger_vars.async_render(self.hass, variables, limited=True)
            except Exception:  # noqa: BLE001 - best effort only
                _LOGGER.debug("Could not render trigger_variables for %s", entity_id)
        return variables

    async def _async_attach(self, entity_id: str) -> None:
        self._detach(entity_id)
        trigger_config = await self._async_get_trigger_config(entity_id)

        # Mutable so a rename of the automation keeps pointing at it.
        ref = [entity_id]
        self._refs[entity_id] = ref

        async def _action(
            run_variables: dict[str, Any], context: Context | None = None
        ) -> None:
            await self._async_triggered(ref[0], run_variables)

        def _log(level: int, msg: str, **kwargs: Any) -> None:
            _LOGGER.log(level, "%s: %s", entity_id, msg, **kwargs)

        unsub = await async_initialize_triggers(
            self.hass,
            trigger_config,
            _action,
            DOMAIN,
            f"{DOMAIN} {entity_id}",
            _log,
            variables=self._trigger_variables(entity_id),
        )
        if unsub is None:
            raise HomeAssistantError(
                f"Could not attach the triggers of {entity_id}"
            )
        self._trigger_unsubs[entity_id] = unsub

    def _detach(self, entity_id: str) -> None:
        self._refs.pop(entity_id, None)
        if unsub := self._trigger_unsubs.pop(entity_id, None):
            unsub()

    async def _async_triggered(
        self, entity_id: str, run_variables: dict[str, Any]
    ) -> None:
        info = self._armed.get(entity_id)
        if info is None or info.get(CONSUMED):
            return
        trigger = run_variables.get("trigger") or {}
        description = trigger.get("description") if isinstance(trigger, dict) else None
        _LOGGER.info("Skipped run of %s (%s)", entity_id, description or "trigger")

        self._detach(entity_id)
        info[CONSUMED] = True
        self._async_save()

        # Time triggers have one-second resolution: turning the automation on
        # within the same second would make it fire for this very trigger.
        await asyncio.sleep(REENABLE_DELAY)
        info = self._armed.get(entity_id)
        if info is None or not info.get(CONSUMED):
            return  # cancelled meanwhile
        self._armed.pop(entity_id, None)
        self._async_save()
        await self._async_set_automation(entity_id, True)
        self.hass.bus.async_fire(
            EVENT_SKIPPED,
            {ATTR_ENTITY_ID: entity_id, "trigger": description},
        )
        self._async_notify()

    async def _async_set_automation(self, entity_id: str, on: bool) -> None:
        self._self_changing.add(entity_id)
        try:
            data: dict[str, Any] = {ATTR_ENTITY_ID: entity_id}
            if not on:
                data["stop_actions"] = False
            await self.hass.services.async_call(
                AUTOMATION_DOMAIN,
                "turn_on" if on else "turn_off",
                data,
                blocking=True,
            )
        finally:
            self._self_changing.discard(entity_id)

    @callback
    def _handle_state_changed(self, event: Event) -> None:
        """If the user turns an armed automation back on, cancel the skip."""
        entity_id: str = event.data.get("entity_id", "")
        if entity_id not in self._armed or entity_id in self._self_changing:
            return
        new_state = event.data.get("new_state")
        old_state = event.data.get("old_state")
        # Ignore reloads (entity removed / re-added).
        if new_state is None or old_state is None:
            return
        if old_state.state == STATE_OFF and new_state.state == STATE_ON:
            _LOGGER.info("%s was turned on manually, cancelling skip", entity_id)
            self.hass.async_create_task(self.async_cancel(entity_id, restore=False))

    @callback
    def _handle_registry_updated(self, event: Event) -> None:
        action = event.data.get("action")
        entity_id: str = event.data.get("entity_id", "")
        if action == "remove" and entity_id in self._armed:
            self.hass.async_create_task(self.async_cancel(entity_id, restore=False))
        elif action == "update":
            old_id = event.data.get("old_entity_id")
            if old_id and old_id in self._armed:
                self._armed[entity_id] = self._armed.pop(old_id)
                if unsub := self._trigger_unsubs.pop(old_id, None):
                    self._trigger_unsubs[entity_id] = unsub
                if ref := self._refs.pop(old_id, None):
                    ref[0] = entity_id
                    self._refs[entity_id] = ref
                self._async_save()
                self._async_notify()

    @callback
    def _async_save(self) -> None:
        self._store.async_delay_save(lambda: {"armed": self._armed}, 1)

    @callback
    def _async_notify(self) -> None:
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)
