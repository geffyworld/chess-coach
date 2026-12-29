# The art

These scripts draw the piece sets, the boards and the page patterns in `public/`. The app doesn't need them to run or build.

- **Pieces:** `render.js` lights a 3D Staunton set and photographs each piece in eight materials. The model is "Chess Set" by Riley Queen, from [Poly Haven](https://polyhaven.com/a/chess_set), in the public domain (CC0). The small version used here is `assets/3d/staunton.glb` in the npm package `chessiro-canvas`.
- **Classic pieces:** `public/pieces/*.svg` are by Colin M.L. Burnett (GPL-2.0 or later) and come with chessground.
- **Boards and patterns:** `boards.py` draws them from random noise. Nothing in them is copied.

To draw everything again, copy this folder somewhere else, put `staunton.glb` in it, then:

```
npm install three playwright
node render.mjs                      # writes pieces/
pip install numpy pillow
python3 boards.py . pieces           # writes boards/ and scenes/
```
