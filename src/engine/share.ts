import type { Game } from "../types";
import type { Inventory } from "./cook";

/**
 * Share/import inventories through the URL hash.
 *
 * Format: `#inv=<game>:<enc>,<game>:<enc>` where each `<enc>` is the base64url
 * encoding of a flat LEB128-varint byte stream of `[index, qty]` pairs.
 * `index` is the position of the ingredient id in that game's ordered
 * `ingredients.json` array (stable), `qty` is clamped to 1-999 and only
 * positive quantities are emitted. Entries are sorted by index so the output
 * is deterministic. A game with an empty inventory contributes no segment.
 */

const MAX_QTY = 999;
const GAMES: readonly Game[] = ["botw", "totk"];

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (s: string): Uint8Array => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

const pushVarint = (out: number[], n: number): void => {
  while (n > 0x7f) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
};

const readVarint = (
  bytes: Uint8Array,
  pos: number,
): [value: number, next: number] | null => {
  let value = 0;
  let shift = 0;
  while (pos < bytes.length) {
    const b = bytes[pos++];
    value += (b & 0x7f) * 2 ** shift;
    if (!(b & 0x80)) return [value, pos];
    shift += 7;
    if (shift > 28) return null; // absurdly long varint: bail out
  }
  return null;
};

/**
 * Encode one game's inventory against that game's ordered ingredient ids.
 * Ids missing from `order` (stale/foreign data) are skipped. Returns "" for
 * an empty inventory.
 */
export const encodeInventory = (inv: Inventory, order: string[]): string => {
  const index = new Map(order.map((id, i) => [id, i]));
  const entries: [number, number][] = [];
  for (const [id, qty] of Object.entries(inv)) {
    const i = index.get(id);
    const q = Math.floor(Number(qty));
    if (i === undefined || !Number.isFinite(q) || q <= 0) continue;
    entries.push([i, Math.min(q, MAX_QTY)]);
  }
  if (!entries.length) return "";
  entries.sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (const [i, q] of entries) {
    pushVarint(out, i);
    pushVarint(out, q);
  }
  return toBase64Url(Uint8Array.from(out));
};

/**
 * Decode one game's segment. Malformed input never throws: unknown indexes
 * are skipped, quantities are clamped to 1-999 and truncated trailing bytes
 * are ignored.
 */
export const decodeInventory = (
  encoded: string,
  order: string[],
): Inventory => {
  const inv: Inventory = {};
  try {
    const bytes = fromBase64Url(encoded);
    let pos = 0;
    while (pos < bytes.length) {
      const idx = readVarint(bytes, pos);
      if (!idx) break;
      const qty = readVarint(bytes, idx[1]);
      if (!qty) break;
      pos = qty[1];
      const id = order[idx[0]];
      const q = Math.min(Math.max(qty[0], 0), MAX_QTY);
      if (id && q > 0) inv[id] = q;
    }
  } catch {
    // invalid base64 or nonsense input — treat as empty inventory
  }
  return inv;
};

/** Extract `{ game: encodedSegment }` from a location.hash string. */
export const parseShareHash = (hash: string): Partial<Record<Game, string>> => {
  const out: Partial<Record<Game, string>> = {};
  const m = /(?:^|[#&])inv=([^&]+)/.exec(hash);
  if (!m) return out;
  for (const seg of m[1].split(",")) {
    const sep = seg.indexOf(":");
    if (sep <= 0) continue;
    const g = seg.slice(0, sep) as Game;
    const enc = seg.slice(sep + 1);
    if (enc && (GAMES as readonly string[]).includes(g)) out[g] = enc;
  }
  return out;
};

/** Build `#inv=...` from per-game encoded segments; "" when all are empty. */
export const buildShareHash = (
  segments: Partial<Record<Game, string>>,
): string => {
  const body = GAMES.filter((g) => segments[g])
    .map((g) => `${g}:${segments[g]}`)
    .join(",");
  return body ? `#inv=${body}` : "";
};
