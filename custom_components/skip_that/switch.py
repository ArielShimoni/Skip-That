"""One "Skip That" switch per automation."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.const import EVENT_STATE_CHANGED, STATE_ON
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_state_change_event

from . import SkipConfigEntry
from .const import (
    ATTR_ARMED_AT,
    ATTR_AUTOMATION,
    DOMAIN,
    SIGNAL_UPDATE,
    SWITCH_ICON,
    SWITCH_ICON_ON,
)
from .manager import AUTOMATION_DOMAIN, SkipManager


async def async_setup_entry(
    hass: HomeAssistant,
    entry: SkipConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Create a switch for every automation, now and when new ones appear."""
    manager = entry.runtime_data
    known: set[str] = set()

    @callback
    def _add(entity_ids: list[str]) -> None:
        registry = er.async_get(hass)
        new: list[SkipNextRunSwitch] = []
        for entity_id in entity_ids:
            reg_entry = registry.async_get(entity_id)
            key = reg_entry.id if reg_entry else entity_id
            if key in known:
                continue
            known.add(key)
            new.append(SkipNextRunSwitch(hass, manager, entity_id, reg_entry))
        if new:
            async_add_entities(new)

    _add(hass.states.async_entity_ids(AUTOMATION_DOMAIN))

    @callback
    def _state_changed(event: Event) -> None:
        entity_id: str = event.data.get("entity_id", "")
        if (
            entity_id.startswith(f"{AUTOMATION_DOMAIN}.")
            and event.data.get("old_state") is None
            and event.data.get("new_state") is not None
        ):
            _add([entity_id])

    entry.async_on_unload(hass.bus.async_listen(EVENT_STATE_CHANGED, _state_changed))


class SkipNextRunSwitch(SwitchEntity):
    """On = the next run of the automation will be skipped."""

    _attr_has_entity_name = True
    _attr_translation_key = "skip_that"
    _attr_should_poll = False

    def __init__(
        self,
        hass: HomeAssistant,
        manager: SkipManager,
        automation_id: str,
        reg_entry: er.RegistryEntry | None,
    ) -> None:
        self._manager = manager
        self._automation_id = automation_id

        state = hass.states.get(automation_id)
        friendly = (
            state.attributes.get("friendly_name") if state else None
        ) or automation_id
        self._attr_translation_placeholders = {"automation": friendly}

        base = reg_entry.unique_id if reg_entry else automation_id
        self._attr_unique_id = f"{DOMAIN}_{base}"
        object_id = automation_id.split(".", 1)[1]
        self.entity_id = f"switch.skip_that_{object_id}"

    @property
    def available(self) -> bool:
        """Unavailable while the automation is off, unless our own skip is pending.

        A pending skip keeps the automation off on purpose, so the switch must
        stay usable then (to cancel the skip).
        """
        if self._manager.is_armed(self._automation_id):
            return True
        state = self.hass.states.get(self._automation_id)
        return state is not None and state.state == STATE_ON

    @property
    def is_on(self) -> bool:
        return self._manager.is_armed(self._automation_id)

    @property
    def icon(self) -> str:
        """Bold icon while a skip is pending."""
        return SWITCH_ICON_ON if self.is_on else SWITCH_ICON

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            ATTR_AUTOMATION: self._automation_id,
            ATTR_ARMED_AT: self._manager.armed_at(self._automation_id),
        }

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._manager.async_arm(self._automation_id)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._manager.async_cancel(self._automation_id)

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_UPDATE, self.async_write_ha_state)
        )
        self.async_on_remove(
            self.hass.bus.async_listen(
                er.EVENT_ENTITY_REGISTRY_UPDATED, self._registry_updated
            )
        )
        self._track_automation()
        self.async_on_remove(self._untrack_automation)

    @callback
    def _track_automation(self) -> None:
        """Refresh availability whenever the automation turns on or off."""
        self._untrack_automation()
        self._unsub_automation = async_track_state_change_event(
            self.hass, [self._automation_id], self._automation_changed
        )

    @callback
    def _untrack_automation(self) -> None:
        if unsub := getattr(self, "_unsub_automation", None):
            unsub()
            self._unsub_automation = None

    @callback
    def _automation_changed(self, event: Event) -> None:
        self.async_write_ha_state()

    @callback
    def _registry_updated(self, event: Event) -> None:
        """Follow renames and removal of the automation."""
        if event.data.get("action") == "update":
            if event.data.get("old_entity_id") == self._automation_id:
                self._automation_id = event.data["entity_id"]
                self._track_automation()
                self.async_write_ha_state()
        elif (
            event.data.get("action") == "remove"
            and event.data.get("entity_id") == self._automation_id
        ):
            registry = er.async_get(self.hass)
            if self.registry_entry is not None:
                registry.async_remove(self.entity_id)
            else:
                self.hass.async_create_task(self.async_remove(force_remove=True))
