#!/usr/bin/env python3
"""
Builds the full quest sheet (map + round tracker + the Character / Inventory / Journal boxes)
for quests that are played on the sheet itself, and records where every mark goes.

Writes quests/<n>-sheet.webp, js/sheet-data.js and scripts/sheet-check-<n>.png (to check by eye).
Only quest 101 for now.
"""
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUESTS = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 231, 232, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242, 243, 244, 245, 246, 247, 248, 301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312, 313, 314, 315, 316, 317, 318, 319, 320, 321, 322, 323, 324, 325, 326, 327, 328, 329, 330, 331, 332, 333, 334, 335, 336, 337, 338, 339, 340, 341, 342, 343, 344, 345, 346, 347, 348]

spec = importlib.util.spec_from_file_location("extract", os.path.join(ROOT, "scripts", "extract-quests.py"))
X = importlib.util.module_from_spec(spec)
spec.loader.exec_module(X)
S = X.S


def find(words, text):
    return next(w for w in words if w["t"] == text)


def build(n, pdf, tmp):
    r = X.analyse(n, pdf, tmp)
    img, words = r["page"], r["words"]
    cx0, cy0, cx1, _ = r["box"]
    H_old = r["meta"]["size"][1]

    character = find(words, "Character")
    hint = [w for w in words if w["t"].startswith("[")][-1]
    # bottom of the boxes: the last long horizontal line above the hint line
    g = img.mean(axis=2)
    y_top, y_hint = int(character["y0"] * S), int(hint["y0"] * S)
    rows = [y for y in range(y_top, y_hint) if X.longest_run(g[y, cx0:cx1] < 150) > 400]
    cy1 = max(rows) + 8
    sheet = Image.fromarray(img[cy0:cy1, cx0:cx1])
    W, H = sheet.size

    def fx(x): return round((x - cx0) / W, 5)
    def fy(y): return round((y - cy0) / H, 5)
    def frect(x0, y0, x1, y1): return [fx(x0), fy(y0), fx(x1), fy(y1)]

    # shapes in the boxes: squares (Speed, Strength), circles (Health), diamonds (Stamina), item icons
    P = img[y_top:cy1, cx0:cx1]
    lab, _ = ndimage.label(P.mean(axis=2) < 175)
    shapes = []
    for sl in ndimage.find_objects(lab):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if 15 <= w <= 60 and 15 <= h <= 60:
            shapes.append((sl[1].start + cx0, sl[0].start + y_top, sl[1].stop + cx0, sl[0].stop + y_top))

    inv = find(words, "Inventory")
    journal = find(words, "Journal")
    inv_x0, inv_x1 = (character["x1"] + inv["x0"]) / 2 * S, (inv["x1"] + journal["x0"]) / 2 * S
    # the Character box can be wider than its title: use the vertical divider between the two boxes if there is one
    xa, xb = int(character["x1"] * S), int(inv["x0"] * S)
    dark = (g[y_top + 100:cy1 - 10, xa:xb] < 150).mean(axis=0)
    if dark.max() > 0.8:
        inv_x0 = xa + int(dark.argmax())
    boot_row = sorted({round(s[1] / 10) for s in shapes if s[0] < inv_x0})

    def group(sel):
        return sorted(sel, key=lambda s: (round(s[1] / 20), s[0]))

    left = [s for s in shapes if s[2] < inv_x0]
    # the icons (boot, fist, heart, lightning) are the left-most shape of each block; marks are the rest
    # sizes relative to the most common mark (squares and diamonds; circles are ~1.3x): sheets come in
    # several scales (101: 29 px, 137: 25 px, 138: 36 px)
    widths = [s[2] - s[0] for s in left if abs((s[2] - s[0]) - (s[3] - s[1])) <= 2]
    unit = max(set(widths), key=widths.count)
    sq = [s for s in left if abs(s[2] - s[0] - unit) <= 3 and abs(s[3] - s[1] - unit) <= 3]
    circles = [s for s in left if 1.15 * unit < s[2] - s[0] <= 1.5 * unit and 1.15 * unit < s[3] - s[1] <= 1.5 * unit]
    mid_x = (min(s[0] for s in sq) + max(s[2] for s in sq)) / 2
    squares_y = sorted({s[1] for s in sq})
    top_sq = [s for s in sq if s[1] < min(c[1] for c in circles)]
    diamonds = [s for s in sq if s[1] > max(c[3] for c in circles) - 5]
    # split the 12 squares into Speed (left block) and Strength (right block) by the largest x gap
    xs = sorted({s[0] for s in top_sq})
    gaps = [(b - a, a) for a, b in zip(xs, xs[1:])]
    split = max(gaps)[1]
    speed = group([s for s in top_sq if s[0] <= split])
    strength = group([s for s in top_sq if s[0] > split])
    health = group(circles)
    # Stamina: two rows of diamonds, filled column by column like the paper? Row by row is simpler to read.
    stamina = group(diamonds)

    # inventory icons: 4 rows (food, torch, scroll, key), each icon gets the cell around it
    # icons sit under the "Inventory" title, roughly within its width
    icons = [s for s in shapes if (inv["x0"] * S - 90) < (s[0] + s[2]) / 2 < (inv["x1"] * S + 90) and s[1] > inv["y1"] * S + 5]
    # on large sheets an icon and the box around it are both found: keep one per centre (the larger)
    dedup = []
    for s_ in sorted(icons, key=lambda s_: -(s_[2] - s_[0])):
        c_ = ((s_[0] + s_[2]) / 2, (s_[1] + s_[3]) / 2)
        if all(abs(c_[0] - (d[0] + d[2]) / 2) > unit / 2 or abs(c_[1] - (d[1] + d[3]) / 2) > unit / 2 for d in dedup):
            dedup.append(s_)
    icons = dedup
    rows_y = sorted({round((s[1] + s[3]) / 2 / 30) for s in icons})
    by_row = {}
    for s in icons:
        by_row.setdefault(round((s[1] + s[3]) / 2 / 30), []).append(s)
    item_rows = [sorted(by_row[k], key=lambda s: s[0]) for k in sorted(by_row)]
    half = 27 * unit / 29  # the item cell around an icon, scaled like the marks
    small_icons = False
    # small boxed icons (quest 347): the size filter finds only a few of them, in fewer than 4 rows of 2+
    if item_rows and (len(item_rows) < 4 or max(len(r) for r in item_rows) < 2) and len(icons) < 8:
        item_rows = []
    if not item_rows:
        # small pale icons in two rows per item (quest 131: 4 + 3 of each): find them by their colour
        x_a, x_b = int(inv["x0"] * S - 90), int(inv["x1"] * S + 90)
        y_a = int(inv["y1"] * S + 5)
        R = img[y_a:cy1, x_a:x_b].astype(int)
        lab2, _ = ndimage.label((R.max(axis=2) - R.min(axis=2)) > 40)
        small = []
        for sl in ndimage.find_objects(lab2):
            h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            if 6 <= w <= 40 and 6 <= h <= 40:
                small.append((sl[1].start + x_a, sl[0].start + y_a, sl[1].stop + x_a, sl[0].stop + y_a))
        rows2 = {}
        for s_ in small:
            rows2.setdefault(round((s_[1] + s_[3]) / 2 / 12), []).append(s_)
        lines = [sorted(rows2[k], key=lambda s_: s_[0]) for k in sorted(rows2)]
        item_rows = [lines[i] + lines[i + 1] for i in range(0, len(lines) - 1, 2)]
        pitch = lines[0][1][0] - lines[0][0][0]
        half = pitch / 2
        small_icons = True
    if not small_icons and len(item_rows) == 3:
        # a whole row too pale to be found (quest 137: the keys): one row pitch below the last
        pitch = sum((r[0][1] - p_[0][1]) for p_, r in zip(item_rows, item_rows[1:])) / 2
        y_last = sum(s_[1] for s_ in item_rows[-1]) / len(item_rows[-1])
        item_rows.append([(s_[0], y_last + pitch, s_[2], y_last + pitch + (s_[3] - s_[1])) for s_ in max(item_rows, key=len)])
    cells = {}
    # a row can miss pale icons (quest 121: only 3 of 6 keys are dark enough): take its columns from the fullest row
    full = max(item_rows, key=len)
    for i, row in enumerate(item_rows):
        if not small_icons and len(row) < len(full):
            cy_row = sum((s[1] + s[3]) / 2 for s in row) / len(row)
            item_rows[i] = [(f[0], cy_row - (f[3] - f[1]) / 2, f[2], cy_row + (f[3] - f[1]) / 2) for f in full]
    for name, row in zip(["food", "torch", "scroll", "key"], item_rows):
        cs = []
        for s in row:
            cx, cy = (s[0] + s[2]) / 2, (s[1] + s[3]) / 2
            cs.append(frect(cx - half, cy - half, cx + half, cy + half))
        cells[name] = cs

    # text anchors (baseline points) from the PDF words
    cls = find(words, "Class:")
    mults = [w for w in words if re.fullmatch(r"x\d+:", w["t"])]
    score = find(words, "Score:")
    text = {
        "cls": [fx(cls["x1"] * S + 14), fy(cls["y1"] * S - 6)],
        "journal": [{"count": [fx((w["x0"] - 23) * S), fy(w["y1"] * S - 6)],
                     "points": [fx((w["x1"] + 26) * S), fy(w["y1"] * S - 6)]} for w in mults],
        "total": [fx((score["x1"] + 23) * S), fy(score["y1"] * S - 6)],
        "size": round(12 * S / H, 5),
    }

    # map geometry, re-expressed as fractions of the taller sheet
    meta = r["meta"]
    k = H_old / H
    grid = [meta["grid"][0], round(meta["grid"][1] * k, 5), meta["grid"][2], round(meta["grid"][3] * k, 5)]
    rounds = [[t, a, round(b * k, 5), c, round(d * k, 5)] for t, a, b, c, d in meta["rounds"]]

    data = {
        "size": [W, H], "grid": grid, "rounds": rounds,
        "marks": {
            "speed": [frect(*s) for s in speed],
            "strength": [frect(*s) for s in strength],
            "health": [frect(*s) for s in health],
            "stamina": [frect(*s) for s in stamina],
            "items": cells,
        },
        "text": text,
    }
    return sheet, data


def check(sheet, data, path):
    im = sheet.convert("RGB")
    d = ImageDraw.Draw(im)
    W, H = im.size
    def R(f): return [f[0] * W, f[1] * H, f[2] * W, f[3] * H]
    colors = {"speed": (255, 0, 0), "strength": (0, 160, 0), "health": (200, 0, 200), "stamina": (0, 0, 255)}
    for k, col in colors.items():
        for i, f in enumerate(data["marks"][k]):
            d.rectangle(R(f), outline=col, width=2)
            d.text((f[0] * W + 2, f[1] * H), str(i + 1), fill=col)
    for k, cs in data["marks"]["items"].items():
        for f in cs:
            d.rectangle(R(f), outline=(255, 120, 0), width=2)
        d.text((cs[0][0] * W - 40, cs[0][1] * H + 10), k, fill=(255, 120, 0))
    t = data["text"]
    for p, label in [(t["cls"], "CLASS"), (t["total"], "99")] + [(j["count"], "3") for j in t["journal"]] + [(j["points"], "6") for j in t["journal"]]:
        d.text((p[0] * W, p[1] * H - 14), label, fill=(0, 0, 255))
    g = data["grid"]
    d.rectangle([g[0] * W, g[1] * H, g[2] * W, g[3] * H], outline=(255, 0, 0), width=2)
    for rd in data["rounds"]:
        d.rectangle([rd[1] * W, rd[2] * H, rd[3] * W, rd[4] * H], outline=(0, 160, 0))
    im.save(path)


def main():
    # python3 scripts/build-sheet.py 107 108   builds only these and keeps the other entries of sheet-data.js
    only = [int(a) for a in sys.argv[1:]]
    todo = only or QUESTS
    pdfs = X.quest_pdfs()
    out = {}
    path = os.path.join(ROOT, "js", "sheet-data.js")
    if only and os.path.exists(path):
        out = {int(k): v for k, v in json.loads(open(path).read().split("window.SHEETS = ", 1)[1].rstrip().rstrip(";")).items()}
    with tempfile.TemporaryDirectory() as tmp:
        X.analyse(101, pdfs[101], tmp)  # tracker templates
        for n in todo:
            sheet, data = build(n, pdfs[n], tmp)
            src = os.path.join(tmp, f"{n}-sheet.png")
            sheet.save(src)
            subprocess.run(["cwebp", "-quiet", "-q", "82", src, "-o", os.path.join(ROOT, "quests", f"{n}-sheet.webp")], check=True)
            data["image"] = f"quests/{n}-sheet.webp"
            out[n] = data
            check(sheet, data, os.path.join(ROOT, "scripts", f"sheet-check-{n}.png"))
            m = data["marks"]
            print(n, "sheet", data["size"], "speed", len(m["speed"]), "strength", len(m["strength"]), "health", len(m["health"]),
                  "stamina", len(m["stamina"]), "items", {k: len(v) for k, v in m["items"].items()}, "journal", len(data["text"]["journal"]))
    with open(os.path.join(ROOT, "js", "sheet-data.js"), "w") as f:
        f.write("// Generated by scripts/build-sheet.py, do not edit by hand.\n")
        f.write("window.SHEETS = " + json.dumps(out, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    main()
