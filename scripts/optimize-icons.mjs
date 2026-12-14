#!/usr/bin/env node
/**
 * Converts public/icons PNGs to WebP (quality 85) and removes the PNG
 * originals. Run this after scripts/fetch-icons.mjs refreshes the raw PNGs,
 * then update icon references in the generated datasets (.png -> .webp).
 *
 * Requires Pillow: python3 -c "from PIL import features; features.check('webp')"
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
execFileSync(
  "python3",
  [
    "-c",
    `
import os
from PIL import Image

total_before = total_after = count = 0
for game in ('botw', 'totk'):
    d = os.path.join(${JSON.stringify(root)}, 'public', 'icons', game)
    if not os.path.isdir(d):
        continue
    for f in sorted(os.listdir(d)):
        if not f.endswith('.png'):
            continue
        p = os.path.join(d, f)
        out = p[:-4] + '.webp'
        Image.open(p).convert('RGBA').save(out, 'WEBP', quality=85, method=6)
        total_before += os.path.getsize(p)
        total_after += os.path.getsize(out)
        os.remove(p)
        count += 1
print(f'{count} icons: {total_before/1e6:.1f}MB -> {total_after/1e6:.1f}MB')
`,
  ],
  { stdio: "inherit" },
);
