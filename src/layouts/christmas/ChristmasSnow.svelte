<script lang="ts">
  import { onMount } from 'svelte';
  import { theme } from '@/stores/theme';
  import { onBlizzard, onChristmasBurst, type ChristmasBurstDetail } from './christmas-burst';
  import {
    createSnowPile,
    depositSnow,
    drawSnowPile,
    relaxSnowPile,
    scoopSnowPile,
    shakeSnowPile,
    snowHeightAt,
    type SnowPile,
    type SnowPuffSpawn,
    type SnowSurfaceKind
  } from './snow-piles';

  type FlakeKind = 'bokeh' | 'puff' | 'crystal' | 'frost-star' | 'diamond';

  interface Snowflake {
    x: number;
    y: number;
    radius: number;
    depth: number;
    kind: FlakeKind;
    speedY: number;
    driftX: number;
    swayPhase: number;
    swayAmp: number;
    swaySpeed: number;
    opacity: number;
    angle: number;
    spin: number;
    twinklePhase: number;
    vx: number;
  }

  interface SnowPuff {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    life: number;
    maxLife: number;
    settleable: boolean;
    glint?: boolean;
  }

  interface BurstParticle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    life: number;
    maxLife: number;
    color: string;
    star: boolean;
    angle: number;
    spin: number;
  }

  interface VisibleSnowSurface {
    element: Element;
    rect: DOMRect;
    pile: SnowPile;
    cap: number;
    hoverShake: boolean;
  }

  const DARK_BURST_COLORS = ['#ffffff', '#ffe394', '#ff94a4', '#8ef0c2', '#a8deff'];
  const LIGHT_BURST_COLORS = ['#c92a3e', '#d68910', '#188656', '#3282d6', '#ffffff'];
  const INTERACTIVE_SELECTOR =
    'a, button, input, select, textarea, summary, label, [role="button"], [role="link"], [role="tab"], [contenteditable]';

  // Top-level surfaces across the site where snow naturally lands and piles up.
  const SNOW_SURFACE_SELECTOR = [
    '.quick-link',
    '.filter-shell > header',
    '.card',
    '.inheritance-card',
    '.circle-card',
    '.settings-card',
    '.workbench-panel',
    '.policy-content',
    '.reader-main',
    '.statistics-strip',
    '.site-footer'
  ].join(', ');

  const EXCLUDED_ANCESTOR_SELECTOR = 'dialog, [popover], .modal, .menu-panel, .popover';
  const HOVER_SHAKE_SELECTOR =
    '.quick-link, .card--interactive, .note-link > .card, .circle-card, .filter-shell > header';
  const MAX_VISIBLE_SURFACES = 28;

  let canvas: HTMLCanvasElement;
  let isLight = $derived($theme === 'light');

  function pickFlakeKind(depth: number): FlakeKind {
    const roll = Math.random();
    if (depth === 0) return roll < 0.8 ? 'bokeh' : 'diamond';
    if (depth === 1) return roll < 0.7 ? 'puff' : roll < 0.9 ? 'diamond' : 'crystal';
    return roll < 0.56 ? 'puff' : roll < 0.78 ? 'crystal' : roll < 0.9 ? 'frost-star' : 'diamond';
  }

  function makeFlake(width: number, height: number, randomY: boolean): Snowflake {
    const depthRoll = Math.random();
    const depth = depthRoll < 0.34 ? 0 : depthRoll < 0.76 ? 1 : 2;
    const kind = pickFlakeKind(depth);

    const radius =
      kind === 'bokeh'
        ? 2.6 + Math.random() * 2.8
        : kind === 'puff'
          ? 1.9 + Math.random() * 2.1 + depth * 0.45
          : kind === 'diamond'
            ? 2.1 + Math.random() * 1.9
            : kind === 'frost-star'
              ? 3.8 + Math.random() * 2.4
              : 3.6 + Math.random() * 2.8;

    const baseSpeed = depth === 0 ? 12 : depth === 1 ? 23 : 35;
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -radius * 3 - Math.random() * 24,
      radius,
      depth,
      kind,
      speedY: baseSpeed + Math.random() * 15 + radius * 0.9,
      driftX: (Math.random() - 0.44) * (9 + depth * 5),
      swayPhase: Math.random() * Math.PI * 2,
      swayAmp: 7 + Math.random() * 15 + depth * 4,
      swaySpeed: 0.5 + Math.random() * 0.85,
      opacity:
        depth === 0
          ? 0.16 + Math.random() * 0.16
          : depth === 1
            ? 0.38 + Math.random() * 0.28
            : 0.52 + Math.random() * 0.26,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * (kind === 'crystal' || kind === 'frost-star' ? 1.05 : 0.45),
      twinklePhase: Math.random() * Math.PI * 2,
      vx: 0
    };
  }

  function classifySurface(element: Element): SnowSurfaceKind {
    if (element.classList.contains('quick-link')) return 'hero-card';
    if (
      element.classList.contains('statistics-strip') ||
      element.classList.contains('site-footer')
    ) {
      return 'strip';
    }

    if (
      element.classList.contains('inheritance-card') ||
      (element.classList.contains('circle-card') && element.classList.contains('row'))
    ) {
      return 'compact-card';
    }

    return 'panel';
  }

  function capForSurface(kind: SnowSurfaceKind, viewportWidth: number): number {
    const mobile = viewportWidth < 768;
    if (kind === 'hero-card') return mobile ? 8.5 : 13.5;
    if (kind === 'strip') return mobile ? 5.5 : 8.5;
    if (kind === 'compact-card') return mobile ? 4.5 : 6.5;
    return mobile ? 5.5 : 9;
  }

  /** Delicate six-armed crystal snowflake with subtle forked barbs. */
  function drawBranchedCrystal(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    const barbPos = radius * 0.56;
    const barbLen = radius * 0.3;

    for (let arm = 0; arm < 6; arm++) {
      const theta = (arm * Math.PI) / 3;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      ctx.moveTo(0, 0);
      ctx.lineTo(cos * radius, sin * radius);

      const bx = cos * barbPos;
      const by = sin * barbPos;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(theta + 0.68) * barbLen, by + Math.sin(theta + 0.68) * barbLen);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(theta - 0.68) * barbLen, by + Math.sin(theta - 0.68) * barbLen);
    }

    ctx.stroke();
    ctx.restore();
  }

  /** Delicate 8-point frost star with slender alternating rays and luminous core. */
  function drawFrostStar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    for (let arm = 0; arm < 8; arm++) {
      const theta = (arm * Math.PI) / 4;
      const len = arm % 2 === 0 ? radius : radius * 0.52;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(theta) * len, Math.sin(theta) * len);
    }

    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.8, radius * 0.18), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSparkle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(size * 0.18, -size * 0.18, size, 0);
    ctx.quadraticCurveTo(size * 0.18, size * 0.18, 0, size);
    ctx.quadraticCurveTo(-size * 0.18, size * 0.18, -size, 0);
    ctx.quadraticCurveTo(-size * 0.18, -size * 0.18, 0, -size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  onMount(() => {
    const context = canvas.getContext('2d');
    if (!context) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let width = 0;
    let height = 0;
    let flakes: Snowflake[] = [];
    const bursts: BurstParticle[] = [];
    const puffs: SnowPuff[] = [];
    const piles = new WeakMap<Element, SnowPile>();
    let cachedElements: Element[] = [];
    let surfacesDirty = true;
    let nextPileSeed = 1;

    let pointerX = -9999;
    let pointerY = -9999;
    let pointerVx = 0;
    let lastPointerX = -9999;
    let elapsed = 0;
    let blizzardRemaining = 0;
    let frameId: number | undefined;
    let lastTime = 0;

    function targetFlakeCount(): number {
      const base = width < 768 ? 28 : Math.min(62, Math.max(38, Math.round(width / 28)));
      return blizzardRemaining > 0 ? Math.round(base * 1.75) : base;
    }

    function addPuffs(list: SnowPuffSpawn[], settleable = true): void {
      for (const item of list) {
        puffs.push({
          ...item,
          life: 0,
          maxLife: item.glint ? 0.72 : 0.8 + Math.random() * 0.5,
          settleable: settleable && !item.glint
        });
      }

      if (puffs.length > 160) puffs.splice(0, puffs.length - 160);
    }

    function refreshSurfaceElements(): void {
      surfacesDirty = false;
      const raw = document.querySelectorAll(SNOW_SURFACE_SELECTOR);
      const filtered: Element[] = [];

      for (const element of raw) {
        if (element.closest(EXCLUDED_ANCESTOR_SELECTOR)) continue;
        // Skip nested cards inside another snow-catching card/panel so drifts never double-stack.
        if (element.parentElement?.closest(SNOW_SURFACE_SELECTOR)) continue;
        filtered.push(element);
      }

      cachedElements = filtered;
    }

    function getOrCreatePile(element: Element, kind: SnowSurfaceKind, cap: number): SnowPile {
      let pile = piles.get(element);
      if (!pile) {
        pile = createSnowPile(nextPileSeed++, { maxHeight: cap, kind });
        piles.set(element, pile);
      }

      return pile;
    }

    function resize(): void {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const desired = targetFlakeCount();
      if (flakes.length < desired) {
        while (flakes.length < desired) flakes.push(makeFlake(width, height, true));
      } else if (flakes.length > desired) {
        flakes = flakes.slice(0, desired);
      }

      if (reducedMotion) renderFrame(0);
    }

    function spawnBurst(detail: ChristmasBurstDetail): void {
      if (reducedMotion) return;
      const palette = isLight ? LIGHT_BURST_COLORS : DARK_BURST_COLORS;
      const count = Math.min(40, Math.max(8, detail.count ?? 18));
      for (let index = 0; index < count; index++) {
        const angle = (Math.PI * 2 * index) / count + (Math.random() - 0.5) * 0.42;
        const speed = 50 + Math.random() * 135;
        bursts.push({
          x: detail.x,
          y: detail.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 44,
          size: 3.2 + Math.random() * 4.2,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.5,
          color: palette[index % palette.length]!,
          star: index % 4 !== 0,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 4.2
        });
      }

      if (bursts.length > 160) bursts.splice(0, bursts.length - 160);
    }

    function contentClipBounds(): { left: number; top: number } {
      const header = document.querySelector('[data-shell-utility]');
      const rail = document.querySelector('[data-shell-rail]');
      const top = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
      const railRect = rail ? rail.getBoundingClientRect() : undefined;
      const left = railRect && railRect.width > 0 ? Math.max(0, railRect.right) : 0;
      return { left, top };
    }

    function collectVisibleSurfaces(clip: { left: number; top: number }): VisibleSnowSurface[] {
      if (surfacesDirty) refreshSurfaceElements();
      if (!cachedElements.length) return [];

      let statsBottom: number | null = null;
      const items: VisibleSnowSurface[] = [];

      for (const element of cachedElements) {
        if (!element.isConnected) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 110 || rect.height < 34) continue;
        if (rect.top < clip.top - 14 || rect.top > height + 18) continue;
        if (rect.right <= clip.left + 20 || rect.left >= width - 10) continue;

        if (element.classList.contains('statistics-strip')) {
          statsBottom = rect.bottom;
        }

        // Skip footer snowbank when a stats strip sits directly above it so bands do not stack.
        if (
          element.classList.contains('site-footer') &&
          statsBottom !== null &&
          Math.abs(rect.top - statsBottom) < 10
        ) {
          continue;
        }

        const kind = classifySurface(element);
        const cap = capForSurface(kind, width);
        const pile = getOrCreatePile(element, kind, cap);
        pile.lastLeft = rect.left;
        pile.lastTop = rect.top;
        pile.lastWidth = rect.width;

        items.push({
          element,
          rect,
          pile,
          cap,
          hoverShake: element.matches(HOVER_SHAKE_SELECTOR)
        });

        if (items.length >= MAX_VISIBLE_SURFACES) break;
      }

      return items;
    }

    function renderFrame(dt: number): void {
      const ctx = context!;
      ctx.clearRect(0, 0, width, height);

      elapsed += dt;
      if (blizzardRemaining > 0) {
        blizzardRemaining = Math.max(0, blizzardRemaining - dt);
        const desired = targetFlakeCount();
        while (flakes.length < desired) flakes.push(makeFlake(width, height, false));
        if (blizzardRemaining === 0 && flakes.length > desired) flakes = flakes.slice(0, desired);
      }

      const light = isLight;
      const clip = contentClipBounds();
      const surfaces = collectVisibleSurfaces(clip);
      const windWave =
        Math.sin(elapsed * 0.32) * 12 +
        Math.cos(elapsed * 0.16) * 7 +
        (blizzardRemaining > 0 ? 44 : 0);

      // Update pile smoothing, hover flurries on interactive cards, and cursor brushing on all piles.
      if (dt > 0) {
        for (const { element, rect, pile, hoverShake } of surfaces) {
          relaxSnowPile(pile, dt);

          if (hoverShake) {
            const isHovered = element.matches(':hover');
            if (isHovered && !pile.hovered && pile.shakeCooldown <= 0) {
              addPuffs(shakeSnowPile(pile, rect, 0.38), true);
              pile.shakeCooldown = 1.4;
            }

            pile.hovered = isHovered;
          }

          if (pointerX > -1000 && Math.abs(pointerVx) > 2) {
            const scooped = scoopSnowPile(pile, rect, pointerX, pointerY, pointerVx);
            if (scooped.length) addPuffs(scooped, true);
          }
        }
      }

      // Draw soft cel-shaded snowdrifts resting on visible cards, filters, panels, and strips.
      if (surfaces.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(
          clip.left,
          clip.top,
          Math.max(0, width - clip.left),
          Math.max(0, height - clip.top)
        );
        ctx.clip();
        for (const { rect, pile } of surfaces) {
          drawSnowPile(ctx, pile, rect, light);
        }

        ctx.restore();
      }

      // Update and render dreamy multi-depth snowfall.
      const crystalStroke = light ? 'rgb(112 168 228 / 0.72)' : 'rgb(228 244 255 / 0.85)';

      for (const flake of flakes) {
        if (dt > 0) {
          flake.swayPhase += flake.swaySpeed * dt;
          flake.angle += flake.spin * dt;
          flake.twinklePhase += dt * 2.8;

          const dx = flake.x - pointerX;
          const dy = flake.y - pointerY;
          const distSq = dx * dx + dy * dy;
          if (distSq < 13_500 && distSq > 1) {
            const push = (1 - distSq / 13_500) * (120 + flake.depth * 38) * dt;
            flake.vx += (dx / Math.sqrt(distSq)) * push + pointerVx * 0.04;
          }

          flake.vx *= Math.max(0, 1 - dt * 2.4);
          const windFactor = 0.42 + flake.depth * 0.34;
          const speedBoost = blizzardRemaining > 0 ? 1.55 : 1;
          flake.x +=
            (flake.driftX +
              windWave * windFactor +
              Math.sin(flake.swayPhase) * flake.swayAmp +
              flake.vx) *
            dt;
          flake.y += flake.speedY * speedBoost * dt;

          // Let mid/foreground flakes gently land and pile up on any visible snow surface.
          let landed = false;
          if (flake.depth >= 1 && surfaces.length && flake.y > clip.top) {
            for (const { rect, pile, cap } of surfaces) {
              const pad = pile.kind === 'strip' ? 0 : 8;
              if (flake.x < rect.left + pad || flake.x > rect.right - pad) continue;
              const surfaceY = rect.top - snowHeightAt(pile, flake.x, rect.left, rect.width);
              if (flake.y >= surfaceY - 1 && flake.y <= rect.top + 6) {
                const deposit = (0.28 + flake.radius * 0.14) * (blizzardRemaining > 0 ? 1.5 : 1);
                depositSnow(pile, flake.x, rect.left, rect.width, deposit, cap);
                addPuffs(
                  [
                    {
                      x: flake.x,
                      y: surfaceY,
                      vx: (Math.random() - 0.5) * 20,
                      vy: -12 - Math.random() * 14,
                      size: 1.4
                    }
                  ],
                  false
                );
                Object.assign(flake, makeFlake(width, height, false));
                landed = true;
                break;
              }
            }
          }

          if (!landed) {
            if (flake.y > height + flake.radius * 3) {
              Object.assign(flake, makeFlake(width, height, false));
            } else if (flake.x < -18) {
              flake.x = width + 16;
            } else if (flake.x > width + 18) {
              flake.x = -16;
            }
          }
        }

        if (flake.kind === 'diamond') {
          const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(flake.twinklePhase));
          ctx.globalAlpha = flake.opacity * twinkle;
          ctx.fillStyle = light ? '#88bef2' : '#eef7ff';
          drawSparkle(ctx, flake.x, flake.y, flake.radius, flake.angle);
        } else if (flake.kind === 'crystal') {
          ctx.globalAlpha = flake.opacity;
          ctx.strokeStyle = crystalStroke;
          ctx.lineWidth = light ? 1.05 : 0.88;
          ctx.lineCap = 'round';
          drawBranchedCrystal(ctx, flake.x, flake.y, flake.radius, flake.angle);
        } else if (flake.kind === 'frost-star') {
          ctx.globalAlpha = flake.opacity;
          ctx.strokeStyle = crystalStroke;
          ctx.fillStyle = light ? 'rgb(255 255 255 / 0.92)' : '#ffffff';
          ctx.lineWidth = light ? 1 : 0.85;
          ctx.lineCap = 'round';
          drawFrostStar(ctx, flake.x, flake.y, flake.radius, flake.angle);
        } else {
          ctx.globalAlpha = flake.opacity;
          const glow = ctx.createRadialGradient(
            flake.x,
            flake.y,
            0.1,
            flake.x,
            flake.y,
            flake.radius
          );
          if (flake.kind === 'bokeh') {
            glow.addColorStop(0, light ? 'rgb(255 255 255 / 0.85)' : 'rgb(230 245 255 / 0.78)');
            glow.addColorStop(0.55, light ? 'rgb(198 225 252 / 0.32)' : 'rgb(210 236 255 / 0.28)');
            glow.addColorStop(1, 'rgb(255 255 255 / 0)');
          } else {
            glow.addColorStop(0, '#ffffff');
            glow.addColorStop(0.58, light ? 'rgb(236 246 255 / 0.82)' : 'rgb(255 255 255 / 0.72)');
            glow.addColorStop(1, light ? 'rgb(142 188 236 / 0)' : 'rgb(255 255 255 / 0)');
          }

          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw feathery snow puffs and glints shaken off cards (which can settle onto lower surfaces).
      for (let index = puffs.length - 1; index >= 0; index--) {
        const puff = puffs[index]!;
        puff.life += dt;
        if (puff.life >= puff.maxLife) {
          puffs.splice(index, 1);
          continue;
        }

        puff.vy += 195 * dt;
        puff.vx *= Math.max(0, 1 - dt * 1.35);
        puff.x += puff.vx * dt;
        puff.y += puff.vy * dt;

        if (puff.settleable && puff.vy > 28 && surfaces.length) {
          let settled = false;
          for (const { rect, pile, cap } of surfaces) {
            const pad = pile.kind === 'strip' ? 0 : 8;
            if (puff.x < rect.left + pad || puff.x > rect.right - pad) continue;
            const surfaceY = rect.top - snowHeightAt(pile, puff.x, rect.left, rect.width);
            if (puff.y >= surfaceY - 1 && puff.y <= rect.top + 6) {
              depositSnow(pile, puff.x, rect.left, rect.width, puff.size * 0.42, cap);
              puffs.splice(index, 1);
              settled = true;
              break;
            }
          }

          if (settled) continue;
        }

        const progress = puff.life / puff.maxLife;
        ctx.globalAlpha = (1 - progress) * 0.88;
        if (puff.glint) {
          ctx.fillStyle = light ? '#7cb6f2' : '#ffe9a8';
          drawSparkle(ctx, puff.x, puff.y, puff.size * 1.4, puff.life * 3.5);
        } else {
          const r = puff.size * (1 - progress * 0.32);
          const puffGrad = ctx.createRadialGradient(puff.x, puff.y, 0.1, puff.x, puff.y, r);
          puffGrad.addColorStop(0, '#ffffff');
          puffGrad.addColorStop(0.7, light ? 'rgb(228 242 255 / 0.8)' : 'rgb(240 248 255 / 0.72)');
          puffGrad.addColorStop(1, 'rgb(255 255 255 / 0)');
          ctx.fillStyle = puffGrad;
          ctx.beginPath();
          ctx.arc(puff.x, puff.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw celebratory 4-point star bursts.
      for (let index = bursts.length - 1; index >= 0; index--) {
        const particle = bursts[index]!;
        particle.life += dt;
        if (particle.life >= particle.maxLife) {
          bursts.splice(index, 1);
          continue;
        }

        particle.vy += 205 * dt;
        particle.vx *= Math.max(0, 1 - dt * 1.45);
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.angle += particle.spin * dt;

        const progress = particle.life / particle.maxLife;
        ctx.globalAlpha = (1 - progress) * (1 - progress * 0.35);
        ctx.fillStyle = particle.color;
        if (particle.star) {
          drawSparkle(ctx, particle.x, particle.y, particle.size, particle.angle);
        } else {
          ctx.beginPath();
          ctx.arc(particle.x, particle.y, particle.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalAlpha = 1;
      pointerVx *= 0.82;
    }

    function tick(now: number): void {
      if (reducedMotion || document.hidden) {
        frameId = undefined;
        return;
      }

      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
      lastTime = now;
      renderFrame(dt);
      frameId = requestAnimationFrame(tick);
    }

    function startLoop(): void {
      if (reducedMotion || document.hidden || frameId !== undefined) return;
      lastTime = 0;
      frameId = requestAnimationFrame(tick);
    }

    function stopLoop(): void {
      if (frameId !== undefined) {
        cancelAnimationFrame(frameId);
        frameId = undefined;
      }
    }

    function handlePointerMove(event: PointerEvent): void {
      if (event.pointerType !== 'mouse') return;
      if (lastPointerX > -1000) {
        pointerVx = Math.max(-180, Math.min(180, (event.clientX - lastPointerX) * 6));
      }

      pointerX = event.clientX;
      pointerY = event.clientY;
      lastPointerX = event.clientX;
    }

    function handlePointerLeave(): void {
      pointerX = -9999;
      pointerY = -9999;
      lastPointerX = -9999;
      pointerVx = 0;
    }

    function handleWindowClick(event: MouseEvent): void {
      if (reducedMotion || event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const interactiveCard = target.closest(HOVER_SHAKE_SELECTOR);
      if (interactiveCard) {
        const pile = piles.get(interactiveCard);
        if (pile) {
          addPuffs(shakeSnowPile(pile, interactiveCard.getBoundingClientRect(), 0.52), true);
        }

        return;
      }

      if (!target.closest(INTERACTIVE_SELECTOR)) {
        spawnBurst({ x: event.clientX, y: event.clientY, count: 10 });
      }
    }

    function handleVisibility(): void {
      if (document.hidden) stopLoop();
      else startLoop();
    }

    function handleMotionChange(event: MediaQueryListEvent): void {
      reducedMotion = event.matches;
      if (reducedMotion) {
        stopLoop();
        bursts.length = 0;
        puffs.length = 0;
        renderFrame(0);
      } else {
        startLoop();
      }
    }

    const observer = new MutationObserver(() => {
      surfacesDirty = true;
    });
    const appShell = document.querySelector('[data-app-shell]') ?? document.body;
    observer.observe(appShell, { childList: true, subtree: true });

    resize();
    startLoop();

    const stopTheme = theme.subscribe(() => {
      if (reducedMotion) renderFrame(0);
    });
    const stopBurst = onChristmasBurst(spawnBurst);
    const stopBlizzard = onBlizzard(() => {
      if (reducedMotion) return;
      blizzardRemaining = 5.5;
      const desired = targetFlakeCount();
      while (flakes.length < desired) flakes.push(makeFlake(width, height, false));
    });

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('click', handleWindowClick, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    motionQuery.addEventListener('change', handleMotionChange);

    return () => {
      stopLoop();
      observer.disconnect();
      stopTheme();
      stopBurst();
      stopBlizzard();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('click', handleWindowClick);
      document.removeEventListener('visibilitychange', handleVisibility);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  });
</script>

<canvas
  bind:this={canvas}
  class="christmas-snow"
  aria-hidden="true"
></canvas>

<style>
  .christmas-snow {
    position: fixed;
    inset: 0;
    z-index: var(--z-snow);
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
