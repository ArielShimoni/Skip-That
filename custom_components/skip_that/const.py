"""Constants for Skip That."""

DOMAIN = "skip_that"

STORAGE_KEY = f"{DOMAIN}.armed"
STORAGE_VERSION = 1

SERVICE_SKIP = "skip"
SERVICE_CANCEL = "cancel"

EVENT_SKIPPED = f"{DOMAIN}_skipped"

ATTR_ARMED_AT = "armed_at"
ATTR_AUTOMATION = "automation"

SIGNAL_UPDATE = f"{DOMAIN}_update"

# Custom icon set (frontend/skip-that-icons.js), used as "skipthat:skip".
ICONS_URL = f"/{DOMAIN}/skip-that-icons.js"
ICONS_VERSION = "1.4.1"
SWITCH_ICON = "skipthat:skip"

# Management panel (frontend/skip-that-panel.js), shown in the sidebar.
PANEL_URL = f"/{DOMAIN}/skip-that-panel.js"
PANEL_VERSION = "1.5.1"
PANEL_PATH = "skip-that"
PANEL_ELEMENT = "skip-that-panel"
WS_SUBSCRIBE = f"{DOMAIN}/subscribe"
