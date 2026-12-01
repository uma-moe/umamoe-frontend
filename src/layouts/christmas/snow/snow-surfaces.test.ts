import { afterEach, describe, expect, it } from 'vitest';
import { findSnowSurfaces } from './snow-surfaces';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('findSnowSurfaces', () => {
  it('keeps top-level surfaces and drops nested or overlay ones', () => {
    document.body.innerHTML = `
      <section class="card" id="outer"><div class="card" id="nested"></div></section>
      <a class="quick-link" id="link"></a>
      <dialog open><div class="card" id="in-dialog"></div></dialog>
      <div class="menu-panel"><div class="circle-card" id="in-menu"></div></div>
    `;

    const ids = findSnowSurfaces(document).map((element) => element.id);

    expect(ids).toEqual(['outer', 'link']);
  });
});
