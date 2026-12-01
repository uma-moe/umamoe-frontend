import type { GachaPool } from '@/lib/gacha-simulator/gacha-draw';
import type { GachaBanner } from './gacha-simulator-repository';

/** The game's own pools, keyed by gacha id. */
export interface ExactGachaPools {
  live: ReadonlyMap<number, GachaPool>;
  preliminary: ReadonlyMap<number, GachaPool>;
}

/** The game's pool for a Global banner, once it has been read. A JP banner has none. */
export function exactGachaPool(
  banner: GachaBanner,
  pools: ExactGachaPools | undefined
): GachaPool | undefined {
  const gachaId = banner.event.gachaId;
  if (!pools || gachaId === undefined || banner.pool.source === 'estimated') return undefined;

  const exact =
    banner.pool.source === 'preliminary'
      ? (pools.preliminary.get(gachaId) ?? pools.live.get(gachaId))
      : pools.live.get(gachaId);

  return exact?.kind === banner.pool.kind ? exact : undefined;
}
