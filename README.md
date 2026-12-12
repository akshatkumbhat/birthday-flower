# For Divija

**Live:** https://akshatkumbhat.github.io/flower-flow/

A birthday bouquet of narcissus and holly (the two December birth flowers) drawn with about 150,000 glowing dots in 3D. When the page opens, the stems grow, the buds open petal by petal, and "Happy Birthday Divija" flies together out of scattered gold dots.

## Controls

| Input | Effect |
|---|---|
| Tap or click | Watch it bloom again |
| Move the mouse or a finger | Gently turns the bouquet |

## How it works

- **Every surface is a cloud of dots.** Each narcissus petal, golden cup, holly leaf, berry and stem is a 3D shape described by a formula, and thousands of points are scattered across it. Each dot's colour already includes its lighting, so the shading and the glossy holly come from the colours alone.
- **Every dot has two positions:** where it sits in the closed bud and where it sits in the open flower. The GPU slides it between the two, with a start time for each petal, leaf and letter.
- **The fuzzy edges are short lines** that grow out of petal edges and holly spines as they open.
- **The faint streaks** are lines joining points at the same height behind the flowers.
- **The message** is drawn once onto a hidden canvas in the Dancing Script font. Dots are scattered over its letters and fly in from a wide cloud.
- **The motion** is all done in the vertex shader. The bouquet sways from where the stems are gathered (more at the top), with a slow breathing movement and a fine shimmer.

Plain HTML, CSS, JavaScript and WebGL. The only thing loaded from outside is the font, from Google Fonts.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000  (add ?at=9 to jump straight to full bloom)
```

## Credit

The visual style (flowers made of dots, with hairy edges and horizontal streaks) was inspired by [Kenzamn/lily](https://github.com/Kenzamn/lily). All of the code here was written separately.
