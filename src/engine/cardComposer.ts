import { DINERS, getDinerVerdictReaction } from '../data/diners.ts';
import { EGG_MODES } from '../data/eggModes.ts';
import { getVerdict } from '../data/verdicts.ts';
import { drawDinerPortrait } from './dinerPortrait.ts';
import type { PeelResult } from './types.ts';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

const INK = '#2B211A';
const TICKET_TOP = 850;

export interface ComposedDisasterCard {
  dataUrl: string;
  blob: Blob | null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure Canvas 2D 1080x1350 "Tapsilog Plate + Carinderia Order Ticket" PNG composer.
 * Zero foreignObject/SVG dependencies so it renders identically on iOS Safari,
 * Android Chrome, and Facebook's mobile in-app browser.
 */
export async function composeDisasterCard(
  eggSnapshot: HTMLCanvasElement,
  result: PeelResult,
): Promise<ComposedDisasterCard> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create 2D context for Disaster Card');

  const verdict = getVerdict(result);
  const modeCfg = EGG_MODES[result.mode];
  const rng = mulberry32(Math.round(result.eggRemainingPct * 100) + result.peelTimeMs + 1337);

  // 1. Top 65% — Warm illustrated wooden Filipino breakfast table
  const bg = ctx.createLinearGradient(0, 0, 0, TICKET_TOP + 40);
  bg.addColorStop(0, '#36271E');
  bg.addColorStop(0.55, '#463326');
  bg.addColorStop(1, '#2B1F18');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle wooden table plank lines
  ctx.strokeStyle = 'rgba(22, 14, 9, 0.28)';
  ctx.lineWidth = 4;
  for (let py = 180; py < TICKET_TOP; py += 165) {
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(CARD_WIDTH, py);
    ctx.stroke();
  }

  const plateCx = CARD_WIDTH * 0.5;
  const plateCy = 492;
  const plateR = 315;

  // Warm overhead kitchen lamp pool
  const lamp = ctx.createRadialGradient(plateCx, plateCy - 30, 40, plateCx, plateCy, 560);
  lamp.addColorStop(0, 'rgba(255, 224, 185, 0.22)');
  lamp.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, CARD_WIDTH, TICKET_TOP);

  // Utensils (spoon & fork) + toyo-kalamansi saucer beside the tapsilog plate
  drawBreakfastTableProps(ctx, plateCx, plateCy, plateR);

  // 1b. Family Table Diner reaction banner (Mama / Papa / Manghod) at top of card
  drawCardDinerHeader(ctx, result);

  // 2. Ceramic Carinderia Plate
  drawPlateAndGarlicRice(ctx, plateCx, plateCy, plateR, rng);

  // 3. Drop shadow + player's exact surviving egg plopped onto the garlic rice
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(plateCx + 12, plateCy + 128, 132, 38, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(43, 33, 26, 0.26)';
  ctx.fill();
  ctx.restore();

  const drawW = 420;
  const drawH = (eggSnapshot.height / Math.max(1, eggSnapshot.width)) * drawW;
  ctx.drawImage(
    eggSnapshot,
    plateCx - drawW * 0.5,
    plateCy - drawH * 0.5 + 8,
    drawW,
    drawH,
  );

  // If a langaw landed on the egg, stamp the little fly right onto the served egg!
  if (result.flyLanded) {
    drawPlatedFly(ctx, plateCx + 42, plateCy - 24);
  }

  // 4. Bottom 35% — Off-white Carinderia Order Ticket
  drawOrderTicket(ctx, result, modeCfg.shortLabel, verdict);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });

  return { dataUrl, blob };
}

function drawBreakfastTableProps(
  ctx: CanvasRenderingContext2D,
  plateCx: number,
  plateCy: number,
  plateR: number,
): void {
  ctx.save();

  // Stainless fork on left side of plate
  const fx = plateCx - plateR - 86;
  const fy = plateCy + 10;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.rotate(-0.04);
  ctx.fillStyle = '#D2D7DC';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  // Handle
  ctx.beginPath();
  ctx.roundRect(-14, -40, 28, 250, 14);
  ctx.fill();
  ctx.stroke();
  // Tines head
  ctx.beginPath();
  ctx.roundRect(-26, -140, 52, 108, 12);
  ctx.fill();
  ctx.stroke();
  // Tine cutouts
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  for (const tx of [-10, 0, 10]) {
    ctx.beginPath();
    ctx.moveTo(tx, -138);
    ctx.lineTo(tx, -68);
    ctx.stroke();
  }
  ctx.restore();

  // Stainless spoon on right side of plate
  const sx = plateCx + plateR + 86;
  const sy = plateCy + 14;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(0.04);
  ctx.fillStyle = '#D2D7DC';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(-14, -36, 28, 246, 14);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -92, 34, 62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Toyo-kalamansi dipping saucer at bottom-right corner of table
  const tx = CARD_WIDTH - 122;
  const ty = TICKET_TOP - 82;
  ctx.beginPath();
  ctx.arc(tx + 6, ty + 8, 66, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 10, 7, 0.35)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(tx, ty, 64, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF5EB';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke();
  // Soy sauce pool + kalamansi half
  ctx.beginPath();
  ctx.arc(tx, ty, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#381B10';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(tx + 14, ty - 10, 16, 0, Math.PI * 2);
  ctx.fillStyle = '#5FA138';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.restore();
}

function drawPlatedFly(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.4);
  ctx.fillStyle = 'rgba(235, 245, 255, 0.85)';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(-18, 4, 22, 11, -0.5, 0, Math.PI * 2);
  ctx.ellipse(18, 4, 22, 11, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, 12, 19, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#1E1A18';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCardDinerHeader(
  ctx: CanvasRenderingContext2D,
  result: PeelResult,
): void {
  const diner = DINERS[result.diner];
  const reaction = getDinerVerdictReaction(result);

  const portraitX = 128;
  const portraitY = 104;
  drawDinerPortrait(ctx, result.diner, reaction.mood, portraitX, portraitY, 64, 0.2);

  // Comic speech bubble from the seated family member
  const bx = 216;
  const by = 46;
  const bw = CARD_WIDTH - bx - 52;
  const bh = 116;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 26);
  ctx.fillStyle = reaction.mood === 'crunch' ? '#FFF0EE' : '#FAF5EB';
  ctx.fill();
  ctx.strokeStyle = reaction.mood === 'crunch' ? '#D63B2F' : INK;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Speech tail pointing left to diner portrait
  ctx.beginPath();
  ctx.moveTo(bx + 2, by + 44);
  ctx.lineTo(bx - 22, by + 58);
  ctx.lineTo(bx + 2, by + 74);
  ctx.closePath();
  ctx.fillStyle = reaction.mood === 'crunch' ? '#FFF0EE' : '#FAF5EB';
  ctx.fill();
  ctx.stroke();

  // Served-to label
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = reaction.mood === 'crunch' ? '#D63B2F' : '#7B6556';
  const headerText = reaction.actionTag
    ? `SERVED TO ${diner.name.toUpperCase()} (${diner.roleLabel})  ·  ${reaction.actionTag}`
    : `SERVED TO ${diner.name.toUpperCase()} (${diner.roleLabel})`;
  ctx.fillText(headerText, bx + 28, by + 18);

  // Diner's Taglish quote
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = reaction.mood === 'crunch' ? '#D63B2F' : INK;
  ctx.fillText(`"${reaction.quote}"`, bx + 28, by + 54, bw - 52);
  ctx.restore();
}

function drawPlateAndGarlicRice(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  rng: () => number,
): void {
  // Plate drop shadow
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx + 12, cy + 20, r + 6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 10, 7, 0.48)';
  ctx.fill();

  // Outer ceramic plate
  const plateGrad = ctx.createRadialGradient(cx - 80, cy - 80, 40, cx, cy, r);
  plateGrad.addColorStop(0, '#FFFDF9');
  plateGrad.addColorStop(0.75, '#F4ECE1');
  plateGrad.addColorStop(1, '#DDD0C0');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = plateGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  ctx.stroke();

  // Classic carinderia blue-gray double rim stripe
  ctx.beginPath();
  ctx.arc(cx, cy, r - 30, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(72, 108, 134, 0.42)';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Recessed inner well
  ctx.beginPath();
  ctx.arc(cx, cy, r - 72, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(170, 148, 126, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(43, 33, 26, 0.16)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Garlic rice (sinangag) mound
  const riceRx = r - 102;
  const riceRy = r - 114;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 16, riceRx, riceRy, 0, 0, Math.PI * 2);
  const riceGrad = ctx.createRadialGradient(cx - 40, cy - 30, 30, cx, cy + 16, riceRx);
  riceGrad.addColorStop(0, '#FFF8DF');
  riceGrad.addColorStop(0.65, '#F6E6B8');
  riceGrad.addColorStop(1, '#E0C78B');
  ctx.fillStyle = riceGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Individual rice grains texture
  for (let i = 0; i < 165; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 0.9;
    const gx = cx + Math.cos(a) * riceRx * rad;
    const gy = cy + 16 + Math.sin(a) * riceRy * rad;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(rng() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 4.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = rng() > 0.45 ? 'rgba(255, 252, 240, 0.72)' : 'rgba(218, 190, 130, 0.5)';
    ctx.fill();
    ctx.restore();
  }

  // Toasted golden-brown garlic bits
  for (let i = 0; i < 36; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 0.86;
    const gx = cx + Math.cos(a) * riceRx * rad;
    const gy = cy + 16 + Math.sin(a) * riceRy * rad;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(rng() * Math.PI);
    ctx.beginPath();
    ctx.roundRect(-7, -4, 14, 8, 3);
    ctx.fillStyle = rng() > 0.4 ? '#B86A1F' : '#8C4A12';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // Chopped green scallions
  for (let i = 0; i < 22; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 0.85;
    const sx = cx + Math.cos(a) * riceRx * rad;
    const sy = cy + 16 + Math.sin(a) * riceRy * rad;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rng() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#4E9A47';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawOrderTicket(
  ctx: CanvasRenderingContext2D,
  result: PeelResult,
  modeLabel: string,
  verdict: ReturnType<typeof getVerdict>,
): void {
  const marginX = 48;
  const ticketW = CARD_WIDTH - marginX * 2;
  const ticketH = CARD_HEIGHT - TICKET_TOP - 36;

  ctx.save();
  // Ticket shadow
  ctx.fillStyle = 'rgba(15, 10, 7, 0.42)';
  ctx.fillRect(marginX + 8, TICKET_TOP + 12, ticketW, ticketH);

  // Serrated zigzag top edge + ticket paper fill
  ctx.beginPath();
  const teeth = 28;
  const toothW = ticketW / teeth;
  ctx.moveTo(marginX, TICKET_TOP + 14);
  for (let i = 0; i < teeth; i++) {
    const x1 = marginX + i * toothW + toothW * 0.5;
    const x2 = marginX + (i + 1) * toothW;
    ctx.lineTo(x1, TICKET_TOP);
    ctx.lineTo(x2, TICKET_TOP + 14);
  }
  ctx.lineTo(marginX + ticketW, TICKET_TOP + ticketH);
  ctx.lineTo(marginX, TICKET_TOP + ticketH);
  ctx.closePath();
  ctx.fillStyle = '#FAF5EB';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Top ticket header row: PEEL ISSUE + mode & time
  const padX = marginX + 44;
  const rightX = marginX + ticketW - 44;
  const secs = (result.peelTimeMs / 1000).toFixed(1);

  ctx.fillStyle = INK;
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('PEEL ISSUE', padX, TICKET_TOP + 36);

  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6A5648';
  ctx.fillText(`${modeLabel.toUpperCase()}  ·  ${secs}s`, rightX, TICKET_TOP + 42);

  // Dashed divider line
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(43, 33, 26, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(padX, TICKET_TOP + 92);
  ctx.lineTo(rightX, TICKET_TOP + 92);
  ctx.stroke();
  ctx.restore();

  // Giant tabular % score on the left
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '900 128px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = result.eggRemainingPct < 40 || verdict.isCrunchFail ? '#D63B2F' : INK;
  ctx.fillText(`${result.eggRemainingPct.toFixed(1)}%`, padX, TICKET_TOP + 228);

  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#6A5648';
  ctx.fillText('EGG REMAINING', padX + 4, TICKET_TOP + 266);

  // Tilted rubber-stamp verdict box on the right
  ctx.save();
  ctx.translate(rightX - 185, TICKET_TOP + 184);
  ctx.rotate(-0.09);
  ctx.font = '900 30px system-ui, -apple-system, sans-serif';
  const stampText = verdict.stamp;
  const stampW = Math.min(410, Math.max(250, ctx.measureText(stampText).width + 52));
  const stampH = 74;

  ctx.beginPath();
  ctx.roundRect(-stampW * 0.5, -stampH * 0.5, stampW, stampH, 12);
  ctx.fillStyle = 'rgba(250, 245, 235, 0.92)';
  ctx.fill();
  ctx.strokeStyle = verdict.accentColor;
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = verdict.accentColor;
  ctx.fillText(stampText, 0, 2, stampW - 28);
  ctx.restore();

  // Blunt roast line + compact run stats
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '800 31px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(`"${verdict.line}"`, padX, TICKET_TOP + 298, ticketW - 88);

  const statsLine = result.pancaked
    ? `PANCAKED IN ${secs}s  ·  0% SURVIVED`
    : `RIPS: ${result.ripCount}  ·  BEST STREAK: ${result.maxCleanCombo}  ·  TIME: ${secs}s`;
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#6A5648';
  ctx.fillText(statsLine, padX, TICKET_TOP + 354);

  // Subtle footer watermark
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#857061';
  ctx.fillText('peel-issue.vercel.app', padX, TICKET_TOP + ticketH - 46);
  ctx.textAlign = 'right';
  ctx.fillText('#appbuildersphgamejam2026', rightX, TICKET_TOP + ticketH - 46);

  ctx.restore();
}
