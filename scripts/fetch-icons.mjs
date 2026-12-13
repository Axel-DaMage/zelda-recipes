#!/usr/bin/env node
/**
 * fetch-icons.mjs — vendor BOTW/TOTK ingredient & dish icons into public/icons/.
 *
 * Primary source: github.com/marcrobledo/savegame-editors (MIT).
 *   - TOTK: per-item PNGs in zelda-totk/assets/item_icons/{materials,food}/<ItemId>.png
 *     with ID→name comments in zelda-totk.class.item.js (Item.AVAILABILITY).
 *   - BOTW: 64px spritesheets in zelda-botw/assets/Item_*.png with grid indexes in
 *     zelda-botw.icons.js (BOTW_Icons) and ID→name map in zelda-botw.data.js.
 *     Sheets are sliced locally with a small built-in PNG codec (no deps).
 *
 * Fallback for any icon missing from the repo: zeldawiki.wiki Special:FilePath
 * (polite delay + User-Agent). Note: zeldawiki is behind Cloudflare and may 403;
 * missing icons are reported at the end either way.
 *
 * Usage:
 *   node scripts/fetch-icons.mjs            # fetch + rebuild all icons
 *   SGE_DIR=/path/to/savegame-editors node scripts/fetch-icons.mjs  # reuse a local clone
 *
 * Output:
 *   public/icons/botw/<slug>.png  (64x64, sliced from spritesheets)
 *   public/icons/totk/<slug>.png  (128x128, copied from item_icons)
 *   public/icons/manifest.json    (slug → {name, icon, itemId, category})
 */

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { deflateSync, inflateSync } from 'node:zlib';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'icons');
const REPO_URL = 'https://github.com/marcrobledo/savegame-editors';
const REPO_TARBALL =
  'https://codeload.github.com/marcrobledo/savegame-editors/tar.gz/refs/heads/master';
const USER_AGENT = 'zelda-recipes-icon-fetch/1.0 (+https://zeldawiki.wiki fallback)';

/* ---------------------------------------------------------------- helpers */

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The save-editor's compiled name lists contain a few typos / non-canonical
 * names. Slugs must match canonical in-game names (what ingredients.json will
 * use), so correct them here — keyed by itemId, not name.
 */
const NAME_OVERRIDES = {
  botw: {
    Item_FishGet_A: 'Hyrule Bass', // source: "Hylian Bass"
    Item_Mushroom_A: 'Stamella Shroom', // source: "Stamella Mushroom"
    Item_MushroomGet_A: 'Stamella Shroom',
    Item_Mushroom_E: 'Hylian Shroom', // source: "Hylian Mushroom"
    Item_MushroomGet_E: 'Hylian Shroom',
    Item_Enemy_21: 'Octorok Eyeball', // source: "Tentacle Eyeball"
  },
  totk: {
    Item_Chilled_04: 'Frozen Bird Drumstick', // source: "Frozen Bird Dumstick"
    Item_Roast_13: 'Charred Pepper', // source: "Charned Pepper"
    Item_Cook_A_13: 'Glazed Seafood', // source: "Glazed Seefood"
    Item_Cook_F_02: 'Creamy Seafood Soup', // source: "Creamy Seefood Soup"
    Item_Cook_G_05: 'Meat and Rice Bowl', // source: "Meat and Rice Ball"
    Item_Cook_G_06: 'Prime Meat and Rice Bowl', // source: "Prime Meat and Rice Ball"
    Item_Cook_G_09: 'Gourmet Meat and Rice Bowl', // source: "Gourmet Meat and Rice Ball"
    Item_Cook_L_04: 'Monster Rice Balls', // source: "Monster Rice Ball"
    Item_Cook_R_01: 'Cheesy Omelet', // source: "Cheesy Omelette"
    Item_Cook_S_10: 'Cheesy Tomato', // source: "Cheesy Tomat"
  },
};

/* ------------------------------------------------------- minimal PNG codec */
/* Decode: non-interlaced, 8-bit, color types 0/2/3/4/6 → RGBA buffer.
   Encode: RGBA8 with filter type 0 rows. Enough for the spritesheets here. */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8;
  let width = 0,
    height = 0,
    bitDepth = 0,
    colorType = 0,
    interlace = 0;
  let palette = null;
  let trns = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0)
    throw new Error(`unsupported PNG (bitDepth=${bitDepth}, interlace=${interlace})`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported color type ${colorType}`);

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(height * stride);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = px.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = row[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[x] = v & 0xff;
    }
    prev = out;
  }

  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels,
      d = i * 4;
    if (colorType === 0) {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = px[s];
      rgba[d + 3] = trns && px[s] === trns.readUInt16BE(0) ? 0 : 255;
    } else if (colorType === 2) {
      rgba[d] = px[s];
      rgba[d + 1] = px[s + 1];
      rgba[d + 2] = px[s + 2];
      rgba[d + 3] = 255;
    } else if (colorType === 3) {
      const idx = px[s];
      rgba[d] = palette[idx * 3];
      rgba[d + 1] = palette[idx * 3 + 1];
      rgba[d + 2] = palette[idx * 3 + 2];
      rgba[d + 3] = trns && idx < trns.length ? trns[idx] : 255;
    } else if (colorType === 4) {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = px[s];
      rgba[d + 3] = px[s + 1];
    } else {
      px.copy(rgba, d, s, s + 4);
    }
  }
  return { width, height, rgba };
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++)
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function cropRgba(img, x, y, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++)
    img.rgba.copy(out, row * w * 4, ((y + row) * img.width + x) * 4, ((y + row) * img.width + x + w) * 4);
  return out;
}

/* -------------------------------------------------------- source fetching */

async function ensureSourceRepo() {
  if (process.env.SGE_DIR && existsSync(process.env.SGE_DIR)) {
    console.log(`using local repo: ${process.env.SGE_DIR}`);
    return { dir: process.env.SGE_DIR, cleanup: null };
  }
  const tmp = mkdtempSync(join(tmpdir(), 'sge-icons-'));
  const tgz = join(tmp, 'repo.tar.gz');
  console.log(`downloading ${REPO_TARBALL}`);
  const res = await fetch(REPO_TARBALL, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`tarball fetch failed: HTTP ${res.status}`);
  writeFileSync(tgz, Buffer.from(await res.arrayBuffer()));
  execFileSync('tar', ['-xzf', tgz, '-C', tmp]);
  const dir = join(tmp, 'savegame-editors-master');
  if (!existsSync(dir)) throw new Error('extraction failed: ' + tmp);
  return { dir, cleanup: tmp };
}

/* ------------------------------------------- JS data extraction (no eval) */

/** Extract a balanced {...} block starting at `start` (index of '{'). */
function balancedBlock(src, start) {
  let depth = 0,
    i = start,
    inStr = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === inStr) inStr = null;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      inStr = ch;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      if (--depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced block');
}

/** BOTW: data.js has {id:'materials',items:{Item_Fruit_A:"Apple",...}} */
function parseBotwData(src) {
  const out = {};
  for (const cat of ['materials', 'food']) {
    const marker = `id:'${cat}',items:{`;
    const at = src.indexOf(marker);
    if (at < 0) throw new Error(`botw data: category ${cat} not found`);
    const block = balancedBlock(src, at + marker.length - 1);
    const re = /([A-Za-z0-9_]+)\s*:\s*"((?:[^"\\]|\\.)*)"/g;
    let m;
    while ((m = re.exec(block))) out[m[1]] = m[2];
  }
  return out; // itemId -> English name
}

/** BOTW: icons.js ICONS={Sheet:['cell','cell',...]} + geometry constants. */
function parseBotwIcons(src) {
  const start = src.indexOf('var ICONS={');
  const end = src.indexOf('var REPEAT_ARMOR_ICONS_1');
  if (start < 0 || end < 0) throw new Error('botw icons: ICONS block not found');
  const block = src.slice(start, end);
  const iconSize = Number(src.match(/ICON_SIZE=(\d+)/)[1]);
  const iconCols = Number(src.match(/ICON_COLS=(\d+)/)[1]);
  const sheets = {};
  const re = /(\w+)\s*:\s*\[([^\]]*)\]/g;
  let m;
  while ((m = re.exec(block))) {
    const cells = [];
    const sre = /'((?:[^'\\]|\\.)*)'/g;
    let sm;
    while ((sm = sre.exec(m[2]))) cells.push(sm[1]);
    sheets[m[1]] = cells;
  }
  return { iconSize, iconCols, sheets };
}

/** Port of BOTW_Icons._getItemIcon(): itemId → [sheetName, cellId]. */
function resolveBotwIcon(itemId) {
  let m;
  if ((m = itemId.match(/^Item_(Chilled|ChilledFish|Enemy|Material|Meat|Roast|RoastFish)_([0-9]{2})/)))
    return ['Item_' + m[1], m[2]];
  if (itemId === 'Item_Enemy_Put_57') return ['Item_Enemy', 'Put_57'];
  const t = itemId
    .replace('Animal_Insect_', 'Item_InsectGet_')
    .replace('Mushroom_', 'MushroomGet_')
    .replace('Plant_', 'PlantGet_');
  if ((m = t.match(/^Item_(FishGet|Fruit|InsectGet|MushroomGet|Ore|PlantGet)_([A-Z][A-B]?)/))) {
    let id = m[2];
    if ((id === 'K' || id === 'O' || id === 'Z') && itemId.startsWith('Animal_Insect_'))
      id = 'Normal' + id;
    return ['Item_' + m[1], id];
  }
  if ((m = itemId.match(/^Item_Cook_([A-P]_[0-9]{2})/))) return ['Item_Cook', m[1]];
  return ['Other', itemId];
}

/** TOTK: Item.AVAILABILITY lists — 'Id', //Name pairs per category. */
function parseTotkItems(src) {
  const out = {};
  for (const cat of ['materials', 'food']) {
    const marker = `'${cat}':[`;
    const at = src.indexOf(marker);
    if (at < 0) throw new Error(`totk: category ${cat} not found`);
    const close = src.indexOf('],', at);
    const block = src.slice(at, close);
    const re = /'([^']+)'\s*,?\s*\/\/\s*([^\n]+)/g;
    let m;
    while ((m = re.exec(block))) out[m[1]] = { name: m[2].trim(), category: cat };
  }
  return out; // itemId -> {name, category}
}

/* ------------------------------------------------------------ zeldawiki */

async function fetchWikiIcon(game, name, destFile) {
  const prefix = game === 'botw' ? 'BotW' : 'TotK';
  const file = `${prefix}_${name.replace(/ /g, '_')}_Icon.png`;
  const url = `https://zeldawiki.wiki/wiki/Special:FilePath/${file}`;
  await sleep(400); // polite delay
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      redirect: 'follow',
    });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) return false;
    writeFileSync(destFile, buf);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ main */

async function main() {
  const { dir: sge, cleanup } = await ensureSourceRepo();
  const missing = [];
  const manifest = { botw: {}, totk: {} };
  const stats = { botw: 0, totk: 0, wikiFallback: 0 };

  for (const game of ['botw', 'totk']) mkdirSync(join(OUT_DIR, game), { recursive: true });

  /* ---- BOTW: slice spritesheets ---- */
  const botwDir = join(sge, 'zelda-botw');
  const botwItems = parseBotwData(readFileSync(join(botwDir, 'zelda-botw.data.js'), 'utf8'));
  const { iconSize, iconCols, sheets } = parseBotwIcons(
    readFileSync(join(botwDir, 'zelda-botw.icons.js'), 'utf8'),
  );
  const decoded = {}; // sheetName -> decoded png (lazy)

  for (const [itemId, rawName] of Object.entries(botwItems)) {
    if (/\sx0$/i.test(rawName)) continue; // "Foo x0" quantity-0 placeholders
    const name = NAME_OVERRIDES.botw[itemId] ?? rawName;
    const slug = slugify(name);
    if (!slug || manifest.botw[slug]) continue;
    const [sheetName, cellId] = resolveBotwIcon(itemId);
    const cells = sheets[sheetName];
    const idx = cells ? cells.indexOf(cellId) : -1;
    const dest = join(OUT_DIR, 'botw', `${slug}.png`);
    if (idx === -1) {
      if (await fetchWikiIcon('botw', name, dest)) {
        stats.wikiFallback++;
      } else {
        missing.push(`botw ${itemId} "${name}" (sheet=${sheetName} cell=${cellId})`);
        continue;
      }
    } else {
      decoded[sheetName] ??= decodePng(
        readFileSync(join(botwDir, 'assets', `${sheetName}.png`)),
      );
      const img = decoded[sheetName];
      const x = (idx % iconCols) * iconSize;
      const y = Math.floor(idx / iconCols) * iconSize;
      writeFileSync(dest, encodePng(iconSize, iconSize, cropRgba(img, x, y, iconSize, iconSize)));
    }
    manifest.botw[slug] = {
      name,
      itemId,
      icon: `icons/botw/${slug}.png`,
    };
    stats.botw++;
  }

  /* ---- TOTK: copy per-item PNGs ---- */
  const totkDir = join(sge, 'zelda-totk');
  const totkItems = parseTotkItems(
    readFileSync(join(totkDir, 'zelda-totk.class.item.js'), 'utf8'),
  );
  // save-editor list entries that are not cooking materials/dishes
  const TOTK_SKIP_PREFIX = /^(Npc_|Obj_LinkHouse|DgnObj_|Assassin|OctObj_|Obj_Cushion)/;
  for (const [itemId, { name: rawName, category }] of Object.entries(totkItems)) {
    if (rawName.includes('(') || TOTK_SKIP_PREFIX.test(itemId)) continue;
    const name = NAME_OVERRIDES.totk[itemId] ?? rawName;
    const slug = slugify(name);
    if (!slug || manifest.totk[slug]) continue;
    const src = join(totkDir, 'assets', 'item_icons', category, `${itemId}.png`);
    const dest = join(OUT_DIR, 'totk', `${slug}.png`);
    if (existsSync(src)) {
      writeFileSync(dest, readFileSync(src));
    } else if (await fetchWikiIcon('totk', name, dest)) {
      stats.wikiFallback++;
    } else {
      missing.push(`totk ${itemId} "${name}"`);
      continue;
    }
    manifest.totk[slug] = {
      name,
      itemId,
      icon: `icons/totk/${slug}.png`,
    };
    stats.totk++;
  }

  /* ---- manifest ---- */
  const manifestJson = {
    generated: new Date().toISOString(),
    source: `${REPO_URL} (MIT) — BOTW spritesheets sliced at ${iconSize}px; TOTK item_icons copied`,
    games: manifest,
  };
  writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifestJson, null, 2) + '\n');

  console.log(`\nbotw: ${stats.botw} icons`);
  console.log(`totk: ${stats.totk} icons`);
  if (stats.wikiFallback) console.log(`zeldawiki fallback used for ${stats.wikiFallback} icon(s)`);
  if (missing.length) {
    console.log(`\nMISSING (${missing.length}):`);
    for (const m of missing) console.log('  - ' + m);
  }
  if (cleanup) rmSync(cleanup, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
