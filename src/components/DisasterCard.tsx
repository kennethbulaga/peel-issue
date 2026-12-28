import { useState } from 'react';
import { DINERS } from '../data/diners.ts';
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
  onPeelAnother,
}: DisasterCardProps) {
  const [copied, setCopied] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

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
