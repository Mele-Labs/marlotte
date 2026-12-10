#!/usr/bin/env python3
"""Compares a native component capture with its rendered reference crop and prints a JSON report.

The reference sets its text in Inter (or, offline, a system fallback) where the native component sets the system face,
so glyph pixels can never match. The report keeps them apart:

* Text: every box where the reference sets text (from the manifest's `text_boxes`), grown by 2 pt, is masked. Pixels
  inside the mask are counted and reported, never scored. Each box's mean colour is still compared, so ink of the
  wrong colour or weight shows up in `text.ink_differs`.
* Layout and colour: every pixel outside the mask is compared; one differs when any RGB channel is more than
  16 levels apart. Both images are anchored top-left; where one is larger, the uncovered area counts as different.
  `score` is the share of those pixels that match, as a percentage.
* Regions: the layout and colour differences gathered into 8 pt cells (a cell counts when a quarter of it differs),
  merged into rectangles, in points from the crop's top-left.

Standard library only. Reads and writes 8-bit RGB or RGBA PNGs, not interlaced.

Usage: check.py REFERENCE.png NATIVE.png --boxes BOXES.json [--scale 2] [--native-scale 2] [--diff OUT.png]
"""

import argparse
import json
import struct
import sys
import zlib

THRESHOLD = 16
TEXT_GROW_PT = 2
CELL_PT = 8
CELL_SHARE = 0.25
INK_THRESHOLD = 24


def read_png(path):
    data = open(path, "rb").read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{path} is not a PNG")
    pos, idat, header = 8, [], None
    while pos < len(data):
        length, kind = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat.append(body)
        pos += 12 + length
    width, height, depth, colour, _, _, interlace = header
    if depth != 8 or colour not in (2, 6) or interlace:
        raise ValueError(f"{path}: only 8-bit RGB or RGBA, not interlaced")
    channels = 4 if colour == 6 else 3
    raw = zlib.decompress(b"".join(idat))
    stride = width * channels
    out = bytearray(height * stride)
    previous = bytearray(stride)
    for y in range(height):
        kind = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        if kind == 1:
            for i in range(channels, stride):
                line[i] = (line[i] + line[i - channels]) & 255
        elif kind == 2:
            for i in range(stride):
                line[i] = (line[i] + previous[i]) & 255
        elif kind == 3:
            for i in range(stride):
                left = line[i - channels] if i >= channels else 0
                line[i] = (line[i] + ((left + previous[i]) >> 1)) & 255
        elif kind == 4:
            for i in range(stride):
                a = line[i - channels] if i >= channels else 0
                b = previous[i]
                c = previous[i - channels] if i >= channels else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out[y * stride:(y + 1) * stride] = line
        previous = line
    pixels = [tuple(out[i:i + 3]) for i in range(0, len(out), channels)]
    return width, height, pixels


def write_png(path, width, height, pixels):
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for r, g, b in pixels[y * width:(y + 1) * width]:
            raw += bytes((r, g, b))
    chunk = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    with open(path, "wb") as out:
        out.write(b"\x89PNG\r\n\x1a\n")
        out.write(chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)))
        out.write(chunk(b"IDAT", zlib.compress(bytes(raw), 9)))
        out.write(chunk(b"IEND", b""))


def rescale(image, factor):
    """Nearest-neighbour resample by `factor`, so a 1x capture lines up with a 2x reference."""
    width, height, pixels = image
    if factor == 1:
        return image
    w, h = round(width * factor), round(height * factor)
    return w, h, [pixels[min(int(y / factor), height - 1) * width + min(int(x / factor), width - 1)]
                  for y in range(h) for x in range(w)]


def compare(reference, native, boxes, scale):
    (rw, rh, rp), (nw, nh, np) = reference, native
    width, height = max(rw, nw), max(rh, nh)
    grow = TEXT_GROW_PT * scale
    mask = bytearray(width * height)
    for x, y, w, h in boxes:
        x0, y0 = max(0, int((x * scale) - grow)), max(0, int((y * scale) - grow))
        x1, y1 = min(width, int((x + w) * scale + grow + 0.999)), min(height, int((y + h) * scale + grow + 0.999))
        for row in range(y0, y1):
            mask[row * width + x0:row * width + x1] = b"\x01" * (x1 - x0)

    cell = CELL_PT * scale
    columns, rows = -(-width // cell), -(-height // cell)
    cell_total, cell_diff = [0] * (columns * rows), [0] * (columns * rows)
    compared = different = text_pixels = text_different = 0
    diff = []
    for y in range(height):
        for x in range(width):
            a = rp[y * rw + x] if x < rw and y < rh else None
            b = np[y * nw + x] if x < nw and y < nh else None
            differs = a is None or b is None or max(abs(a[0] - b[0]), abs(a[1] - b[1]), abs(a[2] - b[2])) > THRESHOLD
            shade = (sum(a or b) // 3) // 3
            if mask[y * width + x]:
                text_pixels += 1
                text_different += differs
                diff.append((shade + 120, shade + 90, shade) if differs else (shade, shade, shade))
            else:
                compared += 1
                different += differs
                index = (y // cell) * columns + x // cell
                cell_total[index] += 1
                cell_diff[index] += differs
                diff.append((255, 64, 160) if differs else (shade, shade, shade))

    # Flagged cells, merged along each row and then down identical runs.
    runs = []
    for row in range(rows):
        col = 0
        while col < columns:
            flagged = lambda c: cell_total[row * columns + c] and cell_diff[row * columns + c] >= CELL_SHARE * cell_total[row * columns + c]
            if flagged(col):
                start = col
                while col < columns and flagged(col):
                    col += 1
                runs.append([start, row, col - start, 1])
            else:
                col += 1
    merged = []
    for run in runs:
        above = next((m for m in merged if m[0] == run[0] and m[2] == run[2] and m[1] + m[3] == run[1]), None)
        if above:
            above[3] += 1
        else:
            merged.append(run)
    regions = [[c * CELL_PT, r * CELL_PT, w * CELL_PT, h * CELL_PT] for c, r, w, h in merged]

    ink = []
    for x, y, w, h in boxes:
        x0, y0, x1, y1 = int(x * scale), int(y * scale), int((x + w) * scale), int((y + h) * scale)
        means = []
        for (iw, ih, ip) in (reference, native):
            box = [ip[row * iw + col] for row in range(y0, min(y1, ih)) for col in range(x0, min(x1, iw))]
            means.append([sum(channel) / len(box) for channel in zip(*box)] if box else None)
        if None in means or max(abs(p - q) for p, q in zip(*means)) > INK_THRESHOLD:
            ink.append([x, y, w, h])

    return {
        "score": round(100 * (1 - different / compared), 1) if compared else 0.0,
        "size": {"reference": [rw, rh], "native": [nw, nh], "unit": "pixels at the reference's scale"},
        "layout_colour": {"compared": compared, "different": different, "threshold": THRESHOLD},
        "text": {"boxes": len(boxes), "pixels": text_pixels, "different": text_different, "ink_differs": ink,
                 "scored": False},
        "regions": regions,
    }, (width, height, diff)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("reference")
    parser.add_argument("native")
    parser.add_argument("--boxes", required=True, help="JSON list of [x, y, w, h] text boxes in points")
    parser.add_argument("--scale", type=float, default=2, help="the reference's pixels per point")
    parser.add_argument("--native-scale", type=float, default=2, help="the native capture's pixels per point")
    parser.add_argument("--diff", help="write the difference image here")
    args = parser.parse_args()
    boxes = json.load(open(args.boxes))
    native = rescale(read_png(args.native), args.scale / args.native_scale)
    report, (width, height, diff) = compare(read_png(args.reference), native, boxes, int(args.scale))
    if args.diff:
        write_png(args.diff, width, height, diff)
        report["diff"] = args.diff
    json.dump(report, sys.stdout)
    print()


if __name__ == "__main__":
    main()
