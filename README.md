<div dir="rtl">

<h1 align="center"><img src="https://raw.githubusercontent.com/ArielShimoni/Skip-That/main/custom_components/skip_that/brand/icon%402x.png" alt="Skip That" width="64" align="absmiddle"> Skip That</h1>

<p align="center">
  <a href="https://github.com/ArielShimoni/Skip-That/releases/latest"><img src="https://img.shields.io/github/v/release/ArielShimoni/Skip-That?color=41BDF5" alt="Release"></a>
  <a href="https://hacs.xyz"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5.svg" alt="HACS Custom"></a>
  <a href="https://github.com/ArielShimoni/Skip-That/actions/workflows/validate.yml"><img src="https://github.com/ArielShimoni/Skip-That/actions/workflows/validate.yml/badge.svg" alt="Validate"></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/README-English-41BDF5.svg" alt="English"></a>
</p>

אינטגרציה ל-Home Assistant שמאפשרת **לדלג פעם אחת על ההפעלה הקרובה של כל אוטומציה**.
לא צריך מחר את שגרת ההשכמה של 08:00? מדליקים את המתג — מחר היא לא תרוץ,
ומחרתיים היא תרוץ כרגיל. לא צריך לזכור להפעיל אותה מחדש.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ArielShimoni/Skip-That/main/docs/panel-he-dark.png">
    <img src="https://raw.githubusercontent.com/ArielShimoni/Skip-That/main/docs/panel-he-light.png" alt="מסך הניהול של Skip That: האוטומציות מחולקות לפי קטגוריות, עם כפתור דילוג לכל אחת" width="720">
  </picture>
</p>

## יכולות

- **מסך ניהול בתפריט הצד**: כל האוטומציות מחולקות לפי הקטגוריות שלהן, עם חיפוש, סינון (הכל, דילוג ממתין, מושבתות), כפתור דילוג לכל אוטומציה, ודילוג על קטגוריה שלמה בלחיצה אחת.
- לכל אוטומציה (כולל אוטומציות חדשות) נוצר אוטומטית מתג בשם `switch.skip_that_<automation>`.
- **מתג דלוק** = ההפעלה הבאה תדולג. אחרי שהדילוג מתבצע, המתג נכבה מעצמו.
- עובד עם כל סוג טריגר (שעה, זריחה ושקיעה, שינוי מצב, תבנית ועוד), כי הוא מאזין לטריגרים של האוטומציה עצמה.
- הדילוג נשמר גם אחרי הפעלה מחדש של Home Assistant.
- הדלקה ידנית של האוטומציה מבטלת את הדילוג.
- פעולות `skip_that.skip` ו-`skip_that.cancel` לשימוש בסקריפטים, בעוזרים קוליים ובאוטומציות אחרות.
- האירוע `skip_that_skipped` נשלח בכל פעם שהפעלה דולגה.
- ממשק בעברית ובאנגלית.

## התקנה (HACS)

[![פתיחת המאגר ב-HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ArielShimoni&repository=Skip-That&category=integration)

הכפתור מוסיף את המאגר ל-HACS בלחיצה אחת. בלי הכפתור:

1. ב-HACS: תפריט ⋮ ← **מאגרים מותאמים אישית** (Custom repositories) ← מוסיפים את `https://github.com/ArielShimoni/Skip-That` עם הקטגוריה **Integration**.
2. מחפשים **Skip That** ומתקינים.
3. מפעילים מחדש את Home Assistant.
4. הגדרות ← מכשירים ושירותים ← **הוספת אינטגרציה** ← *Skip That*.

[![הוספת האינטגרציה](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=skip_that)

### התקנה ידנית

מעתיקים את התיקייה `custom_components/skip_that` לתוך התיקייה `config/custom_components/` ומפעילים מחדש את Home Assistant.

## שימוש

### מסך הניהול

אחרי ההתקנה מופיע בתפריט הצד פריט בשם **Skip That**. הוא מציג את כל האוטומציות מחולקות לפי הקטגוריות שהגדרת להן ב-Home Assistant:

- כפתור **כחול** עם חץ SKIP: אפשר לדלג על ההפעלה הבאה. לחיצה מפעילה את הדילוג.
- כפתור **כתום** ("דילוג פעיל"): ההפעלה הבאה תדולג. לחיצה מבטלת את הדילוג.
- **מושבתת**: האוטומציה כבויה, אז אין הפעלה הבאה לדלג עליה.
- **דלג על הכל** בכותרת של קטגוריה: מדלג על כל האוטומציות הפעילות שמוצגות בה. הלחיצה הראשונה מבקשת אישור, והשנייה מבצעת.
- חיפוש לפי שם (Esc מנקה), סינון לפי מצב, וקישור שפותח את האוטומציה בעורך.

### כפתור בדשבורד

</div>

```yaml
type: tile
entity: switch.skip_that_morning_routine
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
  perform_action: skip_that.skip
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
action: skip_that.skip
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
