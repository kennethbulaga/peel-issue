import { Delaunay } from 'd3-delaunay';
import type { EggMetrics, Shard, SpeckleDot, Vec2 } from './types.ts';

export type Rng = () => number;

/** Canonical egg dimensions in egg-local coordinate space (centered at 0,0) */
export const EGG_RX = 112;
export const EGG_RY = 148;
export const EGG_TAPER = 0.14;
export const EGG_CONTOUR_SEGMENTS = 64;

/**
 * Generates a verified-convex egg contour in egg-local space (Canvas Y-down).
 * Top (y < 0) is narrower; bottom (y > 0) is fuller.
 * Vertices wind clockwise in Canvas Y-down coordinates (positive signed area).
 */
export function createEggContour(
  rx = EGG_RX,
  ry = EGG_RY,
  taper = EGG_TAPER,
  segments = EGG_CONTOUR_SEGMENTS,
): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const sinT = Math.sin(t);
    const cosT = Math.cos(t);
    pts.push({
      x: rx * cosT * (1 + taper * sinT),
      y: ry * sinT,
    });
  }
  return pts;
}

export function createEggMetrics(): EggMetrics {
  const contour = createEggContour();
  return {
    rx: EGG_RX,
    ry: EGG_RY,
    taper: EGG_TAPER,
    contour,
    contourArea: Math.abs(polygonSignedArea(contour)),
    yolkCenter: { x: 0, y: 18 },
    yolkRx: EGG_RX * 0.56,
    yolkRy: EGG_RX * 0.54,
  };
}

/**
 * Signed area via shoelace formula.
 * Positive for clockwise winding in Canvas Y-down coordinates.
 */
export function polygonSignedArea(poly: readonly Vec2[]): number {
  const n = poly.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function polygonCentroid(poly: readonly Vec2[]): Vec2 {
  const n = poly.length;
  if (n === 0) return { x: 0, y: 0 };
  const area = polygonSignedArea(poly);
  if (Math.abs(area) < 1e-6) {
    let sx = 0;
    let sy = 0;
    for (const p of poly) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / n, y: sy / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const factor = 1 / (6 * area);
  return { x: cx * factor, y: cy * factor };
}

/** Verifies every turn has the same non-zero cross-product sign. */
export function isStrictlyConvexPolygon(poly: readonly Vec2[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const c = poly[(i + 2) % n];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-7) return false;
    const curSign = cross > 0 ? 1 : -1;
    if (sign === 0) {
      sign = curSign;
    } else if (sign !== curSign) {
      return false;
    }
  }
  return true;
}

/** Ensures polygon has positive signed area (CW in Canvas Y-down). */
function ensurePositiveWinding(poly: Vec2[]): Vec2[] {
  return polygonSignedArea(poly) < 0 ? [...poly].reverse() : poly;
}

/**
 * Clips a polygon against a single directed half-plane (a -> b).
 * Points on the "inside" satisfy cross(b - a, p - a) >= 0 (for positive-winding clippers).
 */
export function clipPolygonHalfPlane(
  subject: readonly Vec2[],
  a: Vec2,
  b: Vec2,
): Vec2[] {
  const n = subject.length;
  if (n === 0) return [];
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const side = (p: Vec2): number => ex * (p.y - a.y) - ey * (p.x - a.x);

  const out: Vec2[] = [];
  let prev = subject[n - 1];
  let prevSide = side(prev);

  for (let i = 0; i < n; i++) {
    const curr = subject[i];
    const currSide = side(curr);
    const currIn = currSide >= -1e-7;
    const prevIn = prevSide >= -1e-7;

    if (currIn !== prevIn) {
      const denom = prevSide - currSide;
      if (Math.abs(denom) > 1e-9) {
        const t = prevSide / denom;
        out.push({
          x: prev.x + (curr.x - prev.x) * t,
          y: prev.y + (curr.y - prev.y) * t,
        });
      }
    }
    if (currIn) {
      out.push(curr);
    }
    prev = curr;
    prevSide = currSide;
  }
  return dedupeCloseVertices(out);
}

/**
 * Sutherland-Hodgman polygon clipping against a convex clip polygon.
 */
export function clipPolygonConvex(
  subject: readonly Vec2[],
  clip: readonly Vec2[],
): Vec2[] {
  if (subject.length < 3 || clip.length < 3) return [];
  const clipOrdered = ensurePositiveWinding([...clip]);
  let output: Vec2[] = [...subject];
  const m = clipOrdered.length;
  for (let i = 0; i < m; i++) {
    output = clipPolygonHalfPlane(
      output,
      clipOrdered[i],
      clipOrdered[(i + 1) % m],
    );
    if (output.length < 3) return [];
  }
  return ensurePositiveWinding(output);
}

function dedupeCloseVertices(poly: Vec2[], eps = 1e-4): Vec2[] {
  if (poly.length < 2) return poly;
  const epsSq = eps * eps;
  const out: Vec2[] = [];
  for (const p of poly) {
    const prev = out[out.length - 1];
    if (!prev || distSq(prev, p) > epsSq) {
      out.push(p);
    }
  }
  if (out.length > 1 && distSq(out[0], out[out.length - 1]) <= epsSq) {
    out.pop();
  }
  return out;
}

export function pointInPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersects =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointToSegmentDistSq(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return distSq(p, a);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq),
  );
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const px = p.x - projX;
  const py = p.y - projY;
  return px * px + py * py;
}

export function pointToPolygonDist(p: Vec2, poly: readonly Vec2[]): number {
  if (pointInPolygon(p, poly)) return 0;
  let best = Infinity;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const dSq = pointToSegmentDistSq(p, poly[i], poly[(i + 1) % n]);
    if (dSq < best) best = dSq;
  }
  return Math.sqrt(best);
}

function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Clamps any point to lie safely inside the egg contour (scaled inward by inset). */
export function clampToEggInterior(
  p: Vec2,
  metrics: EggMetrics,
  inset = 0.82,
): Vec2 {
  const nx = p.x / (metrics.rx * inset);
  const ny = p.y / (metrics.ry * inset);
  const mag = Math.hypot(nx, ny);
  if (mag <= 1) return { x: p.x, y: p.y };
  return {
    x: (nx / mag) * metrics.rx * inset,
    y: (ny / mag) * metrics.ry * inset,
  };
}

/**
 * Generates impact-clustered seed points inside the egg contour.
 * ~45% cluster tightly around the impact point for spiderweb cracks;
 * ~55% spread organically across the rest of the shell.
 */
function generateImpactSeeds(
  metrics: EggMetrics,
  impactPoint: Vec2,
  count: number,
  rng: Rng,
): Vec2[] {
  const impact = clampToEggInterior(impactPoint, metrics, 0.72);
  const seeds: Vec2[] = [];
  const clusterCount = Math.max(4, Math.round(count * 0.45));

  // Cluster seeds around impact point using radial rings
  for (let i = 0; i < clusterCount; i++) {
    const ringT = (i + 0.5) / clusterCount;
    const angle = i * 2.3999632 + (rng() - 0.5) * 0.45; // golden angle + jitter
    const radius = 14 + Math.pow(ringT, 0.78) * 68;
    const candidate = {
      x: impact.x + Math.cos(angle) * radius,
      y: impact.y + Math.sin(angle) * radius,
    };
    if (pointInPolygon(candidate, metrics.contour)) {
      seeds.push(candidate);
    }
  }

  // Spread remaining seeds across the full egg interior via rejection sampling
  // with minimum spacing so no accidental degenerate slivers form
  const minSpacingSq = Math.pow((metrics.rx * 1.9) / Math.sqrt(count), 2) * 0.32;
  let attempts = 0;
  while (seeds.length < count && attempts < count * 30) {
    attempts++;
    const u = rng() * 2 - 1;
    const v = rng() * 2 - 1;
    const candidate = {
      x: u * metrics.rx * 0.94,
      y: v * metrics.ry * 0.94,
    };
    if (!pointInPolygon(candidate, metrics.contour)) continue;
    let tooClose = false;
    for (const s of seeds) {
      if (distSq(s, candidate) < minSpacingSq) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      seeds.push(candidate);
    }
  }

  // Fallback if tight spacing rejected too many
  while (seeds.length < count) {
    const angle = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 0.8;
    seeds.push({
      x: Math.cos(angle) * metrics.rx * r,
      y: Math.sin(angle) * metrics.ry * r,
    });
  }

  return seeds;
}

interface RawCell {
  polygon: Vec2[];
  area: number;
  seed: Vec2;
}

function buildClippedVoronoi(
  seeds: Vec2[],
  metrics: EggMetrics,
): RawCell[] {
  const pad = 40;
  const bounds: [number, number, number, number] = [
    -metrics.rx * (1 + metrics.taper) - pad,
    -metrics.ry - pad,
    metrics.rx * (1 + metrics.taper) + pad,
    metrics.ry + pad,
  ];
  const delaunay = Delaunay.from(
    seeds,
    (p) => p.x,
    (p) => p.y,
  );
  const voronoi = delaunay.voronoi(bounds);
  const cells: RawCell[] = [];

  for (let i = 0; i < seeds.length; i++) {
    const raw = voronoi.cellPolygon(i);
    if (!raw || raw.length < 3) continue;
    // d3-delaunay closes the polygon by repeating the first point
    const pts: Vec2[] = [];
    for (let k = 0; k < raw.length - 1; k++) {
      pts.push({ x: raw[k][0], y: raw[k][1] });
    }
    const clipped = clipPolygonConvex(pts, metrics.contour);
    if (clipped.length < 3) continue;
    const area = Math.abs(polygonSignedArea(clipped));
    if (area > 1) {
      cells.push({ polygon: clipped, area, seed: seeds[i] });
    }
  }
  return cells;
}

/**
 * Slices a small convex micro-shard off one corner of a host polygon using a
 * straight half-plane cut. Preserves 100% convexity and exact area conservation.
 */
function carveMicroShardFromCell(
  host: Vec2[],
  targetArea: number,
  impactPoint: Vec2,
): { hostPoly: Vec2[]; microPoly: Vec2[] } | null {
  if (host.length < 3) return null;
  const ordered = ensurePositiveWinding([...host]);
  const n = ordered.length;

  // Pick a substantial corner (skip tiny contour-curve vertices) closest to impactPoint
  let bestIdx = -1;
  let bestDist = Infinity;
  let fallbackIdx = 0;
  let maxCornerArea = 0;
  for (let i = 0; i < n; i++) {
    const c = ordered[i];
    const p = ordered[(i - 1 + n) % n];
    const q = ordered[(i + 1) % n];
    const cornerTriArea =
      Math.abs((p.x - c.x) * (q.y - c.y) - (p.y - c.y) * (q.x - c.x)) * 0.5;
    if (cornerTriArea > maxCornerArea) {
      maxCornerArea = cornerTriArea;
      fallbackIdx = i;
    }
    if (cornerTriArea >= targetArea * 2.4) {
      const d = distSq(c, impactPoint);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
  }
  if (bestIdx === -1) {
    if (maxCornerArea < targetArea * 1.4) return null;
    bestIdx = fallbackIdx;
  }

  const corner = ordered[bestIdx];
  const prev = ordered[(bestIdx - 1 + n) % n];
  const next = ordered[(bestIdx + 1) % n];

  // Binary search cut parameter t along both adjacent edges so cut triangle hits targetArea
  let lo = 0.08;
  let hi = 0.72;
  let bestCut: { hostPoly: Vec2[]; microPoly: Vec2[] } | null = null;

  for (let iter = 0; iter < 12; iter++) {
    const t = (lo + hi) * 0.5;
    const pPrev = {
      x: corner.x + (prev.x - corner.x) * t,
      y: corner.y + (prev.y - corner.y) * t,
    };
    const pNext = {
      x: corner.x + (next.x - corner.x) * t,
      y: corner.y + (next.y - corner.y) * t,
    };

    // Split along pNext -> pPrev: one side holds the corner (micro), the other holds the host
    const microPoly = clipPolygonHalfPlane(ordered, pNext, pPrev);
    const hostPoly = clipPolygonHalfPlane(ordered, pPrev, pNext);

    if (microPoly.length < 3 || hostPoly.length < 3) {
      hi = t;
      continue;
    }

    const microArea = Math.abs(polygonSignedArea(microPoly));
    bestCut = {
      hostPoly: ensurePositiveWinding(hostPoly),
      microPoly: ensurePositiveWinding(microPoly),
    };

    if (microArea < targetArea) {
      lo = t;
    } else {
      hi = t;
    }
  }

  return bestCut;
}

/**
 * Checks whether two polygons share an edge segment of at least `minOverlap` px.
 * Handles both standard Voronoi shared edges and T-junctions from micro-shard cuts.
 */
function polygonsShareEdge(
  a: readonly Vec2[],
  b: readonly Vec2[],
  eps = 0.75,
  minOverlap = 1.5,
): boolean {
  const epsSq = eps * eps;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    const adx = a2.x - a1.x;
    const ady = a2.y - a1.y;
    const aLen = Math.hypot(adx, ady);
    if (aLen < minOverlap) continue;
    const ux = adx / aLen;
    const uy = ady / aLen;

    for (let j = 0; j < b.length; j++) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];

      // Check collinearity: perpendicular distance of b1 and b2 to line (a1, a2)
      const d1 = (b1.x - a1.x) * -uy + (b1.y - a1.y) * ux;
      if (d1 * d1 > epsSq) continue;
      const d2 = (b2.x - a1.x) * -uy + (b2.y - a1.y) * ux;
      if (d2 * d2 > epsSq) continue;

      // Project b1 and b2 onto segment (a1, a2) and check 1D overlap
      const t1 = (b1.x - a1.x) * ux + (b1.y - a1.y) * uy;
      const t2 = (b2.x - a1.x) * ux + (b2.y - a1.y) * uy;
      const lo = Math.max(0, Math.min(t1, t2));
      const hi = Math.min(aLen, Math.max(t1, t2));
      if (hi - lo >= minOverlap) return true;
    }
  }
  return false;
}

function generateShardSpeckles(
  poly: readonly Vec2[],
  area: number,
  rng: Rng,
): SpeckleDot[] {
  const count = Math.max(1, Math.min(7, Math.round(area / 650)));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const speckles: SpeckleDot[] = [];
  let tries = 0;
  while (speckles.length < count && tries < count * 8) {
    tries++;
    const p = {
      x: minX + rng() * (maxX - minX),
      y: minY + rng() * (maxY - minY),
    };
    if (pointInPolygon(p, poly)) {
      speckles.push({
        x: p.x,
        y: p.y,
        r: 1.1 + rng() * 1.9,
        alpha: 0.16 + rng() * 0.24,
      });
    }
  }
  return speckles;
}

export interface GenerateShardsOptions {
  metrics: EggMetrics;
  impactPoint: Vec2;
  shardCount: number;
  microShardCount: number;
  baseAdhesion: number;
  rng?: Rng;
}

/**
 * Generates watertight, strictly convex Voronoi shell shards clipped to the egg contour,
 * prunes degenerate rim slivers by re-tessellating, carves `microShardCount` visible
 * micro-shards for the CRUNCH trap, and builds the exact neighbor adjacency graph.
 */
export function generateEggShards(options: GenerateShardsOptions): Shard[] {
  const {
    metrics,
    impactPoint,
    shardCount,
    microShardCount,
    baseAdhesion,
    rng = Math.random,
  } = options;

  const minMainArea = metrics.contourArea * 0.014;
  let seeds = generateImpactSeeds(metrics, impactPoint, shardCount, rng);
  let cells = buildClippedVoronoi(seeds, metrics);

  // Two-pass sliver pruning: drop seeds that create tiny degenerate rim slivers
  // and re-tessellate so every remaining cell stays convex and watertight.
  for (let pass = 0; pass < 2; pass++) {
    const keptSeeds = cells
      .filter((c) => c.area >= minMainArea)
      .map((c) => c.seed);
    if (keptSeeds.length === cells.length || keptSeeds.length < 4) break;
    seeds = keptSeeds;
    cells = buildClippedVoronoi(seeds, metrics);
  }

  // Sort candidate host cells by proximity to impact point for natural micro-shard placement
  const entries: { polygon: Vec2[]; isMicro: boolean }[] = cells.map((c) => ({
    polygon: c.polygon,
    isMicro: false,
  }));

  const targetMicroArea = metrics.contourArea * 0.0065; // ~0.65% of egg area (~11-14px across)
  const candidateOrder = entries
    .map((e, idx) => ({
      idx,
      area: Math.abs(polygonSignedArea(e.polygon)),
      dist: distSq(polygonCentroid(e.polygon), impactPoint),
    }))
    .filter((c) => c.area >= targetMicroArea * 4)
    .sort((a, b) => a.dist - b.dist);

  let microCreated = 0;
  for (const cand of candidateOrder) {
    if (microCreated >= microShardCount) break;
    const cut = carveMicroShardFromCell(
      entries[cand.idx].polygon,
      targetMicroArea,
      impactPoint,
    );
    if (!cut) continue;
    entries[cand.idx].polygon = cut.hostPoly;
    entries.push({ polygon: cut.microPoly, isMicro: true });
    microCreated++;
  }

  // Build Shard objects
  const shards: Shard[] = entries.map((entry, id) => {
    const area = Math.abs(polygonSignedArea(entry.polygon));
    const centroid = polygonCentroid(entry.polygon);
    // Slight organic adhesion variance per shard (+/- 0.08)
    const shardAdhesion = Math.max(
      0.08,
      Math.min(0.95, baseAdhesion + (rng() - 0.5) * 0.16),
    );
    return {
      id,
      polygon: entry.polygon,
      centroid,
      area,
      areaFraction: area / metrics.contourArea,
      neighbors: [],
      isMicro: entry.isMicro,
      removed: false,
      adhesion: shardAdhesion,
      baseAdhesion: shardAdhesion,
      strain: 0,
      dragOffset: { x: 0, y: 0 },
      dragVel: { x: 0, y: 0 },
      speckles: generateShardSpeckles(entry.polygon, area, rng),
    };
  });

  // Populate neighbor adjacency graph
  for (let i = 0; i < shards.length; i++) {
    for (let j = i + 1; j < shards.length; j++) {
      if (polygonsShareEdge(shards[i].polygon, shards[j].polygon)) {
        shards[i].neighbors.push(j);
        shards[j].neighbors.push(i);
      }
    }
  }

  return shards;
}

/**
 * Creates a jagged egg-white tear polygon from a shard polygon when a bad yank rips.
 * Expands vertices organically along the pull direction so craters & glued white chunks
 * read like torn boiled egg white rather than geometric Voronoi tiles.
 */
export function createJaggedTearPolygon(
  shardPoly: readonly Vec2[],
  pullDir: Vec2,
  severity: number,
  rng: Rng = Math.random,
): Vec2[] {
  if (shardPoly.length < 3) return [...shardPoly];
  const centroid = polygonCentroid(shardPoly);
  const pullMag = Math.hypot(pullDir.x, pullDir.y) || 1;
  const px = pullDir.x / pullMag;
  const py = pullDir.y / pullMag;
  const clampedSev = Math.max(0.2, Math.min(1, severity));

  const jagged: Vec2[] = [];
  const n = shardPoly.length;
  for (let i = 0; i < n; i++) {
    const a = shardPoly[i];
    const b = shardPoly[(i + 1) % n];

    // Push vertex slightly outward depending on severity + pull bias
    const vx = a.x - centroid.x;
    const vy = a.y - centroid.y;
    const vLen = Math.hypot(vx, vy) || 1;
    const align = Math.max(0, (vx / vLen) * px + (vy / vLen) * py);
    const scale = 0.85 + clampedSev * 0.32 + align * 0.18 + (rng() - 0.5) * 0.14;
    jagged.push({
      x: centroid.x + vx * scale,
      y: centroid.y + vy * scale,
    });

    // Insert organic jagged midpoint along each edge
    const mx = (a.x + b.x) * 0.5 - centroid.x;
    const my = (a.y + b.y) * 0.5 - centroid.y;
    const midScale = 0.82 + clampedSev * 0.28 + (rng() - 0.5) * 0.26;
    jagged.push({
      x: centroid.x + mx * midScale,
      y: centroid.y + my * midScale,
    });
  }
  return jagged;
}

/**
 * Finds the best attached shard for a pointer position in egg-local space.
 * Checks exact hit first, then falls back to nearest shard within `hitRadius`
 * (28-36px mobile thumb forgiveness), slightly prioritizing micro-shards when close.
 */
export function findShardAtPoint(
  point: Vec2,
  shards: readonly Shard[],
  hitRadius = 32,
): Shard | null {
  // 1. Exact hit: check micro-shards first so tiny specks aren't overshadowed
  for (const s of shards) {
    if (!s.removed && s.isMicro && pointInPolygon(point, s.polygon)) {
      return s;
    }
  }
  for (const s of shards) {
    if (!s.removed && !s.isMicro && pointInPolygon(point, s.polygon)) {
      return s;
    }
  }

  // 2. Forgiving mobile touch radius fallback
  let best: Shard | null = null;
  let bestScore = hitRadius;
  for (const s of shards) {
    if (s.removed) continue;
    const d = pointToPolygonDist(point, s.polygon);
    // Give micro-shards a small 6px preference so players can reliably pick off specks
    const score = s.isMicro ? Math.max(0, d - 6) : d;
    if (d <= hitRadius && score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** Returns fraction (0..1) of total shell area that has been removed. */
export function getRemovedShellFraction(shards: readonly Shard[]): number {
  let removedArea = 0;
  let totalArea = 0;
  for (const s of shards) {
    totalArea += s.area;
    if (s.removed) removedArea += s.area;
  }
  return totalArea > 0 ? removedArea / totalArea : 0;
}

/** Counts remaining attached non-micro shell shards (must be 0 before Serve unlocks). */
export function countRemainingMainShards(shards: readonly Shard[]): number {
  let count = 0;
  for (const s of shards) {
    if (!s.removed && !s.isMicro) count++;
  }
  return count;
}

/** Counts remaining attached micro-shards (used for the CRUNCH fail check on Serve). */
export function countRemainingMicroShards(shards: readonly Shard[]): number {
  let count = 0;
  for (const s of shards) {
    if (!s.removed && s.isMicro) count++;
  }
  return count;
}
