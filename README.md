# IRONFORGE — Gym Tracker

A gym tracker served as plain static files. There is no build step: React and Babel load from a CDN.

## Features

- **Train**: daily plan, set logging, rest timer, personal bests, plates per side
- **Daily**: bodyweight, waist, protein, water, sleep, steps
- **Stats**
  - *Week*: records, sets, volume, strength/hypertrophy split, sets per muscle against your target
  - *Graphs*: estimated 1RM, max weight, volume and reps per exercise; body stats with a moving average; training calendar
  - *Muscles*: body map for the last 7 days, the whole plan or one day
  - *Settings*: rest notifications, bar weights and plates, weekly set targets (saved per device)
- **Admin** (`/admin/`): create users and edit plans, including each exercise's bar and muscles

## Files

- `static/index.html`: the app
- `static/insights.js`: training maths, no UI
- `static/plan-template.js`: the default plan
- `static/sw.js`: shows rest notifications (no caching)

## Run

```bash
npx serve static -p 5500
```

## Test

```bash
npm test
```
