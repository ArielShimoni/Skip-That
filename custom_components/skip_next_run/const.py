"""Constants for Skip Next Run."""

DOMAIN = "skip_next_run"

STORAGE_KEY = f"{DOMAIN}.armed"
STORAGE_VERSION = 1

SERVICE_SKIP = "skip"
SERVICE_CANCEL = "cancel"

EVENT_SKIPPED = f"{DOMAIN}_skipped"

ATTR_ARMED_AT = "armed_at"
ATTR_AUTOMATION = "automation"

SIGNAL_UPDATE = f"{DOMAIN}_update"
