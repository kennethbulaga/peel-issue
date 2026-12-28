import type { GameHudSnapshot } from '../engine/gameController.ts';

export interface GameHudProps {
  hud: GameHudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onRestart: () => void;
  onOpenLeaderboard: () => void;
  onServe: () => void;
}

/**
 * Ultra-clean 3-Element Mobile Thumb-Zone HUD (Single Unified Hard Mode):
 * Top safe-area: Compact PEEL ISSUE pill + Quick Restart + Mute toggle + bold tabular % & 35s timer.
 * Bottom safe-area: Chunky Serve button (locked until all main shell shards are cleared).
 */
export function GameHud({
  hud,
  muted,
  onToggleMute,
  onRestart,
  onOpenLeaderboard,
  onServe,
}: GameHudProps) {
  const isRoundOver = hud.phase === 'pancaked' || hud.phase === 'served';

  return (
    <>
      <header
        className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col items-center gap-2 px-3"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-full border-2 border-ink bg-counter-surface/92 px-3.5 py-1.5 shadow-md backdrop-blur-xs">
            <span className="text-xs font-black tracking-tight text-egg-white">
              PEEL ISSUE
            </span>
            <span className="rounded-full bg-stamp-red px-2 py-0.5 text-[10px] font-black tracking-wide text-egg-white uppercase">
              HARD
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            aria-label="Open cleanest peels leaderboard"
            title="Leaderboard"
            className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-counter-surface/92 text-sm font-black text-egg-white shadow-md transition-transform duration-100 ease-out active:scale-95"
          >
            🏆
          </button>

          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart with a fresh egg"
            title="New egg"
            className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-counter-surface/92 text-base font-black text-egg-white shadow-md transition-transform duration-100 ease-out active:scale-95"
          >
            ↺
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            aria-pressed={muted}
            className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-counter-surface/92 text-sm font-black text-egg-white shadow-md transition-transform duration-100 ease-out active:scale-95"
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>

        <div className="flex flex-col items-center text-center">
          <div className="flex items-baseline gap-2.5">
            <div
              key={hud.ripTick}
              className={`text-5xl leading-none font-black tracking-tight tabular-nums drop-shadow-[0_3px_0_#2B211A] ${
                hud.ripTick > 0 ? 'animate-rip-shake' : ''
              } ${
                hud.remainingPct < 40
                  ? 'text-stamp-red'
                  : hud.remainingPct < 75
                    ? 'text-egg-yolk'
                    : 'text-egg-white'
              }`}
            >
              {hud.remainingPct.toFixed(1)}%
            </div>
            {hud.timeLeftSec !== null && (
              <span
                aria-label="Time remaining"
                className={`rounded-full border-2 border-ink px-2.5 py-0.5 text-xs font-black tabular-nums shadow-xs ${
                  hud.timeLeftSec <= 6
                    ? 'animate-pulse bg-stamp-red text-egg-white'
                    : hud.timeLeftSec <= 12
                      ? 'bg-egg-yolk text-ink'
                      : 'bg-counter-surface/90 text-egg-shell'
                }`}
              >
                ⏱ {hud.timeLeftSec.toFixed(1)}s
              </span>
            )}
          </div>
          <p className="mt-1 px-4 text-xs font-bold tracking-wide text-egg-shell/90 uppercase">
            {hud.phase === 'ready' && 'Hold egg to crack'}
            {hud.phase === 'charging' && 'Release in the green'}
            {hud.phase === 'peeling' &&
              (hud.canServe
                ? hud.microShardsLeft > 0
                  ? 'Ready to serve · check for tiny specks'
                  : 'Clean! Ready to serve'
                : `Drag shards slowly · ${hud.removedShellPct}% peeled`)}
          </p>
        </div>
      </header>

      {!isRoundOver && (
        <footer
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-center px-5"
          style={{ paddingBottom: 'max(1.1rem, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            disabled={!hud.canServe}
            onClick={onServe}
            className={`pointer-events-auto min-h-12 rounded-2xl border-2 border-ink px-8 py-3 text-base font-black shadow-[0_4px_0_#2B211A] transition-transform duration-100 ease-out ${
              hud.canServe
                ? 'bg-egg-yolk text-ink active:translate-y-0.5 active:scale-[0.97] active:shadow-[0_2px_0_#2B211A]'
                : 'bg-counter-surface/85 text-egg-shell/45 opacity-75'
            }`}
          >
            {hud.canServe ? 'Serve Egg' : `Peel to Serve (${hud.removedShellPct}%)`}
          </button>
        </footer>
      )}
    </>
  );
}
