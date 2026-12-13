# Thali

A small, private calorie and intermittent-fasting tracker that installs on your phone from the browser. No ads, no account, no server.

- **Photo to calories.** Take or pick a photo of your meal, add an optional note, and Gemini lists each dish with portion, calories and macros. You can correct anything before saving. The prompt is tuned for Indian food (rotis, katoris, tadka, ghee).
- **Overeating warnings.** A daily target, a progress ring, a nudge at 80% and a warning when you go over, shown before you save a meal as well as after.
- **Fasting timer.** 14:10, 16:8, 18:6, 20:4 or any number of hours, with streaks and history.
- **My foods.** Save a meal once and log it again in two taps.

All data lives in your browser's storage on your device. Photos and notes are sent only to Google's Gemini API, using your own key.

## Set up Gemini (free)

1. Open <https://aistudio.google.com/apikey> and sign in with a Google account.
2. Accept the terms, then choose **Create API key**. No credit card is needed for the free tier.
3. Copy the key. In Thali, open **Settings**, paste it under **API key** and tap **Save and test**.

The key is stored only on your device. Never commit it to this repository.

Things to know about the free tier:

- It has per-minute and per-day request limits. See yours at <https://aistudio.google.com/rate-limit>.
- Google may use free-tier content (your photos and notes) to improve its products.

## Install on Android

1. Open the site in Chrome.
2. Menu (⋮) → **Add to Home screen** → **Install**.

It then opens full-screen like any other app and works offline, apart from photo estimates.

## Accuracy

Photo estimates are usually within about 20–30%. Portion size and hidden fat (ghee, oil, butter) cause most of the error. A one-line note such as "2 rotis with ghee, home-cooked" improves the estimate a lot, and saving corrected meals to My foods keeps repeat meals accurate.

## Development

Plain HTML, CSS and ES modules. There is no build step.

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

| File | Purpose |
|---|---|
| `js/app.js` | Entry point and tab switching |
| `js/today.js`, `js/add.js` | Calorie screen and the add-meal flow |
| `js/fast.js` | Fasting timer |
| `js/history.js`, `js/chart.js` | History charts |
| `js/settings.js` | Target, Gemini key, backup |
| `js/gemini.js` | Gemini client and the estimation prompt |
| `js/store.js`, `js/db.js` | Settings (localStorage) and data (IndexedDB) |
| `sw.js` | Offline cache |
