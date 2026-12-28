import { useState } from 'react';
import { DINERS } from '../data/diners.ts';
import {
  isEligibleForLeaderboard,
  loadSavedPlayerName,
  sanitizePlayerName,
  submitLeaderboardScore,
} from '../data/leaderboard.ts';
import type { RecordUpdateOutcome } from '../data/records.ts';
import { formatCopyRoast } from '../data/verdicts.ts';
import type { ComposedDisasterCard } from '../engine/cardComposer.ts';
import type { PeelResult, PlayerPersona } from '../engine/types.ts';

export interface DisasterCardProps {
  result: PeelResult;
  card: ComposedDisasterCard | null;
  recordOutcome: RecordUpdateOutcome | null;
  persona: PlayerPersona;
  onTogglePersona: () => void;
  onOpenLeaderboard: (highlightId?: number) => void;
  onPeelAnother: () => void;
}

/**
 * Result overlay displaying the composed 1080x1350 Tapsilog Plate + Carinderia Ticket.
 * Implements the 4-tier Facebook In-App Browser safe save/share chain:
 *   1. Visible <img> for universal long-press -> Save Image
 *   2. navigator.share({ files }) when supported
 *   3. <a download> fallback on desktop / external browsers
 *   4. One-tap "Copy Roast" clipboard fallback
 */
export function DisasterCard({
  result,
  card,
  recordOutcome,
  persona,
  onTogglePersona,
  onOpenLeaderboard,
  onPeelAnother,
}: DisasterCardProps) {
  const [copied, setCopied] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState<string>(() => loadSavedPlayerName());
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const canSubmitScore = isEligibleForLeaderboard(result);

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitScore || submitting || submittedId !== null) return;
    const clean = sanitizePlayerName(playerName);
    if (!clean) {
      setSubmitError('Enter a name first.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const entry = await submitLeaderboardScore(clean, result);
      setPlayerName(entry.playerName);
      setSubmittedId(entry.id);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not post score.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveOrShare = async () => {
    if (!card) return;
    const filename = `peel-issue-${result.eggRemainingPct.toFixed(1)}pct.png`;

    // Tier 2: Web Share API with PNG file (iOS Safari / Android Chrome)
    if (card.blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const file = new File([card.blob], filename, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      if (canShareFiles) {
        try {
          await navigator.share({
            title: 'Peel Issue',
            text: formatCopyRoast(result),
            files: [file],
          });
          return;
        } catch (err) {
          // User cancelled share sheet -> do nothing; other errors fall through to download
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
    }

    // Tier 3: Standard anchor download (desktop & standalone mobile browsers)
    try {
      const a = document.createElement('a');
      a.href = card.dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setSaveNotice('Saved! (Or long-press image)');
      window.setTimeout(() => setSaveNotice(null), 2400);
    } catch {
      setSaveNotice('Long-press the card image to save');
    }
  };

  const handleCopyRoast = async () => {
    const text = formatCopyRoast(result);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted WebViews
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const records = recordOutcome?.records;
  const diner = DINERS[result.diner];
  const isDisasterFail =
    result.microShardsMissed > 0 ||
    Boolean(result.timedOut) ||
    Boolean(result.flyLanded) ||
    result.pancaked;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Egg peel result card"
      className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-black/78 px-4 backdrop-blur-xs"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
      }}
    >
      <div
        className={`flex w-full max-w-[360px] flex-col items-center gap-2.5 ${
          isDisasterFail ? 'animate-crunch-rattle' : 'animate-card-pop'
        }`}
      >
        {/* Served-to indicator + subtle Kuya/Ate persona switcher */}
        <div className="flex w-full items-center justify-between px-1 text-[11px] font-extrabold text-egg-shell/85">
          <span>🍽 Served to {diner.name}</span>
          <button
            type="button"
            onClick={onTogglePersona}
            className="rounded-full border border-egg-shell/30 bg-counter-surface/80 px-2.5 py-0.5 text-[10px] font-bold text-egg-shell transition-transform duration-100 ease-out active:scale-95"
          >
            Calling you: {persona === 'fem' ? 'Ate' : 'Kuya'} ⇄
          </button>
        </div>

        {/* Visible <img> for universal FB IAB long-press -> Save Image */}
        <div className="relative w-full overflow-hidden rounded-2xl border-[3px] border-ink bg-counter-surface shadow-[0_14px_36px_rgba(0,0,0,0.55)]">
          {card ? (
            <img
              src={card.dataUrl}
              alt={`Peel Issue result: ${result.eggRemainingPct.toFixed(1)}% egg remaining`}
              className="block aspect-[4/5] max-h-[54dvh] w-full object-contain select-auto"
              style={{ WebkitTouchCallout: 'default' }}
            />
          ) : (
            <div className="flex aspect-[4/5] max-h-[54dvh] w-full items-center justify-center text-sm font-bold text-egg-shell">
              Plating egg...
            </div>
          )}
        </div>

        <p className="text-[11px] font-semibold text-egg-shell/80">
          {saveNotice ?? 'Long-press image to save for Facebook comments'}
        </p>

        {/* Dual Personal Records (Best Clean + Worst Disaster) */}
        {records && (
          <div className="flex w-full items-center justify-center gap-2 text-xs font-bold">
            <div className="flex items-center gap-1.5 rounded-full border border-ink bg-counter-surface/95 px-3 py-1 text-egg-white">
              <span className="text-egg-shell/75">Best:</span>
              <span className="tabular-nums">
                {records.bestCleanPct !== null ? `${records.bestCleanPct.toFixed(1)}%` : '—'}
              </span>
              {recordOutcome?.isNewBest && (
                <span className="rounded bg-egg-yolk px-1 text-[10px] font-black text-ink">
                  NEW
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 rounded-full border border-ink bg-counter-surface/95 px-3 py-1 text-egg-white">
              <span className="text-egg-shell/75">Worst:</span>
              <span className="tabular-nums text-stamp-red">
                {records.worstDisasterPct !== null
                  ? `${records.worstDisasterPct.toFixed(1)}%`
                  : '—'}
              </span>
              {recordOutcome?.isNewWorst && (
                <span className="rounded bg-stamp-red px-1 text-[10px] font-black text-egg-white">
                  NEW
                </span>
              )}
            </div>
          </div>
        )}

        {/* Inline Leaderboard Submit (Clean Serves Only) */}
        {canSubmitScore && (
          <div className="w-full">
            {submittedId !== null ? (
              <button
                type="button"
                onClick={() => onOpenLeaderboard(submittedId)}
                className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-egg-yolk/25 px-3 py-2 text-xs font-black text-egg-yolk transition-transform duration-100 ease-out active:scale-[0.98]"
              >
                🏆 Score posted! View Leaderboard →
              </button>
            ) : (
              <form
                onSubmit={(e) => void handleSubmitScore(e)}
                className="flex w-full items-center gap-1.5"
              >
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  maxLength={18}
                  placeholder="Name for Top 15 leaderboard"
                  aria-label="Your name for the leaderboard"
                  className="min-h-10 min-w-0 flex-1 rounded-xl border-2 border-ink bg-ticket-paper px-3 py-1.5 text-xs font-bold text-ink placeholder:text-ink/45 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-egg-yolk px-3.5 py-1.5 text-xs font-black text-ink shadow-[0_3px_0_#2B211A] transition-transform duration-100 ease-out active:translate-y-0.5 active:scale-[0.97] disabled:opacity-60"
                >
                  {submitting ? (
                    '...'
                  ) : (
                    <>
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      >
                        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                        <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                        <path d="M4 22h16" />
                        <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                        <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                        <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                      </svg>
                      <span>Post</span>
                    </>
                  )}
                </button>
              </form>
            )}
            {submitError && (
              <p className="mt-1 text-center text-[11px] font-bold text-stamp-red">
                {submitError}
              </p>
            )}
          </div>
        )}

        {/* Primary Action Row: Save Card + < 0.3s Peel Another */}
        <div className="grid w-full grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!card}
            onClick={() => void handleSaveOrShare()}
            className="min-h-12 rounded-2xl border-2 border-ink bg-ticket-paper px-4 py-3 text-sm font-black text-ink shadow-[0_4px_0_#2B211A] transition-transform duration-100 ease-out active:translate-y-0.5 active:scale-[0.97] active:shadow-[0_2px_0_#2B211A] disabled:opacity-60"
          >
            Save Card
          </button>

          <button
            type="button"
            onClick={onPeelAnother}
            className="min-h-12 rounded-2xl border-2 border-ink bg-egg-yolk px-4 py-3 text-sm font-black text-ink shadow-[0_4px_0_#2B211A] transition-transform duration-100 ease-out active:translate-y-0.5 active:scale-[0.97] active:shadow-[0_2px_0_#2B211A]"
          >
            Peel Another
          </button>
        </div>

        {/* Tier 4 Fallback: One-tap Copy Roast */}
        <button
          type="button"
          onClick={() => void handleCopyRoast()}
          className="min-h-10 w-full rounded-xl border border-egg-shell/25 bg-counter-surface/85 px-4 py-2 text-xs font-extrabold text-egg-shell transition-transform duration-100 ease-out active:scale-[0.98]"
        >
          {copied ? 'Copied roast to clipboard!' : 'Copy Roast for Comments'}
        </button>
      </div>
    </div>
  );
}
