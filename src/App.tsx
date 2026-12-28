import { useCallback, useRef, useState } from 'react';
import { soundManager } from './audio/soundManager.ts';
import { DisasterCard } from './components/DisasterCard.tsx';
import { GameCanvas } from './components/GameCanvas.tsx';
import { GameHud } from './components/GameHud.tsx';
import { LeaderboardModal } from './components/LeaderboardModal.tsx';
import { DEFAULT_EGG_MODE } from './data/eggModes.ts';
import {
  saveAndRecordRound,
  type RecordUpdateOutcome,
} from './data/records.ts';
import {
  composeDisasterCard,
  type ComposedDisasterCard,
} from './engine/cardComposer.ts';
import type {
  GameAudioEvent,
  GameHudSnapshot,
  PeelGameController,
} from './engine/gameController.ts';
import type { PeelResult, PlayerPersona } from './engine/types.ts';

const PERSONA_STORAGE_KEY = 'peel-issue:persona:v1';

const INITIAL_HUD: GameHudSnapshot = {
  mode: DEFAULT_EGG_MODE,
  phase: 'ready',
  remainingPct: 100,
  removedShellPct: 0,
  timeLeftSec: 40,
  canServe: false,
  cleanCombo: 0,
  ripCount: 0,
  microShardsLeft: 0,
  lastRipDelta: 0,
  ripTick: 0,
};

function loadSavedPersona(): PlayerPersona {
  if (typeof window === 'undefined') return 'masc';
  try {
    const raw = window.localStorage.getItem(PERSONA_STORAGE_KEY);
    return raw === 'fem' ? 'fem' : 'masc';
  } catch {
    return 'masc';
  }
}

export function App() {
  const controllerRef = useRef<PeelGameController | null>(null);
  const [persona, setPersona] = useState<PlayerPersona>(() => loadSavedPersona());
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [result, setResult] = useState<PeelResult | null>(null);
  const [card, setCard] = useState<ComposedDisasterCard | null>(null);
  const [recordOutcome, setRecordOutcome] = useState<RecordUpdateOutcome | null>(null);
  const [muted, setMuted] = useState<boolean>(() => soundManager.isMuted());
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [highlightScoreId, setHighlightScoreId] = useState<number | null>(null);

  const handleControllerReady = useCallback((ctrl: PeelGameController | null) => {
    controllerRef.current = ctrl;
  }, []);

  const handleAudioEvent = useCallback((event: GameAudioEvent) => {
    soundManager.play(event);
  }, []);

  const handleFirstGesture = useCallback(() => {
    soundManager.unlock();
  }, []);

  const handleRoundComplete = useCallback((roundResult: PeelResult) => {
    setResult(roundResult);
    setCard(null);
    setRecordOutcome(saveAndRecordRound(roundResult));

    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const eggSnapshot = ctrl.exportEggSnapshotCanvas();
    void composeDisasterCard(eggSnapshot, roundResult).then((composed) => {
      setCard(composed);
    });
  }, []);

  const handleToggleMute = () => {
    soundManager.unlock();
    setMuted(soundManager.toggleMute());
  };

  const handleServe = () => {
    soundManager.unlock();
    controllerRef.current?.serve();
  };

  const handlePeelAnother = () => {
    soundManager.unlock();
    setResult(null);
    setCard(null);
    controllerRef.current?.resetRound(DEFAULT_EGG_MODE);
  };

  const handleTogglePersona = () => {
    const next: PlayerPersona = persona === 'fem' ? 'masc' : 'fem';
    setPersona(next);
    try {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    if (result && controllerRef.current) {
      const updated = { ...result, persona: next };
      setResult(updated);
      const eggSnapshot = controllerRef.current.exportEggSnapshotCanvas();
      void composeDisasterCard(eggSnapshot, updated).then((composed) => {
        setCard(composed);
      });
    }
  };

  return (
    <main
      onPointerDown={handleFirstGesture}
      className="relative h-dvh w-full overflow-hidden bg-counter-bg text-egg-white"
    >
      <GameCanvas
        mode={DEFAULT_EGG_MODE}
        persona={persona}
        onControllerReady={handleControllerReady}
        onHudUpdate={setHud}
        onAudioEvent={handleAudioEvent}
        onRoundComplete={handleRoundComplete}
      />

      <GameHud
        hud={hud}
        muted={muted}
        onToggleMute={handleToggleMute}
        onRestart={handlePeelAnother}
        onOpenLeaderboard={() => {
          setHighlightScoreId(null);
          setLeaderboardOpen(true);
        }}
        onServe={handleServe}
      />

      {result && (
        <DisasterCard
          result={result}
          card={card}
          recordOutcome={recordOutcome}
          persona={persona}
          onTogglePersona={handleTogglePersona}
          onOpenLeaderboard={(id) => {
            setHighlightScoreId(id ?? null);
            setLeaderboardOpen(true);
          }}
          onPeelAnother={handlePeelAnother}
        />
      )}

      {leaderboardOpen && (
        <LeaderboardModal
          highlightId={highlightScoreId}
          onClose={() => setLeaderboardOpen(false)}
        />
      )}
    </main>
  );
}

export default App;
