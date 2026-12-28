import type { Shard, ShellPileItem, Vec2 } from './types.ts';

const GRAVITY = 1550; // px/s^2
const MAX_PILE_ITEMS = 60;

export interface SpawnPileItemParams {
  shard: Shard;
  /** World-space position of shard centroid at detach moment */
  worldX: number;
  worldY: number;
  /** Release velocity handed off from pointer gesture (px/s) */
  vx: number;
  vy: number;
  /** Egg-local jagged torn white polygon if this shard ripped egg white */
  tornWhiteEggLocal: Vec2[] | null;
  /** Scale factor from egg-local px to canvas world px */
  eggScale: number;
  shellColor: string;
  floorY: number;
  viewportW: number;
}

/**
 * Lightweight 2D ballistic + floor-settle shell pile.
 * Renders discarded shell shards with any ripped egg-white chunks still glued
 * to their underside along the bottom counter ledge.
 */
export class ShellPile {
  readonly items: ShellPileItem[] = [];
  private nextId = 1;

  spawn(params: SpawnPileItemParams): ShellPileItem {
    const {
      shard,
      worldX,
      worldY,
      vx,
      vy,
      tornWhiteEggLocal,
      eggScale,
      shellColor,
      floorY,
      viewportW,
    } = params;

    const cx = shard.centroid.x;
    const cy = shard.centroid.y;

    // Convert polygons into centroid-local world-scaled coordinates so they spin cleanly
    const localPoly: Vec2[] = shard.polygon.map((p) => ({
      x: (p.x - cx) * eggScale,
      y: (p.y - cy) * eggScale,
    }));

    const localWhite: Vec2[] | null = tornWhiteEggLocal
      ? tornWhiteEggLocal.map((p) => ({
          x: (p.x - cx) * eggScale,
          y: (p.y - cy) * eggScale,
        }))
      : null;

    const localSpeckles = shard.speckles.map((s) => ({
      x: (s.x - cx) * eggScale,
      y: (s.y - cy) * eggScale,
      r: s.r * eggScale,
      alpha: s.alpha,
    }));

    // Clamp release velocity so flings stay playful and inside viewport
    const clampedVx = Math.max(-520, Math.min(520, vx * 0.55));
    const clampedVy = Math.max(-420, Math.min(480, vy * 0.45 - 60));

    // Organic pile layering along the bottom counter ledge
    const pileJitter = Math.min(34, 8 + this.items.length * 0.9);
    const settleY = floorY - 6 - Math.random() * pileJitter;

    const item: ShellPileItem = {
      id: this.nextId++,
      polygon: localPoly,
      tornWhitePolygon: localWhite,
      x: Math.max(24, Math.min(viewportW - 24, worldX)),
      y: worldY,
      vx: clampedVx + (Math.random() - 0.5) * 90,
      vy: clampedVy,
      angle: (Math.random() - 0.5) * 0.25,
      vAngle: (clampedVx >= 0 ? 1 : -1) * (2.5 + Math.random() * 5.5),
      settled: false,
      settleY,
      shellColor,
      speckles: localSpeckles,
    };

    this.items.push(item);
    if (this.items.length > MAX_PILE_ITEMS) {
      this.items.shift();
    }
    return item;
  }

  update(dt: number, viewportW: number): void {
    const margin = 22;
    for (const item of this.items) {
      if (item.settled) continue;

      item.vy += GRAVITY * dt;
      item.vx *= Math.pow(0.92, dt * 60);
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.angle += item.vAngle * dt;

      // Soft wall bounce so shells stay on screen
      if (item.x < margin) {
        item.x = margin;
        item.vx = Math.abs(item.vx) * 0.45;
      } else if (item.x > viewportW - margin) {
        item.x = viewportW - margin;
        item.vx = -Math.abs(item.vx) * 0.45;
      }

      // Floor settle with subtle bounce
      if (item.y >= item.settleY) {
        item.y = item.settleY;
        if (Math.abs(item.vy) > 110) {
          item.vy = -item.vy * 0.24;
          item.vx *= 0.52;
          item.vAngle *= 0.45;
        } else {
          item.vy = 0;
          item.vx = 0;
          item.vAngle = 0;
          item.settled = true;
        }
      }
    }
  }

  /** Shifts settled items cleanly if the viewport resizes. */
  handleResize(newFloorY: number, viewportW: number): void {
    for (const item of this.items) {
      item.settleY = Math.min(item.settleY, newFloorY - 6);
      if (item.settled) {
        item.y = item.settleY;
      }
      item.x = Math.max(20, Math.min(viewportW - 20, item.x));
    }
  }

  clear(): void {
    this.items.length = 0;
  }
}
