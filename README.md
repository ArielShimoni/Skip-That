<div dir="rtl">

# Skip Next Run — דלג על ההפעלה הבאה

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz)
[![English](https://img.shields.io/badge/README-English-41BDF5.svg)](README.en.md)

אינטגרציה ל-Home Assistant שמאפשרת **לדלג פעם אחת על ההפעלה הקרובה של כל אוטומציה**.
לא צריך מחר את שגרת ההשכמה של 08:00? מדליקים את המתג — מחר היא לא תרוץ,
ומחרתיים היא תרוץ כרגיל. לא צריך לזכור להפעיל אותה מחדש.

## יכולות

- לכל אוטומציה (כולל אוטומציות חדשות) נוצר אוטומטית מתג בשם `switch.skip_next_run_<automation>`.
- **מתג דלוק** = ההפעלה הבאה תדולג. אחרי שהדילוג מתבצע, המתג נכבה מעצמו.
- עובד עם כל סוג טריגר (שעה, זריחה ושקיעה, שינוי מצב, תבנית ועוד), כי הוא מאזין לטריגרים של האוטומציה עצמה.
- הדילוג נשמר גם אחרי הפעלה מחדש של Home Assistant.
- הדלקה ידנית של האוטומציה מבטלת את הדילוג.
- פעולות `skip_next_run.skip` ו-`skip_next_run.cancel` לשימוש בסקריפטים, בעוזרים קוליים ובאוטומציות אחרות.
- האירוע `skip_next_run_skipped` נשלח בכל פעם שהפעלה דולגה.
- ממשק בעברית ובאנגלית.

## התקנה (HACS)

1. ב-HACS: תפריט ⋮ ← **מאגרים מותאמים אישית** (Custom repositories) ← מוסיפים את `https://github.com/Ariel14ss14/Skip-That` עם הקטגוריה **Integration**.
2. מחפשים **Skip Next Run** ומתקינים.
3. מפעילים מחדש את Home Assistant.
4. הגדרות ← מכשירים ושירותים ← **הוספת אינטגרציה** ← *Skip Next Run*.

### התקנה ידנית

מעתיקים את התיקייה `custom_components/skip_next_run` לתוך התיקייה `config/custom_components/` ומפעילים מחדש את Home Assistant.

## שימוש

### כפתור בדשבורד

</div>

```yaml
type: tile
entity: switch.skip_next_run_morning_routine
```

<div dir="rtl">

כמה אוטומציות בלחיצה אחת (למשל כל האוטומציות של 08:00):

</div>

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

<div dir="rtl">

### פעולה (Action)

</div>

```yaml
action: skip_next_run.skip
data:
  entity_id: automation.morning_routine
```

<div dir="rtl">

## איך זה עובד

כשמפעילים דילוג, האינטגרציה מצמידה עותק פרטי של הטריגרים של האוטומציה
ומכבה את האוטומציה (הרצות שכבר באמצע לא נעצרות). בפעם הראשונה שאחד הטריגרים האלה
מופעל, ההפעלה "נבלעת", ושתי שניות אחר כך האוטומציה מודלקת מחדש.

הערות:

- מדלגים על *הטריגר הבא*, גם אם התנאים של האוטומציה היו עוצרים את ההפעלה הזו בכל מקרה.
- אם Home Assistant כבוי בדיוק בזמן שהטריגר היה אמור לפעול, הדילוג נשאר ממתין לטריגר שאחריו.
- כל עוד יש דילוג ממתין, האוטומציה מוצגת *כבויה* — זה בכוונה.

## רישיון

MIT

</div>
