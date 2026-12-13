import type { GrandLiveTokenEntry, GrandMastersColor } from './career-types';

const ATLAS_URLS = import.meta.glob<string>('./scenario-atlas/*.webp', {
  eager: true,
  query: '?url&no-inline',
  import: 'default'
});

const DEFAULT_FRAGMENT_BY_COLOR: Record<GrandMastersColor, number> = {
  red: 1,
  blue: 9,
  yellow: 17
};

const UAF_GENRE_ID_BY_COLOR: Record<GrandMastersColor, number> = {
  blue: 2100,
  red: 2200,
  yellow: 2300
};

function atlasUrl(filename: string): string | undefined {
  return ATLAS_URLS[`./scenario-atlas/${filename}`];
}

export function bundledGrandMastersFragmentUrl(
  spiritId: number | undefined,
  color: GrandMastersColor | 'empty' | 'tie' = 'empty'
): string | undefined {
  if (color === 'empty' && (!spiritId || spiritId <= 0)) {
    return atlasUrl('gm-frag_00.webp');
  }
  if (spiritId && spiritId > 0) {
    const padded = String(Math.trunc(spiritId)).padStart(2, '0');
    const exact = atlasUrl(`gm-frag_${padded}.webp`);
    if (exact) return exact;
  }
  if (color === 'red' || color === 'blue' || color === 'yellow') {
    const fallbackId = String(DEFAULT_FRAGMENT_BY_COLOR[color]).padStart(2, '0');
    return atlasUrl(`gm-frag_${fallbackId}.webp`);
  }
  return atlasUrl('gm-frag_00.webp');
}

export function bundledGrandLiveTokenUrl(tokenKey: GrandLiveTokenEntry['key']): string | undefined {
  return atlasUrl(`gl-${tokenKey}.webp`);
}

export type StoryProgressState = 'pending' | 'done' | 'group' | 'ended';

export function bundledUafAtlasUrl(
  color: GrandMastersColor | 'empty' | 'tie',
  commandId?: number
): string | undefined {
  if (commandId && commandId > 0) {
    const sport = atlasUrl(`uaf-sport-${Math.trunc(commandId)}.webp`);
    if (sport) return sport;
    const genre = atlasUrl(`uaf-genre-${Math.trunc(commandId)}.webp`);
    if (genre) return genre;
  }
  if (color === 'blue' || color === 'red' || color === 'yellow') {
    return atlasUrl(`uaf-genre-${UAF_GENRE_ID_BY_COLOR[color]}.webp`);
  }
  return undefined;
}

export function bundledStoryProgressUrl(state: StoryProgressState): string | undefined {
  if (state === 'done') {
    return atlasUrl('single-storyprogress-02.webp');
  }
  if (state === 'group') {
    return atlasUrl('single-storyprogress-01.webp');
  }
  return atlasUrl('single-storyprogress-00.webp');
}
