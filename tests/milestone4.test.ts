import test from 'node:test';
import assert from 'node:assert/strict';
import { getDinerVerdictReaction } from '../src/data/diners.ts';
import {
  isEligibleForLeaderboard,
  sanitizePlayerName,
} from '../src/data/leaderboard.ts';
import { applyRoundToRecords, type PlayerRecords } from '../src/data/records.ts';
import {
  countRemainingMainShards,
  createEggMetrics,
  generateEggShards,
} from '../src/engine/eggGeometry.ts';

test('dual personal records track Best Clean Peel and Worst Disaster independently', () => {
  let state: PlayerRecords = {
    bestCleanPct: null,
    worstDisasterPct: null,
    roundsPlayed: 0,
  };

  // Round 1: clean 84.5% peel sets both Best and Worst initially
  const r1 = applyRoundToRecords(state, {
    eggRemainingPct: 84.5,
    peelTimeMs: 18000,
    microShardsMissed: 0,
    mode: 'hot-pot',
    diner: 'nanay',
    pancaked: false,
    ripCount: 1,
    maxCleanCombo: 5,
  });
  assert.equal(r1.isNewBest, true);
  assert.equal(r1.isNewWorst, true);
  assert.equal(r1.records.bestCleanPct, 84.5);
  assert.equal(r1.records.worstDisasterPct, 84.5);
  state = r1.records;

  // Round 2: CRUNCH fail at 96.0% must NOT count as Best Clean Peel
  const r2 = applyRoundToRecords(state, {
    eggRemainingPct: 96.0,
    peelTimeMs: 12000,
    microShardsMissed: 1,
    mode: 'ice-bathed',
    diner: 'tatay',
    pancaked: false,
    ripCount: 0,
    maxCleanCombo: 10,
  });
  assert.equal(r2.isNewBest, false);
  assert.equal(r2.records.bestCleanPct, 84.5);
  state = r2.records;

  // Round 3: 0.0% pancake slam sets new Worst Disaster without overwriting Best Clean
  const r3 = applyRoundToRecords(state, {
    eggRemainingPct: 0,
    peelTimeMs: 1400,
    microShardsMissed: 0,
    mode: 'sari-sari',
    diner: 'bunso',
    pancaked: true,
    ripCount: 1,
    maxCleanCombo: 0,
  });
  assert.equal(r3.isNewBest, false);
  assert.equal(r3.isNewWorst, true);
  assert.equal(r3.records.bestCleanPct, 84.5);
  assert.equal(r3.records.worstDisasterPct, 0);
  assert.equal(r3.records.roundsPlayed, 3);
});

test('family diners (Nanay, Tatay, Bunso) react hysterically to CRUNCH and laugh at bare yolks', () => {
  const crunchNanay = getDinerVerdictReaction({
    eggRemainingPct: 88.2,
    peelTimeMs: 15000,
    microShardsMissed: 1,
    mode: 'hot-pot',
    diner: 'nanay',
    pancaked: false,
    ripCount: 0,
    maxCleanCombo: 6,
  });
  assert.equal(crunchNanay.mood, 'crunch');
  assert.equal(crunchNanay.actionTag, 'SPAT IT OUT!');
  assert.match(crunchNanay.quote, /balat/i);

  const yolkBunso = getDinerVerdictReaction({
    eggRemainingPct: 18.4,
    peelTimeMs: 22000,
    microShardsMissed: 0,
    mode: 'sari-sari',
    diner: 'bunso',
    persona: 'fem',
    pancaked: false,
    ripCount: 5,
    maxCleanCombo: 1,
  });
  assert.equal(yolkBunso.mood, 'laughing');
  assert.ok(yolkBunso.quote.includes('Ate'));
});

test('leaderboard sanitization and eligibility enforce clean-serve guardrails', () => {
  assert.equal(sanitizePlayerName('  <script>Kenzo!</script>  '), 'scriptKenzoscript');
  assert.equal(sanitizePlayerName('Juan   Dela   Cruz 123456'), 'Juan Dela Cruz 123');

  // Clean serve passes
  assert.equal(
    isEligibleForLeaderboard({
      eggRemainingPct: 96.4,
      peelTimeMs: 14200,
      microShardsMissed: 0,
      mode: 'sari-sari',
      diner: 'nanay',
      pancaked: false,
      ripCount: 0,
      maxCleanCombo: 12,
    }),
    true,
  );

  // CRUNCH, timeout, fly landed, pancake, or impossibly fast (<4s) must fail
  assert.equal(
    isEligibleForLeaderboard({
      eggRemainingPct: 98.0,
      peelTimeMs: 12000,
      microShardsMissed: 1,
      mode: 'sari-sari',
      diner: 'nanay',
      pancaked: false,
      ripCount: 0,
      maxCleanCombo: 10,
    }),
    false,
  );
  assert.equal(
    isEligibleForLeaderboard({
      eggRemainingPct: 100.0,
      peelTimeMs: 2000,
      microShardsMissed: 0,
      mode: 'sari-sari',
      diner: 'nanay',
      pancaked: false,
      ripCount: 0,
      maxCleanCombo: 10,
    }),
    false,
  );
  assert.equal(
    isEligibleForLeaderboard({
      eggRemainingPct: 91.0,
      peelTimeMs: 25000,
      microShardsMissed: 0,
      mode: 'sari-sari',
      diner: 'nanay',
      pancaked: false,
      timedOut: true,
      ripCount: 1,
      maxCleanCombo: 5,
    }),
    false,
  );
});

test('countRemainingMainShards only hits 0 when every non-micro shard is removed', () => {
  const metrics = createEggMetrics();
  const shards = generateEggShards({
    metrics,
    impactPoint: { x: 0, y: 0 },
    shardCount: 16,
    microShardCount: 2,
    baseAdhesion: 0.68,
  });

  const mainShards = shards.filter((s) => !s.isMicro);
  assert.equal(countRemainingMainShards(shards), mainShards.length);

  // Removing all but one main shard still keeps count > 0
  for (let i = 0; i < mainShards.length - 1; i++) {
    mainShards[i].removed = true;
  }
  assert.equal(countRemainingMainShards(shards), 1);

  // Removing the final main shard unlocks serve even if micro-shards remain
  mainShards[mainShards.length - 1].removed = true;
  assert.equal(countRemainingMainShards(shards), 0);
});
