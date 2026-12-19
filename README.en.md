<h1 align="center"><img src="https://raw.githubusercontent.com/ArielShimoni/Skip-That/main/custom_components/skip_that/brand/icon%402x.png" alt="Skip That" width="64" align="absmiddle"> Skip That</h1>

<p align="center">
  <a href="https://github.com/ArielShimoni/Skip-That/releases/latest"><img src="https://img.shields.io/github/v/release/ArielShimoni/Skip-That?color=41BDF5" alt="Release"></a>
  <a href="https://hacs.xyz"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5.svg" alt="HACS Custom"></a>
  <a href="https://github.com/ArielShimoni/Skip-That/actions/workflows/validate.yml"><img src="https://github.com/ArielShimoni/Skip-That/actions/workflows/validate.yml/badge.svg" alt="Validate"></a>
  <a href="README.md"><img src="https://img.shields.io/badge/README-%D7%A2%D7%91%D7%A8%D7%99%D7%AA-0038B8.svg" alt="עברית"></a>
</p>

A Home Assistant integration that lets you **skip the next run of any automation, once**.
Don't need tomorrow's 08:00 wake-up routine? Flip the switch: tomorrow it won't run,
and the day after it runs as usual. No need to remember to turn it back on.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ArielShimoni/Skip-That/main/docs/panel-en-dark.png">
    <img src="https://raw.githubusercontent.com/ArielShimoni/Skip-That/main/docs/panel-en-light.png" alt="The Skip That panel: automations grouped by category, with a skip button for each one" width="720">
  </picture>
</p>

## Features

- **Sidebar management panel**: every automation grouped by its category, with search, filters (all, skip pending, disabled), a skip button for each one, and one-click skipping of a whole category.
- A switch named `switch.skip_that_<automation>` is created automatically for **every automation**, including new ones.
- **Switch on** = the next run will be skipped. Once the skip happens, the switch turns itself off.
- Works with any trigger type (time, sunrise and sunset, state change, template and more), because it listens to the automation's own triggers.
- A pending skip survives Home Assistant restarts.
- Turning the automation back on manually cancels the skip.
- Actions `skip_that.skip` and `skip_that.cancel` for use in scripts, voice assistants and other automations.
- The event `skip_that_skipped` fires every time a run is skipped.
- English and Hebrew UI.

## Installation (HACS)

[![Open the repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ArielShimoni&repository=Skip-That&category=integration)

The button adds the repository to HACS in one click. Without it:

1. In HACS: ⋮ menu → **Custom repositories** → add `https://github.com/ArielShimoni/Skip-That` with the category **Integration**.
2. Search for **Skip That** and install it.
3. Restart Home Assistant.
4. Settings → Devices & services → **Add integration** → *Skip That*.

[![Add the integration](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=skip_that)

### Manual installation

Copy the `custom_components/skip_that` folder into your `config/custom_components/` folder and restart Home Assistant.

## Usage

### Management panel

After installation a **Skip That** item appears in the sidebar. It lists every automation grouped by the categories you gave them in Home Assistant:

- A **blue** button with the SKIP arrow: the next run can be skipped. Click it to skip.
- An **orange** button ("Skip on"): the next run will be skipped. Click it to cancel.
- **Disabled**: the automation is off, so there is no next run to skip.
- **Skip all** in a category header: skips every active automation shown in it. The first click asks to confirm, the second one skips.
- Search by name (Esc clears it), filter by state, and a link that opens the automation in the editor.

### Dashboard button

```yaml
type: tile
entity: switch.skip_that_morning_routine
```

Several automations with one tap (for example all the 08:00 ones):

```yaml
type: button
name: Skip tomorrow morning
icon: mdi:skip-next
tap_action:
  action: perform-action
  perform_action: skip_that.skip
  data:
    entity_id:
      - automation.morning_lights
      - automation.morning_boiler
      - automation.morning_blinds
```

### Action

```yaml
action: skip_that.skip
data:
  entity_id: automation.morning_routine
```

## How it works

When a skip is armed, the integration attaches a private copy of the automation's triggers
and turns the automation off (runs already in progress are not stopped). The first time one
of those triggers fires, the run is swallowed, and two seconds later the automation is turned
back on.

Notes:

- The *next trigger* is skipped, even if the automation's conditions would have stopped that run anyway.
- If Home Assistant is down at the moment the trigger would fire, the skip stays pending for the following trigger.
- While a skip is pending, the automation shows as *off*. That is expected.

## License

MIT
