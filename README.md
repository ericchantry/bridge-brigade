# Bridge Brigade

A 3D lane-runner for your browser and your Android phone. Steer a squad along a bridge, shoot number walls to raise them, buy upgrades, beat bosses, pick perks, march with a hero from Norse, Egyptian, Greek or Native American stories, and take on a new daily challenge every day.

## Install on Android

1. On your phone, open [dist/bridge-brigade.apk](https://github.com/ericchantry/bridge-brigade/raw/main/dist/bridge-brigade.apk).
2. If Android asks, allow your browser to install apps, then tap **Install**.

Needs Android 8 or newer. After that you never have to come back here: the app checks this repo each time it opens and updates itself.

To bring progress over from the web version, open **Move my progress** on its home screen, tap **Copy my code**, then paste it into the same screen in the app.

## How updates work

`version.json` says what the newest game and app are. Each time the app opens it reads that file:

| What changed | What happens on the phone |
|---|---|
| Game files (`www/`) | Downloaded, checked against their SHA-256, and switched in before the game starts. No taps. |
| The app itself (`android/`) | The app offers the new version and Android installs it over the old one. Progress is kept. |
| Nothing, or no signal | The game starts with what it already has. |

This repo has to be **public**, because the app reads it without logging in.

## Publish an update

```sh
tools/build.sh game          # after changing anything in www/
git add -A && git commit -m "What changed" && git push
```

Every phone gets it the next time the app opens. GitHub can take about five minutes to show the new file.

To change the app itself you also need the Android SDK and the signing key, which is **not** in this repo. Android only accepts updates signed with the same key, so keep it safe.

```sh
ANDROID_HOME=... KEYSTORE=bridge-brigade.jks KEYSTORE_PASS=... tools/build.sh app
```

## What is where

| Path | |
|---|---|
| `www/heroes.js` | The twelve heroes: unlocks, level prices, and the rules of every power and signature move. |
| `www/heroview.js` | Draws the hero: joints, poses, and the effects of every power and signature move. |
| `www/gods/` | The sculpted figures (`.bin`) and their portraits (`.jpg`). Made by `tools/sculpt` and `tools/portraits.js`. |
| `www/sim.js` | The rules: levels, enemies, bosses, perks. No drawing, so it runs in Node for testing. |
| `www/director.js` | The difficulty algorithm. A bot play-tests several drafts of each level and keeps the best fit. |
| `www/shaders.js`, `view.js`, `models.js` | The renderer, including the ray tracer for the road, puddles and glass. |
| `www/game.js` | Menus, controls, sound, saving. |
| `www/music.js`, `www/music/` | The soundtrack: seven loops, and the player that fades between them. |
| `android/` | The app: a full-screen WebView plus the updater. |
| `tools/sculpt/` | The sculptures, written as code. One file per figure. |
| `tools/portraits.js` | Photographs each hero for the menus. Needs Playwright. |
| `tools/career.js` | Simulates 25-level careers to check the difficulty curve. |
| `tools/test.sh` | Tests the updater. |

To play in a browser: `python3 -m http.server -d www`, then open http://localhost:8000.

## The heroes

One hero marches with the squad. Thor is there from the start and another joins after every tenth level: Anubis, Medusa, Raven, Freya, Sekhmet, Gluskabe, Athena, Odin, Sky Woman, Poseidon, Ra. Each has a power that works by itself, a signature move the player sets off once a level, and ten levels to buy. The medic, sniper and guardian in cages are something else: in the code `hero` inside `sim.js` means one of those, and `champ` means the hero marching with the squad.

To change a figure, edit its file in `tools/sculpt/` and run:

```sh
cd tools/sculpt && npm install --no-save meshoptimizer && node build.js thor && node ../portraits.js thor
```

Three heroes come from living Native American nations, so each one names its nation and follows a source from or about it:

| Hero | Nation | Story used |
|---|---|---|
| Raven | Tlingit and Haida | Raven opens the box that holds daylight ([Rico Worl's USPS stamp](https://hyperallergic.com/first-us-stamp-by-alaska-native-person-spotlights-tlingit-lore.md)) |
| Gluskabe | Penobscot | Gluskabe and the Wind Eagle ([Wuchowsen](https://www.native-languages.org/wuchowsen.htm), [Penobscot tales](https://www.worldhistory.org/article/2625/origin-tales-of-the-penobscot-nation/)) |
| Sky Woman | Haudenosaunee | She falls from the sky, geese catch her, and the earth grows on the turtle's back ([Oneida Nation](https://oneida-nsn.gov/wp-content/uploads/2016/04/1-09.05.18-Oneida-Creation-Story.pdf)) |

They wear no headdresses, and no clan crests or formline art are used.

## Credits

[three.js](https://threejs.org) (MIT). Textures from [Poly Haven](https://polyhaven.com) (CC0). [Lilita One](https://fonts.google.com/specimen/Lilita+One) by Juan Montoreano (SIL Open Font License). Music generated for this game with [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5) (MIT).
