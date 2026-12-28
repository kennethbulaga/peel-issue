import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatCopyRoast, getVerdict } from '../src/data/verdicts.ts';

const EXPECTED_SFX = [
  'shell_tap.wav',
  'shell_crack.wav',
  'peel_clean.wav',
  'white_rip.wav',
  'hot_sizzle.wav',
  'plate_plop.wav',
  'crunch_fail.wav',
  'mistake_bonk.wav',
  'wrong_buzzer.wav',
  'sad_trombone.wav',
  'fly_buzz.wav',
  'egg_squeak.wav',
];

test('all 7 foley WAV files exist in public/sfx with valid RIFF/WAVE headers', () => {
  const sfxDir = path.resolve(process.cwd(), 'public/sfx');
  for (const file of EXPECTED_SFX) {
    const full = path.join(sfxDir, file);
    assert.equal(fs.existsSync(full), true, `missing ${file}`);
    const buf = fs.readFileSync(full);
    assert.ok(buf.length > 1000, `${file} too small`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WAVE');
  }
});

test('verdict brackets and CRUNCH override resolve accurately', () => {
  const base = {
    peelTimeMs: 14200,
    microShardsMissed: 0,
    mode: 'hot-pot' as const,
    diner: 'nanay' as const,
    pancaked: false,
    ripCount: 1,
    maxCleanCombo: 4,
  };

  assert.equal(getVerdict({ ...base, eggRemainingPct: 97.4 }).stamp, 'SUSPICIOUSLY CLEAN');
  assert.equal(getVerdict({ ...base, eggRemainingPct: 81.2 }).stamp, 'TAPSILOG READY');
  assert.equal(getVerdict({ ...base, eggRemainingPct: 54.0 }).stamp, 'MOUSE-NIBBLED');
  assert.equal(getVerdict({ ...base, eggRemainingPct: 18.6 }).stamp, 'BARE YOLK SURVIVOR');
  assert.equal(getVerdict({ ...base, eggRemainingPct: 4.2 }).stamp, 'A MEMORY OF AN EGG');
  assert.equal(getVerdict({ ...base, eggRemainingPct: 0, pancaked: true }).stamp, 'OBLITERATED');

  // Missed micro-shard always triggers CRUNCH fail stamp
  const crunch = getVerdict({ ...base, eggRemainingPct: 92.5, microShardsMissed: 1 });
  assert.equal(crunch.isCrunchFail, true);
  assert.equal(crunch.stamp, 'CRUNCH! ATE A SHELL.');

  // Fly-landed round must stamp LANGAW ALERT! (never TAPSILOG READY)
  const flyFail = getVerdict({ ...base, eggRemainingPct: 88.5, flyLanded: true });
  assert.equal(flyFail.stamp, 'LANGAW ALERT!');

  // Slow-cheesed 95%+ peel (>= 28s) gets roasted instead of flexed
  const slowClean = getVerdict({ ...base, eggRemainingPct: 98.2, peelTimeMs: 34500 });
  assert.equal(slowClean.stamp, 'OVER NAMAN SA BAGAL');

  // Timed-out round must stamp TIME'S UP! (never TAPSILOG READY)
  const timeout = getVerdict({ ...base, eggRemainingPct: 88.5, timedOut: true });
  assert.equal(timeout.stamp, "TIME'S UP!");

  const roast = formatCopyRoast({ ...base, mode: 'sari-sari', eggRemainingPct: 12.6 });
  assert.ok(roast.includes('12.6%'));
  assert.ok(roast.includes('BARE YOLK SURVIVOR'));
  assert.ok(roast.includes('Hard'));
});
