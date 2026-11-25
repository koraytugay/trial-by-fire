#!/usr/bin/env python3
"""
One-time asset extraction for the Trial by Fire web app.

For every quest PDF in LETTER/COLOR/BOOK*_QUESTS it:
  1. renders the page (pdftoppm, 200 dpi),
  2. reads word positions (pdftotext -bbox) for subtitle, HP numbers, journal
     multipliers and the special rule line,
  3. locates the dungeon grid and round tracker in the image,
  4. writes quests/<n>.webp (map + tracker), quests/thumbs/<n>.webp,
     and js/quests-data.js (window.QUESTS = [...]).

Requires: poppler (pdftoppm, pdftotext), cwebp, python3 with Pillow + numpy.
Usage: python3 scripts/extract-quests.py [quest numbers...]
"""
import html
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF_DIR = os.path.join(ROOT, "LETTER", "COLOR")
OUT_IMG = os.path.join(ROOT, "quests")
OUT_THUMB = os.path.join(OUT_IMG, "thumbs")
OUT_DATA = os.path.join(ROOT, "js", "quests-data.js")
DPI = 200
S = DPI / 72.0  # pt -> px


def quest_pdfs():
    out = {}
    for book in (1, 2, 3):
        d = os.path.join(PDF_DIR, f"BOOK{book}_QUESTS")
        for f in os.listdir(d):
            m = re.match(r"trialByFire_(\d+)_", f)
            if m:
                out[int(m.group(1))] = os.path.join(d, f)
    return dict(sorted(out.items()))


def words_of(pdf):
    xml = subprocess.run(["pdftotext", "-bbox", pdf, "-"], capture_output=True, text=True).stdout
    words = []
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', xml):
        x0, y0, x1, y1 = (float(v) for v in m.groups()[:4])
        words.append(dict(x0=x0, y0=y0, x1=x1, y1=y1, t=html.unescape(m.group(5))))
    return words


def lines_of(words):
    """Group words into lines by yMin."""
    lines = []
    for w in sorted(words, key=lambda w: (round(w["y0"]), w["x0"])):
        if lines and abs(lines[-1][0]["y0"] - w["y0"]) < 2:
            lines[-1].append(w)
        else:
            lines.append([w])
    return lines


def find(words, text):
    return next(w for w in words if w["t"] == text)


def color_dist(img, c):
    return np.abs(img.astype(int) - np.array(c, dtype=int)).sum(axis=2)


def period(profile, lo, hi):
    p = profile - profile.mean()
    best, bestv = None, -1e18
    for k in range(lo, hi):
        v = (p[:-k] * p[k:]).mean()
        if v > bestv:
            best, bestv = k, v
    return best


def longest_run(mask):
    best = cur = 0
    for v in mask:
        cur = cur + 1 if v else 0
        best = max(best, cur)
    return best


def line_profile(g, axis):
    """Strength of thin straight lines: pixel darker than both neighbours 3px away."""
    if axis == 0:  # vertical lines -> profile over x
        a, l, r = g[:, 3:-3], g[:, :-6], g[:, 6:]
    else:
        a, l, r = g[3:-3, :], g[:-6, :], g[6:, :]
    v = np.clip((l + r) / 2 - a, 0, None)
    v = (v > 12).mean(axis=axis)
    return np.concatenate([[0, 0, 0], v, [0, 0, 0]])


def grid_size(g):
    """Square cells: choose cols, rows so that cell = W/cols = H/rows and grid lines line up."""
    gh, gw = g.shape
    px, py = line_profile(g, 0), line_profile(g, 1)
    cands = []
    for c in range(6, 40):
        cell = gw / c
        r = round(gh / cell)
        if r < 6 or abs(gh / cell - r) > 0.25:
            continue
        # sample the line profile at the expected grid line positions (+-2px)
        def score(prof, n, step):
            idx = [int(round(i * step)) for i in range(1, n)]
            return np.mean([prof[max(0, i - 2):i + 3].max() for i in idx])
        sc = (score(px, c, cell) + score(py, r, gh / r)) / 2
        cands.append((sc, c, r, round(cell)))
    top = max(sc for sc, *_ in cands)
    # the finest grid whose lines are (almost) as strong as the best candidate
    sc, c, r, cell = max((x for x in cands if x[0] >= 0.8 * top), key=lambda x: x[1])
    return c, r, cell


def icon_layer(c):
    """Keep only saturated (icon) pixels on white, so theme tints and hatching drop out."""
    img = np.asarray(Image.fromarray(c).resize((24, 24))).astype(float)
    mx, mn = img.max(axis=2), img.min(axis=2)
    m = ((mx - mn) / np.maximum(mx, 1) > 0.35) & (mx > 60)
    out = np.full_like(img, 255.0)
    out[m] = img[m]
    return out, m, img.mean(axis=2)


def shift_dist(a, b, r=3):
    best, (H, W) = 1e9, a.shape[:2]
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            A = a[max(0, dy):H + min(0, dy), max(0, dx):W + min(0, dx)]
            B = b[max(0, -dy):H + min(0, -dy), max(0, -dx):W + min(0, -dx)]
            best = min(best, np.abs(A - B).mean())
    return best


TEMPLATES = {}  # filled from quest 101: cell 5 is a torch, cell 8 is a food


def classify_cell(c, first, last):
    """start | end | blank | shaded | food | torch | mark (any other reminder icon)."""
    if first:
        return "start"
    if last:
        return "end"
    ic, m, g = icon_layer(c)
    if m.mean() < 0.03:
        if g.std() < 5:
            return "blank"
        return "shaded" if g.min() > 190 else "mark"
    d = {k: shift_dist(ic, t) for k, t in TEMPLATES.items()}
    k = min(d, key=d.get)
    return k if d[k] < 18 else "mark"


def analyse(n, pdf, tmp):
    png_base = os.path.join(tmp, str(n))
    subprocess.run(["pdftoppm", "-r", str(DPI), "-png", "-singlefile", pdf, png_base],
                   check=True, stderr=subprocess.DEVNULL)
    img = np.asarray(Image.open(png_base + ".png").convert("RGB"))
    H, W, _ = img.shape
    words = words_of(pdf)

    dungeon = find(words, "Dungeon")
    rnd = find(words, "Round")
    character = find(words, "Character")

    # --- title bar (dark band that holds "Dungeon Grid #n") ---
    by = int((dungeon["y0"] + dungeon["y1"]) / 2 * S)
    bx = int(dungeon["x0"] * S) - 8
    bar_col = img[by, bx]
    bar_mask = color_dist(img, bar_col) < 40
    rows = np.where(bar_mask.mean(axis=1) > 0.5)[0]
    rows = rows[np.abs(rows - by) < 80]
    bar_top, bar_bot = rows.min(), rows.max()
    cols = np.where(bar_mask[by])[0]
    bar_x0, bar_x1 = cols.min(), cols.max()

    # --- page background and grid bottom ---
    bg = np.median(img[:, 3, :].reshape(-1, 3), axis=0)
    diff = color_dist(img, bg) > 30
    row_content = diff[:, bar_x0:bar_x1].mean(axis=1)
    y = int(rnd["y0"] * S) - 2
    while y > bar_bot and row_content[y] < 0.3:
        y -= 1
    grid_top, grid_bot = bar_bot + 1, y

    # --- round tracker (content between "Round Tracker" label and the bottom panel) ---
    t0, t1 = int(rnd["y1"] * S) + 2, int(character["y0"] * S) - 4
    # horizontal border lines = rows that contain a long continuous run of ink
    line_rows = [y for y in range(t0, t1) if longest_run(diff[y]) > 70]
    groups = np.split(np.array(line_rows), np.where(np.diff(line_rows) > 1)[0] + 1)
    lines_y = [(g.min(), g.max()) for g in groups if len(g)]
    cells, rects, row_spans = [], [], []
    for (a0, a1), (y0, y1) in [((a0, a1), (a0, b1)) for (a0, a1), (b0, b1) in zip(lines_y, lines_y[1:])
                               if 25 <= b0 - a1 <= 75]:
        # vertical cell borders: columns that are 'ink' over (almost) the whole row height
        prof = diff[y0:y1 + 1].mean(axis=0)
        ink = np.where(prof > 0.95)[0]
        if len(ink) == 0:
            continue
        segs = np.split(ink, np.where(np.diff(ink) > 1)[0] + 1)
        bounds = []
        for s_ in segs:
            if s_.max() - s_.min() < 8:
                bounds.append((s_.min() + s_.max()) / 2)  # thin line
            else:
                bounds += [s_.min(), s_.max()]            # solid block (start cell)
        edge = np.where(prof > 0.4)[0]
        bounds = sorted(set(bounds + [edge.min(), edge.max()]))
        row = [(a, b) for a, b in zip(bounds, bounds[1:]) if b - a >= 0.6 * (y1 - y0)]
        if len(row) < 2:
            continue
        row_spans.append((y0, y1))
        for a, b in row:
            cells.append(img[y0 + 4:y1 - 4, int(a) + 4:int(b) - 4])
            rects.append((a, y0, b, y1))
    tr_top, tr_bot = row_spans[0][0], row_spans[-1][1]
    if n == 101 and not TEMPLATES:
        TEMPLATES["torch"] = icon_layer(cells[5])[0]
        TEMPLATES["food"] = icon_layer(cells[8])[0]
    kinds = [classify_cell(c, i == 0, i == len(cells) - 1) for i, c in enumerate(cells)]

    # --- grid cell size from periodicity of the grid area ---
    grid = img[grid_top:grid_bot, bar_x0:bar_x1].astype(float).mean(axis=2)
    gw, gh = grid.shape[1], grid.shape[0]
    ncols, nrows, px = grid_size(grid)
    py = px

    # --- text metadata ---
    lines = lines_of(words)
    subtitle = ""
    for ln in lines:
        if ln[0]["y0"] > words[0]["y1"] - 6 and ln[0]["y1"] < dungeon["y0"] and ln[0]["t"] not in ("Trial",):
            subtitle = " ".join(w["t"] for w in ln)
    score = find(words, "Score:")
    rule = " ".join(" ".join(w["t"] for w in ln) for ln in lines if ln[0]["y0"] > score["y1"] - 1)
    rule = rule.strip()
    if rule.startswith("[") and rule.endswith("]"):
        rule = rule[1:-1].strip()
    mult_words = [w for w in words if re.fullmatch(r"x\d+:", w["t"])]
    mults = [int(w["t"][1:-1]) for w in mult_words]

    # journal icons: the framed square left of each "________ xN:" line
    journal_icons = []
    pitch = (mult_words[1]["y0"] - mult_words[0]["y0"]) if len(mult_words) > 1 else 19
    for w in mult_words:
        cy = (w["y0"] + w["y1"]) / 2
        ya, yb = int((cy - pitch / 2 + 1) * S), int((cy + pitch / 2 - 1) * S)
        xa, xb = int((w["x0"] - 110) * S), int((w["x0"] - 44) * S)
        colmask = diff[ya:yb, xa:xb].mean(axis=0) > 0.05
        idx = np.where(colmask)[0]
        runs_ = np.split(idx, np.where(np.diff(idx) > 2)[0] + 1)
        runs_ = [r_ for r_ in runs_ if len(r_) and 8 * S < r_.max() - r_.min() < 30 * S]
        r_ = runs_[-1]
        x0_, x1_ = xa + r_.min(), xa + r_.max()
        rows_ = np.where(diff[ya:yb, x0_:x1_ + 1].mean(axis=1) > 0.05)[0]
        rows_ = max(np.split(rows_, np.where(np.diff(rows_) > 1)[0] + 1), key=len)
        y0_, y1_ = ya + rows_.min(), ya + rows_.max()
        journal_icons.append(Image.fromarray(img[y0_:y1_ + 1, x0_:x1_ + 1]))

    # monster HP numbers inside the grid, as fractional grid coordinates
    gx0, gy0 = bar_x0 / S, grid_top / S
    cw, ch = (gw / ncols) / S, (gh / nrows) / S
    hps = []
    for w in words:
        if re.fullmatch(r"\d+", w["t"]) and dungeon["y1"] < w["y0"] < rnd["y0"]:
            cx, cy = (w["x0"] + w["x1"]) / 2, (w["y0"] + w["y1"]) / 2
            hps.append(dict(hp=int(w["t"]), col=int((cx - gx0) / cw), row=int((cy - gy0) / ch)))

    # --- crop: bar .. tracker ---
    m = 10
    cx0 = int(max(0, min([bar_x0] + [r_[0] for r_ in rects]) - m))
    cx1 = int(min(W, max([bar_x1] + [r_[2] for r_ in rects]) + m))
    cy0 = max(0, bar_top - m)
    cy1 = min(H, tr_bot + m)
    crop = Image.fromarray(img[cy0:cy1, cx0:cx1])

    return dict(
        crop=crop,
        box=(cx0, cy0, cx1, cy1),
        page=img,
        words=words,
        journal_icons=journal_icons,
        meta=dict(
            n=n, book=n // 100, subtitle=subtitle, rule=rule, journal=mults,
            cols=ncols, rows=nrows,
            # positions in the cropped image, as fractions of its size
            grid=[round((bar_x0 - cx0) / crop.width, 5), round((grid_top - cy0) / crop.height, 5),
                  round((bar_x1 - cx0) / crop.width, 5), round((grid_bot - cy0) / crop.height, 5)],
            # round tracker cells in play order: [kind, x0, y0, x1, y1] (fractions of the image)
            rounds=[[k, round((a - cx0) / crop.width, 5), round((b - cy0) / crop.height, 5),
                     round((c - cx0) / crop.width, 5), round((d - cy0) / crop.height, 5)]
                    for k, (a, b, c, d) in zip(kinds, rects)],
            hp=hps,
            size=[crop.width, crop.height],
        ),
        debug=dict(px=px, py=py, gw=gw, gh=gh),
    )


def main():
    only = {int(a) for a in sys.argv[1:]}
    pdfs = quest_pdfs()
    os.makedirs(OUT_THUMB, exist_ok=True)
    os.makedirs(os.path.dirname(OUT_DATA), exist_ok=True)
    metas = []
    with tempfile.TemporaryDirectory() as tmp:
        analyse(101, pdfs[101], tmp)  # builds the tracker icon templates
        for n, pdf in pdfs.items():
            if only and n not in only:
                continue
            r = analyse(n, pdf, tmp)
            meta, d = r["meta"], r["debug"]
            kinds = [r_[0] for r_ in meta["rounds"]]
            print(n, f'{meta["cols"]}x{meta["rows"]}', "fit", round(d["gw"] / d["px"], 2), round(d["gh"] / d["py"], 2),
                  "| rounds", len(kinds), "food", kinds.count("food"), "torch", kinds.count("torch"),
                  "other", [k for k in kinds if k in ("shaded", "mark")], "| j", meta["journal"], "| hp", len(meta["hp"]),
                  "|", meta["subtitle"], "|", meta["rule"], flush=True)
            src = os.path.join(tmp, f"{n}.crop.png")
            r["crop"].save(src)
            subprocess.run(["cwebp", "-quiet", "-q", "82", src, "-o", os.path.join(OUT_IMG, f"{n}.webp")], check=True)
            th = os.path.join(tmp, f"{n}.thumb.png")
            c = r["crop"]
            c.resize((360, round(c.height * 360 / c.width)), Image.LANCZOS).save(th)
            subprocess.run(["cwebp", "-quiet", "-q", "75", th, "-o", os.path.join(OUT_THUMB, f"{n}.webp")], check=True)
            os.makedirs(os.path.join(OUT_IMG, "journal"), exist_ok=True)
            for i, ic in enumerate(r["journal_icons"]):
                jp = os.path.join(tmp, f"{n}-{i}.png")
                ic.resize((64, round(ic.height * 64 / ic.width)), Image.LANCZOS).save(jp)
                subprocess.run(["cwebp", "-quiet", "-q", "85", jp, "-o", os.path.join(OUT_IMG, "journal", f"{n}-{i}.webp")], check=True)
            metas.append(meta)
    if not only:
        with open(OUT_DATA, "w") as f:
            f.write("// Generated by scripts/extract-quests.py, do not edit by hand.\n")
            f.write("window.QUESTS = [\n")
            for m in metas:
                f.write("  " + json.dumps(m, ensure_ascii=False) + ",\n")
            f.write("];\n")
        print("wrote", OUT_DATA)


if __name__ == "__main__":
    main()
