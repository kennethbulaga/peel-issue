import { pickRandomDiner } from '../data/diners.ts';
import { EGG_MODES } from '../data/eggModes.ts';
import {
  countRemainingMainShards,
  countRemainingMicroShards,
  createEggMetrics,
  createJaggedTearPolygon,
  findShardAtPoint,
  generateEggShards,
  getRemovedShellFraction,
  pointInPolygon,
} from './eggGeometry.ts';
import {
  EGG_WHITE_CANVAS_H,
  EGG_WHITE_CANVAS_W,
  EggWhiteMaskTracker,
} from './maskTracker.ts';
import {
  renderEggSnapshotOnly,
  renderScene,
  type DropletParticle,
  type FloatingPopup,
  type HandCursorState,
  type KitchenFlyState,
  type SteamParticle,
} from './renderer25d.ts';
import { ShellPile } from './shellPile.ts';
import type {
  DinerId,
  EggExpression,
  EggMetrics,
  EggModeConfig,
  EggModeId,
  EggSpringState,
  GamePhase,
  MembraneStrand,
  PeelResult,
  PlayerPersona,
  Shard,
  Vec2,
} from './types.ts';

export type GameAudioCue =
  | 'shell_tap'
  | 'shell_crack'
  | 'peel_clean'
  | 'white_rip'
  | 'hot_sizzle'
  | 'plate_plop'
  | 'crunch_fail'
  | 'mistake_bonk'
  | 'wrong_buzzer'
  | 'sad_trombone'
  | 'fly_buzz'
  | 'egg_squeak';

export interface GameAudioEvent {
  cue: GameAudioCue;
  /** Rising clean-peel streak count for +1 semitone pitch escalation */
  combo?: number;
  /** Normalized intensity 0..1 */
  intensity?: number;
}

export interface GameHudSnapshot {
  mode: EggModeId;
  phase: GamePhase;
  remainingPct: number;
  removedShellPct: number;
  /** Remaining countdown seconds, or null when current level has no timer (Easy) */
  timeLeftSec: number | null;
  canServe: boolean;
  cleanCombo: number;
  ripCount: number;
  microShardsLeft: number;
  lastRipDelta: number;
  /** Increments on each rip so HUD can trigger a shake animation */
  ripTick: number;
}

export interface GameControllerCallbacks {
  onHudUpdate?: (snapshot: GameHudSnapshot) => void;
  onAudioEvent?: (event: GameAudioEvent) => void;
  onRoundComplete?: (result: PeelResult) => void;
}

interface PointerSample {
  x: number;
  y: number;
  t: number;
}

const HIT_STOP_DURATION = 0.06; // 60ms (~4 frames) impact freeze on rip
const CHARGE_RATE = 1 / 1.32; // Linear charge: sweet spot 0.24..0.80, pancake > 0.80

function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore on unsupported browsers
    }
  }
}

/**
 * Pure TypeScript 60 FPS Canvas game controller.
 * Isolates all physics, Voronoi peeling, spring lag, and particle math from React.
 */
export class PeelGameController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly callbacks: GameControllerCallbacks;

  private readonly metrics: EggMetrics;
  private readonly maskTracker: EggWhiteMaskTracker;
  private readonly shellPile: ShellPile;

  private mode: EggModeConfig;
  private phase: GamePhase = 'ready';
  private shards: Shard[] = [];

  // Layout (CSS pixels)
  private width = 390;
  private height = 844;
  private dpr = 1;
  private eggCenter: Vec2 = { x: 195, y: 390 };
  private eggScale = 1;
  private floorY = 740;

  // Phase 1 crack charge
  private charge = 0;
  private chargeImpactLocal: Vec2 = { x: 0, y: 0 };
  private hairlinePoint: Vec2 | null = null;
  private roundStartTimeMs = 0;

  // Phase 2 active drag state
  private activePointerId: number | null = null;
  private activeShardId: number | null = null;
  private activeIsTouch = false;
  private dragStartLocal: Vec2 = { x: 0, y: 0 };
  private dragCurrentLocal: Vec2 = { x: 0, y: 0 };
  private dragHoldMs = 0;
  private pointerHistory: PointerSample[] = [];
  private strands: MembraneStrand[] = [];

  // Juice & FX
  private spring: EggSpringState = {
    scaleX: 1,
    scaleY: 1,
    vx: 0,
    vy: 0,
    tilt: 0,
    vTilt: 0,
  };
  private hitStopTimer = 0;
  private shakeOffset: Vec2 = { x: 0, y: 0 };
  private shakeVel: Vec2 = { x: 0, y: 0 };
  private burnFlashAlpha = 0;
  private droplets: DropletParticle[] = [];
  private steam: SteamParticle[] = [];
  private popups: FloatingPopup[] = [];
  private steamSpawnAccum = 0;

  // Scoring stats
  private cleanCombo = 0;
  private maxCleanCombo = 0;
  private ripCount = 0;
  private lastRipDelta = 0;
  private ripTick = 0;

  // Personality, Diner, Hubris Curse & Custom Hand Cursor
  private dinerId: DinerId = pickRandomDiner();
  private persona: PlayerPersona = 'masc';
  private agonyTimer = 0;
  private gazeLocal: Vec2 = { x: 0, y: 0 };
  private hubrisTriggered = false;
  private handCursor: HandCursorState = {
    visible: false,
    x: 0,
    y: 0,
    pinching: false,
    burnedAlpha: 0,
    wetAlpha: 0,
  };

  // Per-level timer & Langaw distraction
  private peelElapsedSec = 0;
  private lastHudTimerTenth = -1;
  private fly: KitchenFlyState = {
    active: false,
    x: -40,
    y: 220,
    vx: 0,
    vy: 0,
    landed: false,
    swatted: false,
  };
  private flyCooldownSec = 6;
  private flyTargetOffset: Vec2 = { x: 18, y: -22 };
  private crossedBareYolk = false;
  private introProgress = 1;

  // Loop
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private timeSec = 0;
  private destroyed = false;

  constructor(
    canvas: HTMLCanvasElement,
    initialMode: EggModeId = 'hot-pot',
    callbacks: GameControllerCallbacks = {},
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D canvas context');
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.metrics = createEggMetrics();
    this.maskTracker = new EggWhiteMaskTracker(this.metrics);
    this.shellPile = new ShellPile();
    this.mode = EGG_MODES[initialMode];

    this.bindEvents();
    this.resize();
    this.resetRound(initialMode);
    this.startLoop();
  }

  /** Switches difficulty mode and immediately drops a fresh egg (< 0.3s restart). */
  setMode(modeId: EggModeId): void {
    this.resetRound(modeId);
  }

  /** Updates Kuya/Ate persona used for Mama/Papa/Manghod dialogue. */
  setPersona(persona: PlayerPersona): void {
    this.persona = persona;
  }

  /** Drops a fresh egg onto the counter with zero menu round-trip. */
  resetRound(modeId: EggModeId = this.mode.id): void {
    this.mode = EGG_MODES[modeId];
    this.phase = 'ready';
    this.shards = [];
    this.maskTracker.reset();
    this.shellPile.clear();

    this.charge = 0;
    this.hairlinePoint = null;
    this.activePointerId = null;
    this.activeShardId = null;
    this.dragHoldMs = 0;
    this.pointerHistory = [];
    this.strands = [];
    this.droplets = [];
    this.popups = [];
    this.hitStopTimer = 0;
    this.burnFlashAlpha = 0;
    this.cleanCombo = 0;
    this.maxCleanCombo = 0;
    this.ripCount = 0;
    this.lastRipDelta = 0;
    this.roundStartTimeMs = 0;
    this.dinerId = pickRandomDiner(this.dinerId);
    this.agonyTimer = 0;
    this.hubrisTriggered = false;
    this.handCursor.pinching = false;
    this.handCursor.burnedAlpha = 0;
    this.handCursor.wetAlpha = 0;
    this.peelElapsedSec = 0;
    this.lastHudTimerTenth = -1;
    this.fly = {
      active: false,
      x: -40,
      y: 220,
      vx: 0,
      vy: 0,
      landed: false,
      swatted: false,
    };
    this.flyCooldownSec = this.mode.flyIntervalSec > 0 ? 3.5 : 0;
    this.crossedBareYolk = false;
    this.introProgress = 0;

    // Initial steam burst as egg hops out of the boiling pot onto the chopping board
    for (let i = 0; i < 6; i++) {
      this.steam.push({
        x: 42 + (Math.random() - 0.5) * 44,
        y: Math.min(188, this.height * 0.23) + 10,
        vx: 15 + Math.random() * 24,
        vy: -34 - Math.random() * 24,
        r: 14 + Math.random() * 12,
        life: 0,
        maxLife: 1.2 + Math.random() * 0.5,
      });
    }

    // Playful drop-in squash impulse
    this.spring = {
      scaleX: 1.09,
      scaleY: 0.91,
      vx: 0,
      vy: 0,
      tilt: (Math.random() - 0.5) * 0.06,
      vTilt: 0,
    };

    this.emitHud();
  }

  private canServeNow(): boolean {
    return (
      this.phase === 'peeling' &&
      this.shards.length > 0 &&
      countRemainingMainShards(this.shards) === 0
    );
  }

  /** Commits the current egg to the garlic rice plate (or forces game over on timeout / fly landing). */
  serve(timedOut = false, flyRuined = false): PeelResult | null {
    if (this.phase !== 'peeling') return null;
    if (!timedOut && !flyRuined && !this.canServeNow()) return null;

    if (this.activePointerId !== null && this.canvas.hasPointerCapture(this.activePointerId)) {
      this.canvas.releasePointerCapture(this.activePointerId);
    }

    this.phase = 'served';
    this.activeShardId = null;
    this.activePointerId = null;
    this.strands = [];

    const microMissed = timedOut || flyRuined ? 0 : countRemainingMicroShards(this.shards);
    const peelTimeMs =
      this.roundStartTimeMs > 0 ? Math.max(0, performance.now() - this.roundStartTimeMs) : 0;

    if (flyRuined) {
      this.emitAudio('fly_buzz', { intensity: 0.9 });
      this.emitAudio('wrong_buzzer', { intensity: 0.85 });
      this.emitAudio('sad_trombone', { intensity: 0.82 });
      triggerHaptic([40, 25, 40]);
    } else if (microMissed > 0) {
      this.emitAudio('crunch_fail', { intensity: 1 });
      this.emitAudio('sad_trombone', { intensity: 0.78 });
      triggerHaptic([35, 30, 75]);
    } else if (timedOut) {
      this.emitAudio('wrong_buzzer', { intensity: 0.85 });
      this.emitAudio('sad_trombone', { intensity: 0.82 });
      triggerHaptic([40, 25, 40]);
    } else {
      this.emitAudio('plate_plop', { intensity: 1 });
      if (this.maskTracker.getRemainingPct() < 40) {
        this.emitAudio('sad_trombone', { intensity: 0.72 });
      }
      triggerHaptic(25);
    }

    const result: PeelResult = {
      eggRemainingPct: Number(this.maskTracker.getRemainingPct().toFixed(1)),
      peelTimeMs: Math.round(peelTimeMs),
      microShardsMissed: microMissed,
      mode: this.mode.id,
      diner: this.dinerId,
      persona: this.persona,
      pancaked: false,
      flyLanded: flyRuined || (!timedOut && this.fly.active && this.fly.landed && !this.fly.swatted),
      timedOut,
      ripCount: this.ripCount,
      maxCleanCombo: this.maxCleanCombo,
    };

    this.emitHud();
    this.callbacks.onRoundComplete?.(result);
    return result;
  }

  /**
   * Renders a clean transparent snapshot of the surviving egg (Yolk + carved White +
   * any missed micro-shards) for Milestone 4's 1080x1350 Disaster Card composer.
   */
  exportEggSnapshotCanvas(): HTMLCanvasElement {
    const snap = document.createElement('canvas');
    snap.width = EGG_WHITE_CANVAS_W;
    snap.height = EGG_WHITE_CANVAS_H;
    const sCtx = snap.getContext('2d');
    if (!sCtx) return snap;

    renderEggSnapshotOnly(sCtx, {
      width: snap.width,
      height: snap.height,
      eggCenter: { x: snap.width * 0.5, y: snap.height * 0.5 },
      eggScale: 0.9,
      floorY: snap.height + 100,
      metrics: this.metrics,
      mode: this.mode,
      phase: this.phase,
      spring: { scaleX: 1, scaleY: 1, vx: 0, vy: 0, tilt: 0, vTilt: 0 },
      charge: 0,
      hairlinePoint: null,
      eggWhiteCanvas: this.maskTracker.fullCanvas,
      shards: this.shards,
      activeShardId: null,
      strands: [],
      pileItems: [],
      droplets: [],
      steam: [],
      popups: [],
      shakeOffset: { x: 0, y: 0 },
      burnFlashAlpha: 0,
      timeSec: this.timeSec,
      expression: this.computeEggExpression(),
      gazeLocal: { x: 0, y: 10 },
      fly: { active: false, x: 0, y: 0, vx: 0, vy: 0, landed: false, swatted: false },
      handCursor: {
        visible: false,
        x: 0,
        y: 0,
        pinching: false,
        burnedAlpha: 0,
        wetAlpha: 0,
      },
      introProgress: 1,
      burnProgress: 0,
    });
    return snap;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    // Large, dead-center egg on clean countertop (maximizes clarity in mobile Reels)
    const availW = this.width * 0.76;
    const availH = this.height * 0.46;
    this.eggScale = Math.min(
      1.28,
      Math.max(0.72, Math.min(availW / (this.metrics.rx * 2.2), availH / (this.metrics.ry * 2.1))),
    );
    this.eggCenter = {
      x: this.width * 0.5,
      y: this.height * 0.48,
    };
    this.floorY = this.height - Math.max(82, this.height * 0.11);
    this.shellPile.handleResize(this.floorY, this.width);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  // --- Coordinate helpers ---

  private clientToCanvas(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  private canvasToEggLocal(pt: Vec2): Vec2 {
    return {
      x: (pt.x - this.eggCenter.x) / this.eggScale,
      y: (pt.y - this.eggCenter.y) / this.eggScale,
    };
  }

  private eggLocalToCanvas(pt: Vec2): Vec2 {
    return {
      x: this.eggCenter.x + pt.x * this.eggScale,
      y: this.eggCenter.y + pt.y * this.eggScale,
    };
  }

  // --- Pointer Events (1:1 setPointerCapture) ---

  private readonly onPointerDown = (e: PointerEvent): void => {
    const canvasPt = this.clientToCanvas(e.clientX, e.clientY);
    const localPt = this.canvasToEggLocal(canvasPt);
    this.gazeLocal = localPt;

    // Update custom hand cursor
    this.handCursor.x = canvasPt.x;
    this.handCursor.y = canvasPt.y;
    this.handCursor.visible = true;
    this.handCursor.pinching = true;

    if (this.activePointerId !== null) return;
    if (this.phase === 'pancaked' || this.phase === 'served') return;

    if (this.phase === 'ready') {
      // Interrupt intro drop immediately if player touches the egg early (< 0.3s restart!)
      this.introProgress = 1;
      // Generous hit area around the egg to start Phase 1 Press-and-Hold slam
      const distNorm = Math.hypot(
        localPt.x / (this.metrics.rx * 1.4),
        localPt.y / (this.metrics.ry * 1.35),
      );
      if (distNorm > 1) return;

      this.activePointerId = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
      this.phase = 'charging';
      this.charge = 0.04; // Immediate visual response on pointerdown
      this.chargeImpactLocal = pointInPolygon(localPt, this.metrics.contour)
        ? localPt
        : { x: localPt.x * 0.5, y: localPt.y * 0.5 };
      if (this.roundStartTimeMs === 0) {
        this.roundStartTimeMs = performance.now();
      }
      this.applyEggImpulse(0.05, -0.05, 0);
      this.emitHud();
      return;
    }

    if (this.phase === 'peeling') {
      // Tap/swat the kitchen fly (langaw) if within 46px!
      if (this.fly.active && !this.fly.swatted) {
        const flyDist = Math.hypot(canvasPt.x - this.fly.x, canvasPt.y - this.fly.y);
        if (flyDist <= 46) {
          this.swatKitchenFly();
          return;
        }
      }

      const hitRadiusLocal = 34 / this.eggScale;
      const shard = findShardAtPoint(localPt, this.shards, hitRadiusLocal);
      if (!shard) return;

      this.activePointerId = e.pointerId;
      this.activeShardId = shard.id;
      this.activeIsTouch = e.pointerType === 'touch';
      this.canvas.setPointerCapture(e.pointerId);

      this.dragStartLocal = {
        x: localPt.x - shard.dragOffset.x,
        y: localPt.y - shard.dragOffset.y,
      };
      this.dragCurrentLocal = { ...localPt };
      this.dragHoldMs = 0;
      this.pointerHistory = [{ x: canvasPt.x, y: canvasPt.y, t: performance.now() }];

      // Subtle tactile squish on grab
      this.applyEggImpulse(0.03, -0.02, (localPt.x / this.metrics.rx) * 0.03);
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const canvasPt = this.clientToCanvas(e.clientX, e.clientY);
    const localPt = this.canvasToEggLocal(canvasPt);
    this.gazeLocal = localPt;

    // Custom hand cursor tracks smoothly on mouse hover or active touch drag
    if (e.pointerType !== 'touch' || e.pointerId === this.activePointerId) {
      this.handCursor.x = canvasPt.x;
      this.handCursor.y = canvasPt.y;
      this.handCursor.visible = true;
    }

    if (e.pointerId !== this.activePointerId) return;

    if (this.phase === 'peeling' && this.activeShardId !== null) {
      this.dragCurrentLocal = localPt;
      const now = performance.now();
      this.pointerHistory.push({ x: canvasPt.x, y: canvasPt.y, t: now });
      if (this.pointerHistory.length > 5) {
        this.pointerHistory.shift();
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    this.handCursor.pinching = false;
    if (e.pointerType === 'touch') {
      this.handCursor.visible = false;
    }
    if (e.pointerId !== this.activePointerId) return;
    if (this.canvas.hasPointerCapture(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }
    this.activePointerId = null;

    if (this.phase === 'charging') {
      this.resolveCrackSlam();
      return;
    }

    if (this.phase === 'peeling' && this.activeShardId !== null) {
      // Interruptible release: shard springs back onto the egg from its current live offset
      this.activeShardId = null;
      this.dragHoldMs = 0;
      this.strands = [];
    }
  };

  private readonly onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' && this.activePointerId === null) {
      this.handCursor.visible = false;
    }
  };

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onTouchStart = (e: TouchEvent): void => {
    // Prevents mobile browsers from triggering long-press "Save Image" / callout menu on canvas
    if (e.cancelable) e.preventDefault();
  };

  private readonly onWindowResize = (): void => {
    this.resize();
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    window.addEventListener('resize', this.onWindowResize);
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('resize', this.onWindowResize);
  }

  // --- Phase 1: Crack resolution ---

  private resolveCrackSlam(): void {
    const c = this.charge;
    this.charge = 0;

    if (c < 0.24) {
      // Too soft: dull tock, tiny hairline crack, stay in ready
      this.phase = 'ready';
      this.hairlinePoint = { ...this.chargeImpactLocal };
      this.applyEggImpulse(0.11, -0.1, (this.chargeImpactLocal.x / this.metrics.rx) * 0.05);
      this.emitAudio('shell_tap', { intensity: 0.45 });
      triggerHaptic(12);
      this.emitHud();
      return;
    }

    if (c > 0.8) {
      // Over-charged slam: instant 0.0% pancake comedy fail!
      this.triggerPancakeSlam();
      return;
    }

    // Sweet spot: crisp spiderweb Voronoi fracture
    this.shards = generateEggShards({
      metrics: this.metrics,
      impactPoint: this.chargeImpactLocal,
      shardCount: this.mode.shardCount,
      microShardCount: this.mode.microShardCount,
      baseAdhesion: this.mode.baseAdhesion,
    });
    this.phase = 'peeling';
    this.hairlinePoint = null;
    this.applyEggImpulse(0.22, -0.2, (this.chargeImpactLocal.x / this.metrics.rx) * 0.09);
    this.kickShake(0, 8);
    this.emitAudio('shell_crack', { intensity: 0.9 });
    triggerHaptic(28);
    this.emitHud();
  }

  private triggerPancakeSlam(): void {
    this.phase = 'pancaked';
    this.charge = 0;
    this.activePointerId = null;
    this.maskTracker.obliterate();
    this.kickShake((Math.random() - 0.5) * 16, 22);
    this.spawnDroplets(this.eggCenter.x, this.eggCenter.y, 0, -1, 18, '#FFB82E');
    this.spawnDroplets(this.eggCenter.x, this.eggCenter.y, 0, -1, 14, '#FFFDF7');
    this.popups.push({
      x: this.eggCenter.x,
      y: this.eggCenter.y - 40,
      vy: -65,
      text: '-100.0%',
      color: '#FF5A4E',
      life: 0,
      maxLife: 1.15,
    });
    this.ripTick++;
    this.lastRipDelta = 100;
    this.emitAudio('shell_crack', { intensity: 1 });
    this.emitAudio('white_rip', { intensity: 1 });
    this.emitAudio('egg_squeak', { intensity: 0.72 });
    this.emitAudio('sad_trombone', { intensity: 0.85 });
    triggerHaptic([40, 30, 85]);

    const peelTimeMs =
      this.roundStartTimeMs > 0 ? Math.max(0, performance.now() - this.roundStartTimeMs) : 1200;
    const result: PeelResult = {
      eggRemainingPct: 0,
      peelTimeMs: Math.round(peelTimeMs),
      microShardsMissed: 0,
      mode: this.mode.id,
      diner: this.dinerId,
      persona: this.persona,
      pancaked: true,
      ripCount: 1,
      maxCleanCombo: 0,
    };

    this.emitHud();
    this.callbacks.onRoundComplete?.(result);
  }

  // --- Phase 2: Peel & Rip Physics ---

  private getPointerVelocity(): Vec2 {
    const hist = this.pointerHistory;
    if (hist.length < 2) return { x: 0, y: 0 };
    const first = hist[0];
    const last = hist[hist.length - 1];
    const dtSec = (last.t - first.t) / 1000;
    if (dtSec < 0.004) return { x: 0, y: 0 };
    return {
      x: (last.x - first.x) / dtSec,
      y: (last.y - first.y) / dtSec,
    };
  }

  private detachShardClean(shard: Shard, releaseVel: Vec2): void {
    shard.removed = true;
    shard.strain = 0;
    this.activeShardId = null;
    this.dragHoldMs = 0;
    this.strands = [];

    const worldPos = this.eggLocalToCanvas({
      x: shard.centroid.x + shard.dragOffset.x,
      y: shard.centroid.y + shard.dragOffset.y,
    });

    this.shellPile.spawn({
      shard,
      worldX: worldPos.x,
      worldY: worldPos.y,
      vx: releaseVel.x,
      vy: releaseVel.y,
      tornWhiteEggLocal: null,
      eggScale: this.eggScale,
      shellColor: this.mode.shellBaseColor,
      floorY: this.floorY,
      viewportW: this.width,
    });

    this.cleanCombo++;
    if (this.cleanCombo > this.maxCleanCombo) {
      this.maxCleanCombo = this.cleanCombo;
    }

    // "95% Hubris Curse" (Trees Hate You troll): last 3 non-micro shards on Hot Pot / Sari-Sari
    // tighten slightly right when the player thinks they're about to get a clean peel!
    this.checkHubrisCurse();

    this.applyEggImpulse(0.06, -0.05, (releaseVel.x > 0 ? 1 : -1) * 0.03);
    this.emitAudio('peel_clean', { combo: this.cleanCombo, intensity: 0.75 });
    triggerHaptic(10);
    this.emitHud();
  }

  private detachShardRip(shard: Shard, releaseVel: Vec2): void {
    shard.removed = true;
    this.activeShardId = null;
    this.dragHoldMs = 0;
    this.strands = [];

    const pullDir =
      Math.hypot(releaseVel.x, releaseVel.y) > 25
        ? releaseVel
        : shard.dragOffset;

    const severity = Math.min(1, 0.45 + shard.adhesion * 0.55);
    const tearPoly = createJaggedTearPolygon(shard.polygon, pullDir, severity);
    const ripResult = this.maskTracker.carveTear(tearPoly);

    // Cascade Damage: neighbors get stickier ("I can fix this side" spiral)
    for (const nbId of shard.neighbors) {
      const nb = this.shards[nbId];
      if (nb && !nb.removed) {
        nb.adhesion = Math.min(0.95, nb.adhesion + this.mode.cascadeBoost);
      }
    }

    const worldPos = this.eggLocalToCanvas({
      x: shard.centroid.x + shard.dragOffset.x,
      y: shard.centroid.y + shard.dragOffset.y,
    });

    // Spawn Meaty Shell Pile item with the torn egg-white chunk glued to its underside!
    this.shellPile.spawn({
      shard,
      worldX: worldPos.x,
      worldY: worldPos.y,
      vx: releaseVel.x * 0.85,
      vy: releaseVel.y * 0.85,
      tornWhiteEggLocal: tearPoly,
      eggScale: this.eggScale,
      shellColor: this.mode.shellBaseColor,
      floorY: this.floorY,
      viewportW: this.width,
    });

    // Juice: 60ms hit-stop, directional screenshake, wet droplets, floating -X.X% popup
    this.hitStopTimer = HIT_STOP_DURATION;
    const pMag = Math.hypot(pullDir.x, pullDir.y) || 1;
    this.kickShake((-pullDir.x / pMag) * 14, (-pullDir.y / pMag) * 14);
    this.applyEggImpulse(-0.14, 0.14, (pullDir.x / pMag) * 0.12);
    this.spawnDroplets(worldPos.x, worldPos.y, pullDir.x / pMag, pullDir.y / pMag, 9, '#FFFDF7');

    this.cleanCombo = 0;
    this.ripCount++;
    this.agonyTimer = 0.65;
    this.handCursor.wetAlpha = 1;
    this.lastRipDelta = Number(ripResult.deltaPct.toFixed(1));
    this.ripTick++;

    if (ripResult.deltaPct >= 0.3) {
      this.popups.push({
        x: worldPos.x,
        y: worldPos.y - 14,
        vy: -72,
        text: `-${ripResult.deltaPct.toFixed(1)}%`,
        color: '#FF5A4E',
        life: 0,
        maxLife: 0.95,
      });
    }

    this.emitAudio('white_rip', { intensity: severity });
    this.emitAudio('egg_squeak', { intensity: 0.58 });
    if (ripResult.deltaPct >= 9) {
      this.emitAudio('mistake_bonk', { intensity: 0.72 });
    }
    if (!this.crossedBareYolk && ripResult.remainingPct < 40) {
      this.crossedBareYolk = true;
      this.emitAudio('wrong_buzzer', { intensity: 0.75 });
    }
    triggerHaptic(36);
    this.emitHud();
  }

  private triggerHotPotBurn(shard: Shard): void {
    this.burnFlashAlpha = 1;
    this.handCursor.burnedAlpha = 1;
    this.emitAudio('hot_sizzle', { intensity: 0.95 });
    this.emitAudio('mistake_bonk', { intensity: 0.58 });
    triggerHaptic(45);
    this.kickShake((Math.random() - 0.5) * 12, -8);

    const worldPos = this.eggLocalToCanvas({
      x: shard.centroid.x + shard.dragOffset.x,
      y: shard.centroid.y + shard.dragOffset.y,
    });
    this.popups.push({
      x: worldPos.x,
      y: worldPos.y - 24,
      vy: -55,
      text: 'HOT!',
      color: '#FFB82E',
      life: 0,
      maxLife: 0.7,
    });

    if (this.activePointerId !== null && this.canvas.hasPointerCapture(this.activePointerId)) {
      this.canvas.releasePointerCapture(this.activePointerId);
    }
    this.activePointerId = null;

    // Burn jolt risks tearing egg white if already under tension
    if (shard.strain > 0.55) {
      this.detachShardRip(shard, {
        x: shard.dragOffset.x * 10,
        y: shard.dragOffset.y * 10,
      });
    } else {
      this.activeShardId = null;
      this.dragHoldMs = 0;
      this.strands = [];
    }
  }

  // --- Main 60 FPS Loop ---

  private startLoop(): void {
    this.lastFrameMs = performance.now();
    const tick = (now: number): void => {
      if (this.destroyed) return;
      const rawDt = (now - this.lastFrameMs) / 1000;
      this.lastFrameMs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.timeSec += dt;

    // 0.52s pot-to-chopping-board drop-in intro animation
    if (this.introProgress < 1) {
      const prev = this.introProgress;
      this.introProgress = Math.min(1, this.introProgress + dt / 0.52);
      if (prev < 1 && this.introProgress >= 1) {
        // Soft rubbery squash + water splash droplets when landing on chopping board
        this.applyEggImpulse(0.14, -0.14, 0.04);
        this.spawnDroplets(this.eggCenter.x, this.eggCenter.y + 40, 0, -1, 6, '#CFE8F7');
      }
    }

    // 60ms Hit-Stop freeze on rip (keeps frame locked for visceral snap feel)
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    // Phase 1 linear charge ramp (auto-pancake if held all the way to 1.0)
    if (this.phase === 'charging') {
      this.charge += CHARGE_RATE * dt;
      if (this.charge >= 1) {
        this.triggerPancakeSlam();
        return;
      }
    }

    // Phase 2 active shard spring resistance, per-level timer, membrane drying & distractions
    if (this.phase === 'peeling') {
      this.peelElapsedSec += dt;
      if (this.mode.timeLimitSec > 0) {
        if (this.peelElapsedSec >= this.mode.timeLimitSec) {
          this.peelElapsedSec = this.mode.timeLimitSec;
          this.serve(true);
          return;
        }
        const tenth = Math.floor(this.peelElapsedSec * 10);
        if (tenth !== this.lastHudTimerTenth) {
          this.lastHudTimerTenth = tenth;
          this.emitHud();
        }
      }
      // Real boiled-egg physics: stalling dries out the membrane so remaining shards stick tighter
      const dryRate =
        this.mode.id === 'sari-sari' ? 0.018 : this.mode.id === 'hot-pot' ? 0.011 : 0.004;
      for (const s of this.shards) {
        if (!s.removed && !s.isMicro) {
          s.adhesion = Math.min(0.95, s.adhesion + dryRate * dt);
        }
      }
      this.updateDistractions(dt);
      if (this.phase !== 'peeling') return;
      this.updateShards(dt);
    }

    // Egg squash-and-stretch damped spring
    const k = 280;
    const damp = 17;
    this.spring.vx += ((1 - this.spring.scaleX) * k - this.spring.vx * damp) * dt;
    this.spring.vy += ((1 - this.spring.scaleY) * k - this.spring.vy * damp) * dt;
    this.spring.vTilt += ((0 - this.spring.tilt) * 210 - this.spring.vTilt * 14) * dt;
    this.spring.scaleX += this.spring.vx * dt;
    this.spring.scaleY += this.spring.vy * dt;
    this.spring.tilt += this.spring.vTilt * dt;

    // Directional screenshake spring recovery
    this.shakeVel.x += (-this.shakeOffset.x * 460 - this.shakeVel.x * 24) * dt;
    this.shakeVel.y += (-this.shakeOffset.y * 460 - this.shakeVel.y * 24) * dt;
    this.shakeOffset.x += this.shakeVel.x * dt;
    this.shakeOffset.y += this.shakeVel.y * dt;

    // Burn flash decay
    if (this.burnFlashAlpha > 0) {
      this.burnFlashAlpha = Math.max(0, this.burnFlashAlpha - dt * 2.8);
    }
    if (this.handCursor.burnedAlpha > 0) {
      this.handCursor.burnedAlpha = Math.max(0, this.handCursor.burnedAlpha - dt * 1.8);
    }
    if (this.handCursor.wetAlpha > 0) {
      this.handCursor.wetAlpha = Math.max(0, this.handCursor.wetAlpha - dt * 0.42);
    }
    if (this.agonyTimer > 0) {
      this.agonyTimer = Math.max(0, this.agonyTimer - dt);
    }
    // Meaty Shell Pile physics
    this.shellPile.update(dt, this.width);

    // Droplets
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.vy += 980 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.alpha -= dt * 1.9;
      if (d.alpha <= 0) this.droplets.splice(i, 1);
    }

    // Hot Pot steam wisps
    if (this.mode.burnDurationMs > 0 && this.phase !== 'pancaked') {
      this.steamSpawnAccum += dt;
      if (this.steamSpawnAccum >= 0.14) {
        this.steamSpawnAccum = 0;
        this.steam.push({
          x: this.eggCenter.x + (Math.random() - 0.5) * this.metrics.rx * 1.3 * this.eggScale,
          y: this.eggCenter.y - this.metrics.ry * 0.45 * this.eggScale,
          vx: (Math.random() - 0.5) * 18,
          vy: -36 - Math.random() * 28,
          r: 12 + Math.random() * 14,
          life: 0,
          maxLife: 1.4 + Math.random() * 0.6,
        });
      }
    }
    for (let i = this.steam.length - 1; i >= 0; i--) {
      const s = this.steam[i];
      s.life += dt;
      s.x += (s.vx + Math.sin(this.timeSec * 2 + i) * 8) * dt;
      s.y += s.vy * dt;
      if (s.life >= s.maxLife) this.steam.splice(i, 1);
    }

    // Floating popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life += dt;
      p.y += p.vy * dt;
      p.vy *= Math.pow(0.93, dt * 60);
      if (p.life >= p.maxLife) this.popups.splice(i, 1);
    }
  }

  private updateShards(dt: number): void {
    const vel = this.getPointerVelocity();
    const speed = Math.hypot(vel.x, vel.y);

    for (const shard of this.shards) {
      if (shard.removed) continue;

      if (shard.id === this.activeShardId) {
        this.dragHoldMs += dt * 1000;
        if (this.mode.burnDurationMs > 0 && this.dragHoldMs >= this.mode.burnDurationMs) {
          this.triggerHotPotBurn(shard);
          return;
        }

        // Subtle upward thumb lift on touch so shard peeks out from under finger
        const thumbLiftY = this.activeIsTouch ? -14 : 0;
        // Wet/slippery finger wobble briefly after a rip
        const wetJitter =
          this.handCursor.wetAlpha > 0.1
            ? Math.sin(this.timeSec * 28) * 5 * this.handCursor.wetAlpha
            : 0;
        const targetX = this.dragCurrentLocal.x - this.dragStartLocal.x + wetJitter;
        const targetY = this.dragCurrentLocal.y - this.dragStartLocal.y + thumbLiftY;

        // Sticky shards lag behind finger via lower spring stiffness
        const k = 320 - shard.adhesion * 225;
        const damp = 24 - shard.adhesion * 8;
        shard.dragVel.x += ((targetX - shard.dragOffset.x) * k - shard.dragVel.x * damp) * dt;
        shard.dragVel.y += ((targetY - shard.dragOffset.y) * k - shard.dragVel.y * damp) * dt;
        shard.dragOffset.x += shard.dragVel.x * dt;
        shard.dragOffset.y += shard.dragVel.y * dt;

        const dragDist = Math.hypot(shard.dragOffset.x, shard.dragOffset.y);
        const lagDist = Math.hypot(targetX - shard.dragOffset.x, targetY - shard.dragOffset.y);

        // Micro-shards peel cleanly once nudged (no white rip on 1mm specks)
        if (shard.isMicro) {
          this.strands = [];
          if (dragDist >= 26) {
            this.detachShardClean(shard, vel);
            return;
          }
          continue;
        }

        // Readable & fair membrane tension: slow, steady outward pulls peel cleanly;
        // panicked yanks or sharp sideways pulls stretch the membrane with a clear save window.
        const effectiveSafeSpeed = this.mode.safePullSpeed * (1.06 - shard.adhesion * 0.48);
        const speedOver = Math.max(0, (speed - effectiveSafeSpeed) / Math.max(120, effectiveSafeSpeed));
        const lagOver = Math.max(0, (lagDist - 18) / 36);

        let angleMult = 1;
        if (dragDist > 10) {
          const outMag = Math.hypot(shard.centroid.x, shard.centroid.y) || 1;
          const align =
            (shard.dragOffset.x / dragDist) * (shard.centroid.x / outMag) +
            (shard.dragOffset.y / dragDist) * (shard.centroid.y / outMag);
          if (align < 0.25) {
            angleMult = 1.28;
          }
        }

        if (speedOver > 0 || (lagOver > 0 && shard.adhesion > 0.42)) {
          const buildRate =
            (1.5 + shard.adhesion * 2.4) *
            (speedOver * 0.9 + lagOver * 0.65) *
            angleMult;
          shard.strain = Math.min(1.05, shard.strain + buildRate * dt);
        } else {
          // Player eased off: decay strain cleanly so careful peeling is always rewarded
          shard.strain = Math.max(0, shard.strain - 3.2 * dt);
        }

        this.updateMembraneStrands(shard);

        if (shard.strain >= 1) {
          this.detachShardRip(shard, vel);
          return;
        }

        // Detach cleanly once pulled far enough away from resting seat
        const detachDist = 48 + shard.adhesion * 24;
        if (dragDist >= detachDist) {
          this.detachShardClean(shard, vel);
          return;
        }
      } else {
        // Resting shards spring smoothly back to (0,0) if released mid-peel
        if (Math.hypot(shard.dragOffset.x, shard.dragOffset.y) > 0.1 || Math.hypot(shard.dragVel.x, shard.dragVel.y) > 0.1) {
          shard.dragVel.x += (-shard.dragOffset.x * 360 - shard.dragVel.x * 26) * dt;
          shard.dragVel.y += (-shard.dragOffset.y * 360 - shard.dragVel.y * 26) * dt;
          shard.dragOffset.x += shard.dragVel.x * dt;
          shard.dragOffset.y += shard.dragVel.y * dt;
        } else {
          shard.dragOffset.x = 0;
          shard.dragOffset.y = 0;
          shard.dragVel.x = 0;
          shard.dragVel.y = 0;
        }
        shard.strain = Math.max(0, shard.strain - 3.5 * dt);
      }
    }
  }

  private updateMembraneStrands(shard: Shard): void {
    const dragDist = Math.hypot(shard.dragOffset.x, shard.dragOffset.y);
    if (dragDist < 6 || (shard.strain < 0.06 && shard.adhesion < 0.3)) {
      this.strands = [];
      return;
    }

    const count = Math.min(3, shard.polygon.length);
    const strands: MembraneStrand[] = [];
    const step = Math.max(1, Math.floor(shard.polygon.length / count));

    for (let i = 0; i < count; i++) {
      const anchor = shard.polygon[(i * step) % shard.polygon.length];
      // Blend slightly toward centroid so strands anchor inside the shard footprint
      const from = {
        x: anchor.x * 0.65 + shard.centroid.x * 0.35,
        y: anchor.y * 0.65 + shard.centroid.y * 0.35,
      };
      const to = {
        x: from.x + shard.dragOffset.x,
        y: from.y + shard.dragOffset.y,
      };
      const midX = (from.x + to.x) * 0.5;
      const midY = (from.y + to.y) * 0.5;
      // Pull Bezier control point slightly toward center for organic pinched membrane look
      const control = {
        x: midX + (shard.centroid.x - from.x) * 0.25,
        y: midY + (shard.centroid.y - from.y) * 0.25,
      };
      strands.push({
        from,
        to,
        control,
        tension: Math.max(shard.strain, Math.min(0.65, dragDist / 64)),
      });
    }
    this.strands = strands;
  }

  private draw(): void {
    this.ctx.save();
    this.ctx.scale(this.dpr, this.dpr);
    renderScene(this.ctx, {
      width: this.width,
      height: this.height,
      eggCenter: this.eggCenter,
      eggScale: this.eggScale,
      floorY: this.floorY,
      metrics: this.metrics,
      mode: this.mode,
      phase: this.phase,
      spring: this.spring,
      charge: this.charge,
      hairlinePoint: this.hairlinePoint,
      eggWhiteCanvas: this.maskTracker.fullCanvas,
      shards: this.shards,
      activeShardId: this.activeShardId,
      strands: this.strands,
      pileItems: this.shellPile.items,
      droplets: this.droplets,
      steam: this.steam,
      popups: this.popups,
      shakeOffset: this.shakeOffset,
      burnFlashAlpha: this.burnFlashAlpha,
      timeSec: this.timeSec,
      expression: this.computeEggExpression(),
      gazeLocal: this.gazeLocal,
      fly: this.fly,
      handCursor: this.handCursor,
      introProgress: this.introProgress,
      burnProgress:
        this.activeShardId !== null && this.mode.burnDurationMs > 0
          ? Math.min(1, this.dragHoldMs / this.mode.burnDurationMs)
          : 0,
    });
    this.ctx.restore();
  }

  private updateDistractions(dt: number): void {
    // Recurring Kitchen Fly (Langaw) on Medium & Hard — egg stays rock-steady under thumb!
    if (this.mode.flyIntervalSec > 0 && !this.fly.active) {
      this.flyCooldownSec -= dt;
      if (this.flyCooldownSec <= 0) {
        this.flyCooldownSec = this.mode.flyIntervalSec;
        const fromLeft = Math.random() > 0.5;
        this.flyTargetOffset = {
          x: (Math.random() - 0.5) * 70 * this.eggScale,
          y: (Math.random() - 0.5) * 90 * this.eggScale,
        };
        this.fly = {
          active: true,
          x: fromLeft ? -20 : this.width + 20,
          y: this.eggCenter.y - 110,
          vx: fromLeft ? 150 : -150,
          vy: 30,
          landed: false,
          swatted: false,
        };
        this.emitAudio('fly_buzz', { intensity: 0.65 });
      }
    }

    if (this.fly.active) {
      if (this.fly.swatted) {
        this.fly.x += this.fly.vx * dt;
        this.fly.y += this.fly.vy * dt;
        if (
          this.fly.x < -60 ||
          this.fly.x > this.width + 60 ||
          this.fly.y < -60
        ) {
          this.fly.active = false;
        }
      } else if (!this.fly.landed) {
        const tx = this.eggCenter.x + this.flyTargetOffset.x;
        const ty = this.eggCenter.y + this.flyTargetOffset.y;
        const dx = tx - this.fly.x;
        const dy = ty - this.fly.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 14) {
          this.fly.landed = true;
          this.fly.vx = 0;
          this.fly.vy = 0;
          this.serve(false, true);
          return;
        } else {
          const speed = 118;
          const buzzX = Math.cos(this.timeSec * 14) * 55;
          const buzzY = Math.sin(this.timeSec * 19) * 42;
          this.fly.vx = (dx / dist) * speed + buzzX;
          this.fly.vy = (dy / dist) * speed + buzzY;
          this.fly.x += this.fly.vx * dt;
          this.fly.y += this.fly.vy * dt;
        }
      }
    }
  }

  private swatKitchenFly(): void {
    this.fly.swatted = true;
    this.fly.landed = false;
    this.fly.vx = (this.fly.x < this.width * 0.5 ? -1 : 1) * 560;
    this.fly.vy = -380;
    this.popups.push({
      x: this.fly.x,
      y: this.fly.y - 16,
      vy: -60,
      text: 'SHOO!',
      color: '#7ED97B',
      life: 0,
      maxLife: 0.65,
    });
    this.emitAudio('shell_tap', { intensity: 0.7 });
    triggerHaptic(14);
  }

  private computeEggExpression(): EggExpression {
    if (this.phase === 'pancaked') return 'pancaked';
    if (this.agonyTimer > 0) return 'agony';
    if (this.maskTracker.getRemainingPct() < 40) return 'dead-inside';
    if (this.phase === 'charging' && this.charge > 0.72) return 'panic';
    if (this.phase === 'charging') return 'nervous';
    if (this.activeShardId !== null) {
      const active = this.shards.find((s) => s.id === this.activeShardId);
      if (active && active.strain > 0.45) return 'panic';
      return 'nervous';
    }
    // Preserve the sad face while peeling AND on the served Disaster Card if ripped/damaged
    if (
      (this.phase === 'peeling' || this.phase === 'served') &&
      (this.ripCount > 0 || this.maskTracker.getRemainingPct() < 90)
    ) {
      return 'nervous';
    }
    return 'smug';
  }

  private checkHubrisCurse(): void {
    if (this.hubrisTriggered || this.mode.id === 'ice-bathed') return;
    const remainingMain = this.shards.filter((s) => !s.removed && !s.isMicro);
    if (remainingMain.length > 0 && remainingMain.length <= 3) {
      this.hubrisTriggered = true;
      for (const s of remainingMain) {
        s.adhesion = Math.min(0.95, s.adhesion + 0.15);
      }
    }
  }

  private applyEggImpulse(dScaleX: number, dScaleY: number, dTilt: number): void {
    this.spring.scaleX += dScaleX;
    this.spring.scaleY += dScaleY;
    this.spring.tilt += dTilt;
  }

  private kickShake(dx: number, dy: number): void {
    this.shakeOffset.x += dx;
    this.shakeOffset.y += dy;
  }

  private spawnDroplets(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    count: number,
    color: string,
  ): void {
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const baseAngle = Math.atan2(dirY, dirX) + spread;
      const spd = 120 + Math.random() * 240;
      this.droplets.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(baseAngle) * spd,
        vy: Math.sin(baseAngle) * spd - 70,
        r: 2.5 + Math.random() * 3.8,
        alpha: 0.95,
        color,
      });
    }
  }

  private emitAudio(cue: GameAudioCue, extra?: { combo?: number; intensity?: number }): void {
    this.callbacks.onAudioEvent?.({ cue, ...extra });
  }

  private emitHud(): void {
    const removedFrac = getRemovedShellFraction(this.shards);
    const timeLeftSec =
      this.mode.timeLimitSec > 0
        ? Number(Math.max(0, this.mode.timeLimitSec - this.peelElapsedSec).toFixed(1))
        : null;
    this.callbacks.onHudUpdate?.({
      mode: this.mode.id,
      phase: this.phase,
      remainingPct: Number(this.maskTracker.getRemainingPct().toFixed(1)),
      removedShellPct: Math.round(removedFrac * 100),
      timeLeftSec,
      canServe: this.canServeNow(),
      cleanCombo: this.cleanCombo,
      ripCount: this.ripCount,
      microShardsLeft: countRemainingMicroShards(this.shards),
      lastRipDelta: this.lastRipDelta,
      ripTick: this.ripTick,
    });
  }
}
