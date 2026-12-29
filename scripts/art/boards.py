"""Draws the wooden and stone boards, and the patterns behind the pages. Needs numpy and Pillow."""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

OUT = sys.argv[1]
SETS = sys.argv[2]  # where the pieces are, for the pattern made of them
SIZE = 1024
SQ = SIZE // 8
rng = np.random.default_rng(64)


def noise(h, w, fy, fx, octaves=5, tile=False):
    """Smooth random hills between 0 and 1. fy and fx are how many of them fit down and across."""
    total = np.zeros((h, w))
    weight = 0
    for o in range(octaves):
        gy, gx = max(1, round(fy * 2**o)), max(1, round(fx * 2**o))
        grid = rng.random((gy + 1, gx + 1))
        if tile:
            grid[-1] = grid[0]
            grid[:, -1] = grid[:, 0]
        y = np.linspace(0, gy, h, endpoint=False)
        x = np.linspace(0, gx, w, endpoint=False)
        yi, xi = y.astype(int), x.astype(int)
        ty, tx = y - yi, x - xi
        ty, tx = (ty * ty * (3 - 2 * ty))[:, None], (tx * tx * (3 - 2 * tx))[None]
        a = grid[yi][:, xi] * (1 - tx) + grid[yi][:, xi + 1] * tx
        b = grid[yi + 1][:, xi] * (1 - tx) + grid[yi + 1][:, xi + 1] * tx
        total += (a * (1 - ty) + b * ty) / 2**o
        weight += 1 / 2**o
    return total / weight


def rgb(code):
    return np.array([int(code[i : i + 2], 16) for i in (1, 3, 5)], float)


def ramp(t, stops):
    t = np.clip(t, 0, 1)[..., None]
    n = len(stops) - 1
    i = np.minimum((t * n).astype(int), n - 1)
    f = t * n - i
    s = np.array([rgb(c) for c in stops])
    return s[i[..., 0]] * (1 - f) + s[i[..., 0] + 1] * f


def grain(h, w, rings=9.0):
    """Long wavy lines with fine pores, running across."""
    warp = noise(h, w, 2.2, 0.9, 4)
    y = np.linspace(0, 1, h)[:, None]
    ring = 0.5 + 0.5 * np.sin(2 * np.pi * (rings * y + 3.2 * warp))
    fibre = noise(h, w, h / 5, 5, 2)
    pore = noise(h, w, h / 3, 22, 1)
    return 0.44 * ring**1.5 + 0.36 * fibre + 0.2 * warp - 0.3 * np.clip(pore - 0.8, 0, 1) * 3


def veins(h, w, scale=3.0, thin=0.03):
    p = noise(h, w, scale, scale, 6)
    q = noise(h, w, scale * 1.7, scale * 1.7, 6)
    return np.clip(1 - np.abs(p - 0.5) / thin, 0, 1) * 0.75 + np.clip(1 - np.abs(q - 0.52) / (thin / 2), 0, 1) * 0.4


def squares(light, dark, seam, cut=True):
    """Two big sheets, cut into squares from different places, so that no two match."""
    board = np.zeros((SIZE, SIZE, 3))
    H, W = light.shape[:2]
    for r in range(8):
        for c in range(8):
            sheet = dark if (r + c) % 2 else light
            y, x = (rng.integers(0, H - SQ), rng.integers(0, W - SQ)) if cut else (r * SQ, c * SQ)
            piece = sheet[y : y + SQ, x : x + SQ].copy()
            if cut:
                piece *= rng.uniform(0.95, 1.04)
            for d, k in ((0, seam), (1, (1 + seam) / 2)):
                piece[d] *= k
                piece[-1 - d] *= k
                piece[d + 1 : -1 - d, d] *= k
                piece[d + 1 : -1 - d, -1 - d] *= k
            board[r * SQ : (r + 1) * SQ, c * SQ : (c + 1) * SQ] = piece
    return board


def save(name, board, quality=80):
    os.makedirs(f"{OUT}/boards", exist_ok=True)
    img = Image.fromarray(np.clip(board, 0, 255).astype("uint8"))
    img.save(f"{OUT}/boards/{name}.webp", quality=quality, method=6)
    a = np.array(img, float)
    m = np.indices((8, 8)).sum(0) % 2
    for odd, label in ((0, "light"), (1, "dark")):
        cells = [a[r * SQ : (r + 1) * SQ, c * SQ : (c + 1) * SQ].mean((0, 1)) for r in range(8) for c in range(8) if m[r, c] == odd]
        print(name, label, "#%02x%02x%02x" % tuple(int(v) for v in np.mean(cells, 0)), end="  ")
    print(os.path.getsize(f"{OUT}/boards/{name}.webp"))


big = (SIZE, SIZE)
save("walnut", squares(ramp(grain(*big), ["#f0d6a8", "#e3c08a", "#d2a86f"]), ramp(grain(*big, 11), ["#9a6a45", "#7d5133", "#5f3a24"]), 0.72))
save("cherry", squares(ramp(grain(*big, 7), ["#f6e3c8", "#ecd0a9", "#dfbd92"]), ramp(grain(*big, 10), ["#b8583c", "#9c4129", "#7c2e1d"]), 0.72))
save("driftwood", squares(ramp(grain(*big, 8), ["#eceae4", "#dcd8cf", "#c8c3b8"]), ramp(grain(*big, 12), ["#94a09f", "#7a8887", "#61706f"]), 0.76))


def stone(base, cloud, vein, amount, scale=3.0):
    c = ramp(noise(*big, 3, 3, 5) * 1.6 - 0.3, [base, cloud])
    v = np.clip(veins(*big, scale), 0, 1)[..., None] * amount
    return c * (1 - v) + rgb(vein) * v


save("marble", squares(stone("#f7f6f2", "#e2e3e1", "#a9b1b5", 0.75), stone("#3f7a63", "#2b5c4a", "#a5cdbb", 0.6), 0.84))
save("onyx", squares(stone("#eae7e1", "#d5d1ca", "#a88f64", 0.6), stone("#4c505c", "#363a45", "#c2a468", 0.7), 0.8))


def slate(a, b):
    rough = noise(*big, 60, 26, 4) * 0.6 + noise(*big, 6, 4, 5) * 0.4
    return ramp((rough - 0.5) * 2.4 + 0.5, [a, b])


save("slate", squares(slate("#a9b4bd", "#c6cfd6"), slate("#4f5f6c", "#67798a"), 0.8))
fine = noise(*big, 330, 330, 2)
felt = lambda c: rgb(c) * (0.95 + 0.1 * fine[..., None])
save("felt", squares(felt("#ecebd8"), felt("#4f8f5b"), 0.92, cut=False))

# Patterns. Only how solid they are matters: the page gives them their colour.
os.makedirs(f"{OUT}/scenes", exist_ok=True)


def mask(name, alpha, quality=70):
    a = np.clip(alpha * 255, 0, 255).astype("uint8")
    img = np.zeros((*a.shape, 4), "uint8")
    img[..., 3] = a
    Image.fromarray(img, "RGBA").save(f"{OUT}/scenes/{name}.webp", quality=1, alpha_quality=quality, method=6)
    print(name, os.path.getsize(f"{OUT}/scenes/{name}.webp"))


H, W = 1200, 1600
table = grain(H, W, 13)
plank = np.arange(H) // 200
for p in range(6):
    table[plank == p] = np.roll(table[plank == p], 370 * p, 1) * (0.86 + 0.07 * ((p * 5) % 4))
table[np.arange(H) % 200 < 3] = 1.25
mask("table", table * 0.8, 50)

T = 1040
hills = noise(T, T, 3, 3, 3, tile=True) * 13
line = np.abs(hills - np.round(hills))
gy = np.abs(np.roll(hills, -1, 0) - np.roll(hills, 1, 0)) / 2
gx = np.abs(np.roll(hills, -1, 1) - np.roll(hills, 1, 1)) / 2
mask("contours", np.clip(1.9 - line / np.maximum(np.hypot(gx, gy), 0.006), 0, 1), 60)

T = 960
tile = Image.new("L", (T, T))
spots = [("wn", 130, 130, -12), ("wp", 370, 190, 14), ("wr", 610, 110, -8), ("wq", 830, 220, 10), ("wb", 240, 400, 16), ("wk", 500, 410, -14), ("wn", 730, 480, 12), ("wp", 70, 610, -18), ("wr", 310, 660, 12), ("wq", 560, 720, -10), ("wb", 860, 740, 18), ("wk", 140, 850, 10), ("wp", 400, 880, -14), ("wn", 690, 900, -6)]
for name, x, y, turn in spots:
    shape = Image.open(f"{SETS}/bold/{name}.webp").getchannel("A").resize((190, 190), Image.LANCZOS).rotate(turn, Image.BICUBIC, expand=True)
    for ox in (-T, 0, T):
        for oy in (-T, 0, T):
            tile.paste(255, (x - shape.width // 2 + ox, y - shape.height // 2 + oy), shape)
mask("pieces", np.array(tile) / 255, 60)
