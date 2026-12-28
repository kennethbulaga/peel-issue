import { EGG_WHITE_CANVAS_H, EGG_WHITE_CANVAS_W } from './maskTracker.ts';
import type {
  EggExpression,
  EggMetrics,
  EggModeConfig,
  EggSpringState,
  GamePhase,
  MembraneStrand,
  Shard,
  ShellPileItem,
  Vec2,
} from './types.ts';

export interface DropletParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  color: string;
}

export interface SteamParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
}

export interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface HandCursorState {
  visible: boolean;
  x: number;
  y: number;
  pinching: boolean;
  burnedAlpha: number;
  wetAlpha: number;
}

export interface KitchenFlyState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  landed: boolean;
  swatted: boolean;
}

export interface RenderState {
  width: number;
  height: number;
  eggCenter: Vec2;
  eggScale: number;
  floorY: number;
  metrics: EggMetrics;
  mode: EggModeConfig;
  phase: GamePhase;
  spring: EggSpringState;
  charge: number;
  hairlinePoint: Vec2 | null;
  eggWhiteCanvas: HTMLCanvasElement;
  shards: readonly Shard[];
  activeShardId: number | null;
  strands: readonly MembraneStrand[];
  pileItems: readonly ShellPileItem[];
  droplets: readonly DropletParticle[];
  steam: readonly SteamParticle[];
  popups: readonly FloatingPopup[];
  shakeOffset: Vec2;
  burnFlashAlpha: number;
  timeSec: number;
  /** Living egg face expression + gaze target in egg-local coords */
  expression: EggExpression;
  gazeLocal: Vec2;
  /** Kitchen fly (langaw) distraction */
  fly: KitchenFlyState;
  /** Custom illustrated pinching hand cursor */
  handCursor: HandCursorState;
  /** 0..1 progress of egg dropping from steaming boiling pot onto chopping board */
  introProgress: number;
  /** 0..1 continuous hold heat buildup on active shard (>0.5 shows orange-red warning glow) */
  burnProgress: number;
}

const INK_COLOR = '#2B211A';

function tracePoly(ctx: CanvasRenderingContext2D, poly: readonly Vec2[]): void {
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i].x, poly[i].y);
  }
  ctx.closePath();
}

/**
 * Tactile Illustrated Kitchen 2.5D Canvas Renderer.
 * Warm espresso ink outlines (#2B211A), matte dark-warm countertop (#2B221D -> #3A2E27),
 * glossy cel-shaded egg white & yolk, speckled Voronoi shards, Bezier membrane strands,
 * and Meaty Shell Pile along the bottom counter ledge.
 */
export function renderScene(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  const { width, height, eggCenter, eggScale, floorY, shakeOffset } = state;

  ctx.save();
  // Clean illustrated Filipino kitchen countertop (tiles, boiling pot, chopping board)
  drawCountertop(ctx, width, height, eggCenter, eggScale, floorY, state.timeSec);

  // Apply directional screenshake to interactive tabletop world
  ctx.translate(shakeOffset.x, shakeOffset.y);

  // Steam wisps behind & around egg (Hot Pot mode)
  drawSteam(ctx, state.steam);

  // Egg contact shadow on countertop
  drawEggShadow(ctx, state);

  // Egg assembly (Layer 0 Yolk -> Layer 1 Egg White -> Layer 2 Shards & Strands)
  if (state.phase === 'pancaked') {
    drawPancakedEgg(ctx, state);
  } else {
    drawEggAssembly(ctx, state);
  }

  // Phase 1 Press-and-Hold charge ring or first-visit signifier
  if (state.phase === 'ready') {
    drawReadyHint(ctx, eggCenter, eggScale, state.metrics.ry, state.timeSec, state.hairlinePoint !== null);
  } else if (state.phase === 'charging' && state.charge > 0.02) {
    drawChargeMeter(ctx, eggCenter, eggScale, state.metrics.ry, state.charge);
  } else if (state.phase === 'peeling') {
    drawPeelSignifiers(ctx, state);
  }

  // Meaty Shell Pile along the bottom counter ledge
  drawShellPile(ctx, state.pileItems);

  // Wet rip droplets
  drawDroplets(ctx, state.droplets);

  // Buzzing Kitchen Fly (Langaw) distraction
  if (state.fly.active) {
    drawKitchenFly(ctx, state.fly, state.timeSec);
  }

  // Floating -X.X% rip popups
  drawPopups(ctx, state.popups);

  ctx.restore();

  // Custom illustrated kitchen hand cursor (drawn on top, unshaken)
  if (state.handCursor.visible) {
    drawKitchenHandCursor(ctx, state.handCursor);
  }

  // Hot Pot burn vignette flash (screen-space, unshaken)
  if (state.burnFlashAlpha > 0.01) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.2,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    grad.addColorStop(0, 'rgba(214, 59, 47, 0)');
    grad.addColorStop(1, `rgba(214, 59, 47, ${(state.burnFlashAlpha * 0.55).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

/**
 * Renders ONLY the surviving egg (or pancaked splat) onto a transparent canvas
 * so cardComposer.ts can stamp it cleanly onto the garlic rice (sinangag) plate.
 */
export function renderEggSnapshotOnly(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  ctx.clearRect(0, 0, state.width, state.height);
  if (state.phase === 'pancaked') {
    drawPancakedEgg(ctx, state);
  } else {
    drawEggAssembly(ctx, state);
  }
}

function drawCountertop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  eggCenter: Vec2,
  eggScale: number,
  floorY: number,
  timeSec: number,
): void {
  const backsplashH = Math.min(188, height * 0.23);

  // 1. Matte dark-warm kitchen tile backsplash at top
  const wallBg = ctx.createLinearGradient(0, 0, 0, backsplashH);
  wallBg.addColorStop(0, '#231B16');
  wallBg.addColorStop(1, '#332720');
  ctx.fillStyle = wallBg;
  ctx.fillRect(0, 0, width, backsplashH);

  // Subtle subway tile grid
  const tileW = 54;
  const tileH = 26;
  ctx.strokeStyle = 'rgba(22, 15, 11, 0.42)';
  ctx.lineWidth = 1.6;
  for (let row = 0; row * tileH < backsplashH; row++) {
    const y = row * tileH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    const offset = row % 2 === 0 ? 0 : tileW * 0.5;
    for (let x = -offset; x < width; x += tileW) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, Math.min(backsplashH, y + tileH));
      ctx.stroke();
    }
  }

  // 2. Matte stone/slate kitchen countertop below backsplash
  const bg = ctx.createLinearGradient(0, backsplashH, 0, height);
  bg.addColorStop(0, '#362B24');
  bg.addColorStop(0.55, '#2E241E');
  bg.addColorStop(1, '#231B17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, backsplashH, width, height - backsplashH);

  // Crisp counter backsplash seam
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, backsplashH);
  ctx.lineTo(width, backsplashH);
  ctx.stroke();

  // 3. Steaming stainless boiling pot peeking from top-left of counter
  ctx.save();
  const potCx = 32;
  const potCy = backsplashH + 14;
  // Pot rim shadow
  ctx.beginPath();
  ctx.arc(potCx + 6, potCy + 8, 74, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 9, 6, 0.35)';
  ctx.fill();
  // Stainless steel pot rim
  ctx.beginPath();
  ctx.arc(potCx, potCy, 72, 0, Math.PI * 2);
  ctx.fillStyle = '#7E858C';
  ctx.fill();
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  // Hot bubbling water inside pot
  ctx.beginPath();
  ctx.arc(potCx, potCy, 60, 0, Math.PI * 2);
  ctx.fillStyle = '#4B6373';
  ctx.fill();
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Animated boiling water bubbles
  for (let i = 0; i < 4; i++) {
    const bt = (timeSec * 1.4 + i * 0.27) % 1;
    const bx = potCx + 10 + Math.cos(i * 2.1) * 28;
    const by = potCy + 6 + Math.sin(i * 1.7) * 24;
    ctx.beginPath();
    ctx.arc(bx, by, 3 + bt * 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(235, 248, 255, ${((1 - bt) * 0.65).toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();

  // 4. Folded striped kitchen towel peeking at top-right of counter
  ctx.save();
  ctx.translate(width - 18, backsplashH + 34);
  ctx.rotate(0.14);
  ctx.beginPath();
  ctx.roundRect(-64, -22, 92, 128, 12);
  ctx.fillStyle = '#C9B39B';
  ctx.fill();
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Red/terracotta towel accent stripes
  ctx.fillStyle = '#B84A3E';
  ctx.fillRect(-52, -20, 10, 124);
  ctx.fillRect(-34, -20, 5, 124);
  ctx.restore();

  // 5. Warm illustrated wooden chopping board centered under the egg
  const boardW = Math.min(width - 42, 310 * eggScale);
  const boardH = Math.min(height * 0.48, 355 * eggScale);
  const bx = eggCenter.x - boardW * 0.5;
  const by = eggCenter.y - boardH * 0.5 + 8 * eggScale;

  ctx.save();
  // Board drop shadow
  ctx.beginPath();
  ctx.roundRect(bx + 6, by + 10, boardW, boardH, 28);
  ctx.fillStyle = 'rgba(14, 9, 6, 0.38)';
  ctx.fill();

  // Wooden board body
  const woodGrad = ctx.createLinearGradient(bx, by, bx + boardW, by + boardH);
  woodGrad.addColorStop(0, '#6B4C35');
  woodGrad.addColorStop(0.5, '#593E2B');
  woodGrad.addColorStop(1, '#4A3323');
  ctx.beginPath();
  ctx.roundRect(bx, by, boardW, boardH, 26);
  ctx.fillStyle = woodGrad;
  ctx.fill();

  // Subtle wood grain lines clipped inside board
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(38, 24, 15, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 5; i++) {
    const gx = bx + (boardW / 6) * i;
    ctx.beginPath();
    ctx.moveTo(gx, by);
    ctx.bezierCurveTo(gx + 6, by + boardH * 0.35, gx - 6, by + boardH * 0.7, gx, by + boardH);
    ctx.stroke();
  }
  ctx.restore();

  // Board outline + handle hole at top
  ctx.beginPath();
  ctx.roundRect(bx, by, boardW, boardH, 26);
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 3.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(eggCenter.x - 24, by + 14, 48, 12, 6);
  ctx.fillStyle = '#2E241E';
  ctx.fill();
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // Soft warm overhead kitchen lamp pool centered on the egg
  const lamp = ctx.createRadialGradient(
    eggCenter.x,
    eggCenter.y - 24,
    18,
    eggCenter.x,
    eggCenter.y,
    Math.max(width, height) * 0.56,
  );
  lamp.addColorStop(0, 'rgba(255, 224, 185, 0.14)');
  lamp.addColorStop(0.55, 'rgba(255, 200, 150, 0.04)');
  lamp.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, width, height);

  // Subtle counter ledge line where discarded shells accumulate
  const ledgeY = floorY - 38;
  const ledge = ctx.createLinearGradient(0, ledgeY, 0, height);
  ledge.addColorStop(0, 'rgba(20, 14, 11, 0)');
  ledge.addColorStop(0.35, 'rgba(20, 14, 11, 0.28)');
  ledge.addColorStop(1, 'rgba(15, 10, 8, 0.45)');
  ctx.fillStyle = ledge;
  ctx.fillRect(0, ledgeY, width, height - ledgeY);
}

function drawEggShadow(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  const { eggCenter, eggScale, metrics, charge, phase } = state;
  const lift = phase === 'charging' ? charge * 36 : 0;
  const shadowScale = Math.max(0.65, 1 - lift / 120);
  const shadowAlpha = Math.max(0.18, 0.42 - lift / 160);

  ctx.save();
  ctx.translate(eggCenter.x + 8 * eggScale, eggCenter.y + (metrics.ry * 0.86) * eggScale);
  ctx.scale(shadowScale, shadowScale);
  ctx.beginPath();
  ctx.ellipse(0, 0, metrics.rx * 0.96 * eggScale, metrics.rx * 0.34 * eggScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(18, 12, 9, ${shadowAlpha.toFixed(3)})`;
  ctx.fill();
  ctx.restore();
}

function drawEggAssembly(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  const { eggCenter, eggScale, metrics, spring, phase, charge, timeSec, introProgress } = state;

  // Smooth 0.5s arc from the steaming boiling pot (top-left) onto the wooden chopping board!
  const p = Math.max(0, Math.min(1, introProgress));
  const ease = 1 - Math.pow(1 - p, 3);
  const introOffsetX = (1 - ease) * (-eggCenter.x + 56);
  const introOffsetY = (1 - ease) * (-eggCenter.y * 0.58) - Math.sin(p * Math.PI) * 72 * (1 - p * 0.3);
  const introRot = (1 - ease) * -0.55;

  // Lift egg upward and add subtle tension wobble while charging slam
  const liftY = phase === 'charging' ? -charge * 44 * eggScale : 0;
  const wobble =
    phase === 'charging'
      ? Math.sin(timeSec * (24 + charge * 32)) * (0.015 + charge * 0.055)
      : 0;

  ctx.save();
  ctx.translate(eggCenter.x + introOffsetX, eggCenter.y + introOffsetY + liftY);
  ctx.rotate(spring.tilt + wobble + introRot);
  ctx.scale(eggScale * spring.scaleX, eggScale * spring.scaleY);

  // Layer 0: Warm-orange 2.5D Yolk Core (visible through carved egg-white craters)
  drawYolkCore(ctx, metrics);

  // Layer 1: Offscreen carved Egg White canvas
  ctx.drawImage(
    state.eggWhiteCanvas,
    -EGG_WHITE_CANVAS_W * 0.5,
    -EGG_WHITE_CANVAS_H * 0.5,
  );

  // Living Egg Face (drawn ON the egg underneath the shell, so peeling uncovers it
  // and ripping the white leaves its traumatized eyes floating on the bare yellow yolk!)
  drawLivingEggFace(ctx, state.expression, state.gazeLocal, state.timeSec, state.charge);

  // Outer warm espresso ink contour around egg silhouette
  tracePoly(ctx, metrics.contour);
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 4.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Layer 2: Shell (intact before crack, Voronoi shards after crack)
  if (phase === 'ready' || phase === 'charging') {
    drawIntactShell(ctx, state);
    // Show the punchably smug face RIGHT ON the intact egg so players want to smash it on sight!
    const shellExpr: EggExpression =
      phase === 'charging'
        ? state.charge > 0.72
          ? 'panic'
          : 'nervous'
        : 'smug';
    drawLivingEggFace(
      ctx,
      shellExpr,
      state.gazeLocal,
      state.timeSec,
      state.charge,
    );
  } else {
    drawVoronoiShards(ctx, state);
  }

  ctx.restore();
}

function drawYolkCore(
  ctx: CanvasRenderingContext2D,
  metrics: EggMetrics,
): void {
  const { yolkCenter, yolkRx, yolkRy } = metrics;

  ctx.save();
  // Recessed inner egg cavity shadow behind yolk
  tracePoly(ctx, metrics.contour);
  ctx.fillStyle = '#3D2E25';
  ctx.fill();

  // Rich boiled egg yolk core
  ctx.beginPath();
  ctx.ellipse(yolkCenter.x, yolkCenter.y, yolkRx, yolkRy, 0, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(
    yolkCenter.x - yolkRx * 0.25,
    yolkCenter.y - yolkRy * 0.28,
    6,
    yolkCenter.x,
    yolkCenter.y,
    yolkRx * 1.15,
  );
  grad.addColorStop(0, '#FFD452');
  grad.addColorStop(0.55, '#FFB82E');
  grad.addColorStop(0.88, '#E87A14');
  grad.addColorStop(1, '#B8540A');
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle matte yolk texture highlight
  ctx.beginPath();
  ctx.ellipse(
    yolkCenter.x - yolkRx * 0.28,
    yolkCenter.y - yolkRy * 0.28,
    yolkRx * 0.24,
    yolkRy * 0.16,
    -0.4,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(255, 245, 200, 0.35)';
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(yolkCenter.x, yolkCenter.y, yolkRx, yolkRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(130, 62, 12, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

function drawIntactShell(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  const { metrics, mode, hairlinePoint } = state;

  ctx.save();
  tracePoly(ctx, metrics.contour);
  ctx.clip();

  const grad = ctx.createRadialGradient(
    -metrics.rx * 0.32,
    -metrics.ry * 0.34,
    12,
    12,
    18,
    metrics.ry * 1.25,
  );
  grad.addColorStop(0, '#FFF5E8');
  grad.addColorStop(0.45, mode.shellBaseColor);
  grad.addColorStop(0.85, mode.shellShadowColor);
  grad.addColorStop(1, '#9E7B56');

  ctx.fillStyle = grad;
  ctx.fillRect(-metrics.rx * 1.5, -metrics.ry * 1.2, metrics.rx * 3, metrics.ry * 2.4);

  // Subtle deterministic eggshell speckles on intact shell
  ctx.fillStyle = mode.speckleColor;
  for (let i = 0; i < 24; i++) {
    const a = i * 2.3999632;
    const r = Math.sqrt((i + 0.5) / 24) * 0.85;
    const sx = Math.cos(a) * metrics.rx * r;
    const sy = Math.sin(a) * metrics.ry * r;
    ctx.globalAlpha = 0.14 + (i % 4) * 0.05;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.3 + (i % 3) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Glossy shell highlight
  ctx.save();
  ctx.translate(-metrics.rx * 0.36, -metrics.ry * 0.34);
  ctx.rotate(-0.4);
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 38, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.fill();
  ctx.restore();

  // If player tapped too softly, draw a tiny hairline dent/crack
  if (hairlinePoint) {
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hairlinePoint.x - 14, hairlinePoint.y - 6);
    ctx.lineTo(hairlinePoint.x, hairlinePoint.y);
    ctx.lineTo(hairlinePoint.x + 16, hairlinePoint.y + 8);
    ctx.moveTo(hairlinePoint.x, hairlinePoint.y);
    ctx.lineTo(hairlinePoint.x - 5, hairlinePoint.y + 15);
    ctx.stroke();
  }

  ctx.restore();

  // Bold warm espresso ink outline
  tracePoly(ctx, metrics.contour);
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawVoronoiShards(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  const { shards, activeShardId, metrics, mode, strands } = state;

  // Shared lighting gradient in egg-local space so intact shards look seamless
  const shellGrad = ctx.createRadialGradient(
    -metrics.rx * 0.32,
    -metrics.ry * 0.34,
    12,
    12,
    18,
    metrics.ry * 1.25,
  );
  shellGrad.addColorStop(0, '#FFF5E8');
  shellGrad.addColorStop(0.45, mode.shellBaseColor);
  shellGrad.addColorStop(0.85, mode.shellShadowColor);
  shellGrad.addColorStop(1, '#9E7B56');

  let activeShard: Shard | null = null;

  // 1. Draw all resting attached shards first
  for (const shard of shards) {
    if (shard.removed) continue;
    if (shard.id === activeShardId) {
      activeShard = shard;
      continue;
    }
    drawSingleShard(ctx, shard, shellGrad, mode, false);
  }

  // 2. Draw Bezier membrane tension strands under the actively dragged shard
  if (activeShard && strands.length > 0) {
    drawMembraneStrands(ctx, strands);
  }

  // 3. Draw actively dragged shard lifted on top
  if (activeShard) {
    drawSingleShard(ctx, activeShard, shellGrad, mode, true, state.burnProgress);
  }
}

function drawSingleShard(
  ctx: CanvasRenderingContext2D,
  shard: Shard,
  shellGrad: CanvasGradient,
  mode: EggModeConfig,
  isActive: boolean,
  burnProgress = 0,
): void {
  const dx = shard.dragOffset.x;
  const dy = shard.dragOffset.y;
  const isLifted = isActive || Math.hypot(dx, dy) > 0.8;

  ctx.save();
  if (isLifted) {
    ctx.translate(shard.centroid.x + dx, shard.centroid.y + dy);
    const liftScale = isActive ? 1.045 : 1.015;
    ctx.scale(liftScale, liftScale);
    ctx.translate(-shard.centroid.x, -shard.centroid.y);
  }

  // Soft shadow beneath lifted/dragged shard
  if (isLifted) {
    ctx.save();
    ctx.translate(4, 7);
    tracePoly(ctx, shard.polygon);
    ctx.fillStyle = 'rgba(22, 14, 10, 0.34)';
    ctx.fill();
    ctx.restore();
  }

  // Fill shard + 0.5px same-fill stroke to eliminate 1px anti-aliasing seams
  tracePoly(ctx, shard.polygon);
  ctx.fillStyle = shellGrad;
  ctx.fill();
  ctx.strokeStyle = mode.shellBaseColor;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Speckles clipped inside shard
  ctx.save();
  tracePoly(ctx, shard.polygon);
  ctx.clip();
  ctx.fillStyle = mode.speckleColor;
  for (const sp of shard.speckles) {
    ctx.globalAlpha = sp.alpha;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Subtle amber/pink strain tint when membrane is dangerously stretched
  if (shard.strain > 0.18) {
    tracePoly(ctx, shard.polygon);
    ctx.fillStyle = `rgba(214, 59, 47, ${((shard.strain - 0.18) * 0.24).toFixed(3)})`;
    ctx.fill();
  }

  // Readable Hot Pot heat-burn telegraph glow starting at 50% of hold limit
  if (isActive && burnProgress > 0.5) {
    const heat = (burnProgress - 0.5) / 0.5; // 0..1
    tracePoly(ctx, shard.polygon);
    ctx.fillStyle = `rgba(255, 110, 38, ${(heat * 0.36).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 136, 46, ${(0.45 + heat * 0.5).toFixed(3)})`;
    ctx.lineWidth = 5 + heat * 4;
    ctx.stroke();
  }

  // Crisp crack outline in warm espresso ink
  tracePoly(ctx, shard.polygon);
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = isActive ? 3.2 : shard.isMicro ? 2.4 : 2.1;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Subtle rim glint on micro-shards so attentive players can spot them fairly
  if (shard.isMicro && !isActive) {
    ctx.beginPath();
    ctx.arc(shard.centroid.x, shard.centroid.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fill();
  }

  ctx.restore();
}

function drawMembraneStrands(
  ctx: CanvasRenderingContext2D,
  strands: readonly MembraneStrand[],
): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of strands) {
    const t = Math.max(0, Math.min(1, s.tension));
    // Thickness thins as tension climbs toward snap
    const width = Math.max(1.2, 4.4 - t * 2.6);
    const r = Math.round(252 + t * 3);
    const g = Math.round(245 - t * 90);
    const b = Math.round(234 - t * 115);

    ctx.beginPath();
    ctx.moveTo(s.from.x, s.from.y);
    ctx.quadraticCurveTo(s.control.x, s.control.y, s.to.x, s.to.y);
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.55 + t * 0.4).toFixed(3)})`;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

function drawReadyHint(
  ctx: CanvasRenderingContext2D,
  eggCenter: Vec2,
  eggScale: number,
  eggRy: number,
  timeSec: number,
  tappedTooSoft: boolean,
): void {
  // Animated pulsing touch/hold ring directly on the egg
  const ringT = (timeSec * 0.9) % 1;
  const ringR = (18 + ringT * 30) * eggScale;
  ctx.save();
  ctx.beginPath();
  ctx.arc(eggCenter.x, eggCenter.y + 8 * eggScale, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 184, 46, ${((1 - ringT) * 0.65).toFixed(3)})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  const pulse = 0.88 + Math.sin(timeSec * 3.8) * 0.12;
  const y = eggCenter.y + eggRy * eggScale + 30 * eggScale;
  const label = tappedTooSoft
    ? 'HOLD LONGER · RELEASE IN GREEN'
    : 'HOLD EGG → RELEASE IN GREEN';

  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(label).width;
  const pw = tw + 24;
  const ph = 28;
  ctx.beginPath();
  ctx.roundRect(eggCenter.x - pw * 0.5, y - ph * 0.5, pw, ph, 14);
  ctx.fillStyle = 'rgba(43, 33, 26, 0.9)';
  ctx.fill();
  ctx.strokeStyle = tappedTooSoft ? '#FFB82E' : 'rgba(230, 201, 168, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tappedTooSoft ? '#FFB82E' : '#FFFDF7';
  ctx.fillText(label, eggCenter.x, y + 0.5);
  ctx.restore();
}

function drawPeelSignifiers(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  const { shards, activeShardId, eggCenter, eggScale, timeSec } = state;

  // 1. Live "EASE UP!" save-window cue when membrane strain is high
  if (activeShardId !== null) {
    const active = shards.find((s) => s.id === activeShardId);
    if (active && !active.isMicro && active.strain > 0.36) {
      const wx = eggCenter.x + (active.centroid.x + active.dragOffset.x) * eggScale;
      const wy = eggCenter.y + (active.centroid.y + active.dragOffset.y) * eggScale - 34 * eggScale;
      ctx.save();
      ctx.font = '900 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = INK_COLOR;
      ctx.strokeText('EASE UP!', wx, wy);
      ctx.fillStyle = active.strain > 0.72 ? '#FF5A4E' : '#FFB82E';
      ctx.fillText('EASE UP!', wx, wy);
      ctx.restore();
    }
    return;
  }

  // 2. First-shard drag hint (vanishes as soon as any shard is peeled)
  const anyRemoved = shards.some((s) => s.removed);
  if (anyRemoved || shards.length === 0) return;

  const y = eggCenter.y + state.metrics.ry * eggScale + 30 * eggScale;
  const slide = Math.sin(timeSec * 3.4) * 6;
  const label = 'DRAG SHELL OFF SLOWLY →';

  ctx.save();
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(label).width;
  const pw = tw + 24;
  const ph = 26;
  ctx.beginPath();
  ctx.roundRect(eggCenter.x - pw * 0.5 + slide * 0.35, y - ph * 0.5, pw, ph, 13);
  ctx.fillStyle = 'rgba(43, 33, 26, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 184, 46, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFDF7';
  ctx.fillText(label, eggCenter.x + slide * 0.35, y + 0.5);
  ctx.restore();
}

function drawChargeMeter(
  ctx: CanvasRenderingContext2D,
  eggCenter: Vec2,
  eggScale: number,
  eggRy: number,
  charge: number,
): void {
  const barW = 160 * eggScale;
  const barH = 14 * eggScale;
  const x = eggCenter.x - barW * 0.5;
  const y = eggCenter.y + eggRy * eggScale + 26 * eggScale;
  const radius = barH * 0.5;

  ctx.save();
  // Zone micro-labels above the bar
  ctx.font = '800 10px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'center';
  ctx.fillStyle = charge >= 0.24 && charge <= 0.8 ? '#7ED97B' : 'rgba(255, 253, 247, 0.78)';
  ctx.fillText('CRACK!', x + barW * 0.52, y - 4);
  ctx.fillStyle = charge > 0.8 ? '#FF5A4E' : 'rgba(255, 110, 96, 0.72)';
  ctx.fillText('SMASH', x + barW * 0.91, y - 4);

  // Background track
  ctx.beginPath();
  ctx.roundRect(x, y, barW, barH, radius);
  ctx.fillStyle = 'rgba(24, 17, 13, 0.82)';
  ctx.fill();

  // Sweet-spot band (24% -> 80%)
  ctx.fillStyle = 'rgba(130, 208, 128, 0.38)';
  ctx.fillRect(x + barW * 0.24, y + 1.5, barW * 0.56, barH - 3);

  // Danger zone band (80% -> 100%)
  ctx.fillStyle = 'rgba(214, 59, 47, 0.45)';
  ctx.fillRect(x + barW * 0.8, y + 1.5, barW * 0.2 - 2, barH - 3);

  // Live fill bar (linear)
  const fillW = Math.max(barH * 0.6, barW * Math.min(1, charge));
  const fillColor =
    charge < 0.24 ? '#E6C9A8' : charge <= 0.8 ? '#7ED97B' : '#E5483A';
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 1.5, Math.max(0, fillW - 3), barH - 3, radius);
  ctx.fillStyle = fillColor;
  ctx.fill();

  // Ink border
  ctx.beginPath();
  ctx.roundRect(x, y, barW, barH, radius);
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

function drawPancakedEgg(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
): void {
  const { eggCenter, eggScale, mode } = state;

  ctx.save();
  ctx.translate(eggCenter.x, eggCenter.y + 18 * eggScale);
  ctx.scale(eggScale, eggScale);

  // Flattened splat of shredded egg white
  ctx.beginPath();
  ctx.ellipse(0, 0, 148, 56, -0.05, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFDF7';
  ctx.fill();
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Secondary splat blobs
  const blobs = [
    { x: -102, y: 22, rx: 38, ry: 18 },
    { x: 112, y: -12, rx: 32, ry: 15 },
    { x: 54, y: 36, rx: 28, ry: 14 },
  ];
  for (const b of blobs) {
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.rx, b.ry, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFDF7';
    ctx.fill();
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Smashed yolk puddle
  ctx.beginPath();
  ctx.ellipse(10, 4, 68, 30, 0.08, 0, Math.PI * 2);
  const yGrad = ctx.createRadialGradient(-8, -4, 4, 10, 4, 72);
  yGrad.addColorStop(0, '#FFD452');
  yGrad.addColorStop(0.65, '#FFB82E');
  yGrad.addColorStop(1, '#E87A14');
  ctx.fillStyle = yGrad;
  ctx.fill();
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Crushed shell bits embedded in the mess
  const scraps = [
    { x: -58, y: -12, r: 0.4, s: 18 },
    { x: 74, y: 10, r: -0.5, s: 16 },
    { x: -16, y: 24, r: 0.9, s: 14 },
    { x: 32, y: -22, r: -0.2, s: 15 },
  ];
  for (const sc of scraps) {
    ctx.save();
    ctx.translate(sc.x, sc.y);
    ctx.rotate(sc.r);
    ctx.beginPath();
    ctx.moveTo(-sc.s, -sc.s * 0.4);
    ctx.lineTo(sc.s * 0.8, -sc.s * 0.6);
    ctx.lineTo(sc.s * 0.6, sc.s * 0.7);
    ctx.lineTo(-sc.s * 0.7, sc.s * 0.5);
    ctx.closePath();
    ctx.fillStyle = mode.shellBaseColor;
    ctx.fill();
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }

  // Dizzy X_X eyes on the smashed yolk
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const ex of [-14, 28]) {
    ctx.beginPath();
    ctx.moveTo(ex - 7, -6);
    ctx.lineTo(ex + 7, 8);
    ctx.moveTo(ex + 7, -6);
    ctx.lineTo(ex - 7, 8);
    ctx.stroke();
  }

  ctx.restore();
}

function drawShellPile(
  ctx: CanvasRenderingContext2D,
  items: readonly ShellPileItem[],
): void {
  for (const item of items) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.angle);

    // Subtle ground contact shadow
    ctx.save();
    ctx.translate(2, 4);
    tracePoly(ctx, item.polygon);
    ctx.fillStyle = 'rgba(15, 10, 7, 0.32)';
    ctx.fill();
    ctx.restore();

    // MEATY SHELL PILE PUNCHLINE:
    // Draw the torn egg-white chunk visibly glued to the underside of the shell!
    if (item.tornWhitePolygon) {
      ctx.save();
      ctx.translate(3, 4);
      tracePoly(ctx, item.tornWhitePolygon);
      ctx.fillStyle = '#FFFDF7';
      ctx.fill();
      ctx.strokeStyle = INK_COLOR;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Glossy wet highlight on the torn egg-white slab
      ctx.beginPath();
      ctx.arc(-2, -1, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
      ctx.restore();
    }

    // Shell shard on top
    tracePoly(ctx, item.polygon);
    ctx.fillStyle = item.shellColor;
    ctx.fill();
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Speckles on discarded shell
    ctx.save();
    tracePoly(ctx, item.polygon);
    ctx.clip();
    ctx.fillStyle = '#7D5A3E';
    for (const sp of item.speckles) {
      ctx.globalAlpha = sp.alpha;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }
}

function drawDroplets(
  ctx: CanvasRenderingContext2D,
  droplets: readonly DropletParticle[],
): void {
  ctx.save();
  for (const d of droplets) {
    ctx.globalAlpha = Math.max(0, d.alpha);
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = d.color;
    ctx.fill();
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawSteam(
  ctx: CanvasRenderingContext2D,
  steam: readonly SteamParticle[],
): void {
  ctx.save();
  for (const s of steam) {
    const t = s.life / s.maxLife;
    const alpha = Math.sin(t * Math.PI) * 0.2;
    if (alpha <= 0.005) continue;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * (0.7 + t * 0.7), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 248, 240, ${alpha.toFixed(3)})`;
    ctx.fill();
  }
  ctx.restore();
}

function drawPopups(
  ctx: CanvasRenderingContext2D,
  popups: readonly FloatingPopup[],
): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of popups) {
    const t = p.life / p.maxLife;
    const alpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
    const scale = t < 0.14 ? 0.75 + (t / 0.14) * 0.38 : 1.05;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.font = '900 22px system-ui, -apple-system, sans-serif';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = INK_COLOR;
    ctx.lineJoin = 'round';
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Living Egg Face ("Block Puzzle" guilty-empathy twist).
 * Positioned slightly above yolk center so eyes end up floating on the bare yolk
 * if you rip the egg white off!
 */
function drawLivingEggFace(
  ctx: CanvasRenderingContext2D,
  expression: EggExpression,
  gazeLocal: Vec2,
  timeSec: number,
  charge: number,
): void {
  const fy = -6;
  const eyeOffsetX = 24;
  const gazeMag = Math.hypot(gazeLocal.x, gazeLocal.y) || 1;
  const lookX = (gazeLocal.x / gazeMag) * Math.min(4.2, gazeMag * 0.04);
  const lookY = (gazeLocal.y / gazeMag) * Math.min(3.8, gazeMag * 0.04);

  ctx.save();
  ctx.translate(0, fy);
  ctx.strokeStyle = INK_COLOR;
  ctx.fillStyle = INK_COLOR;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (expression === 'agony') {
    // Screaming >_< agony on rip!
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-eyeOffsetX - 9, -8);
    ctx.lineTo(-eyeOffsetX + 4, 0);
    ctx.lineTo(-eyeOffsetX - 9, 8);
    ctx.moveTo(eyeOffsetX + 9, -8);
    ctx.lineTo(eyeOffsetX - 4, 0);
    ctx.lineTo(eyeOffsetX + 9, 8);
    ctx.stroke();

    // Open screaming mouth
    ctx.beginPath();
    ctx.ellipse(0, 22, 13, 16, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#B8332A';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (expression === 'dead-inside') {
    // Hollow thousand-yard stare (•_•) on bare yolk survivor
    for (const ex of [-eyeOffsetX, eyeOffsetX]) {
      ctx.beginPath();
      ctx.arc(ex, 0, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, 0, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = INK_COLOR;
      ctx.fill();
    }
    // Flat deadpan mouth
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-11, 22);
    ctx.lineTo(11, 22);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (expression === 'panic') {
    // Wide trembling O_O eyes + wavy scared mouth + sweat drop
    const jitter = Math.sin(timeSec * 48) * (1.2 + charge * 1.6);
    for (const ex of [-eyeOffsetX, eyeOffsetX]) {
      ctx.beginPath();
      ctx.arc(ex + jitter, 0, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex + jitter + lookX * 0.7, lookY * 0.7, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = INK_COLOR;
      ctx.fill();
    }

    // Trembling O mouth
    ctx.beginPath();
    ctx.ellipse(0, 22, 8, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = INK_COLOR;
    ctx.fill();

    // Animated blue sweat drop
    const dropY = -20 + ((timeSec * 22) % 14);
    ctx.beginPath();
    ctx.moveTo(42, dropY - 9);
    ctx.quadraticCurveTo(49, dropY + 2, 42, dropY + 7);
    ctx.quadraticCurveTo(35, dropY + 2, 42, dropY - 9);
    ctx.fillStyle = '#6BC5F8';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 'smug' (Anya "Heh" x Squidward punchable half-lidded smirk) or 'nervous'
  if (expression === 'smug') {
    for (const ex of [-eyeOffsetX, eyeOffsetX]) {
      // Full eyeball
      ctx.beginPath();
      ctx.ellipse(ex, 1, 11.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();

      // Side-eye pupil tracking player's finger condescendingly
      ctx.beginPath();
      ctx.arc(ex + lookX * 1.15, 2.5 + lookY * 0.6, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = INK_COLOR;
      ctx.fill();

      // Heavy half-lidded drooping upper eyelid (classic punchable smug look!)
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, 1, 11.5, 9.5, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#EBD3B5';
      ctx.fillRect(ex - 14, -12, 28, 13.5);
      ctx.restore();

      // Thick heavy lid slash line
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(ex - 12, 1.2);
      ctx.lineTo(ex + 12, 1.2);
      ctx.stroke();
    }

    // Asymmetrical cocked eyebrow (left flat, right arched high: "really?")
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-eyeOffsetX - 11, -11);
    ctx.lineTo(-eyeOffsetX + 9, -9);
    ctx.moveTo(eyeOffsetX - 9, -11);
    ctx.quadraticCurveTo(eyeOffsetX + 2, -21, eyeOffsetX + 12, -13);
    ctx.stroke();

    // Sharp asymmetrical diagonal smirk pulled way up on right + tiny smug dimple & fang
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-14, 24);
    ctx.quadraticCurveTo(4, 26, 20, 14);
    ctx.stroke();

    // Smug cheek dimple tick at corner of smirk
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(18, 10);
    ctx.lineTo(24, 15);
    ctx.stroke();

    // Tiny cheeky white snaggletooth poking over the smirk
    ctx.beginPath();
    ctx.moveTo(8, 20);
    ctx.lineTo(13, 18);
    ctx.lineTo(11.5, 25);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
    return;
  }

  // 'nervous' -> Instant pathetic sad/pleading puppy-dog eyes (🥺) when held or peeled!
  for (const ex of [-eyeOffsetX, eyeOffsetX]) {
    // Big glossy sad eyes
    ctx.beginPath();
    ctx.ellipse(ex, 1, 10.5, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();

    // Large watery dark pupil tracking your finger
    ctx.beginPath();
    ctx.arc(ex + lookX * 0.75, 2 + lookY * 0.6, 5.8, 0, Math.PI * 2);
    ctx.fillStyle = INK_COLOR;
    ctx.fill();

    // Big anime/cartoon watery shine highlights
    ctx.beginPath();
    ctx.arc(ex + lookX * 0.75 - 2.4, -0.8 + lookY * 0.6, 2.4, 0, Math.PI * 2);
    ctx.arc(ex + lookX * 0.75 + 2.2, 4.2 + lookY * 0.6, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // Watery tear shimmer at bottom rim of each eye
    ctx.beginPath();
    ctx.arc(ex, 8.8, 3.2, 0, Math.PI);
    ctx.fillStyle = 'rgba(107, 197, 248, 0.85)';
    ctx.fill();
  }

  // Upturned pleading worried eyebrows (/ \)
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-eyeOffsetX - 11, -9);
  ctx.quadraticCurveTo(-eyeOffsetX - 2, -13, -eyeOffsetX + 8, -16);
  ctx.moveTo(eyeOffsetX + 11, -9);
  ctx.quadraticCurveTo(eyeOffsetX + 2, -13, eyeOffsetX - 8, -16);
  ctx.stroke();

  // Tiny trembling sad pouty frown
  const quiver = Math.sin(timeSec * 22) * 0.9;
  ctx.beginPath();
  ctx.moveTo(-10, 24 + quiver);
  ctx.quadraticCurveTo(0, 16 - quiver, 10, 24 + quiver);
  ctx.stroke();

  ctx.restore();
}

/**
 * Custom Tactile Illustrated Kitchen pinching hand cursor.
 * Replaces the generic OS arrow on desktop and frames the pinch cleanly.
 */
function drawKitchenHandCursor(
  ctx: CanvasRenderingContext2D,
  hand: HandCursorState,
): void {
  ctx.save();
  ctx.translate(hand.x, hand.y);
  ctx.rotate(hand.pinching ? -0.35 : -0.2);

  const skin = hand.burnedAlpha > 0.1 ? '#F29A8A' : '#F4C7A1';
  const skinShadow = hand.burnedAlpha > 0.1 ? '#D66556' : '#DCA47A';

  // Soft shadow under hand
  ctx.save();
  ctx.translate(4, 6);
  ctx.fillStyle = 'rgba(20, 12, 8, 0.28)';
  ctx.beginPath();
  ctx.ellipse(14, 16, 16, 13, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Palm
  ctx.beginPath();
  ctx.ellipse(15, 18, 13, 14, 0.2, 0, Math.PI * 2);
  ctx.fillStyle = skinShadow;
  ctx.fill();
  ctx.stroke();

  if (hand.pinching) {
    // Pinched index finger + thumb gripping the shard tip at (0, 0)
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.quadraticCurveTo(4, -2, 0, 0);
    ctx.quadraticCurveTo(6, 7, 13, 13);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(7, 20);
    ctx.quadraticCurveTo(-1, 13, 1, 3);
    ctx.quadraticCurveTo(8, 10, 13, 18);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
  } else {
    // Open poised index finger + thumb ready to pinch
    ctx.beginPath();
    ctx.moveTo(11, 10);
    ctx.quadraticCurveTo(3, -5, -1, -2);
    ctx.quadraticCurveTo(0, 6, 10, 14);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(8, 22);
    ctx.quadraticCurveTo(-3, 18, -3, 10);
    ctx.quadraticCurveTo(5, 11, 12, 18);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
  }

  // Wet/slippery droplet glint on hand after ripping egg white
  if (hand.wetAlpha > 0.08) {
    ctx.fillStyle = `rgba(130, 215, 255, ${(hand.wetAlpha * 0.9).toFixed(3)})`;
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 1.4;
    for (const [dx, dy] of [
      [18, 12],
      [22, 22],
    ]) {
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawKitchenFly(
  ctx: CanvasRenderingContext2D,
  fly: KitchenFlyState,
  timeSec: number,
): void {
  const wingFlap = fly.landed ? 0.15 : Math.sin(timeSec * 65) * 0.65;
  const heading = Math.atan2(fly.vy, fly.vx);

  ctx.save();
  ctx.translate(fly.x, fly.y);

  // Subtle swat-target pulse ring so players know they can tap it away
  if (!fly.swatted) {
    const pulse = 15 + Math.sin(timeSec * 12) * 3;
    ctx.beginPath();
    ctx.arc(0, 0, pulse, 0, Math.PI * 2);
    ctx.strokeStyle = fly.landed
      ? 'rgba(214, 59, 47, 0.75)'
      : 'rgba(255, 184, 46, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  ctx.rotate(fly.landed ? -0.4 : heading + Math.PI * 0.5);

  // Translucent flapping wings
  ctx.fillStyle = 'rgba(235, 245, 255, 0.78)';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 1.4;

  ctx.save();
  ctx.rotate(-0.5 - wingFlap);
  ctx.beginPath();
  ctx.ellipse(-6, 1, 8, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.rotate(0.5 + wingFlap);
  ctx.beginPath();
  ctx.ellipse(6, 1, 8, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Glossy dark fly body + tiny red eyes
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.5, 7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#1E1A18';
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#D63B2F';
  ctx.beginPath();
  ctx.arc(-2, -5.5, 1.5, 0, Math.PI * 2);
  ctx.arc(2, -5.5, 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
