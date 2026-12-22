# LundenOS

The start of a single home for a set of small apps on **Meta Ray-Ban Display** glasses.

**This version is a check page, not the finished app.** It measures how the glasses treat an app you leave and come back to, so the real one can be built to suit.

**Launch URL:** https://lundnm.github.io/lundenos/

## What it does

A short list walks you through a day of normal use: let the display turn off, answer a text, open the menu, close the app and open it again. After each one it says whether the page **stayed on** or **started over**, and how long you were away. It also:

- counts what this address has saved for its sister apps (counts only, never the contents);
- times one small drawing, when you ask it to;
- tries two ways to move through a list by pinching and turning your wrist. Swipes always work too.

At the end there is one screen of results and a short code to copy down.

| Input | What it does |
|---|---|
| Swipe | Move between buttons, or along the list in the twist test |
| Pinch / select | Press the focused button |
| Pinch and turn | Move along the list, in the twist test only |
| Back | Go back one screen, or leave from the first one |

## Your data

Everything stays on the glasses, under names starting with `lundenos:`. Nothing is sent anywhere. The page reads its sister apps' saved data only to count it, and never changes it. The wrist sensor runs only during the twist test.

It works offline after one online launch. Not affiliated with Meta.
