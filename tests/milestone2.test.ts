import test from 'node:test';
import assert from 'node:assert/strict';
import { createEggMetrics, generateEggShards } from '../src/engine/eggGeometry.ts';
import { ShellPile } from '../src/engine/shellPile.ts';

test('ShellPile spawns meaty underside white chunk, stays inside viewport, and settles on floor', () => {
  const metrics = createEggMetrics();
  const shards = generateEggShards({
    metrics,
    impactPoint: { x: 0, y: 0 },
    shardCount: 16,
    microShardCount: 1,
    baseAdhesion: 0.5,
  });

  const pile = new ShellPile();
  const shard = shards[0];
  const item = pile.spawn({
    shard,
    worldX: 195,
    worldY: 360,
    vx: 220,
    vy: -140,
    tornWhiteEggLocal: shard.polygon,
    eggScale: 1,
    shellColor: '#E6C9A8',
    floorY: 720,
    viewportW: 390,
  });

  assert.equal(pile.items.length, 1);
  assert.ok(item.tornWhitePolygon !== null, 'glued torn white chunk preserved');
  assert.equal(item.tornWhitePolygon.length, shard.polygon.length);

  // Simulate 2.5 seconds at 60 FPS
  for (let i = 0; i < 150; i++) {
    pile.update(1 / 60, 390);
  }

  assert.equal(item.settled, true, 'shard should settle on the counter ledge');
  assert.ok(item.x >= 20 && item.x <= 370, 'shard stayed clamped inside viewport');
  assert.ok(item.y <= 720, 'shard settled at or above floorY');

  pile.clear();
  assert.equal(pile.items.length, 0);
});
