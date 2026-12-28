import type { PeelResult } from '../engine/types.ts';

const RECORDS_STORAGE_KEY = 'peel-issue:records:v1';

export interface PlayerRecords {
  bestCleanPct: number | null;
  worstDisasterPct: number | null;
  roundsPlayed: number;
}

export interface RecordUpdateOutcome {
  records: PlayerRecords;
  isNewBest: boolean;
  isNewWorst: boolean;
}

const DEFAULT_RECORDS: PlayerRecords = {
  bestCleanPct: null,
  worstDisasterPct: null,
  roundsPlayed: 0,
};

export function loadRecords(): PlayerRecords {
  if (typeof window === 'undefined') return { ...DEFAULT_RECORDS };
  try {
    const raw = window.localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RECORDS };
    const parsed = JSON.parse(raw) as Partial<PlayerRecords>;
    return {
      bestCleanPct:
        typeof parsed.bestCleanPct === 'number' ? parsed.bestCleanPct : null,
      worstDisasterPct:
        typeof parsed.worstDisasterPct === 'number' ? parsed.worstDisasterPct : null,
      roundsPlayed:
        typeof parsed.roundsPlayed === 'number' ? parsed.roundsPlayed : 0,
    };
  } catch {
    return { ...DEFAULT_RECORDS };
  }
}

export function applyRoundToRecords(
  current: PlayerRecords,
  result: PeelResult,
): RecordUpdateOutcome {
  const pct = result.eggRemainingPct;
  const isCleanServe =
    result.microShardsMissed === 0 &&
    !result.pancaked &&
    !result.timedOut &&
    !result.flyLanded;

  let bestCleanPct = current.bestCleanPct;
  let isNewBest = false;
  if (isCleanServe && (bestCleanPct === null || pct > bestCleanPct)) {
    bestCleanPct = pct;
    isNewBest = true;
  }

  let worstDisasterPct = current.worstDisasterPct;
  let isNewWorst = false;
  if (worstDisasterPct === null || pct < worstDisasterPct) {
    worstDisasterPct = pct;
    isNewWorst = true;
  }

  return {
    records: {
      bestCleanPct,
      worstDisasterPct,
      roundsPlayed: current.roundsPlayed + 1,
    },
    isNewBest,
    isNewWorst,
  };
}

export function saveAndRecordRound(result: PeelResult): RecordUpdateOutcome {
  const current = loadRecords();
  const outcome = applyRoundToRecords(current, result);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        RECORDS_STORAGE_KEY,
        JSON.stringify(outcome.records),
      );
    } catch {
      // Ignore storage errors in private/restricted WebViews
    }
  }
  return outcome;
}
