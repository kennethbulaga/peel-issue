import type { PeelResult } from '../engine/types.ts';

const PLAYER_NAME_KEY = 'peel-issue:player-name:v1';
const CLIENT_ID_KEY = 'peel-issue:client-id:v1';

// Public Supabase project URL & publishable key (RLS + RPC enforce all write rules).
// Can be overridden via Vite env vars in Vercel if needed.
const SUPABASE_URL =
  import.meta.env?.VITE_SUPABASE_URL || 'https://qgygtpbsddnpoatlkmbt.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_NTYlsj1Mj6K3Kkw52BJz4Q_ssOsRRWV';

export interface LeaderboardEntry {
  id: number;
  playerName: string;
  remainingPct: number;
  timeSec: number;
  ripCount: number;
  createdAt: string;
}

interface RawLeaderboardRow {
  id: number;
  player_name: string;
  remaining_pct: number | string;
  time_sec: number | string;
  rip_count: number;
  created_at: string;
}

function mapRow(row: RawLeaderboardRow): LeaderboardEntry {
  return {
    id: Number(row.id),
    playerName: String(row.player_name),
    remainingPct: Number(row.remaining_pct),
    timeSec: Number(row.time_sec),
    ripCount: Number(row.rip_count),
    createdAt: String(row.created_at),
  };
}

export function sanitizePlayerName(raw: string): string {
  return raw
    .replace(/[^A-Za-z0-9 _.-]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
}

export function isEligibleForLeaderboard(result: PeelResult): boolean {
  const timeSec = result.peelTimeMs / 1000;
  if (result.pancaked || result.timedOut || result.flyLanded) return false;
  if (result.microShardsMissed > 0) return false;
  if (result.eggRemainingPct < 0.1 || result.eggRemainingPct > 100) return false;
  if (timeSec < 4.0 || timeSec > 40.0) return false;
  if (result.eggRemainingPct >= 99.95 && result.ripCount > 0) return false;
  return true;
}

export function loadSavedPlayerName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return sanitizePlayerName(window.localStorage.getItem(PLAYER_NAME_KEY) ?? '');
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, sanitizePlayerName(name));
  } catch {
    // Ignore storage errors
  }
}

function getOrCreateClientId(): string {
  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(CLIENT_ID_KEY);
      if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
    } catch {
      // Fall through
    }
  }
  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : '00000000-0000-4000-8000-' +
        Math.floor(Math.random() * 1e12)
          .toString(16)
          .padStart(12, '0');
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CLIENT_ID_KEY, generated);
    } catch {
      // Ignore
    }
  }
  return generated;
}

function supabaseHeaders(): Record<string, string> {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchLeaderboard(limit = 15): Promise<LeaderboardEntry[]> {
  const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
  const url =
    `${SUPABASE_URL}/rest/v1/leaderboard_scores` +
    `?select=id,player_name,remaining_pct,time_sec,rip_count,created_at` +
    `&order=remaining_pct.desc,time_sec.asc,created_at.asc` +
    `&limit=${safeLimit}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: supabaseHeaders(),
  });
  if (!res.ok) {
    throw new Error('Could not load leaderboard.');
  }
  const rows = (await res.json()) as RawLeaderboardRow[];
  return rows.map(mapRow);
}

export async function submitLeaderboardScore(
  playerName: string,
  result: PeelResult,
): Promise<LeaderboardEntry> {
  const cleanName = sanitizePlayerName(playerName);
  if (cleanName.length < 1) {
    throw new Error('Enter a name (1–18 characters).');
  }
  if (!isEligibleForLeaderboard(result)) {
    throw new Error('Only clean serves (4s–40s, no crunch or langaw) qualify.');
  }

  savePlayerName(cleanName);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/submit_leaderboard_score`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({
      p_player_name: cleanName,
      p_remaining_pct: Number(result.eggRemainingPct.toFixed(1)),
      p_time_sec: Number((result.peelTimeMs / 1000).toFixed(1)),
      p_rip_count: Math.max(0, Math.floor(result.ripCount)),
      p_client_id: getOrCreateClientId(),
    }),
  });

  if (!res.ok) {
    let message = 'Could not submit score.';
    try {
      const errBody = (await res.json()) as { message?: string };
      if (errBody.message && errBody.message.length <= 90) {
        message = errBody.message;
      }
    } catch {
      // Keep generic message
    }
    throw new Error(message);
  }

  const rows = (await res.json()) as RawLeaderboardRow[];
  const first = rows[0];
  if (!first) {
    throw new Error('Score submitted, but no row returned.');
  }
  return mapRow(first);
}
