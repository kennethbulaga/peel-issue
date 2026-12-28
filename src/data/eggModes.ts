import type { EggModeConfig, EggModeId } from '../engine/types.ts';

export const EGG_MODES: Record<EggModeId, EggModeConfig> = {
  'ice-bathed': {
    id: 'ice-bathed',
    label: 'Ice-Bathed',
    shortLabel: 'Easy',
    tagline: 'No timer · Loose shell',
    shardCount: 14,
    microShardCount: 1,
    baseAdhesion: 0.24,
    safePullSpeed: 560,
    cascadeBoost: 0.1,
    burnDurationMs: 0,
    timeLimitSec: 0,
    flyIntervalSec: 0,
    bumpIntervalSec: 0,
    shellBaseColor: '#F3E2CC',
    shellShadowColor: '#D9BF9E',
    speckleColor: '#8B684C',
  },
  'hot-pot': {
    id: 'hot-pot',
    label: 'Hot Pot',
    shortLabel: 'Medium',
    tagline: '30s · Burns thumb + Langaw',
    shardCount: 20,
    microShardCount: 2,
    baseAdhesion: 0.54,
    safePullSpeed: 365,
    cascadeBoost: 0.16,
    burnDurationMs: 950,
    timeLimitSec: 30,
    flyIntervalSec: 8,
    bumpIntervalSec: 0,
    shellBaseColor: '#E6C9A8',
    shellShadowColor: '#C8A47C',
    speckleColor: '#7D5A3E',
  },
  'sari-sari': {
    id: 'sari-sari',
    label: 'Hard · Sari-Sari Egg',
    shortLabel: 'Hard',
    tagline: '40s · Steaming · Fused shell · Langaw',
    shardCount: 24,
    microShardCount: 2,
    baseAdhesion: 0.68,
    safePullSpeed: 295,
    cascadeBoost: 0.19,
    burnDurationMs: 1050,
    timeLimitSec: 40,
    flyIntervalSec: 6.5,
    bumpIntervalSec: 0,
    shellBaseColor: '#DFBF99',
    shellShadowColor: '#BA9368',
    speckleColor: '#69472E',
  },
};

export const DEFAULT_EGG_MODE: EggModeId = 'sari-sari';

export const EGG_MODE_LIST: readonly EggModeConfig[] = [
  EGG_MODES['sari-sari'],
];
