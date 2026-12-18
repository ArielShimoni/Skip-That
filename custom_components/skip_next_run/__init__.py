"""Skip Next Run: skip the upcoming run of an automation, once."""

from __future__ import annotations

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import ATTR_ENTITY_ID, Platform
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.start import async_at_started

from .const import DOMAIN, SERVICE_CANCEL, SERVICE_SKIP
from .manager import SkipManager

PLATFORMS: list[Platform] = [Platform.SWITCH]

SERVICE_SCHEMA = vol.Schema({vol.Required(ATTR_ENTITY_ID): cv.entity_ids})

type SkipConfigEntry = ConfigEntry[SkipManager]


async def async_setup_entry(hass: HomeAssistant, entry: SkipConfigEntry) -> bool:
    """Set up Skip Next Run from a config entry."""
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
    return True


async def async_unload_entry(hass: HomeAssistant, entry: SkipConfigEntry) -> bool:
    """Unload a config entry."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        hass.services.async_remove(DOMAIN, SERVICE_SKIP)
        hass.services.async_remove(DOMAIN, SERVICE_CANCEL)
        await entry.runtime_data.async_unload()
    return unloaded
