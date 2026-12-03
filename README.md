# Bulbasaur Runner

An endless runner: jump over rocks and thorn bushes, duck under flying beetles, and see how far you get as the game speeds up.

**Controls:** Space / ↑ to jump (hold for higher), ↓ to duck or fast-fall, M to mute.
On a phone: tap to jump, hold the left third of the screen to duck.

## Playing locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8765
```

## Character images

Character images are **not included** in this repo. Without them the game uses a built-in placeholder character.
To use your own, put PNGs (transparent background) in an `images/` folder (it is git-ignored):

| File | Used for |
|---|---|
| `character.png` | Fallback for everything (one image is enough) |
| `run1.png`, `run2.png` | Two running frames |
| `jump.png` | In the air |
| `duck.png` | Ducking (otherwise the standing image is squashed) |
| `dead.png` | Game over |

`FLIP_IMAGES` at the top of `game.js` flips the images horizontally. It's currently `true`, for images where the character faces left.
