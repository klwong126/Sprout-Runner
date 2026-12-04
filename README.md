# Sprout Runner

A cozy endless runner for the browser. Jump over rocks and thorn bushes, duck under flying beetles, grab berries, and see how far you can get as the world speeds up.

**[▶ Play it](https://klwong126.github.io/Sprout-Runner/)**: works on desktop and phones, no install.

## Features

- **Endless, ramping difficulty:** speed climbs steadily, beetles show up once you're going fast, and day turns to night every 700 points.
- **Berries:** +10 each, and every 5 in a row is a +50 streak bonus.
- **Close calls:** clear an obstacle by a hair for +5.
- **Rare shield:** after 250 points a shield can appear that absorbs one hit.
- **Your best run is marked:** a flag shows your record distance, with a popup when you pass it.
- **Saved in your browser:** high score, mute setting and chosen character.
- **Pauses itself** when you switch tabs or apps.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Jump (hold for higher) | <kbd>Space</kbd> / <kbd>↑</kbd> / <kbd>W</kbd> | Tap |
| Duck / fast-fall | <kbd>↓</kbd> / <kbd>S</kbd> | Hold the left third of the screen |
| Pause | <kbd>P</kbd> / <kbd>Esc</kbd> | Tap while paused to resume |
| Mute | <kbd>M</kbd> | |

On a phone, turn it sideways for a bigger view.

## Running locally

No build step. Serve the folder and open it in a browser:

```bash
python3 -m http.server 8765
```

Then go to http://localhost:8765. To play on a phone on the same Wi-Fi, use your computer's local IP address instead of `localhost`.

Add `?autoplay` to the URL and a simple bot plays the game, which is handy for testing.

## Custom characters

Without character images the game uses its built-in character, **Sprout**. There are two ways to use your own:

**Load my character (any device, including the hosted site):** click the button under the game and pick either a single picture or a sprite sheet. The picture is saved in that browser only and never uploaded. **Use default** removes it.

A sprite sheet is 6 frames in one row, each cell 280×220, in this order:

`character` · `run1` · `run2` · `jump` · `duck` · `dead`

**Character folders (local play):** put PNGs with transparent backgrounds in `characters/teal/`, `characters/pink/` or `images/`, using the frame names above (`run1.png`, `jump.png`, …). Only `character.png` is required; missing frames fall back sensibly. When more than one character is available, a picker appears under the game. These folders are git-ignored.

Images are expected to face **left**, and the game flips them to run right. Set `FLIP_IMAGES` at the top of `js/game.js` to `false` for right-facing art.

## Project structure

```
index.html     page shell and controls
css/style.css  layout and styling
js/game.js     the whole game: physics, spawning, drawing, input, audio
```

Everything is drawn on a single `<canvas>` with plain JavaScript; there are no dependencies.
