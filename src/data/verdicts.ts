import { EGG_MODES } from './eggModes.ts';
import type { PeelResult } from '../engine/types.ts';

export interface VerdictInfo {
  /** Short rubber-stamp headline for the Carinderia Order Ticket */
  stamp: string;
  /** Blunt one-line roast shown under the score */
  line: string;
  /** True when the player bit into a missed micro-shard */
  isCrunchFail: boolean;
  /** Stamp ink accent color */
  accentColor: string;
}

export function getVerdict(result: PeelResult): VerdictInfo {
  if (result.timedOut) {
    return {
      stamp: "TIME'S UP!",
      line: 'Malamig na yung sinangag. Too slow!',
      isCrunchFail: false,
      accentColor: '#D63B2F',
    };
  }

  if (result.microShardsMissed > 0) {
    return {
      stamp: 'CRUNCH! ATE A SHELL.',
      line:
        result.microShardsMissed === 1
          ? 'Missed 1 tiny shell speck. Ruined the bite.'
          : `Missed ${result.microShardsMissed} tiny shell specks. Pure grit.`,
      isCrunchFail: true,
      accentColor: '#D63B2F',
    };
  }

  if (result.flyLanded) {
    return {
      stamp: 'LANGAW ALERT!',
      line: 'A fly landed on it and you still served it.',
      isCrunchFail: false,
      accentColor: '#D63B2F',
    };
  }

  const pct = result.eggRemainingPct;

  if (result.pancaked || pct <= 0) {
    return {
      stamp: 'OBLITERATED',
      line: 'Successfully peeled the egg out of the egg.',
      isCrunchFail: false,
      accentColor: '#D63B2F',
    };
  }
  if (pct < 10) {
    return {
      stamp: 'A MEMORY OF AN EGG',
      line: 'At this point just eat plain garlic rice.',
      isCrunchFail: false,
      accentColor: '#D63B2F',
    };
  }
  if (pct < 40) {
    return {
      stamp: 'BARE YOLK SURVIVOR',
      line: 'The shell pile has more egg than your plate.',
      isCrunchFail: false,
      accentColor: '#D63B2F',
    };
  }
  if (pct < 70) {
    return {
      stamp: 'MOUSE-NIBBLED',
      line: 'Looks like a mouse nibbled it.',
      isCrunchFail: false,
      accentColor: '#C86D14',
    };
  }
  if (pct < 95) {
    return {
      stamp: 'TAPSILOG READY',
      line: 'Presentable. Ready for tapsilog.',
      isCrunchFail: false,
      accentColor: '#2E7D32',
    };
  }
  if (result.peelTimeMs >= 28_000) {
    return {
      stamp: 'OVER NAMAN SA BAGAL',
      line: `${(result.peelTimeMs / 1000).toFixed(1)}s?! Malamig na yung sinangag.`,
      isCrunchFail: false,
      accentColor: '#C86D14',
    };
  }
  return {
    stamp: 'SUSPICIOUSLY CLEAN',
    line: 'Suspiciously clean. Probably used a spoon.',
    isCrunchFail: false,
    accentColor: '#2E7D32',
  };
}

/** Formats a compact one-line roast ready to paste into Facebook comments. */
export function formatCopyRoast(result: PeelResult): string {
  const verdict = getVerdict(result);
  const modeLabel = EGG_MODES[result.mode].shortLabel;
  const secs = (result.peelTimeMs / 1000).toFixed(1);

  if (verdict.isCrunchFail) {
    return `Peel Issue — ${result.eggRemainingPct.toFixed(1)}% (${verdict.stamp}) on ${modeLabel} in ${secs}s 🥚`;
  }
  return `Peel Issue — ${result.eggRemainingPct.toFixed(1)}% Egg Remaining (${verdict.stamp}) on ${modeLabel} in ${secs}s 🥚`;
}
