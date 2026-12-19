"""Sidebar panel for managing skips, and the websocket feed it reads."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import category_registry as cr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import (
    DOMAIN,
    PANEL_ELEMENT,
    PANEL_PATH,
    PANEL_URL,
    PANEL_VERSION,
    SIGNAL_UPDATE,
    WS_SUBSCRIBE,
)
from .manager import AUTOMATION_DOMAIN, SkipManager

EVENT_CATEGORY_REGISTRY_UPDATED = getattr(
    cr, "EVENT_CATEGORY_REGISTRY_UPDATED", "category_registry_updated"
)


@callback
def async_setup_websocket(hass: HomeAssistant) -> None:
    """Register the websocket command (once per Home Assistant run)."""
    websocket_api.async_register_command(hass, ws_subscribe)


async def async_register_panel(hass: HomeAssistant) -> None:
    """Add "Skip That" to the sidebar."""
    if PANEL_PATH in hass.data.get(frontend.DATA_PANELS, {}):
        return
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_PATH,
        webcomponent_name=PANEL_ELEMENT,
        sidebar_title="Skip That",
        sidebar_icon="skipthat:skip",
        module_url=f"{PANEL_URL}?v={PANEL_VERSION}",
        require_admin=False,
        config={},
    )


@callback
def async_remove_panel(hass: HomeAssistant) -> None:
    """Remove the sidebar entry."""
    frontend.async_remove_panel(hass, PANEL_PATH)


def _manager(hass: HomeAssistant) -> SkipManager | None:
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is ConfigEntryState.LOADED:
            return entry.runtime_data
    return None


@callback
def _snapshot(hass: HomeAssistant) -> dict[str, Any]:
    """Category and skip info for every automation.

    Live on/off state, names and last run come from hass.states in the browser;
    this adds what the browser cannot read without admin rights.
    """
    manager = _manager(hass)
    entities = er.async_get(hass)
    categories = cr.async_get(hass)
    automations: dict[str, Any] = {}
    for entity_id in hass.states.async_entity_ids(AUTOMATION_DOMAIN):
        info: dict[str, Any] = {"category": None, "category_icon": None}
        reg = entities.async_get(entity_id)
        if reg is not None and (cat_id := reg.categories.get(AUTOMATION_DOMAIN)):
            if cat := categories.async_get_category(
                scope=AUTOMATION_DOMAIN, category_id=cat_id
            ):
                info["category"] = cat.name
                info["category_icon"] = cat.icon
        if manager is not None and manager.is_armed(entity_id):
            info["armed_at"] = manager.armed_at(entity_id)
        automations[entity_id] = info
    return {"loaded": manager is not None, "automations": automations}


@websocket_api.websocket_command({vol.Required("type"): WS_SUBSCRIBE})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Send the snapshot now and again whenever skips or categories change."""
    msg_id = msg["id"]

    @callback
    def _send(*_: Any) -> None:
        connection.send_message(websocket_api.event_message(msg_id, _snapshot(hass)))

    unsubs = [
        async_dispatcher_connect(hass, SIGNAL_UPDATE, _send),
        hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, _send),
        hass.bus.async_listen(EVENT_CATEGORY_REGISTRY_UPDATED, _send),
    ]

    @callback
    def _unsub() -> None:
        for unsub in unsubs:
            unsub()

    connection.subscriptions[msg_id] = _unsub
    connection.send_result(msg_id)
    _send()
