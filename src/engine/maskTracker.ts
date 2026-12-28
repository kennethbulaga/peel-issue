import type { EggMetrics, MaskRipResult, Vec2 } from './types.ts';

/** Low-res mirror mask dimensions for deterministic < 2 ms pixel % counting */
export const MASK_WIDTH = 128;
export const MASK_HEIGHT = 160;

/** Full-res offscreen Egg White canvas dimensions (covers EGG_RX/EGG_RY with padding) */
export const EGG_WHITE_CANVAS_W = 300;
export const EGG_WHITE_CANVAS_H = 380;

/**
 * Pure alpha-channel pixel counter for the low-res mirror mask.
 * Exported separately so invariants and performance can be benchmarked without a DOM.
 */
export function countOpaquePixels(
  rgba: Uint8ClampedArray,
  alphaThreshold = 128,
): number {
  let count = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] > alphaThreshold) count++;
  }
  return count;
}

function tracePolygon(ctx: CanvasRenderingContext2D, poly: readonly Vec2[]): void {
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i].x, poly[i].y);
  }
  ctx.closePath();
}

/**
 * Manages Layer 1 (the glossy offscreen Egg White canvas) and a 128x160 mirror mask
 * for exact, < 2 ms Egg Remaining % calculation after every rip.
 */
export class EggWhiteMaskTracker {
  readonly fullCanvas: HTMLCanvasElement;
  readonly maskCanvas: HTMLCanvasElement;
  private readonly fullCtx: CanvasRenderingContext2D;
  private readonly maskCtx: CanvasRenderingContext2D;
  private readonly metrics: EggMetrics;

  private initialPixels = 1;
  private currentPixels = 1;
  private currentPct = 100;

  /** Scale from egg-local coordinates to the 128x160 mirror mask */
  private readonly maskScale: number;

  constructor(metrics: EggMetrics) {
    this.metrics = metrics;

    this.fullCanvas = document.createElement('canvas');
    this.fullCanvas.width = EGG_WHITE_CANVAS_W;
    this.fullCanvas.height = EGG_WHITE_CANVAS_H;
    const fCtx = this.fullCanvas.getContext('2d');
    if (!fCtx) throw new Error('2D context unavailable for full egg-white canvas');
    this.fullCtx = fCtx;

    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = MASK_WIDTH;
    this.maskCanvas.height = MASK_HEIGHT;
    const mCtx = this.maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!mCtx) throw new Error('2D context unavailable for mirror mask canvas');
    this.maskCtx = mCtx;

    // Fit egg bounds comfortably inside 128x160 with 8px margin
    const maxLocalW = metrics.rx * (1 + metrics.taper) * 2;
    const maxLocalH = metrics.ry * 2;
    this.maskScale = Math.min(
      (MASK_WIDTH - 16) / maxLocalW,
      (MASK_HEIGHT - 16) / maxLocalH,
    );

    this.reset();
  }

  /** Restores a fresh, intact glossy egg white and resets remaining % to 100%. */
  reset(): void {
    this.paintIntactEggWhite();
    this.paintIntactMirrorMask();
    const img = this.maskCtx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT);
    this.initialPixels = Math.max(1, countOpaquePixels(img.data));
    this.currentPixels = this.initialPixels;
    this.currentPct = 100;
  }

  /**
   * Carves a jagged tear polygon (in egg-local coordinates) out of both the
   * full-res glossy egg white and the 128x160 mirror mask, then recalculates %.
   */
  carveTear(tearPoly: readonly Vec2[]): MaskRipResult {
    if (tearPoly.length < 3) {
      return {
        remainingPct: this.currentPct,
        deltaPct: 0,
        opaquePixels: this.currentPixels,
      };
    }

    // 1. Full-res canvas: draw subtle recessed crater shadow rim, then carve out hole
    const fCtx = this.fullCtx;
    fCtx.save();
    fCtx.translate(EGG_WHITE_CANVAS_W * 0.5, EGG_WHITE_CANVAS_H * 0.5);

    // Recessed inner shadow along the soon-to-be-exposed edge (source-atop keeps it inside white)
    fCtx.globalCompositeOperation = 'source-atop';
    tracePolygon(fCtx, tearPoly);
    fCtx.strokeStyle = 'rgba(130, 108, 92, 0.42)';
    fCtx.lineWidth = 7;
    fCtx.lineJoin = 'round';
    fCtx.stroke();

    // Carve the actual torn chunk out of the egg white
    fCtx.globalCompositeOperation = 'destination-out';
    tracePolygon(fCtx, tearPoly);
    fCtx.fillStyle = '#000';
    fCtx.fill();
    fCtx.restore();

    // 2. Low-res mirror mask: identical destination-out carve in scaled coordinates
    const mCtx = this.maskCtx;
    mCtx.save();
    mCtx.translate(MASK_WIDTH * 0.5, MASK_HEIGHT * 0.5);
    mCtx.scale(this.maskScale, this.maskScale);
    mCtx.globalCompositeOperation = 'destination-out';
    tracePolygon(mCtx, tearPoly);
    mCtx.fillStyle = '#000';
    mCtx.fill();
    mCtx.restore();

    // 3. Recount remaining opaque pixels (< 2 ms on mobile)
    const img = mCtx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT);
    const nextPixels = countOpaquePixels(img.data);
    const prevPct = this.currentPct;
    const nextPct = Math.max(0, Math.min(100, (nextPixels / this.initialPixels) * 100));

    this.currentPixels = nextPixels;
    this.currentPct = nextPct;

    return {
      remainingPct: nextPct,
      deltaPct: Math.max(0, prevPct - nextPct),
      opaquePixels: nextPixels,
    };
  }

  /** Obliterates the egg white completely (used for Phase 1 over-charged 0% pancake slam). */
  obliterate(): MaskRipResult {
    const prevPct = this.currentPct;
    this.fullCtx.clearRect(0, 0, EGG_WHITE_CANVAS_W, EGG_WHITE_CANVAS_H);
    this.maskCtx.clearRect(0, 0, MASK_WIDTH, MASK_HEIGHT);
    this.currentPixels = 0;
    this.currentPct = 0;
    return {
      remainingPct: 0,
      deltaPct: prevPct,
      opaquePixels: 0,
    };
  }

  getRemainingPct(): number {
    return this.currentPct;
  }

  private paintIntactEggWhite(): void {
    const ctx = this.fullCtx;
    ctx.clearRect(0, 0, EGG_WHITE_CANVAS_W, EGG_WHITE_CANVAS_H);

    ctx.save();
    ctx.translate(EGG_WHITE_CANVAS_W * 0.5, EGG_WHITE_CANVAS_H * 0.5);

    // Clip to egg silhouette
    tracePolygon(ctx, this.metrics.contour);
    ctx.clip();

    // Base cel-shaded radial gradient (glossy boiled egg white)
    const grad = ctx.createRadialGradient(
      -this.metrics.rx * 0.28,
      -this.metrics.ry * 0.32,
      14,
      0,
      12,
      this.metrics.ry * 1.15,
    );
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.55, '#FFFDF7');
    grad.addColorStop(0.86, '#F2E8DC');
    grad.addColorStop(1, '#DFCFC0');

    ctx.fillStyle = grad;
    ctx.fillRect(
      -EGG_WHITE_CANVAS_W * 0.5,
      -EGG_WHITE_CANVAS_H * 0.5,
      EGG_WHITE_CANVAS_W,
      EGG_WHITE_CANVAS_H,
    );

    // Crisp glossy specular highlight on upper-left curve
    ctx.save();
    ctx.translate(-this.metrics.rx * 0.36, -this.metrics.ry * 0.34);
    ctx.rotate(-0.42);
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 36, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fill();
    ctx.restore();

    // Subtle secondary bounce light on lower-right rim
    ctx.save();
    ctx.translate(this.metrics.rx * 0.42, this.metrics.ry * 0.46);
    ctx.rotate(0.55);
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 24, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 253, 247, 0.35)';
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private paintIntactMirrorMask(): void {
    const ctx = this.maskCtx;
    ctx.clearRect(0, 0, MASK_WIDTH, MASK_HEIGHT);
    ctx.save();
    ctx.translate(MASK_WIDTH * 0.5, MASK_HEIGHT * 0.5);
    ctx.scale(this.maskScale, this.maskScale);
    tracePolygon(ctx, this.metrics.contour);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }
}
