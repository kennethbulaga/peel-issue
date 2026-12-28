export interface Vec2 {
  x: number;
  y: number;
}

export type EggModeId = 'ice-bathed' | 'hot-pot' | 'sari-sari';

export type DinerId = 'nanay' | 'tatay' | 'bunso';

export type PlayerPersona = 'masc' | 'fem';

export type EggExpression =
  | 'smug'
  | 'nervous'
  | 'panic'
  | 'agony'
  | 'dead-inside'
  | 'pancaked';

export interface SpeechBubble {
  text: string;
  life: number;
  maxLife: number;
  isUrgent: boolean;
}

export type GamePhase =
  | 'ready'
  | 'charging'
  | 'cracked'
  | 'peeling'
  | 'pancaked'
  | 'served';

export interface EggModeConfig {
  id: EggModeId;
  label: string;
  shortLabel: string;
  tagline: string;
  /** Number of main Voronoi shards generated on sweet-spot crack */
  shardCount: number;
  /** Number of intentional micro-shards preserved for the CRUNCH trap */
  microShardCount: number;
  /** Base membrane adhesion (0.15 = easy slip, 0.85 = nightmare glue) */
  baseAdhesion: number;
  /** Pull speed (px/s) above which sticky membrane begins straining */
  safePullSpeed: number;
  /** Adhesion boost added to immediate neighbors when a shard rips white */
  cascadeBoost: number;
  /** Continuous drag ms before Hot Pot burn triggers (0 = disabled) */
  burnDurationMs: number;
  /** Optional countdown timer in seconds (0 = no timer, used for Easy) */
  timeLimitSec: number;
  /** Seconds between recurring Langaw spawns (0 = disabled) */
  flyIntervalSec: number;
  /** Seconds between recurring Table Bump telegraphs (0 = disabled) */
  bumpIntervalSec: number;
  /** Visual shell tint */
  shellBaseColor: string;
  shellShadowColor: string;
  speckleColor: string;
}

export interface SpeckleDot {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

export interface Shard {
  id: number;
  /** Convex polygon in egg-local coordinates (centered at 0,0) */
  polygon: Vec2[];
  centroid: Vec2;
  /** Signed area magnitude in egg-local px^2 */
  area: number;
  /** Fraction of total egg contour area (0..1) */
  areaFraction: number;
  /** IDs of adjacent shards sharing an edge (used for Cascade Damage) */
  neighbors: number[];
  /** True for intentional tiny shell specks (triggers CRUNCH if missed) */
  isMicro: boolean;
  /** True once peeled off the egg */
  removed: boolean;
  /** Current membrane adhesion (0..1); rises via Cascade Damage */
  adhesion: number;
  baseAdhesion: number;
  /** Current peel strain (0..1); >= 1 triggers a rip */
  strain: number;
  /** Live drag displacement in egg-local px (lags behind pointer on spring) */
  dragOffset: Vec2;
  dragVel: Vec2;
  /** Deterministic speckles pre-placed inside this shard */
  speckles: SpeckleDot[];
}

export interface MembraneStrand {
  from: Vec2;
  to: Vec2;
  control: Vec2;
  /** 0..1 tension for thickness & opacity */
  tension: number;
}

export interface ShellPileItem {
  id: number;
  /** Shell polygon centered around its own centroid */
  polygon: Vec2[];
  /** Optional torn egg-white chunk glued to the underside of the shell */
  tornWhitePolygon: Vec2[] | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  settled: boolean;
  settleY: number;
  shellColor: string;
  speckles: SpeckleDot[];
}

export interface EggSpringState {
  scaleX: number;
  scaleY: number;
  vx: number;
  vy: number;
  tilt: number;
  vTilt: number;
}

export interface EggMetrics {
  /** Half-width in egg-local space */
  rx: number;
  /** Half-height in egg-local space */
  ry: number;
  /** Taper factor making top narrower and bottom fuller */
  taper: number;
  /** Verified-convex egg silhouette in egg-local coordinates */
  contour: Vec2[];
  /** Total area of contour in egg-local px^2 */
  contourArea: number;
  /** Yolk core placement in egg-local coordinates */
  yolkCenter: Vec2;
  yolkRx: number;
  yolkRy: number;
}

export interface MaskRipResult {
  /** Updated Egg Remaining percentage (0..100, 1 decimal precision in UI) */
  remainingPct: number;
  /** Percentage lost on this specific rip (>= 0) */
  deltaPct: number;
  /** Remaining opaque pixels in the 128x160 mirror mask */
  opaquePixels: number;
}

export interface PeelResult {
  eggRemainingPct: number;
  peelTimeMs: number;
  microShardsMissed: number;
  mode: EggModeId;
  diner: DinerId;
  persona?: PlayerPersona;
  pancaked: boolean;
  flyLanded?: boolean;
  timedOut?: boolean;
  ripCount: number;
  maxCleanCombo: number;
}
