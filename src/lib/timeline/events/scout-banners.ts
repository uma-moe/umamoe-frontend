export interface ScoutBanner {
  name: string;
  kind: 'standard' | 'ticket' | 'paid' | 'boosted' | 'special' | 'unknown';
  pool?: 'character' | 'support';
  guaranteedRarity?: 2 | 3;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bannerKind(value: unknown): ScoutBanner['kind'] {
  switch (value) {
    case 'standard':
    case 'ticket':
    case 'paid':
    case 'boosted':
    case 'special':
      return value;
    default:
      return 'unknown';
  }
}

function bannerPool(value: unknown): ScoutBanner['pool'] {
  if (value === 1) return 'character';
  if (value === 2) return 'support';
  return undefined;
}

export function readScoutBanners(raw: unknown) {
  const banners = new Map<number, ScoutBanner>();
  if (!record(raw)) return banners;

  for (const [key, row] of Object.entries(raw)) {
    const id = Number(key);
    if (!Number.isSafeInteger(id) || id <= 0 || String(id) !== key || !record(row)) continue;
    if (typeof row.name !== 'string' || !row.name.trim()) continue;

    const rarity = row.guaranteed_rarity;
    banners.set(id, {
      name: row.name.trim(),
      kind: row.kind === 'standard' && rarity != null ? 'unknown' : bannerKind(row.kind),
      pool: bannerPool(row.card_type),
      guaranteedRarity: rarity === 2 || rarity === 3 ? rarity : undefined
    });
  }

  return banners;
}
