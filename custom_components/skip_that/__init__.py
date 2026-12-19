"""Skip That: skip the upcoming run of an automation, once."""

from __future__ import annotations

from pathlib import Path

import voluptuous as vol

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import ATTR_ENTITY_ID, Platform
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType

from .const import (
    DOMAIN,
    ICONS_URL,
    ICONS_VERSION,
    PANEL_URL,
    SERVICE_CANCEL,
    SERVICE_SKIP,
)
from .manager import SkipManager
from .panel import async_register_panel, async_remove_panel, async_setup_websocket

PLATFORMS: list[Platform] = [Platform.SWITCH]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

SERVICE_SCHEMA = vol.Schema({vol.Required(ATTR_ENTITY_ID): cv.entity_ids})

type SkipConfigEntry = ConfigEntry[SkipManager]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the "skipthat:" icon set and the panel code to the frontend."""
    web = Path(__file__).parent / "frontend"
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(ICONS_URL, str(web / "skip-that-icons.js"), True),
            StaticPathConfig(PANEL_URL, str(web / "skip-that-panel.js"), True),
        ]
    )
    add_extra_js_url(hass, f"{ICONS_URL}?v={ICONS_VERSION}")
    async_setup_websocket(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: SkipConfigEntry) -> bool:
    """Set up Skip That from a config entry."""
    manager = SkipManager(hass)
    await manager.async_load()
    entry.runtime_data = manager

    async def _restore(_hass: HomeAssistant) -> None:
        await manager.async_restore()

    entry.async_on_unload(async_at_started(hass, _restore))

    async def _skip(call: ServiceCall) -> None:
        for entity_id in call.data[ATTR_ENTITY_ID]:
            await manager.async_arm(entity_id)

    async def _cancel(call: ServiceCall) -> None:
        for entity_id in call.data[ATTR_ENTITY_ID]:
            await manager.async_cancel(entity_id)

    hass.services.async_register(DOMAIN, SERVICE_SKIP, _skip, schema=SERVICE_SCHEMA)
    hass.services.async_register(
        DOMAIN, SERVICE_CANCEL, _cancel, schema=SERVICE_SCHEMA
    )

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_register_panel(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: SkipConfigEntry) -> bool:
    """Unload a config entry."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        async_remove_panel(hass)
        hass.services.async_remove(DOMAIN, SERVICE_SKIP)
        hass.services.async_remove(DOMAIN, SERVICE_CANCEL)
        await entry.runtime_data.async_unload()
    return unloaded
