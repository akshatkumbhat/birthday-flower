# Flower Flow

**Live:** https://akshatkumbhat.github.io/flower-flow/

Thousands of particles drift through a noise field and paint with the colours of a hidden picture, so a flower slowly draws itself and keeps shimmering.

## How it works

1. **The source picture** is drawn off-screen. By default the code draws three pink lilies itself (petals, spots, stamens, stems). You can also upload your own photo.
2. **Edges are found once** with a Sobel filter, which measures how sharply brightness changes at each pixel.
3. **Each particle** reads the picture's colour where it stands and moves a short step in the direction given by 3D value noise (x, y, time). It draws a line for that step.
4. **On edges** the colour is blended toward pale lavender and fine hairs are added. That gives the fuzzy, glowing outline.
5. **Every frame** a nearly transparent black layer is painted over everything, so old strokes fade instead of disappearing all at once.

Particles that land on the dark background, leave the screen or reach the end of their life respawn somewhere on the flower.

## Controls

| Control | What it does |
|---|---|
| Particles | How many strokes are drawn per frame |
| Stroke length | How far each particle moves per frame |
| Trail fade | How quickly old strokes disappear (0 = they never fade) |
| Edge glow | How strongly outlines turn lavender and grow hairs |
| Upload photo | Redraw any image (works best on a dark background) |
| Lily | Back to the code-drawn lilies |

## Run locally

It's plain HTML, CSS and JavaScript with nothing to install:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Files

- `index.html`: the page and controls
- `style.css`: layout
- `flower.js`: lily drawing, edge detection, noise and the particle loop
