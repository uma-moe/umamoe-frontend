import { scenarioLogo } from './art-links';

// The game packs these Global banners into square textures. Use the original
// trimmed artwork proportions only while the matching compressed file is served.
const banners = new Map([
  [scenarioLogo(1), { width: 380, height: 452, ratio: 477 / 419 }],
  [scenarioLogo(2), { width: 497, height: 352, ratio: 479 / 246 }],
  [scenarioLogo(4), { width: 496, height: 364, ratio: 423 / 269 }],
  [scenarioLogo(5), { width: 508, height: 420, ratio: 501 / 323 }]
]);

export function fitScenarioLogo(event: Event) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;

  const banner = banners.get(image.currentSrc || image.src);
  if (!banner && !image.style.aspectRatio) return;

  if (!banner || image.naturalWidth !== banner.width || image.naturalHeight !== banner.height) {
    // A selector may reuse its image when the user changes scenario.
    image.style.removeProperty('aspect-ratio');
    image.style.removeProperty('width');
    image.style.removeProperty('height');
    image.style.removeProperty('object-fit');
    return;
  }

  image.style.aspectRatio = String(banner.ratio);
  image.style.width = 'calc(var(--logo-height, 24px) * ' + banner.ratio + ')';
  image.style.height = 'auto';
  image.style.objectFit = 'fill';
}
