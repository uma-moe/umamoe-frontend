import { jpArtLink } from '@/lib/game-assets/art-trees';
import {
  DEFAULT_UMA_SCREENSHOT_OPTIONS,
  type ScreenshotSharedRaceItem,
  type ScreenshotSkillItem,
  type ScreenshotSparkItem,
  type ScreenshotSparkNode,
  type ScreenshotSupportCardItem,
  type UmaScreenshotModel,
  type UmaScreenshotOptions
} from './uma-screenshot-model';

const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
const SCALE = 2;
const PAD = 14;
const HEADER_H = 38;
const FOOTER_H = 24;
const LEFT_COL_W = 540;
const RIGHT_COL_W = 524;
const COL_GAP = 16;

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadCorsImageOnce(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function loadImage(url: string | undefined, fallback?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const key = fallback ? `${url}|${fallback}` : url;
  const cached = imageCache.get(key);
  if (cached) return cached;

  const task = (async () => {
    const candidates = [url];
    const jp = jpArtLink(url);
    if (jp) candidates.push(jp);
    if (fallback) {
      candidates.push(fallback);
      const jpFallback = jpArtLink(fallback);
      if (jpFallback) candidates.push(jpFallback);
    }
    for (const candidate of candidates) {
      const loaded = await loadCorsImageOnce(candidate);
      if (loaded) return loaded;
    }
    return null;
  })();

  imageCache.set(key, task);
  return task;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | [number, number, number, number]
): void {
  const [tl, tr, br, bl] = typeof r === 'number' ? [r, r, r, r] : r;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

function wrapTwoLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const words = text.split(/\s+/);
  if (words.length <= 1) {
    let trimmed = text;
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    return [`${trimmed}…`];
  }

  let line1 = '';
  let splitIdx = 0;
  for (let i = 0; i < words.length; i += 1) {
    const candidate = line1 ? `${line1} ${words[i]}` : words[i]!;
    if (ctx.measureText(candidate).width <= maxWidth || !line1) {
      line1 = candidate;
      splitIdx = i + 1;
    } else {
      break;
    }
  }
  let line2 = words.slice(splitIdx).join(' ');
  if (!line2) return [line1];
  if (ctx.measureText(line2).width > maxWidth) {
    while (line2.length > 1 && ctx.measureText(`${line2}…`).width > maxWidth) {
      line2 = line2.slice(0, -1);
    }
    line2 = `${line2}…`;
  }
  return [line1, line2];
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
): void {
  let out = text;
  if (ctx.measureText(out).width > maxWidth) {
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    out = `${out}…`;
  }
  ctx.fillText(out, x, y);
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  filled: boolean,
  halo = false
): void {
  const innerR = outerR * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (halo) {
    ctx.strokeStyle = 'rgba(40, 26, 12, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.fillStyle = filled ? '#FFBD12' : '#ECE9E2';
  ctx.fill();
  ctx.strokeStyle = filled ? '#B86E00' : '#B5AEA0';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawStarRow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  stars: number,
  maxStars: number,
  radius = 5.4,
  spacing = 12.5,
  halo = false
): void {
  const startX = cx - ((maxStars - 1) * spacing) / 2;
  for (let i = 0; i < maxStars; i += 1) {
    drawStar(ctx, startX + i * spacing, cy, radius, i < stars, halo);
  }
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  filled: boolean
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.78, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.78, cy);
  ctx.closePath();
  ctx.fillStyle = filled ? '#38B6FF' : 'rgba(255, 255, 255, 0.28)';
  ctx.fill();
  ctx.strokeStyle = filled ? '#D4F2FF' : 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  yBias = 0.2
): void {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = x + (w - drawW) / 2;
  const dy = y + (h - drawH) * yBias;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function drawContainImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  ctx.drawImage(img, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH);
}

function drawCircularPortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  radius: number,
  ringWidth = 3
): void {
  const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  grad.addColorStop(0, '#F6DA7B');
  grad.addColorStop(0.5, '#D49F39');
  grad.addColorStop(1, '#A6721B');
  ctx.beginPath();
  ctx.arc(cx, cy, radius + ringWidth, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = '#F2EFE7';
  ctx.fill();
  ctx.clip();
  if (img) {
    drawCoverImage(ctx, img, cx - radius, cy - radius, radius * 2, radius * 2, 0.12);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawGreenBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  fontSize: number
): void {
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#82D927');
  grad.addColorStop(0.55, '#66BE17');
  grad.addColorStop(1, '#55AC0F');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, Math.min(140, w * 0.35), h);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 5;
  for (let offset = -h; offset < 150; offset += 14) {
    ctx.beginPath();
    ctx.moveTo(x + offset, y + h);
    ctx.lineTo(x + offset + h * 0.7, y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(x, y, w, 1.5);

  ctx.font = `700 ${fontSize}px ${FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
  ctx.textAlign = 'left';
}

function drawSectionHeading(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  title: string,
  rightText?: string
): number {
  ctx.font = `700 13.5px ${FONT}`;
  ctx.fillStyle = '#5D4332';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(title, x + 2, y + 14);
  if (rightText) {
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillStyle = '#5D4332';
    ctx.textAlign = 'right';
    ctx.fillText(rightText, x + w - 2, y + 14);
    ctx.textAlign = 'left';
  }
  ctx.strokeStyle = '#DDD7CA';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 20);
  ctx.lineTo(x + w, y + 20);
  ctx.stroke();
  return y + 28;
}

function sparkNodePillRows(node: ScreenshotSparkNode): number {
  const topRow = node.blue || node.pink ? 1 : 0;
  const restCount = (node.green ? 1 : 0) + node.whites.length;
  const restRows = Math.ceil(restCount / 2);
  return Math.max(1, topRow + restRows);
}

function measureSparkNodeHeight(node: ScreenshotSparkNode, portraitSize: number): number {
  const rows = sparkNodePillRows(node);
  const pillsHeight = rows * 41;
  return Math.max(portraitSize + 8, pillsHeight);
}

function measureSparksSectionHeight(
  model: UmaScreenshotModel,
  options: UmaScreenshotOptions
): number {
  let h = 28;
  h += measureSparkNodeHeight(model.sparks.main, 56);
  if (model.sparks.parents.length > 0) {
    h += 24;
    for (const parent of model.sparks.parents) {
      h += measureSparkNodeHeight(parent, 46) + 10;
    }
  }
  if (options.showLooped && model.sparks.grandparents.length > 0) {
    h += 24;
    for (const gp of model.sparks.grandparents) {
      h += measureSparkNodeHeight(gp, 38) + 8;
    }
  }
  return h + 8;
}

function measureLeftColumnHeight(
  model: UmaScreenshotModel,
  options: UmaScreenshotOptions,
  includeSparks: boolean
): number {
  let h = 0;
  h += 136 + 10;
  h += 62 + 10;
  h += 88 + 12;

  if (options.showSupportCards && model.supportCards.length > 0) {
    h += 28 + 108 + 14;
  }
  if (options.showSkills && model.skills.length > 0) {
    const rows = Math.ceil(model.skills.length / 2);
    h += 28 + rows * 44 + 10;
  }
  if (includeSparks && options.showSparks) {
    h += measureSparksSectionHeight(model, options) + 10;
  }
  if (options.showBonusAffinity && model.affinity) {
    h += 28 + 46 + 14;
  }
  if (options.showSharedRaces && model.sharedRaces.length > 0) {
    const rows = Math.ceil(model.sharedRaces.length / 4);
    h += 28 + rows * 66 + 8;
  }
  return h;
}

function drawProfileHeader(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  model: UmaScreenshotModel,
  images: Map<string, HTMLImageElement | null>
): number {
  const h = 136;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.clip();

  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, '#EAE4D6');
  bg.addColorStop(0.52, '#F7F4EC');
  bg.addColorStop(1, '#E7E0CF');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.62, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w * 0.48, y + h);
  ctx.closePath();
  ctx.fill();

  const scenarioImg = model.scenarioLogoUrl ? (images.get(model.scenarioLogoUrl) ?? null) : null;
  if (scenarioImg) {
    ctx.save();
    ctx.globalAlpha = 0.11;
    drawContainImage(ctx, scenarioImg, x + w - 114, y + 18, 106, 94);
    ctx.restore();
  }

  ctx.restore();

  roundRectPath(ctx, x, y, w, h, 10);
  ctx.strokeStyle = '#DCD5C5';
  ctx.lineWidth = 1;
  ctx.stroke();

  const portraitImg = images.get(model.portraitUrl) ?? null;
  const cx = x + 66;
  const cy = y + 60;
  drawCircularPortrait(ctx, portraitImg, cx, cy, 46, 3.5);

  const scoreW = 78;
  const scoreH = 22;
  roundRectPath(ctx, cx - scoreW / 2, y + 104, scoreW, scoreH, 11);
  ctx.fillStyle = '#FCFBF7';
  ctx.fill();
  ctx.strokeStyle = '#CFC6B2';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = '#533B2A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(model.rankScore.toLocaleString('en-US'), cx, y + 115.5);
  ctx.textAlign = 'left';

  const rankImg = images.get(model.rankIconUrl) ?? null;
  if (rankImg) {
    drawContainImage(ctx, rankImg, x + 122, y + 20, 68, 68);
  } else {
    roundRectPath(ctx, x + 128, y + 28, 54, 52, 10);
    ctx.fillStyle = '#E67A35';
    ctx.fill();
    ctx.font = `800 22px ${FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.rankInfo.label, x + 155, y + 54);
    ctx.textAlign = 'left';
  }

  const infoX = x + 204;
  const infoW = w - 220;
  const infoCenterX = infoX + infoW / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (model.subtitle) {
    ctx.font = `600 13px ${FONT}`;
    ctx.fillStyle = '#735C4B';
    drawTruncatedText(ctx, model.subtitle, infoCenterX, y + 32, infoW);
  }

  ctx.font = `800 20px ${FONT}`;
  ctx.fillStyle = '#4B3424';
  drawTruncatedText(ctx, model.name, infoCenterX, y + (model.subtitle ? 56 : 48), infoW);

  const ribbonLabel = [
    model.scenarioLabel || 'Veteran',
    model.rarity > 0 ? '★'.repeat(Math.min(5, model.rarity)) : ''
  ]
    .filter(Boolean)
    .join('  ');

  const ribbonW = Math.min(infoW, 240);
  const ribbonH = 26;
  const ribbonX = infoCenterX - ribbonW / 2;
  const ribbonY = y + 68;
  const ribGrad = ctx.createLinearGradient(ribbonX, ribbonY, ribbonX, ribbonY + ribbonH);
  ribGrad.addColorStop(0, '#EA9F4A');
  ribGrad.addColorStop(1, '#CC7A28');
  roundRectPath(ctx, ribbonX, ribbonY, ribbonW, ribbonH, 5);
  ctx.fillStyle = ribGrad;
  ctx.fill();
  ctx.strokeStyle = '#B3671D';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = `700 12.5px ${FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  drawTruncatedText(ctx, ribbonLabel, infoCenterX, ribbonY + ribbonH / 2 + 0.5, ribbonW - 16);

  ctx.strokeStyle = 'rgba(130, 110, 90, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(infoX + 12, y + 104);
  ctx.lineTo(infoX + infoW - 12, y + 104);
  ctx.stroke();

  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = '#735C4B';
  ctx.textBaseline = 'alphabetic';
  drawTruncatedText(ctx, model.noteLine, infoCenterX, y + 122, infoW);
  ctx.textAlign = 'left';

  return y + h + 10;
}

function drawStatsStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  model: UmaScreenshotModel,
  images: Map<string, HTMLImageElement | null>
): number {
  const headH = 24;
  const valH = 38;
  const colW = w / 5;

  const grad = ctx.createLinearGradient(x, y, x, y + headH);
  grad.addColorStop(0, '#81D826');
  grad.addColorStop(1, '#5EB413');
  roundRectPath(ctx, x, y, w, headH, [7, 7, 0, 0]);
  ctx.fillStyle = grad;
  ctx.fill();

  roundRectPath(ctx, x, y + headH, w, valH, [0, 0, 7, 7]);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DAD4C6';
  ctx.lineWidth = 1;
  ctx.stroke();

  for (let i = 0; i < model.stats.length; i += 1) {
    const stat = model.stats[i]!;
    const cx = x + i * colW;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.beginPath();
      ctx.moveTo(cx, y + 3);
      ctx.lineTo(cx, y + headH - 3);
      ctx.stroke();

      ctx.strokeStyle = '#EAE5DA';
      ctx.beginPath();
      ctx.moveTo(cx, y + headH + 5);
      ctx.lineTo(cx, y + headH + valH - 5);
      ctx.stroke();
    }

    const sIcon = images.get(stat.statIconUrl) ?? null;
    ctx.font = `700 12px ${FONT}`;
    const textW = ctx.measureText(stat.label).width;
    const iconSize = sIcon ? 15 : 0;
    const gap = sIcon ? 4 : 0;
    const startX = cx + (colW - (iconSize + gap + textW)) / 2;
    if (sIcon) {
      drawContainImage(ctx, sIcon, startX, y + (headH - iconSize) / 2, iconSize, iconSize);
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(stat.label, startX + iconSize + gap, y + headH / 2 + 0.5);

    const gIcon = images.get(stat.rankIconUrl) ?? null;
    const valStr = String(stat.value);
    ctx.font = `800 19px ${FONT}`;
    const valW = ctx.measureText(valStr).width;
    const gSize = gIcon ? 25 : 0;
    const gGap = gIcon ? 5 : 0;
    const vStart = cx + (colW - (gSize + gGap + valW)) / 2;
    if (gIcon) {
      drawContainImage(ctx, gIcon, vStart, y + headH + (valH - gSize) / 2, gSize, gSize);
    }
    ctx.fillStyle = '#4B3424';
    ctx.fillText(valStr, vStart + gSize + gGap, y + headH + valH / 2 + 1);
  }

  return y + headH + valH + 10;
}

function drawAptitudesGrid(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  model: UmaScreenshotModel,
  images: Map<string, HTMLImageElement | null>
): number {
  const rows = [
    { label: 'Track', items: model.aptitudes.track },
    { label: 'Distance', items: model.aptitudes.distance },
    { label: 'Style', items: model.aptitudes.style }
  ];
  const labelW = 68;
  const rowH = 26;
  const gap = 6;
  const cellW = (w - labelW - gap * 4) / 4;

  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r]!;
    const ry = y + r * (rowH + 4);

    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = '#5D4332';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(row.label, x + labelW - 6, ry + rowH / 2);
    ctx.textAlign = 'left';

    for (let c = 0; c < row.items.length; c += 1) {
      const item = row.items[c]!;
      const cx = x + labelW + gap + c * (cellW + gap);
      roundRectPath(ctx, cx, ry, cellW, rowH, 6);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#DDD7CA';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = `700 12px ${FONT}`;
      ctx.fillStyle = '#4B3424';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.label, cx + 10, ry + rowH / 2 + 0.5);

      const gImg = images.get(item.gradeIconUrl) ?? null;
      if (gImg) {
        drawContainImage(ctx, gImg, cx + cellW - 25, ry + 3, 20, 20);
      } else {
        ctx.font = `800 13px ${FONT}`;
        ctx.fillStyle = '#D96D29';
        ctx.textAlign = 'right';
        ctx.fillText(item.grade, cx + cellW - 8, ry + rowH / 2 + 0.5);
        ctx.textAlign = 'left';
      }
    }
  }

  return y + 88 + 12;
}

function drawSupportCardsRow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  cards: ScreenshotSupportCardItem[],
  images: Map<string, HTMLImageElement | null>
): number {
  let cursor = drawSectionHeading(ctx, x, y, w, 'Support Cards');
  const gap = 8;
  const cardW = (w - gap * 5) / 6;
  const cardH = 108;

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i]!;
    const cx = x + i * (cardW + gap);
    const cy = cursor;

    ctx.save();
    roundRectPath(ctx, cx, cy, cardW, cardH, 7);
    ctx.clip();

    ctx.fillStyle = '#E5DFD2';
    ctx.fillRect(cx, cy, cardW, cardH);

    const art = images.get(`${card.artUrl}|${card.fallbackArtUrl}`) ?? null;
    if (art) {
      drawCoverImage(ctx, art, cx, cy, cardW, cardH, 0.16);
    }

    const dockH = 21;
    const dockGrad = ctx.createLinearGradient(cx, cy + cardH - dockH - 8, cx, cy + cardH);
    dockGrad.addColorStop(0, 'rgba(18, 20, 30, 0)');
    dockGrad.addColorStop(0.35, 'rgba(18, 20, 30, 0.72)');
    dockGrad.addColorStop(1, 'rgba(14, 16, 24, 0.92)');
    ctx.fillStyle = dockGrad;
    ctx.fillRect(cx, cy + cardH - dockH - 8, cardW, dockH + 8);

    const rarityImg = images.get(card.rarityIconUrl) ?? null;
    if (rarityImg) {
      drawContainImage(ctx, rarityImg, cx + 5, cy + 4, 26, 16);
    }

    const typeImg = images.get(card.typeIconUrl) ?? null;
    if (typeImg) {
      drawContainImage(ctx, typeImg, cx + cardW - 23, cy + 4, 18, 18);
    }

    const diamondY = cy + cardH - 10;
    for (let d = 0; d < 4; d += 1) {
      drawDiamond(ctx, cx + 8 + d * 8.2, diamondY, 3.8, d < card.limitBreak);
    }

    ctx.font = `700 10.5px ${FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Lvl ${card.level}`, cx + cardW - 4, diamondY + 0.5);
    ctx.textAlign = 'left';

    ctx.restore();

    const frameGrad = ctx.createLinearGradient(cx, cy, cx + cardW, cy + cardH);
    if (card.rarity === 'SSR') {
      frameGrad.addColorStop(0, '#FF80AB');
      frameGrad.addColorStop(0.35, '#80D8FF');
      frameGrad.addColorStop(0.7, '#B9F6CA');
      frameGrad.addColorStop(1, '#FFD180');
    } else if (card.rarity === 'SR') {
      frameGrad.addColorStop(0, '#FFE082');
      frameGrad.addColorStop(1, '#D49A28');
    } else {
      frameGrad.addColorStop(0, '#CFD8DC');
      frameGrad.addColorStop(1, '#90A4AE');
    }
    roundRectPath(ctx, cx, cy, cardW, cardH, 7);
    ctx.strokeStyle = frameGrad;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  cursor += cardH + 14;
  return cursor;
}

function drawSkillPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  skill: ScreenshotSkillItem,
  icon: HTMLImageElement | null
): void {
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  let border = '#B5BACF';
  if (skill.rarity === 'unique-main' || skill.rarity === 'unique-inherited') {
    const rain = ctx.createLinearGradient(x, y, x + w, y + h);
    rain.addColorStop(0, '#FCE4EC');
    rain.addColorStop(0.32, '#FFF9C4');
    rain.addColorStop(0.66, '#E0F7FA');
    rain.addColorStop(1, '#F3E5F5');
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = rain;
    ctx.fill();
    border = '#C6B0D9';
  } else {
    if (skill.rarity === 'gold') {
      grad.addColorStop(0, '#FFF5C2');
      grad.addColorStop(0.55, '#FFD34E');
      grad.addColorStop(1, '#F5B526');
      border = '#D68E12';
    } else if (skill.rarity === 'evolved') {
      grad.addColorStop(0, '#FFE0EE');
      grad.addColorStop(0.55, '#F89EC6');
      grad.addColorStop(1, '#EC77AB');
      border = '#D1548E';
    } else if (skill.rarity === 'special') {
      grad.addColorStop(0, '#E3F2FD');
      grad.addColorStop(1, '#90CAF9');
      border = '#42A5F5';
    } else {
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.58, '#E7EAF4');
      grad.addColorStop(1, '#CFD4E6');
      border = '#B4BACF';
    }
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  ctx.strokeStyle = border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  roundRectPath(ctx, x + 1, y + 1, w - 2, h / 2 - 1, [7, 7, 0, 0]);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fill();

  if (icon) {
    drawContainImage(ctx, icon, x + 6, y + (h - 28) / 2, 28, 28);
  }

  const levelWidth = skill.showLevel ? 38 : 0;
  const textX = x + (icon ? 40 : 12);
  const textMaxW = w - (icon ? 48 : 20) - levelWidth;

  ctx.font = `700 12.5px ${FONT}`;
  ctx.fillStyle = '#4B3424';
  const lines = wrapTwoLines(ctx, skill.name, textMaxW);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (lines.length === 1) {
    ctx.fillText(lines[0]!, textX, y + h / 2 + 0.5);
  } else {
    ctx.font = `700 11.5px ${FONT}`;
    ctx.fillText(lines[0]!, textX, y + h / 2 - 6.5);
    ctx.fillText(lines[1]!, textX, y + h / 2 + 7);
  }

  if (skill.showLevel) {
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = '#A8417E';
    ctx.textAlign = 'right';
    ctx.fillText(`Lvl ${skill.level}`, x + w - 9, y + h / 2 + 0.5);
    ctx.textAlign = 'left';
  }
}

function drawSkillsSection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  model: UmaScreenshotModel,
  options: UmaScreenshotOptions,
  images: Map<string, HTMLImageElement | null>
): number {
  const rightText =
    options.showSkillPoints && model.effectiveSkillPoints !== null
      ? `Effective Skill Points: ${model.effectiveSkillPoints.toLocaleString('en-US')}`
      : undefined;
  let cursor = drawSectionHeading(ctx, x, y, w, 'Skills', rightText);

  const gap = 8;
  const pillW = (w - gap) / 2;
  const pillH = 38;
  const rowStep = 44;

  for (let i = 0; i < model.skills.length; i += 1) {
    const skill = model.skills[i]!;
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = x + col * (pillW + gap);
    const py = cursor + row * rowStep;
    const icon = skill.iconUrl ? (images.get(skill.iconUrl) ?? null) : null;
    drawSkillPill(ctx, px, py, pillW, pillH, skill, icon);
  }

  const rows = Math.ceil(model.skills.length / 2);
  cursor += rows * rowStep + 10;
  return cursor;
}

function drawSparkPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  spark: ScreenshotSparkItem,
  highlightLooped: boolean
): void {
  const h = 28;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  let border = '#C5BFB2';
  let textColor = '#4B3424';

  if (spark.tone === 'blue') {
    grad.addColorStop(0, '#55C1FB');
    grad.addColorStop(1, '#1E8EE0');
    border = '#1875BD';
    textColor = '#FFFFFF';
  } else if (spark.tone === 'pink') {
    grad.addColorStop(0, '#FA73B4');
    grad.addColorStop(1, '#E13D8A');
    border = '#BF2D73';
    textColor = '#FFFFFF';
  } else if (spark.tone === 'green') {
    grad.addColorStop(0, '#8DDA36');
    grad.addColorStop(1, '#67B818');
    border = '#529611';
    textColor = '#FFFFFF';
  } else if (highlightLooped && spark.looped) {
    grad.addColorStop(0, '#F4FAFF');
    grad.addColorStop(1, '#DFEEFA');
    border = '#4EA3E0';
    textColor = '#3A322C';
  } else {
    grad.addColorStop(0, '#F5F2EC');
    grad.addColorStop(1, '#E3DEC8');
    border = '#C6BFAF';
    textColor = '#4B3424';
  }

  roundRectPath(ctx, x, y, w, h, 7);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.font = `700 11.5px ${FONT}`;
  ctx.fillStyle = textColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  drawTruncatedText(ctx, spark.name, x + 9, y + h / 2 - 2, w - 18);

  drawStarRow(ctx, x + w / 2, y + h - 1, spark.stars, 3, 5.2, 12.2, false);
}

function drawSparkNode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  node: ScreenshotSparkNode,
  portraitSize: number,
  highlightLooped: boolean,
  images: Map<string, HTMLImageElement | null>
): number {
  const portraitImg = node.portraitUrl ? (images.get(node.portraitUrl) ?? null) : null;
  const cx = x + 30;
  const cy = y + portraitSize / 2 + 2;
  drawCircularPortrait(ctx, portraitImg, cx, cy, portraitSize / 2, 2.5);

  const pillsX = x + 68;
  const pillsW = w - 68;
  const gap = 8;
  const colW = (pillsW - gap) / 2;
  const rowStep = 41;

  let rowIdx = 0;
  if (node.blue || node.pink) {
    if (node.blue) drawSparkPill(ctx, pillsX, y, colW, node.blue, highlightLooped);
    if (node.pink) drawSparkPill(ctx, pillsX + colW + gap, y, colW, node.pink, highlightLooped);
    rowIdx = 1;
  }

  const remaining: ScreenshotSparkItem[] = [...(node.green ? [node.green] : []), ...node.whites];
  for (let i = 0; i < remaining.length; i += 1) {
    const col = i % 2;
    const row = rowIdx + Math.floor(i / 2);
    drawSparkPill(
      ctx,
      pillsX + col * (colW + gap),
      y + row * rowStep,
      colW,
      remaining[i]!,
      highlightLooped
    );
  }

  return y + measureSparkNodeHeight(node, portraitSize);
}

function drawSparksSection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  model: UmaScreenshotModel,
  options: UmaScreenshotOptions,
  images: Map<string, HTMLImageElement | null>
): number {
  let cursor = drawSectionHeading(ctx, x, y, w, 'Sparks');
  const spineX = x + 30;
  const mainStartY = cursor;

  const mainEndY = drawSparkNode(
    ctx,
    x,
    cursor,
    w,
    model.sparks.main,
    56,
    options.showLooped,
    images
  );
  cursor = mainEndY;

  if (model.sparks.parents.length > 0) {
    const lastParentTopY = (() => {
      let py = cursor + 24;
      for (let i = 0; i < model.sparks.parents.length - 1; i += 1) {
        py += measureSparkNodeHeight(model.sparks.parents[i]!, 46) + 10;
      }
      return py + 24;
    })();

    ctx.strokeStyle = '#C8C2B5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(spineX, mainStartY + 58);
    ctx.lineTo(spineX, lastParentTopY);
    ctx.stroke();

    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = '#756050';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Legacy Origin', x + 42, cursor + 15);
    cursor += 24;

    for (const parent of model.sparks.parents) {
      cursor = drawSparkNode(ctx, x, cursor, w, parent, 46, options.showLooped, images) + 10;
    }
  }

  if (options.showLooped && model.sparks.grandparents.length > 0) {
    const gpStartY = cursor;
    const lastGpTopY = (() => {
      let gy = cursor + 24;
      for (let i = 0; i < model.sparks.grandparents.length - 1; i += 1) {
        gy += measureSparkNodeHeight(model.sparks.grandparents[i]!, 38) + 8;
      }
      return gy + 20;
    })();

    ctx.strokeStyle = '#D2CCC0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(spineX, gpStartY);
    ctx.lineTo(spineX, lastGpTopY);
    ctx.stroke();

    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = '#756050';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Grandparents', x + 42, cursor + 15);
    cursor += 24;

    for (const gp of model.sparks.grandparents) {
      cursor = drawSparkNode(ctx, x, cursor, w, gp, 38, true, images) + 8;
    }
  }

  return cursor + 8;
}

function drawBonusAffinitySection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  model: UmaScreenshotModel,
  images: Map<string, HTMLImageElement | null>
): number {
  const affinity = model.affinity;
  if (!affinity) return y;
  let cursor = drawSectionHeading(ctx, x, y, w, 'Bonus Affinity');

  const boxH = 44;
  roundRectPath(ctx, x, cursor, w, boxH, 8);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DDD7CA';
  ctx.lineWidth = 1;
  ctx.stroke();

  const entries: Array<{ img?: string; text: string; accentRange?: boolean }> = [];
  if (affinity.p1PortraitUrl) {
    entries.push({ img: affinity.p1PortraitUrl, text: String(affinity.p1Bonus) });
  }
  if (affinity.p2PortraitUrl) {
    entries.push({ img: affinity.p2PortraitUrl, text: String(affinity.p2Bonus) });
  }
  entries.push({
    img: affinity.mainPortraitUrl,
    text: `0–${affinity.selfMaxBonus}`,
    accentRange: true
  });

  let cx = x + 16;
  const midY = cursor + boxH / 2;
  for (const item of entries) {
    const img = item.img ? (images.get(item.img) ?? null) : null;
    if (img) {
      ctx.save();
      roundRectPath(ctx, cx, midY - 14, 28, 28, 5);
      ctx.clip();
      drawCoverImage(ctx, img, cx, midY - 14, 28, 28, 0.12);
      ctx.restore();
      cx += 34;
    }
    ctx.font = `700 15px ${FONT}`;
    ctx.fillStyle = item.accentRange ? '#4E9E18' : '#4B3424';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text, cx, midY + 0.5);
    cx += ctx.measureText(item.text).width + 24;
  }

  ctx.textAlign = 'right';
  ctx.font = `700 15px ${FONT}`;
  const maxStr = String(affinity.totalMax);
  const maxW = ctx.measureText(maxStr).width;
  ctx.fillStyle = '#4E9E18';
  ctx.fillText(maxStr, x + w - 16, midY + 0.5);

  ctx.fillStyle = '#4B3424';
  ctx.fillText(`Total: ${affinity.totalMin}–`, x + w - 16 - maxW, midY + 0.5);
  ctx.textAlign = 'left';

  return cursor + boxH + 14;
}

function drawSharedRacesSection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  races: ScreenshotSharedRaceItem[],
  images: Map<string, HTMLImageElement | null>
): number {
  let cursor = drawSectionHeading(ctx, x, y, w, 'Shared Races');

  const cols = 4;
  const gap = 8;
  const tileW = (w - gap * (cols - 1)) / cols;
  const tileH = 50;
  const rowStep = 66;

  for (let i = 0; i < races.length; i += 1) {
    const race = races[i]!;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const rx = x + col * (tileW + gap);
    const ry = cursor + row * rowStep;

    ctx.save();
    roundRectPath(ctx, rx, ry, tileW, tileH, 6);
    ctx.clip();

    const banner = images.get(race.bannerUrl) ?? null;
    if (banner) {
      drawCoverImage(ctx, banner, rx, ry, tileW, tileH, 0.5);
    } else {
      const grad = ctx.createLinearGradient(rx, ry, rx, ry + tileH);
      grad.addColorStop(0, '#3C5A99');
      grad.addColorStop(1, '#253963');
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, tileW, tileH);
      ctx.font = `700 11px ${FONT}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawTruncatedText(
        ctx,
        race.shortName || race.name,
        rx + tileW / 2,
        ry + tileH / 2 - 4,
        tileW - 10
      );
      ctx.textAlign = 'left';
    }
    ctx.restore();

    roundRectPath(ctx, rx, ry, tileW, tileH, 6);
    ctx.strokeStyle = race.stars === 3 ? '#D6A43A' : '#B8B0A0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    drawStarRow(ctx, rx + tileW / 2, ry + tileH - 1, race.stars, race.stars, 5.8, 12.5, true);
  }

  const rows = Math.ceil(races.length / cols);
  return cursor + rows * rowStep + 8;
}

function collectImageUrls(
  model: UmaScreenshotModel,
  options: UmaScreenshotOptions
): Array<{ key: string; url: string; fallback?: string }> {
  const entries = new Map<string, { key: string; url: string; fallback?: string }>();
  const add = (url: string | undefined, fallback?: string) => {
    if (!url) return;
    const key = fallback ? `${url}|${fallback}` : url;
    if (!entries.has(key)) entries.set(key, { key, url, fallback });
  };

  add(model.portraitUrl);
  add(model.rankIconUrl);
  add(model.scenarioLogoUrl);
  for (const stat of model.stats) {
    add(stat.statIconUrl);
    add(stat.rankIconUrl);
  }
  for (const group of [model.aptitudes.track, model.aptitudes.distance, model.aptitudes.style]) {
    for (const apt of group) add(apt.gradeIconUrl);
  }
  if (options.showSupportCards) {
    for (const card of model.supportCards) {
      add(card.artUrl, card.fallbackArtUrl);
      add(card.rarityIconUrl);
      add(card.typeIconUrl);
    }
  }
  if (options.showSkills) {
    for (const skill of model.skills) add(skill.iconUrl);
  }
  if (options.showSparks) {
    add(model.sparks.main.portraitUrl);
    for (const parent of model.sparks.parents) add(parent.portraitUrl);
    if (options.showLooped) {
      for (const gp of model.sparks.grandparents) add(gp.portraitUrl);
    }
  }
  if (options.showBonusAffinity && model.affinity) {
    add(model.affinity.mainPortraitUrl);
    add(model.affinity.p1PortraitUrl);
    add(model.affinity.p2PortraitUrl);
  }
  if (options.showSharedRaces) {
    for (const race of model.sharedRaces) add(race.bannerUrl);
  }
  return [...entries.values()];
}

export async function renderUmaScreenshotCanvas(
  model: UmaScreenshotModel,
  partialOptions: Partial<UmaScreenshotOptions> = {}
): Promise<HTMLCanvasElement> {
  const options: UmaScreenshotOptions = { ...DEFAULT_UMA_SCREENSHOT_OPTIONS, ...partialOptions };
  const imageRequests = collectImageUrls(model, options);
  const loadedEntries = await Promise.all(
    imageRequests.map(async (req) => [req.key, await loadImage(req.url, req.fallback)] as const)
  );
  const images = new Map<string, HTMLImageElement | null>(loadedEntries);

  const twoColumn = options.compact && options.showSparks;
  const width = twoColumn ? PAD * 2 + LEFT_COL_W + COL_GAP + RIGHT_COL_W : PAD * 2 + LEFT_COL_W;

  const leftHeight = measureLeftColumnHeight(model, options, !twoColumn);
  const rightHeight = twoColumn ? measureSparksSectionHeight(model, options) : 0;
  const contentHeight = Math.max(leftHeight, rightHeight);
  const height = HEADER_H + PAD + contentHeight + PAD + FOOTER_H;

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * SCALE);
  canvas.height = Math.ceil(height * SCALE);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = '#F6F5F0';
  ctx.fillRect(0, 0, width, height);

  drawGreenBar(ctx, 0, 0, width, HEADER_H, 'Umamusume Details', 17);

  let leftY = HEADER_H + PAD;
  const leftX = PAD;

  leftY = drawProfileHeader(ctx, leftX, leftY, LEFT_COL_W, model, images);
  leftY = drawStatsStrip(ctx, leftX, leftY, LEFT_COL_W, model, images);
  leftY = drawAptitudesGrid(ctx, leftX, leftY, LEFT_COL_W, model, images);

  if (options.showSupportCards && model.supportCards.length > 0) {
    leftY = drawSupportCardsRow(ctx, leftX, leftY, LEFT_COL_W, model.supportCards, images);
  }
  if (options.showSkills && model.skills.length > 0) {
    leftY = drawSkillsSection(ctx, leftX, leftY, LEFT_COL_W, model, options, images);
  }
  if (!twoColumn && options.showSparks) {
    leftY = drawSparksSection(ctx, leftX, leftY, LEFT_COL_W, model, options, images);
  }
  if (options.showBonusAffinity && model.affinity) {
    leftY = drawBonusAffinitySection(ctx, leftX, leftY, LEFT_COL_W, model, images);
  }
  if (options.showSharedRaces && model.sharedRaces.length > 0) {
    leftY = drawSharedRacesSection(ctx, leftX, leftY, LEFT_COL_W, model.sharedRaces, images);
  }

  if (twoColumn) {
    const rightX = PAD + LEFT_COL_W + COL_GAP;
    ctx.strokeStyle = '#E0DACD';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rightX - COL_GAP / 2, HEADER_H + PAD);
    ctx.lineTo(rightX - COL_GAP / 2, height - FOOTER_H - PAD);
    ctx.stroke();

    drawSparksSection(ctx, rightX, HEADER_H + PAD, RIGHT_COL_W, model, options, images);
  }

  drawGreenBar(ctx, 0, height - FOOTER_H, width, FOOTER_H, 'Generated by uma.moe', 11.5);

  return canvas;
}

export async function renderUmaScreenshotBlob(
  model: UmaScreenshotModel,
  options: Partial<UmaScreenshotOptions> = {}
): Promise<Blob> {
  const canvas = await renderUmaScreenshotCanvas(model, options);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode screenshot PNG.'));
    }, 'image/png');
  });
}
