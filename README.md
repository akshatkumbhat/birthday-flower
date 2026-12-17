# For Divija

**Live:** https://akshatkumbhat.github.io/birthday-flower/

A birthday bouquet drawn with about 410,000 dots in 3D. Six pink Stargazer lilies sit over a dome of red roses, with closed lily buds poking out of the top, plus eucalyptus and glossy leaves. When the page opens it blooms from the centre outward, with each lily unfurling from a bud, and then "Happy Birthday Divija" flies together out of scattered gold dots.

## Controls

| Input | Effect |
|---|---|
| Tap or click | Watch it bloom again |
| Move the mouse or a finger | Gently turns the bouquet |

## How it works

- **Every flower is a cloud of dots on a 3D surface:**
  - Roses are about 26 petals in a golden-angle spiral. The inner petals stand up and wrap the centre, and the outer ones open and roll back at the edge.
  - Lilies have six pointed petals (three wide, three narrow). They rise from a narrow trumpet, open out and roll back at the tips. Each is pink with white edges, a crimson stripe, dark freckles and a green-gold throat, with six stamens holding rust-brown anthers and a three-lobed pistil.
  - Lily buds are long green clubs that blush pink at the top, with three seams where the petals meet.
- **Lighting is baked into each dot's colour,** including a soft key light, gloss on the leaves and petals, and shadow that deepens the further a dot sits inside the dome. That shadow is what makes the gaps between flowers look like a real bouquet.
- **Every dot has two positions,** one in the closed bud and one in the open flower. A lily's petals start folded into a long pointed club. The GPU slides it between the two on a timer, so the bouquet opens from the middle outward.
- **The message** is drawn once onto a hidden canvas in the Dancing Script font. Dots are scattered over its letters and fly in from a wide cloud.

Plain HTML, CSS, JavaScript and WebGL. The only thing loaded from outside is the font, from Google Fonts.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000  (add ?at=9 to jump straight to full bloom)
```

## Credit

The idea of building flowers out of thousands of dots in WebGL was inspired by [Kenzamn/lily](https://github.com/Kenzamn/lily). All of the code here was written separately.
