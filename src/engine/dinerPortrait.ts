import { DINERS, type DinerMood } from '../data/diners.ts';
import type { DinerId } from './types.ts';

const INK = '#2B211A';

/**
 * Draws an expressive Tactile Illustrated Kitchen portrait of Nanay, Tatay, or Bunso.
 * Shared between the live kitchen countertop HUD and the 1080x1350 Disaster Card.
 */
export function drawDinerPortrait(
  ctx: CanvasRenderingContext2D,
  dinerId: DinerId,
  mood: DinerMood,
  cx: number,
  cy: number,
  r: number,
  timeSec = 0,
): void {
  const diner = DINERS[dinerId];
  const s = r / 44; // Normalize to base 44px radius

  ctx.save();
  ctx.translate(cx, cy);
  if (mood === 'crunch') {
    // Hysterical jitter when biting an eggshell speck
    ctx.translate(Math.sin(timeSec * 55) * 2 * s, Math.cos(timeSec * 48) * 1.5 * s);
  }
  ctx.scale(s, s);

  // Circular badge frame
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fillStyle = mood === 'crunch' ? '#FFE5E2' : '#FAF5EB';
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.clip();

  // Shoulders / shirt
  ctx.beginPath();
  ctx.ellipse(0, 44, 34, 20, 0, 0, Math.PI * 2);
  ctx.fillStyle = diner.shirtColor;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Back hair for Nanay (bun)
  if (dinerId === 'nanay') {
    ctx.beginPath();
    ctx.arc(0, -32, 13, 0, Math.PI * 2);
    ctx.fillStyle = diner.hairColor;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Head
  ctx.beginPath();
  ctx.ellipse(0, 2, 24, 26, 0, 0, Math.PI * 2);
  ctx.fillStyle = diner.skinColor;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Hair styles
  ctx.fillStyle = diner.hairColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  if (dinerId === 'nanay') {
    ctx.beginPath();
    ctx.arc(0, -4, 24.5, Math.PI * 1.04, Math.PI * 1.96);
    ctx.quadraticCurveTo(8, -14, -24, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (dinerId === 'tatay') {
    ctx.beginPath();
    ctx.arc(0, -6, 24, Math.PI * 1.08, Math.PI * 1.92);
    ctx.lineTo(20, -14);
    ctx.lineTo(-20, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Classic Tatay mustache
    ctx.beginPath();
    ctx.moveTo(-10, 12);
    ctx.quadraticCurveTo(0, 8, 10, 12);
    ctx.strokeStyle = diner.hairColor;
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    // Bunso spiky bangs
    ctx.beginPath();
    ctx.arc(0, -6, 24.5, Math.PI * 1.0, Math.PI * 2.0);
    ctx.lineTo(14, -8);
    ctx.lineTo(4, -15);
    ctx.lineTo(-5, -7);
    ctx.lineTo(-15, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Tatay glasses
  if (dinerId === 'tatay') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(-16, -6, 13, 10);
    ctx.strokeRect(3, -6, 13, 10);
    ctx.beginPath();
    ctx.moveTo(-3, -1);
    ctx.lineTo(3, -1);
    ctx.stroke();
  }

  // Eyes + Eyebrows + Mouth by mood
  drawDinerFaceFeatures(ctx, mood);

  ctx.restore();

  // Outer espresso ring
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.strokeStyle = mood === 'crunch' ? '#D63B2F' : INK;
  ctx.lineWidth = mood === 'crunch' ? 4.2 : 3.5;
  ctx.stroke();

  // Hysterical CRUNCH flying shell specks & anger vein
  if (mood === 'crunch') {
    ctx.fillStyle = '#E6C9A8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    const bits = [
      { x: 24, y: 18 },
      { x: 34, y: 10 },
      { x: 30, y: 26 },
    ];
    for (const b of bits) {
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 4);
      ctx.lineTo(b.x + 5, b.y + 2);
      ctx.lineTo(b.x - 3, b.y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Red comic anger mark on forehead
    ctx.strokeStyle = '#D63B2F';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(16, -24);
    ctx.lineTo(20, -20);
    ctx.lineTo(24, -24);
    ctx.moveTo(16, -15);
    ctx.lineTo(20, -19);
    ctx.lineTo(24, -15);
    ctx.stroke();
  }

  ctx.restore();
}

function drawDinerFaceFeatures(
  ctx: CanvasRenderingContext2D,
  mood: DinerMood,
): void {
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (mood === 'crunch') {
    // Bulging shocked eyes + spitting mouth
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-9, -1, 6, 0, Math.PI * 2);
    ctx.arc(9, -1, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-9, -1, 2, 0, Math.PI * 2);
    ctx.arc(9, -1, 2, 0, Math.PI * 2);
    ctx.fill();

    // Jagged clenched/spitting mouth
    ctx.beginPath();
    ctx.roundRect(-11, 12, 22, 11, 4);
    ctx.fillStyle = '#D63B2F';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // Gritted teeth line
    ctx.beginPath();
    ctx.moveTo(-9, 17);
    ctx.lineTo(9, 17);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    return;
  }

  if (mood === 'laughing') {
    // Closed laughing ^ ^ eyes + wide open laugh mouth + tear drop
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(-9, -6, -4, 0);
    ctx.moveTo(4, 0);
    ctx.quadraticCurveTo(9, -6, 14, 0);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 11, 10, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = '#B8332A';
    ctx.fill();
    ctx.stroke();

    // Laughing tear
    ctx.beginPath();
    ctx.arc(17, 4, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#6BC5F8';
    ctx.fill();
    return;
  }

  if (mood === 'horrified') {
    // Wide O_O eyes + open gasp
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(-9, -1, 5.5, 0, Math.PI * 2);
    ctx.arc(9, -1, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-9, 0, 2, 0, Math.PI * 2);
    ctx.arc(9, 0, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, 16, 6, 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    return;
  }

  if (mood === 'judging') {
    // Half-lidded unimpressed eyes + flat frown
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-9, 0, 2.8, 0, Math.PI * 2);
    ctx.arc(9, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-15, -5);
    ctx.lineTo(-3, -4);
    ctx.moveTo(3, -4);
    ctx.lineTo(15, -6);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-8, 16);
    ctx.quadraticCurveTo(0, 13, 8, 17);
    ctx.stroke();
    return;
  }

  if (mood === 'impressed' || mood === 'happy') {
    // Sparkling happy eyes + warm smile
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-9, -1, 3.2, 0, Math.PI * 2);
    ctx.arc(9, -1, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-10, -2.2, 1.1, 0, Math.PI * 2);
    ctx.arc(8, -2.2, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 11, mood === 'impressed' ? 9 : 7.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    return;
  }

  // Default: 'waiting'
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(-9, -1, 3, 0, Math.PI * 2);
  ctx.arc(9, -1, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-6, 15);
  ctx.quadraticCurveTo(0, 17, 6, 15);
  ctx.stroke();
}
