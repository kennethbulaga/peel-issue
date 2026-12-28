import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countRemainingMicroShards,
  createEggMetrics,
  createJaggedTearPolygon,
  findShardAtPoint,
  generateEggShards,
  getRemovedShellFraction,
  isStrictlyConvexPolygon,
  polygonSignedArea,
} from '../src/engine/eggGeometry.ts';
import {
  countOpaquePixels,
  MASK_HEIGHT,
  MASK_WIDTH,
} from '../src/engine/maskTracker.ts';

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

test('egg contour is strictly convex and positive-winding', () => {
  const metrics = createEggMetrics();
  assert.equal(isStrictlyConvexPolygon(metrics.contour), true);
  assert.ok(polygonSignedArea(metrics.contour) > 0);
  assert.ok(metrics.contourArea > 40_000);
});

test('Voronoi shattering is watertight, convex, sliver-free, and preserves micro-shards across modes', () => {
  const metrics = createEggMetrics();
  const cases = [
    { name: 'ice-bathed', shardCount: 14, microShardCount: 1, baseAdhesion: 0.2 },
    { name: 'hot-pot', shardCount: 20, microShardCount: 2, baseAdhesion: 0.5 },
    { name: 'sari-sari', shardCount: 28, microShardCount: 2, baseAdhesion: 0.8 },
  ];

  for (const cfg of cases) {
    for (let seed = 1; seed <= 5; seed++) {
      const rng = mulberry32(seed * 97 + cfg.shardCount);
      const impactPoint = {
        x: (rng() - 0.5) * 80,
        y: (rng() - 0.5) * 110,
      };
      const shards = generateEggShards({
        metrics,
        impactPoint,
        shardCount: cfg.shardCount,
        microShardCount: cfg.microShardCount,
        baseAdhesion: cfg.baseAdhesion,
        rng,
      });

      // 1. Watertight area conservation (< 0.15% drift)
      const totalArea = shards.reduce((sum, s) => sum + s.area, 0);
      const areaDiffRatio = Math.abs(totalArea - metrics.contourArea) / metrics.contourArea;
      assert.ok(
        areaDiffRatio < 0.0015,
        `${cfg.name} seed=${seed}: area conservation drift ${(areaDiffRatio * 100).toFixed(3)}%`,
      );

      // 2. Exact micro-shard count and visible size band
      const micros = shards.filter((s) => s.isMicro);
      assert.equal(micros.length, cfg.microShardCount, `${cfg.name} seed=${seed}: micro count`);
      assert.equal(countRemainingMicroShards(shards), cfg.microShardCount);
      for (const m of micros) {
        assert.ok(
          m.areaFraction >= 0.002 && m.areaFraction <= 0.015,
          `${cfg.name} seed=${seed}: micro areaFraction=${m.areaFraction}`,
        );
      }

      // 3. No degenerate slivers among main shards + every shard is strictly convex
      for (const s of shards) {
        assert.equal(
          isStrictlyConvexPolygon(s.polygon),
          true,
          `${cfg.name} seed=${seed} shard=${s.id}: not strictly convex`,
        );
        if (!s.isMicro) {
          assert.ok(
            s.areaFraction >= 0.01,
            `${cfg.name} seed=${seed} shard=${s.id}: degenerate sliver ${s.areaFraction}`,
          );
        }
      }

      // 4. Symmetric, non-empty neighbor adjacency graph
      for (const s of shards) {
        assert.ok(
          s.neighbors.length >= 1,
          `${cfg.name} seed=${seed} shard=${s.id}: isolated shard`,
        );
        for (const nbId of s.neighbors) {
          assert.ok(
            shards[nbId].neighbors.includes(s.id),
            `${cfg.name} seed=${seed}: asymmetric neighbor ${s.id} <-> ${nbId}`,
          );
        }
      }
    }
  }
});

test('mobile touch hit-test finds micro-shards directly and within 32px radius', () => {
  const metrics = createEggMetrics();
  const shards = generateEggShards({
    metrics,
    impactPoint: { x: 10, y: -15 },
    shardCount: 20,
    microShardCount: 2,
    baseAdhesion: 0.5,
    rng: mulberry32(42),
  });

  const micro = shards.find((s) => s.isMicro);
  assert.ok(micro);

  // Direct hit on micro-shard centroid
  assert.equal(findShardAtPoint(micro.centroid, shards, 32)?.id, micro.id);

  // Remove all other shards, then test 24px offset tap outside micro-shard
  for (const s of shards) {
    if (s.id !== micro.id) s.removed = true;
  }
  assert.ok(getRemovedShellFraction(shards) > 0.98);
  const offsetHit = findShardAtPoint(
    { x: micro.centroid.x + 22, y: micro.centroid.y },
    shards,
    32,
  );
  assert.equal(offsetHit?.id, micro.id);

  // Tap far away (60px) should miss
  const farMiss = findShardAtPoint(
    { x: micro.centroid.x + 60, y: micro.centroid.y + 60 },
    shards,
    32,
  );
  assert.equal(farMiss, null);
});

test('jagged tear polygon expands shard polygon with doubled vertex detail', () => {
  const metrics = createEggMetrics();
  const shards = generateEggShards({
    metrics,
    impactPoint: { x: 0, y: 0 },
    shardCount: 16,
    microShardCount: 1,
    baseAdhesion: 0.4,
    rng: mulberry32(7),
  });
  const shard = shards[0];
  const tear = createJaggedTearPolygon(shard.polygon, { x: 1, y: 0 }, 0.7, mulberry32(8));
  assert.equal(tear.length, shard.polygon.length * 2);
  assert.ok(Math.abs(polygonSignedArea(tear)) > shard.area * 0.7);
});

test('128x160 mirror mask pixel counter is exact and runs in < 2ms', () => {
  const totalPixels = MASK_WIDTH * MASK_HEIGHT;
  const buf = new Uint8ClampedArray(totalPixels * 4);
  const expectedOpaque = 12_345;
  for (let i = 0; i < expectedOpaque; i++) {
    buf[i * 4 + 3] = 255;
  }
  // Half-transparent pixels at/below threshold should not count
  buf[expectedOpaque * 4 + 3] = 128;

  const t0 = performance.now();
  const counted = countOpaquePixels(buf, 128);
  const elapsedMs = performance.now() - t0;

  assert.equal(counted, expectedOpaque);
  assert.ok(elapsedMs < 2, `pixel counter took ${elapsedMs.toFixed(3)}ms (budget < 2ms)`);
});
