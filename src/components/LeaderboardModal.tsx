import { useEffect, useState } from 'react';
import {
  fetchLeaderboard,
  type LeaderboardEntry,
} from '../data/leaderboard.ts';

export interface LeaderboardModalProps {
  highlightId: number | null;
  onClose: () => void;
}

export function LeaderboardModal({
  highlightId,
  onClose,
}: LeaderboardModalProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchLeaderboard(15)
      .then((data) => {
        if (!active) return;
        setEntries(data);
        setError(null);
      })
      .catch(() => {
        if (!active) return;
        setError('Could not load leaderboard. Try again.');
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const handleRefresh = () => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cleanest peels leaderboard"
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/78 px-4 backdrop-blur-xs"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
      }}
      onClick={onClose}
    >
      <div
        className="animate-card-pop flex max-h-[82dvh] w-full max-w-[360px] flex-col overflow-hidden rounded-3xl border-[3px] border-ink bg-ticket-paper text-ink shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ticket Header */}
        <div className="flex items-start justify-between border-b-2 border-dashed border-ink/20 px-5 pt-4 pb-3">
          <div>
            <p className="text-[10px] font-black tracking-widest text-stamp-red uppercase">
              Hard Mode · Closest to 100%
            </p>
            <h2 className="mt-0.5 text-xl font-black tracking-tight">
              🏆 Cleanest Peels
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRefresh}
              aria-label="Refresh leaderboard"
              className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-ink bg-egg-white text-sm font-black text-ink transition-transform duration-100 ease-out active:scale-95"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-ink bg-egg-yolk text-sm font-black text-ink transition-transform duration-100 ease-out active:scale-95"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scores List */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {loading ? (
            <p className="py-10 text-center text-xs font-bold text-ink/60">
              Loading top peelers...
            </p>
          ) : error ? (
            <div className="py-8 text-center">
              <p className="text-xs font-bold text-stamp-red">{error}</p>
              <button
                type="button"
                onClick={handleRefresh}
                className="mt-3 rounded-xl border-2 border-ink bg-egg-yolk px-4 py-1.5 text-xs font-black text-ink"
              >
                Retry
              </button>
            </div>
          ) : entries.length === 0 ? (
            <p className="py-10 text-center text-xs font-bold text-ink/65">
              No clean serves yet. Be the first #1!
            </p>
          ) : (
            <ol className="flex flex-col gap-1.5">
              {entries.map((entry, idx) => {
                const rank = idx + 1;
                const isHighlighted = highlightId !== null && entry.id === highlightId;
                const medal =
                  rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;

                return (
                  <li
                    key={entry.id}
                    className={`flex items-center justify-between rounded-xl border-2 px-3 py-2 text-xs ${
                      isHighlighted
                        ? 'border-ink bg-egg-yolk/45 font-black'
                        : rank === 1
                          ? 'border-ink/40 bg-egg-yolk/20 font-bold'
                          : 'border-ink/12 bg-egg-white/70 font-semibold'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-6 shrink-0 text-center font-black tabular-nums">
                        {medal}
                      </span>
                      <span className="truncate font-extrabold text-ink">
                        {entry.playerName}
                      </span>
                    </div>

                    <div className="ml-2 flex shrink-0 items-baseline gap-2 tabular-nums">
                      <span className="text-sm font-black text-ink">
                        {entry.remainingPct.toFixed(1)}%
                      </span>
                      <span className="text-[11px] font-bold text-ink/60">
                        {entry.timeSec.toFixed(1)}s
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Footer */}
        <div className="border-t-2 border-dashed border-ink/20 px-5 py-2.5 text-center text-[10px] font-bold text-ink/60">
          Clean serves only · Tie-breaker: fastest time
        </div>
      </div>
    </div>
  );
}
