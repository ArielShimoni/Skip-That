# Skip Next Run — דלג על ההפעלה הבאה

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz)

A Home Assistant integration that lets you **skip the next run of any automation, once**.
Tomorrow's 08:00 wake-up routine isn't needed? Flip the switch — tomorrow it won't run,
and the day after it runs as usual. No need to remember to turn it back on.

אינטגרציה ל-Home Assistant שמאפשרת **לדלג פעם אחת על ההפעלה הקרובה של אוטומציה**.
לוחצים על המתג — ההפעלה הבאה לא תקרה, ומההפעלה שאחריה הכל חוזר לרגיל אוטומטית.

## Features

- A switch `switch.skip_next_run_<automation>` is created automatically for **every automation** (including new ones).
- **On** = the next run will be skipped. After the skip happens the switch turns itself off.
- Works with any trigger type (time, sun, state, template…), because it listens to the automation's own triggers.
- Survives Home Assistant restarts.
- Turning the automation back on manually cancels the skip.
- Actions `skip_next_run.skip` / `skip_next_run.cancel` for use in scripts, voice assistants and other automations.
- Event `skip_next_run_skipped` fires whenever a run was skipped.
- English and Hebrew UI.

## Installation (HACS)

1. HACS → ⋮ → **Custom repositories** → add `https://github.com/Ariel14ss14/Skip-That`, category **Integration**.
2. Search for **Skip Next Run** and install it.
3. Restart Home Assistant.
4. Settings → Devices & services → **Add integration** → *Skip Next Run*.

### Manual
Copy `custom_components/skip_next_run` into your `config/custom_components/` folder and restart.

## Usage

### Dashboard button
```yaml
type: tile
entity: switch.skip_next_run_morning_routine
```

Several automations at once (e.g. all the 08:00 ones):
```yaml
type: button
name: דלג על הבוקר של מחר
icon: mdi:skip-next
tap_action:
  action: perform-action
  perform_action: skip_next_run.skip
  data:
    entity_id:
      - automation.morning_lights
      - automation.morning_boiler
      - automation.morning_blinds
```

### Action
```yaml
action: skip_next_run.skip
data:
  entity_id: automation.morning_routine
```

## How it works

When a skip is armed the integration attaches a private copy of the automation's triggers
and turns the automation off (runs already in progress are not stopped). The first time
one of those triggers fires, the run is swallowed and the automation is turned back on.

Notes:
- The *next trigger* is skipped, even if the automation's conditions would have stopped that run anyway.
- If Home Assistant is down at the moment the trigger would fire, the skip stays pending for the following trigger.
- While a skip is pending the automation shows as *off* — that is expected.

## License
MIT
