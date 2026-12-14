#!/usr/bin/env node
/** Round-trip checks for the share-link inventory codec (issue #7). */
import {
  encodeInventory,
  decodeInventory,
  parseShareHash,
  buildShareHash,
} from "../src/engine/share.ts";
import ingredientsT from "../src/data/totk/ingredients.json" with { type: "json" };
import ingredientsB from "../src/data/botw/ingredients.json" with { type: "json" };

let passed = 0;
const failures = [];
function check(name, condition, detail = "") {
  if (condition) passed++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
}
// Deep-equality for flat {id: qty} maps, insensitive to key order: decode
// emits ids in ingredient-index order, not insertion order.
const same = (a, b) => {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return (
    ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k])
  );
};

const orderT = ingredientsT.map((i) => i.id);
const orderB = ingredientsB.map((i) => i.id);

// Basic round-trip: sample TotK inventory must decode to the same object.
const sample = {
  "mighty-bananas": 4,
  "raw-meat": 2,
  apple: 12,
  "golden-apple": 1,
};
const enc = encodeInventory(sample, orderT);
check("encodes to non-empty base64url", /^[A-Za-z0-9_-]+$/.test(enc), enc);
const dec = decodeInventory(enc, orderT);
check(
  "sample inventory round-trips exactly",
  same(dec, sample),
  `${JSON.stringify(dec)} vs ${JSON.stringify(sample)}`,
);

// Determinism: object key order must not change the encoding.
const shuffled = Object.fromEntries(Object.entries(sample).reverse());
check(
  "encoding is deterministic regardless of key order",
  encodeInventory(shuffled, orderT) === enc,
);

// Empty inventory encodes to "" and decodes to {}.
check(
  "empty inventory encodes to empty string",
  encodeInventory({}, orderT) === "",
);
check("empty string decodes to {}", same(decodeInventory("", orderT), {}));

// Qty clamping: 0/negative dropped, >999 clamped, exactly 999 kept.
const edge = {
  "mighty-bananas": 999,
  apple: 1500,
  "raw-meat": 0,
  "golden-apple": -3,
};
const edgeDec = decodeInventory(encodeInventory(edge, orderT), orderT);
check(
  "qty 999 kept, >999 clamped, <=0 dropped",
  same(edgeDec, { "mighty-bananas": 999, apple: 999 }),
  JSON.stringify(edgeDec),
);

// Unknown ingredient ids are skipped on encode and don't corrupt the rest.
const withBogus = { ...sample, "not-an-ingredient": 7, "": 3 };
check(
  "unknown ids skipped on encode",
  same(decodeInventory(encodeInventory(withBogus, orderT), orderT), sample),
);

// Cross-game: a botw id encoded against the totk order is skipped, and the
// same id decodes correctly under the botw order.
const botwInv = { "hearty-durian": 5, apple: 1 };
const encB = encodeInventory(botwInv, orderB);
check(
  "botw inventory round-trips under botw order",
  same(decodeInventory(encB, orderB), botwInv),
);

// Malformed input never throws and yields {}.
for (const bad of ["!!!not-base64!!!", "%%%", "AA", "////", "a".repeat(5000)]) {
  let threw = false;
  let res;
  try {
    res = decodeInventory(bad, orderT);
  } catch {
    threw = true;
  }
  check(
    `malformed segment ${JSON.stringify(bad.slice(0, 12))} handled`,
    !threw && typeof res === "object",
  );
}

// Out-of-range index is skipped, not fatal: hand-craft bytes [999, 5] as
// varints (999 = 0xE7 0x07, 5 = 0x05) plus one valid pair [0, 3].
const crafted = btoa(String.fromCharCode(0xe7, 0x07, 0x05, 0x00, 0x03))
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "");
check(
  "out-of-range index skipped",
  same(decodeInventory(crafted, orderT), { [orderT[0]]: 3 }),
  JSON.stringify(decodeInventory(crafted, orderT)),
);

// Full hash round-trip: both games in one #inv= link.
const hash = buildShareHash({ totk: enc, botw: encB });
check("hash has inv= shape", /^#inv=(botw|totk):/.test(hash), hash);
const parsed = parseShareHash(hash);
check(
  "both segments parsed back",
  parsed.totk === enc && parsed.botw === encB,
  JSON.stringify(parsed),
);
check(
  "hash segment decodes to original totk inventory",
  same(decodeInventory(parsed.totk, orderT), sample),
);
check(
  "hash segment decodes to original botw inventory",
  same(decodeInventory(parsed.botw, orderB), botwInv),
);

// Empty inventories produce no hash at all; no-inv hashes parse to {}.
check(
  "all-empty segments yield no hash",
  buildShareHash({ totk: "", botw: "" }) === "",
);
check("no inv hash parses to {}", same(parseShareHash(""), {}));
check("other hash fragments parse to {}", same(parseShareHash("#foo=bar"), {}));
check(
  "single-game hash round-trips",
  parseShareHash(buildShareHash({ totk: enc })).totk === enc &&
    parseShareHash(buildShareHash({ totk: enc })).botw === undefined,
);

// Unknown game names and garbage segments are ignored.
check(
  "bogus game segments ignored",
  same(parseShareHash("#inv=xyz:AAAA,totk:BBBB"), { totk: "BBBB" }),
);

console.log(`share codec: ${passed} checks passed`);
if (failures.length) {
  console.error("FAILURES:");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
