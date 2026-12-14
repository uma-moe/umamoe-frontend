const MAX_STAT = 2500;

let cachedStatTable: Int32Array | null = null;

function buildStatTable(): Int32Array {
  const r1 = [
    5, 8, 10, 13, 16, 18, 21, 24, 26, 28, 29, 30, 31, 33, 34, 35, 39, 41, 42, 43, 52, 55, 66, 68, 68
  ];
  const r2 = [
    79, 80, 81, 83, 84, 85, 86, 88, 89, 90, 92, 93, 94, 96, 97, 98, 100, 101, 102, 103, 105, 106,
    107, 109, 110, 111, 113, 114, 115, 117, 118, 119, 121, 122, 123, 124, 126, 127, 128, 130, 131,
    132, 134, 135, 136, 138, 139, 140, 141, 143, 144, 145, 147, 148, 149, 151, 152, 153, 155, 156,
    157, 159, 160, 161, 162, 164, 165, 166, 168, 169, 170, 172, 173, 174, 176, 177, 178, 179, 181,
    182, 182
  ];
  const round10 = (raw: number) => Math.floor(raw / 10 + 0.5);
  const table = new Int32Array(MAX_STAT + 1);

  let raw = 0;
  let idx = 0;
  for (let c = 1; c <= 1200; c += 1) {
    if (c <= 49) idx = 0;
    else if (c <= 99) idx = 1;
    else if (c % 50 === 0) idx += 1;
    raw += r1[idx] ?? 68;
    table[c] = round10(raw);
  }

  raw = 38413;
  idx = 0;
  for (let c = 1201; c <= 2000; c += 1) {
    if (c <= 1209) idx = 0;
    else if (c <= 1219) idx = 1;
    else if (c % 10 === 0) idx += 1;
    raw += r2[idx] ?? 182;
    table[c] = round10(raw);
  }

  raw = 142796;
  idx = 0;
  let rate = 183;
  for (let c = 2001; c <= MAX_STAT; c += 1) {
    if (idx >= 25) {
      rate += 1;
      idx = 0;
    }
    raw += rate;
    idx += 1;
    table[c] = round10(raw);
  }

  return table;
}

export function statRatingScore(stat: number): number {
  cachedStatTable ??= buildStatTable();
  const clamped = Math.max(0, Math.min(MAX_STAT, Math.trunc(stat)));
  return cachedStatTable[clamped] ?? 0;
}

export function computeBaseStatRating(
  stats: readonly [number, number, number, number, number]
): number {
  return (
    statRatingScore(stats[0]) +
    statRatingScore(stats[1]) +
    statRatingScore(stats[2]) +
    statRatingScore(stats[3]) +
    statRatingScore(stats[4])
  );
}
