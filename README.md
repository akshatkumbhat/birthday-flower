# For Divija

**Live:** https://akshatkumbhat.github.io/flower-flow/

A birthday bouquet in deep reds, drawn with about 350,000 dots in 3D. It has red roses, ball dahlias, burgundy chrysanthemums, hypericum berries, dark calla lilies and pink amaranthus plumes, with eucalyptus and glossy leaves, all packed into a round dome. When the page opens it blooms from the centre outward, and then "Happy Birthday Divija" flies together out of scattered gold dots.

## Controls

| Input | Effect |
|---|---|
| Tap or click | Watch it bloom again |
| Move the mouse or a finger | Gently turns the bouquet |

## How it works

- **Every flower is a cloud of dots on a 3D surface:**
  - Roses are about 26 petals in a golden-angle spiral. The inner petals stand up and wrap the centre, and the outer ones open and roll back at the edge.
  - Dahlias are spirals of small cupped tubes.
  - Chrysanthemums are narrow petals whose tips curl back toward the centre.
  - Berries are glossy ovals.
  - The plumes are fluffy branching spikes with fine hairs.
- **Lighting is baked into each dot's colour,** including a soft key light, gloss on the leaves and berries, and shadow that deepens the further a dot sits inside the dome. That shadow is what makes the gaps between flowers look like a real bouquet.
- **Every dot has two positions,** one in the closed bud and one in the open flower. The GPU slides it between the two on a timer, so the bouquet opens from the middle outward.
- **The message** is drawn once onto a hidden canvas in the Dancing Script font. Dots are scattered over its letters and fly in from a wide cloud.

Plain HTML, CSS, JavaScript and WebGL. The only thing loaded from outside is the font, from Google Fonts.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000  (add ?at=9 to jump straight to full bloom)
```

## Credit

The visual style (flowers made of dots, with hairy edges and horizontal streaks) was inspired by [Kenzamn/lily](https://github.com/Kenzamn/lily). All of the code here was written separately.
