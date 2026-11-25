#!/usr/bin/env python3
"""
Reads the dungeon grid of a quest image and writes what is on every tile to js/tiles-data.js.

Only quest 101 for now: the reference tiles below are taken from 101 itself. Other quests (other
books have other wall and shadow art) need their own references and a visual check before they
are added.

Usage: python3 scripts/build-tiles.py           (writes js/tiles-data.js and a check image)
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUESTS = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217]

# Reference tiles in quest 101: label -> (col, row)
REFERENCES = {
    101: {
        "wall": [(0, 0), (6, 2), (12, 9)],
        "floor": [(0, 12), (9, 5)],
        "shadow": [(14, 5), (0, 17)],
        "food": [(5, 10)],
        "torch": [(16, 10)],
        "chest": [(0, 2)],
        "key": [(0, 1)],
        "scroll": [(2, 19)],
        "door": [(16, 2)],
        "start": [(9, 19)],
        "exit": [(17, 0)],
    },
    102: {
        "wall": [(11, 0), (2, 1), (3, 1), (0, 3)],
        "floor": [(1, 0), (7, 1), (5, 6)],
        "shadow": [(9, 0), (10, 0), (4, 2), (0, 5)],
        "food": [(10, 8), (4, 11)],
        "torch": [(0, 0), (9, 14)],
        "chest": [(3, 2), (10, 2)],
        "key": [(0, 1), (8, 14)],
        "scroll": [(12, 0)],
        "door": [(7, 5), (13, 11)],
        "start": [(6, 0)],
        "exit": [(0, 14)],
    },
    103: {
        "wall": [(7, 0), (1, 1), (5, 2)],
        "floor": [(1, 0), (3, 3), (4, 10)],
        "shadow": [(4, 5), (8, 6), (4, 9)],
        "food": [(10, 4), (2, 10)],
        "torch": [(2, 4), (10, 10)],
        "chest": [(12, 0), (8, 14)],
        "key": [(7, 10)],
        "scroll": [(11, 12)],
        "door": [(13, 12)],
        "start": [(0, 0)],
        "exit": [(14, 14)],
    },
    104: {
        "wall": [(1, 0), (4, 1), (7, 3)],
        "floor": [(1, 1), (8, 3), (12, 0)],
        "shadow": [(1, 9), (3, 10), (6, 11)],
        "food": [(8, 7), (12, 11)],
        "torch": [(3, 1), (9, 7)],
        "chest": [(0, 14), (1, 14)],
        "key": [(14, 0), (0, 8)],
        "scroll": [(10, 7)],
        "door": [(3, 13), (4, 13)],
        "start": [(0, 1)],
        "exit": [(14, 12)],
    },
    105: {
        "wall": [(0, 0), (4, 0), (3, 2)],
        "floor": [(1, 1), (2, 3), (5, 6)],
        "shadow": [(8, 0), (9, 1), (12, 2), (8, 3)],
        "food": [(3, 10), (13, 11)],
        "torch": [(2, 7), (10, 8)],
        "chest": [(2, 0), (14, 7)],
        "start": [(7, 14)],
        "exit": [(7, 0)],
    },
    106: {
        "wall": [(2, 0), (0, 3), (7, 2)],
        "floor": [(1, 0), (3, 3), (9, 9)],
        "shadow": [(12, 1), (9, 4), (6, 8)],
        "food": [(0, 2), (14, 12)],
        "torch": [(0, 0), (13, 9)],
        "chest": [(0, 1), (6, 4)],
        "scroll": [(5, 4)],
        "start": [(0, 13)],
        "exit": [(14, 1)],
    },
    107: {
        "wall": [(0, 0), (2, 0), (10, 0)],
        "floor": [(1, 0), (3, 3), (8, 8)],
        "shadow": [(11, 2), (10, 3), (4, 11), (14, 10)],
        "food": [(4, 0), (13, 4)],
        "torch": [(3, 0), (14, 4)],
        "chest": [(8, 0), (0, 14)],
        "scroll": [(5, 0)],
        "start": [(0, 1)],
        "exit": [(14, 13)],
    },
    108: {
        "wall": [(0, 0), (5, 0), (9, 1)],
        "floor": [(1, 1), (5, 1), (10, 4)],
        "shadow": [(14, 7), (9, 8), (2, 10), (1, 13)],
        "food": [(2, 6), (4, 9)],
        "torch": [(0, 8), (10, 7)],
        "chest": [(3, 0), (0, 14)],
        "key": [(7, 13)],
        "door": [(8, 3), (3, 5)],
        "start": [(0, 7)],
        "exit": [(14, 1)],
    },
    109: {
        "wall": [(0, 0), (3, 1), (7, 5)],
        "floor": [(7, 1), (10, 2), (8, 8)],
        "shadow": [(0, 2), (2, 4), (2, 15), (1, 17)],
        "food": [(6, 17), (15, 18)],
        "torch": [(15, 17), (6, 18)],
        "chest": [(0, 3), (8, 14)],
        "key": [(8, 17)],
        "scroll": [(7, 14)],
        "door": [(14, 13), (13, 14)],
        "start": [(8, 18)],
        "exit": [(6, 1)],
    },
    110: {
        "wall": [(0, 0), (7, 1), (9, 3)],
        "floor": [(1, 3), (5, 5), (9, 11)],
        "shadow": [(6, 6), (5, 7), (4, 18), (14, 17)],
        "spikes": [(6, 4), (12, 7), (4, 13)],
        "hole": [(15, 15)],
        "food": [(3, 10), (10, 15)],
        "torch": [(6, 1), (0, 15)],
        "chest": [(5, 1), (7, 8)],
        "start": [(1, 10)],
        "exit": [(15, 19)],
    },
    111: {
        "wall": [(0, 0), (3, 1), (7, 3)],
        "floor": [(12, 0), (2, 1), (1, 6)],
        "shadow": [(7, 0), (8, 1), (5, 10), (7, 13)],
        "food": [(15, 0), (13, 16)],
        "torch": [(16, 0), (2, 10)],
        "chest": [(8, 0), (1, 18)],
        "start": [(1, 1)],
        "exit": [(16, 18)],
    },
    112: {
        "wall": [(0, 0), (2, 4), (10, 2)],
        "floor": [(2, 1), (9, 1), (11, 5)],
        "shadow": [(7, 7), (8, 8), (5, 12), (9, 10)],
        "spikes": [(7, 1), (6, 2), (5, 3)],
        "hole": [(13, 4), (1, 14)],
        "food": [(5, 8), (8, 17)],
        "torch": [(13, 10), (1, 11)],
        "chest": [(1, 3), (16, 7)],
        "key": [(7, 15)],
        "scroll": [(15, 1), (4, 19)],
        "door": [(10, 1), (7, 4)],
        "start": [(16, 18)],
        "exit": [(1, 1)],
    },
    113: {
        "wall": [(3, 0), (7, 1), (0, 3)],
        "floor": [(1, 0), (4, 2), (10, 2)],
        "spikes": [(11, 11), (8, 14), (6, 15)],
        "hole": [(7, 0), (9, 4), (3, 16)],
        "food": [(16, 14), (12, 17)],
        "torch": [(15, 9), (5, 17)],
        "chest": [(16, 3), (1, 8)],
        "scroll": [(11, 4), (2, 13)],
        "start": [(16, 18)],
        "exit": [(1, 1)],
    },
    115: {
        "wall": [(1, 0), (3, 4), (8, 1), (2, 1)],
        "floor": [(3, 1), (4, 2), (8, 9)],
        "shadow": [(7, 2), (6, 3), (5, 5), (12, 14), (0, 11)],
        "hole": [(14, 14)],
        "food": [(10, 7), (1, 9)],
        "torch": [(5, 11), (16, 11)],
        "chest": [(19, 1), (0, 12)],
        "key": [(1, 1), (10, 14)],
        "scroll": [(0, 0), (19, 23)],
        "door": [(17, 1), (1, 5)],
        "start": [(0, 23)],
        "exit": [(19, 0)],
    },
    116: {
        "wall": [(0, 0), (6, 3), (6, 4), (8, 3)],
        "floor": [(3, 0), (9, 3), (9, 10)],
        "shadow": [(0, 7), (3, 10), (15, 10), (0, 16), (8, 22)],
        "spikes": [(14, 17), (14, 18), (6, 19), (6, 20)],
        "hole": [(4, 23), (14, 23)],
        "food": [(2, 1), (17, 1)],
        "torch": [(1, 5), (4, 5)],
        "chest": [(19, 12), (0, 14)],
        "start": [(9, 0), (10, 0)],
        "exit": [(9, 21)],
    },
    117: {
        "wall": [(3, 0), (10, 1), (1, 7)],
        "floor": [(1, 0), (4, 5), (11, 9), (8, 11)],
        "shadow": [(14, 0), (15, 3), (17, 9), (4, 22), (3, 24)],
        "spikes": [(17, 8), (14, 13), (14, 14)],
        "hole": [(19, 5), (17, 6)],
        "food": [(2, 7), (14, 8)],
        "torch": [(13, 5), (5, 10)],
        "chest": [(15, 0), (21, 6)],
        "key": [(18, 11), (2, 17)],
        "scroll": [(16, 0), (0, 23)],
        "door": [(7, 13), (12, 20)],
        "start": [(0, 0)],
        "exit": [(20, 24)],
    },
    118: {
        "wall": [(0, 0), (7, 1), (3, 4)],
        "floor": [(19, 0), (14, 5), (9, 14)],
        "shadow": [(2, 1), (4, 2), (1, 3), (21, 22)],
        "spikes": [(13, 21), (12, 22)],
        "hole": [(0, 5), (8, 13), (2, 14)],
        "food": [(1, 17), (16, 18)],
        "torch": [(15, 11), (1, 14)],
        "chest": [(3, 0), (4, 0)],
        "key": [(20, 25)],
        "scroll": [(9, 8), (21, 20)],
        "door": [(18, 2)],
        "start": [(0, 25)],
        "exit": [(20, 1)],
    },
    119: {
        "wall": [(0, 0), (3, 0), (10, 3)],
        "floor": [(2, 0), (5, 3), (13, 12)],
        "shadow": [(4, 16), (5, 17), (12, 14), (13, 23)],
        "spikes": [(11, 7), (17, 13), (5, 23)],
        "hole": [(12, 13), (16, 23)],
        "food": [(19, 6), (4, 12)],
        "torch": [(7, 2), (17, 4)],
        "chest": [(0, 11), (3, 16)],
        "key": [(20, 10)],
        "scroll": [(1, 0)],
        "door": [(6, 5)],
        "start": [(20, 0)],
        "exit": [(0, 25)],
    },
    121: {
        "wall": [(0, 0), (4, 0), (10, 6), (5, 5)],
        "floor": [(2, 1), (3, 1), (20, 6), (12, 9)],
        "shadow": [(7, 3), (9, 4), (8, 6), (19, 14), (12, 28)],
        "food": [(6, 8), (24, 2)],
        "torch": [(19, 2), (0, 17)],
        "chest": [(27, 3), (22, 20), (10, 12)],
        "key": [(25, 23)],
        "scroll": [(13, 0), (14, 0), (15, 0)],
        "door": [(2, 4), (14, 6)],
        "start": [(23, 29)],
        "exit": [(1, 1)],
    },
    122: {
        "wall": [(0, 0), (6, 1), (10, 3), (5, 6)],
        "floor": [(2, 2), (10, 1), (11, 5), (14, 24)],
        "shadow": [(8, 13), (10, 14), (19, 12), (22, 22), (20, 21)],
        "food": [(9, 3), (15, 4)],
        "torch": [(15, 1), (3, 7)],
        "chest": [(6, 27), (6, 28)],
        "key": [(25, 1), (11, 21)],
        "door": [(23, 4), (8, 17)],
        "start": [(1, 1)],
        "exit": [(25, 28)],
    },
    123: {
        "wall": [(5, 0), (10, 2), (15, 3), (0, 9)],
        "floor": [(1, 1), (10, 10), (10, 17), (14, 2)],
        "shadow": [(3, 9), (4, 10), (12, 9), (14, 10), (26, 8), (1, 11)],
        "spikes": [(9, 5), (24, 5), (13, 18)],
        "hole": [(5, 3), (4, 4)],
        "food": [(7, 3), (2, 15)],
        "torch": [(19, 6), (10, 13)],
        "chest": [(19, 27), (19, 28)],
        "key": [(11, 24)],
        "scroll": [(0, 0), (0, 12)],
        "door": [(4, 26)],
        "start": [(18, 2)],
        "exit": [(4, 29)],
    },
    124: {
        "wall": [(0, 0), (4, 1), (11, 3), (0, 7)],
        "floor": [(3, 0), (2, 1), (13, 10), (15, 12)],
        "shadow": [(12, 7), (10, 8), (9, 10), (7, 14), (20, 17), (22, 19), (2, 22)],
        "spikes": [(2, 8), (5, 8), (22, 7)],
        "hole": [(16, 8), (22, 15), (15, 19)],
        "food": [(13, 4), (25, 8)],
        "torch": [(6, 3), (19, 9)],
        "chest": [(27, 4), (7, 16)],
        "scroll": [(7, 9), (20, 29)],
        "start": [(27, 29)],
        "exit": [(2, 0)],
    },
    114: {
        "wall": [(0, 3), (3, 0), (10, 2)],
        "floor": [(0, 1), (8, 4), (3, 12)],
        "shadow": [(6, 1), (5, 2), (10, 15)],
        "spikes": [(14, 14), (15, 14)],
        "hole": [(14, 13), (14, 15)],
        "food": [(1, 0), (14, 16)],
        "torch": [(0, 10), (10, 8)],
        "chest": [(0, 0), (16, 16)],
        "key": [(6, 0), (10, 18)],
        "door": [(13, 4), (16, 5)],
        "start": [(1, 18)],
        "exit": [(16, 1)],
    },
    120: {
        "wall": [(2, 0), (5, 0), (10, 5)],
        "floor": [(1, 0), (3, 2), (12, 13)],
        "shadow": [(8, 4), (14, 5), (13, 16)],
        "spikes": [(4, 7), (5, 10)],
        "hole": [(15, 20)],
        "food": [(10, 8), (18, 12)],
        "torch": [(14, 9), (9, 14)],
        "chest": [(4, 0), (7, 2)],
        "key": [(0, 0), (11, 0)],
        "door": [(20, 2), (20, 5)],
        "start": [(1, 23)],
        "exit": [(20, 0)],
    },
    201: {
        "wall": [(7, 0), (3, 3), (0, 12)],
        "floor": [(0, 0), (4, 2), (2, 8)],
        "shadow": [(8, 3), (9, 4), (8, 9), (12, 11)],
        "spikes": [(3, 0), (0, 3)],
        "hole": [(10, 3), (10, 4)],
        "food": [(10, 0), (6, 5)],
        "torch": [(6, 6), (9, 14)],
        "chest": [(11, 0), (14, 7)],
        "key": [(1, 0), (4, 6)],
        "scroll": [(14, 10)],
        "door": [(9, 2), (5, 4)],
        "start": [(5, 6)],
        "exit": [(14, 0)],
    },
    202: {
        "wall": [(3, 0), (10, 0), (0, 9)],
        "floor": [(0, 0), (5, 3), (5, 9)],
        "shadow": [(12, 0), (13, 3), (5, 12)],
        "food": [(4, 2), (0, 12)],
        "torch": [(9, 0), (2, 13)],
        "chest": [(13, 1), (6, 7)],
        "start": [(1, 0)],
        "exit": [(14, 10)],
    },
    203: {
        "wall": [(2, 0), (8, 0), (0, 3)],
        "floor": [(1, 0), (2, 3), (8, 5)],
        "spikes": [(2, 5), (6, 9)],
        "hole": [(5, 4), (5, 12)],
        "food": [(0, 9), (11, 10)],
        "torch": [(5, 8)],
        "chest": [(0, 0), (14, 14)],
        "key": [(9, 14)],
        "scroll": [(7, 1)],
        "door": [(13, 2)],
        "start": [(1, 14)],
        "exit": [(14, 0)],
    },
    204: {
        "wall": [(1, 0), (8, 0), (0, 6)],
        "floor": [(6, 0), (9, 3), (5, 10)],
        "shadow": [(12, 0), (4, 3), (1, 12)],
        "spikes": [(0, 3), (6, 4)],
        "food": [(14, 10), (14, 11)],
        "torch": [(6, 2), (7, 8)],
        "chest": [(13, 0), (6, 1)],
        "scroll": [(0, 14)],
        "start": [(14, 14)],
        "exit": [(0, 1)],
    },
    205: {
        "wall": [(0, 0), (4, 0), (0, 6)],
        "floor": [(3, 1), (8, 3), (12, 12)],
        "shadow": [(13, 0), (8, 7), (0, 13)],
        "spikes": [(11, 10), (13, 12)],
        "food": [(2, 0), (14, 4)],
        "torch": [(8, 0), (0, 5)],
        "chest": [(9, 0), (0, 3)],
        "start": [(1, 0)],
        "exit": [(12, 14)],
    },
    206: {
        "wall": [(2, 0), (10, 0), (0, 2)],
        "floor": [(1, 0), (9, 2), (3, 9)],
        "hole": [(7, 4), (8, 6)],
        "food": [(7, 0), (0, 7)],
        "torch": [(5, 4), (0, 5)],
        "chest": [(0, 0), (14, 0)],
        "start": [(0, 6)],
        "exit": [(14, 6)],
    },
    207: {
        "wall": [(5, 0), (1, 1), (0, 3)],
        "floor": [(1, 0), (4, 1), (5, 10)],
        "shadow": [(9, 1), (1, 6), (9, 14)],
        "spikes": [(8, 6), (7, 7)],
        "hole": [(8, 7)],
        "food": [(4, 7), (12, 12)],
        "torch": [(7, 0), (1, 12)],
        "chest": [(13, 0), (11, 4)],
        "key": [(10, 8)],
        "door": [(13, 14)],
        "start": [(0, 0)],
        "exit": [(13, 5)],
    },
    208: {
        "wall": [(4, 0), (0, 3), (7, 1)],
        "floor": [(5, 0), (5, 3), (3, 6)],
        "shadow": [(0, 0), (1, 1), (11, 2)],
        "food": [(6, 0), (4, 13)],
        "torch": [(7, 0), (9, 13)],
        "chest": [(1, 0), (2, 8)],
        "key": [(2, 0), (0, 4)],
        "door": [(3, 3), (6, 7)],
        "start": [(0, 13)],
        "exit": [(13, 0)],
    },
    209: {
        "wall": [(0, 0), (4, 1), (9, 7)],
        "floor": [(5, 1), (8, 2), (8, 5)],
        "shadow": [(2, 1), (11, 1), (9, 13)],
        "spikes": [(1, 9), (12, 12)],
        "hole": [(10, 1), (4, 2)],
        "food": [(7, 1), (6, 15)],
        "torch": [(6, 1), (8, 16)],
        "chest": [(0, 2), (5, 11)],
        "start": [(0, 19)],
        "exit": [(16, 1)],
    },
    210: {
        "wall": [(4, 0), (0, 4), (8, 12)],
        "floor": [(1, 1), (10, 3), (8, 15)],
        "shadow": [(8, 5), (9, 6), (0, 17), (10, 17)],
        "spikes": [(7, 5), (9, 11)],
        "hole": [(6, 1), (5, 6)],
        "food": [(8, 3), (1, 5)],
        "torch": [(3, 0), (6, 8)],
        "chest": [(16, 4), (0, 10)],
        "start": [(0, 0)],
        "exit": [(16, 18)],
    },
    211: {
        "wall": [(0, 0), (9, 1), (3, 4)],
        "floor": [(5, 1), (2, 3), (13, 11)],
        "shadow": [(10, 2), (5, 17), (7, 18)],
        "spikes": [(10, 8), (11, 13)],
        "hole": [(9, 2), (5, 16)],
        "food": [(4, 1), (7, 11)],
        "torch": [(8, 1), (5, 11)],
        "chest": [(16, 2), (9, 19)],
        "start": [(1, 10)],
        "exit": [(16, 10)],
    },
    212: {
        "wall": [(0, 0), (9, 4), (0, 12)],
        "floor": [(15, 0), (6, 4), (3, 6), (16, 13)],
        "shadow": [(2, 3), (3, 4), (2, 10), (11, 17)],
        "spikes": [(2, 5), (13, 10)],
        "hole": [(10, 3), (7, 8)],
        "food": [(6, 3), (14, 11)],
        "torch": [(8, 5), (6, 12)],
        "chest": [(7, 5), (4, 8)],
        "scroll": [(11, 19)],
        "start": [(16, 1)],
        "exit": [(1, 18)],
    },
    213: {
        "wall": [(0, 0), (9, 3), (0, 12)],
        "floor": [(11, 1), (7, 7), (5, 11)],
        "shadow": [(0, 5), (2, 8), (14, 17)],
        "spikes": [(11, 2), (11, 5)],
        "hole": [(14, 4), (14, 6)],
        "food": [(8, 13), (16, 13)],
        "torch": [(2, 12), (9, 13)],
        "chest": [(0, 6), (17, 19)],
        "key": [(13, 14)],
        "scroll": [(7, 18)],
        "door": [(7, 9)],
        "start": [(1, 18)],
        "exit": [(16, 1)],
    },
    214: {
        "wall": [(0, 0), (2, 1), (0, 6)],
        "floor": [(7, 1), (3, 4), (5, 10)],
        "shadow": [(0, 1), (0, 4), (14, 14)],
        "spikes": [(16, 4), (16, 8)],
        "hole": [(3, 5), (9, 7)],
        "food": [(7, 0), (5, 6)],
        "torch": [(2, 7), (5, 11)],
        "chest": [(0, 2), (6, 18)],
        "key": [(9, 0)],
        "scroll": [(8, 0)],
        "door": [(6, 12)],
        "start": [(16, 1)],
        "exit": [(1, 18)],
    },
    215: {
        "wall": [(12, 0), (0, 1), (4, 2)],
        "floor": [(3, 1), (5, 6), (12, 14)],
        "shadow": [(14, 0), (13, 1), (18, 10)],
        "spikes": [(10, 7), (11, 7)],
        "hole": [(6, 11)],
        "food": [(0, 0), (18, 7)],
        "torch": [(9, 3), (6, 8)],
        "chest": [(19, 11)],
        "key": [(7, 4)],
        "scroll": [(16, 0), (0, 7)],
        "door": [(14, 13)],
        "start": [(8, 0)],
        "exit": [(11, 23)],
    },
    216: {
        "wall": [(0, 0), (1, 1), (8, 3)],
        "floor": [(9, 0), (10, 1), (15, 5)],
        "shadow": [(1, 2), (7, 3), (9, 16), (15, 23)],
        "spikes": [(9, 8), (1, 9)],
        "hole": [(4, 4), (6, 4)],
        "food": [(7, 1), (10, 13)],
        "torch": [(8, 5), (6, 10)],
        "chest": [(2, 1), (19, 8)],
        "scroll": [(4, 1), (8, 16)],
        "start": [(6, 23)],
        "exit": [(19, 0)],
    },
    217: {
        "wall": [(4, 0), (7, 1), (0, 3)],
        "floor": [(1, 0), (4, 2), (11, 5)],
        "shadow": [(10, 0), (11, 2), (1, 20), (0, 22)],
        "food": [(3, 3)],
        "torch": [(6, 1)],
        "chest": [(19, 0), (8, 24)],
        "scroll": [(12, 0), (1, 23)],
        "door": [(17, 23)],
        "start": [(0, 0)],
        "exit": [(20, 24)],
    },
}

# What each journal line of the sheet counts (read from its icon): monster | boss | chest,
# or an item collected from the map: food | torch | scroll | key
JOURNAL = {
    101: ["monster", "chest", "boss"],
    102: ["monster","monster","chest"],
    103: ["monster","boss","chest"],
    104: ["monster","boss","chest"],
    105: ["monster","monster","chest"],
    106: ["monster","monster","monster","chest"],
    107: ["monster","monster","chest"],
    108: ["monster","boss","chest"],
    109: ["monster","boss","chest"],
    110: ["monster","monster","chest"],
    111: ["monster","monster","chest"],
    112: ["monster","monster","boss","chest"],
    113: ["monster","monster","chest"],
    115: ["monster","monster","monster","chest"],
    116: ["monster","monster","monster","chest"],
    117: ["monster","monster","boss","chest"],
    118: ["monster","monster","boss","chest"],
    119: ["monster","monster","boss","chest"],
    121: ["monster","monster","chest"],
    122: ["monster","monster","boss","chest"],
    123: ["monster","monster","boss","chest"],
    124: ["monster","monster","chest"],
    114: ["monster","monster","chest","food"],
    120: ["monster","monster","boss","chest","key"],
    201: ["monster","monster","monster","chest"],
    202: ["monster","monster","chest"],
    203: ["monster","boss","chest"],
    204: ["monster","monster","chest"],
    205: ["monster","monster","chest"],
    206: ["monster","monster","chest"],
    207: ["monster","monster","chest"],
    208: ["monster","monster","monster","chest"],
    209: ["monster","monster","chest"],
    210: ["monster","boss","chest"],
    211: ["monster","monster","boss","chest"],
    212: ["monster","monster","chest"],
    213: ["monster","monster","monster","chest"],
    214: ["monster","monster","monster","chest"],
    215: ["monster","monster","boss","chest"],
    216: ["monster","monster","boss","chest"],
    217: ["monster","monster","monster","chest"],
}

# When a quest's journal has one line per monster type: which line each monster counts on.
# Key: "col,row" of the monster's HP tile (for a boss: its top-right tile, where the HP number is).
MONSTER_LINES = {
    217: {"18,2": 0, "20,3": 0, "4,6": 0, "14,6": 0, "7,7": 0, "3,11": 1, "17,11": 1, "2,19": 1, "8,21": 1, "9,22": 1, "18,16": 2, "8,17": 2},
    216: {"1,11": 0, "4,13": 0, "14,17": 0, "3,18": 0, "16,19": 0, "1,21": 0, "11,1": 1, "12,4": 1, "16,6": 1, "5,7": 1, "9,11": 1, "15,13": 1},
    215: {"17,4": 0, "2,5": 0, "13,5": 0, "7,7": 0, "14,10": 1, "2,11": 0, "8,11": 0, "11,15": 0, "8,16": 0, "15,16": 0, "4,18": 0, "9,21": 0, "16,21": 0, "2,22": 0},
    214: {"3,8": 0, "4,9": 0, "12,9": 0, "15,10": 0, "11,13": 0, "10,4": 1, "1,11": 1, "6,14": 1, "10,15": 1, "8,2": 2, "2,15": 2, "12,15": 2, "5,16": 2},
    213: {"14,2": 0, "13,8": 0, "16,10": 0, "5,12": 0, "8,14": 0, "11,14": 0, "4,15": 0, "11,17": 0, "6,3": 1, "8,3": 1, "6,4": 1, "8,4": 1, "6,5": 1, "8,5": 1, "6,6": 1, "8,6": 1, "7,3": 2},
    212: {"7,4": 0, "15,5": 0, "16,9": 0, "1,8": 1, "8,10": 1, "6,15": 1, "2,16": 1},
    211: {"6,1": 0, "7,3": 0, "8,7": 0, "7,9": 0, "6,12": 0, "3,13": 0, "15,7": 1, "13,9": 1, "14,10": 1, "15,12": 1, "14,14": 1, "15,15": 1, "13,17": 1},
    209: {"1,1": 0, "1,3": 0, "9,3": 1, "6,6": 1, "11,6": 1, "14,9": 0, "4,10": 0, "6,10": 0, "14,11": 0, "8,12": 0, "10,12": 0, "2,15": 1, "4,15": 0, "4,17": 1, "16,17": 0, "16,19": 0},
    208: {"12,1": 2, "10,4": 2, "4,5": 1, "8,6": 1, "13,8": 1, "2,10": 0, "8,10": 0, "12,12": 0},
    207: {"7,2": 0, "2,3": 0, "14,3": 1, "6,7": 1, "0,9": 0, "8,11": 1, "4,13": 1},
    206: {"1,1": 0, "9,1": 0, "6,3": 0, "13,3": 1, "2,9": 0, "13,9": 1, "6,11": 0, "0,13": 0, "12,13": 1},
    205: {"7,2": 0, "13,2": 0, "12,4": 0, "1,5": 0, "8,8": 1, "1,12": 0, "5,12": 0},
    204: {"8,1": 1, "13,3": 0, "5,9": 0, "8,10": 0, "2,11": 0, "10,13": 0},
    203: {"5,2": 0, "12,3": 1, "6,5": 0, "8,6": 0, "3,7": 0, "1,9": 0, "10,11": 0},
    202: {"3,4": 0, "3,5": 0, "7,6": 0, "8,6": 0, "2,8": 0, "1,9": 0, "11,4": 1, "9,10": 1, "11,13": 1, "12,14": 1},
    201: {"5,1": -1, "12,3": -1, "8,4": -1, "1,5": -1, "1,9": -1, "5,10": -1, "1,14": 0, "2,14": 0, "5,14": 1, "8,14": 1, "14,14": 2},
    120: {"2,1": 2, "10,1": 2, "15,6": 1, "8,9": 1, "17,10": 1, "14,11": 1, "2,12": 2, "14,14": 1, "10,16": 1, "20,16": 2, "7,18": 0, "8,19": 0, "11,19": 0, "3,20": 0, "15,22": 2, "4,23": 0},
    114: {"2,3": 1, "4,6": 0, "6,9": 0, "15,9": 0, "2,10": 0, "4,12": 0, "10,14": 0},
    124: {"20,1": 1, "22,1": 1, "21,2": 1, "0,5": 1, "1,5": 1, "2,5": 1, "9,5": 1, "10,5": 1, "10,6": 1, "15,6": 0, "14,7": 0, "15,7": 0, "11,10": 0, "10,11": 0, "3,12": 1, "9,12": 0, "24,12": 0, "25,12": 0, "25,13": 0, "1,13": 1, "2,13": 1, "15,15": 0, "14,16": 0, "16,16": 0, "1,17": 0, "2,17": 0, "3,17": 0, "7,23": 0, "8,24": 0, "8,25": 0, "15,22": 0, "15,23": 0, "15,24": 0, "22,23": 0, "21,24": 0, "22,24": 0, "25,25": 0, "24,26": 0, "25,26": 0},
    123: {"3,1": 0, "2,3": 0, "4,6": 0, "5,7": 0, "21,7": 0, "19,8": 0, "11,11": 0, "12,12": 0, "25,12": 0, "26,13": 0, "17,14": 0, "17,15": 0, "10,16": 0, "11,16": 0, "21,16": 0, "20,19": 0, "21,20": 0, "3,22": 0, "18,22": 0, "7,24": 0, "22,28": 0, "23,29": 0, "4,16": 1, "26,24": 2},
    122: {"4,2": 0, "12,2": 0, "3,4": 0, "14,4": 0, "1,11": 0, "3,12": 0, "16,12": 0, "14,14": 0, "17,15": 0, "1,18": 0, "18,18": 0, "17,19": 0, "26,21": 0, "2,22": 0, "5,23": 0, "24,24": 0, "15,25": 0, "24,2": 1, "23,7": 1, "6,15": 1, "24,17": 1, "9,25": 1, "10,19": 2},
    121: {"14,2": 1, "21,3": 0, "13,4": 0, "15,4": 0, "14,5": 0, "8,7": 0, "2,9": 0, "11,9": 0, "4,15": 0, "26,15": 0, "22,17": 0, "11,18": 0, "8,19": 0, "17,20": 0, "2,22": 0, "6,26": 0, "25,26": 0, "9,28": 0, "17,28": 0},
    119: {"18,5": 0, "16,8": 0, "12,9": 0, "15,10": 0, "18,10": 0, "7,3": 1, "2,10": 1, "2,18": 1, "19,18": 1, "20,22": 1, "7,23": 1, "8,17": 2, "11,20": 2},
    118: {"2,16": 0, "7,19": 0, "11,19": 0, "10,20": 0, "3,22": 0, "15,23": 0, "15,4": 1, "2,7": 1, "18,8": 1, "5,10": 1, "18,12": 1, "19,13": 1, "12,14": 1, "16,16": 1, "12,6": 2},
    117: {"5,2": 0, "2,4": 0, "5,6": 0, "13,7": 0, "7,8": 0, "11,13": 0, "9,14": 0, "5,18": 1, "15,19": 1, "19,19": 1, "3,20": 1, "10,21": 2},
    116: {"3,2": 0, "16,2": 0, "4,3": 0, "15,3": 0, "9,5": 0, "10,5": 0, "8,8": 0, "11,8": 0, "4,8": 1, "1,11": 1, "4,13": 1, "8,16": 1, "9,18": 1, "2,20": 1, "18,10": 2, "11,12": 2, "15,12": 2, "12,15": 2, "16,20": 2},
    115: {"16,13": 0, "5,19": 0, "1,20": 0, "17,19": 0, "6,20": 0, "11,20": 0, "0,7": 1, "18,7": 1, "10,9": 1, "9,10": 1, "6,13": 1, "15,1": 2, "11,2": 2, "2,3": 2, "12,3": 2},
    113: {"9,8": 0, "6,12": 0, "11,13": 0, "5,2": 1},
    112: {"14,2": 0, "13,6": 0, "6,9": 0, "8,13": 0, "14,13": 0, "12,16": 0, "2,17": 0, "8,1": 1, "6,3": 1, "8,5": 1, "3,12": 1, "4,1": 2},
    111: {"9,5": 0, "4,8": 0, "15,15": 0, "11,16": 0, "15,1": 1, "3,5": 1, "15,5": 1, "15,10": 1, "13,13": 1},
    110: {"4,3": 0, "5,6": 0, "11,9": 0, "13,11": 0, "7,12": 0, "6,15": 0, "12,3": 1, "15,14": 1, "1,16": 1},
    107: {"5,5": 0, "3,7": 0, "11,7": 0, "14,9": 0, "12,1": 1, "8,3": 1, "3,10": 1, "6,12": 1},
    106: {"8,10": 0, "3,12": 0, "10,3": 1, "4,5": 1, "10,6": 1, "14,7": 1, "11,8": 1, "10,12": 1, "3,2": 2, "13,5": 2},
    105: {"6,6": 0, "10,6": 0, "8,11": 0, "11,4": 1, "3,9": 1, "8,9": 1},
    102: {"2,0": 0, "10,1": 0, "10,14": 0, "5,3": 1, "1,5": 1, "8,6": 1, "6,10": 1, "10,12": 1, "3,14": 1},
}

# Bosses the automatic detection misses (a boss sprite tile that happens to look like a reference tile):
# "col,row" of the HP tile (top-right tile of the 2x2 boss)
BOSSES = {
    120: ["2,1", "10,1", "2,12"],
}

# terrain characters used in tiles-data.js
TERRAIN = {"floor": ".", "wall": "#", "shadow": "s", "door": "D", "start": "S", "exit": "E", "spikes": "^", "hole": "o"}
ITEMS = {"food", "torch", "scroll", "key", "chest"}


def load_quests():
    src = open(os.path.join(ROOT, "js", "quests-data.js")).read()
    return {q["n"]: q for q in (json.loads(l.strip().rstrip(",")) for l in src.splitlines() if l.strip().startswith("{"))}


def slicer(q):
    im = np.asarray(Image.open(os.path.join(ROOT, "quests", f"{q['n']}.webp")).convert("RGB"))
    H, W, _ = im.shape
    x0, y0, x1, y1 = q["grid"][0] * W, q["grid"][1] * H, q["grid"][2] * W, q["grid"][3] * H
    cw, ch = (x1 - x0) / q["cols"], (y1 - y0) / q["rows"]

    def tile(c, r):
        t = im[int(y0 + r * ch + 3):int(y0 + (r + 1) * ch - 3), int(x0 + c * cw + 3):int(x0 + (c + 1) * cw - 3)]
        return np.asarray(Image.fromarray(t).resize((24, 24), Image.BILINEAR)).astype(float)

    return im, (x0, y0, cw, ch), tile


def build(q, refs):
    im, geom, tile = slicer(q)
    cols, rows = q["cols"], q["rows"]
    templates = [(label, tile(c, r)) for label, cells in refs.items() for c, r in cells]

    x0, y0, cw, ch = geom
    def striped(c, r):
        # share of neutral light-grey pixels (the shadow stripes): ~0.35-0.5 on shadow, < 0.02 on a white tile
        # with a sprite on it (the sprites are coloured)
        t = im[int(y0 + r * ch + 6):int(y0 + (r + 1) * ch - 6), int(x0 + c * cw + 6):int(x0 + (c + 1) * cw - 6)].astype(int)
        g = t.mean(axis=2)
        neutral = (t.max(axis=2) - t.min(axis=2)) < 14
        return ((g > 190) & (g < 238) & neutral).mean() > 0.2

    def nearest(t):
        best = min(((np.abs(t - ref).mean(), label) for label, ref in templates))
        return best[1], best[0]

    labels = [[None] * cols for _ in range(rows)]
    dist = [[0.0] * cols for _ in range(rows)]
    for r in range(rows):
        for c in range(cols):
            labels[r][c], dist[r][c] = nearest(tile(c, r))
            if labels[r][c] in ("food", "torch"):
                # food or torch: whichever reference sprite of this quest is closer
                t = tile(c, r)
                labels[r][c] = min(("food", "torch"), key=lambda l: min(np.abs(t - ref).mean() for lab, ref in templates if lab == l))

    # Monsters: the HP number sits in the monster's tile (a boss: its top-right tile of 2x2).
    monsters = []
    for m in q["hp"]:
        c, r = m["col"], m["row"]
        # a boss sprite fills the tiles to its left and below, which then match no reference tile
        boss = c > 0 and r + 1 < rows and dist[r][c - 1] > 25 and dist[r + 1][c - 1] > 25 and dist[r + 1][c] > 25
        boss = boss or f"{c},{r}" in BOSSES.get(q["n"], [])
        cells = [[c - 1, r], [c, r], [c - 1, r + 1], [c, r + 1]] if boss else [[c, r]]
        entry = {"hp": m["hp"], "boss": bool(boss), "cells": cells}
        line = MONSTER_LINES.get(q["n"], {}).get(f"{c},{r}")
        if line is not None:
            entry["line"] = line
        monsters.append(entry)
    monster_cells = {(c, r) for m in monsters for c, r in m["cells"]}

    terrain, items = [], {}
    for r in range(rows):
        row = ""
        for c in range(cols):
            lab = labels[r][c]
            if (c, r) in monster_cells or lab in ITEMS:
                if lab in ITEMS and (c, r) not in monster_cells:
                    items[f"{c},{r}"] = lab
                # what is under a monster or item: shadow only if the tile itself is striped.
                lab = "shadow" if striped(c, r) else "floor"
            row += TERRAIN[lab]
        terrain.append(row)
    return {"terrain": terrain, "items": items, "monsters": monsters, "journal": JOURNAL[q["n"]]}, im, geom


def check_image(q, data, im, geom, path):
    """Draw the result over the map so it can be checked by eye."""
    x0, y0, cw, ch = geom
    img = Image.fromarray(im).convert("RGBA")
    over = Image.new("RGBA", img.size)
    d = ImageDraw.Draw(over)
    colors = {"#": (0, 0, 0, 90), "s": (80, 80, 255, 70), "D": (255, 140, 0, 120), "S": (0, 200, 0, 120), "E": (0, 200, 0, 120)}
    for r, row in enumerate(data["terrain"]):
        for c, ch_ in enumerate(row):
            if ch_ in colors:
                d.rectangle([x0 + c * cw, y0 + r * ch, x0 + (c + 1) * cw, y0 + (r + 1) * ch], fill=colors[ch_])
    for key, lab in data["items"].items():
        c, r = map(int, key.split(","))
        d.text((x0 + c * cw + 3, y0 + r * ch + 2), lab, fill=(200, 0, 0, 255))
    for m in data["monsters"]:
        xs = [c for c, r in m["cells"]]
        ys = [r for c, r in m["cells"]]
        d.rectangle([x0 + min(xs) * cw + 2, y0 + min(ys) * ch + 2, x0 + (max(xs) + 1) * cw - 2, y0 + (max(ys) + 1) * ch - 2],
                    outline=(255, 0, 0, 255), width=3)
        d.text((x0 + min(xs) * cw + 3, y0 + max(ys) * ch + ch - 14), f"M{m['hp']}{' boss' if m['boss'] else ''}", fill=(255, 0, 0, 255))
    Image.alpha_composite(img, over).convert("RGB").save(path)


def main():
    quests = load_quests()
    out = {}
    for n in QUESTS:
        data, im, geom = build(quests[n], REFERENCES[n])
        out[n] = data
        print(f"#{n}")
        for row in data["terrain"]:
            print("  " + row)
        print("  items:", data["items"])
        print("  monsters:", [(m["hp"], m["boss"], m["cells"][0]) for m in data["monsters"]])
        path = os.path.join(ROOT, "scripts", f"tiles-check-{n}.png")
        check_image(quests[n], data, im, geom, path)
        print("  check image:", path)
    with open(os.path.join(ROOT, "js", "tiles-data.js"), "w") as f:
        f.write("// Generated by scripts/build-tiles.py, do not edit by hand.\n")
        f.write("// terrain: . floor  # wall  s shadow  D door  S start  E exit  ^ spikes  o hole\n")
        f.write("window.TILES = " + json.dumps(out, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    main()
