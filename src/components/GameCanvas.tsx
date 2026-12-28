import { useEffect, useRef } from 'react';
import {
  PeelGameController,
  type GameAudioEvent,
  type GameHudSnapshot,
} from '../engine/gameController.ts';
import type { EggModeId, PeelResult, PlayerPersona } from '../engine/types.ts';

export interface GameCanvasProps {
  mode: EggModeId;
  persona: PlayerPersona;
  onControllerReady?: (controller: PeelGameController | null) => void;
  onHudUpdate?: (snapshot: GameHudSnapshot) => void;
  onAudioEvent?: (event: GameAudioEvent) => void;
  onRoundComplete?: (result: PeelResult) => void;
}

/**
 * Thin React mount for the 60 FPS Canvas 2D engine.
 * Never triggers per-frame React state updates; bridges discrete events via refs.
 */
export function GameCanvas({
  mode,
  persona,
  onControllerReady,
  onHudUpdate,
  onAudioEvent,
  onRoundComplete,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<PeelGameController | null>(null);
  const initialModeRef = useRef<EggModeId>(mode);

  const callbacksRef = useRef({
    onControllerReady,
    onHudUpdate,
    onAudioEvent,
    onRoundComplete,
  });

  useEffect(() => {
    callbacksRef.current = {
      onControllerReady,
      onHudUpdate,
      onAudioEvent,
      onRoundComplete,
    };
  }, [onControllerReady, onHudUpdate, onAudioEvent, onRoundComplete]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const controller = new PeelGameController(canvas, initialModeRef.current, {
      onHudUpdate: (snap) => callbacksRef.current.onHudUpdate?.(snap),
      onAudioEvent: (ev) => callbacksRef.current.onAudioEvent?.(ev),
      onRoundComplete: (res) => callbacksRef.current.onRoundComplete?.(res),
    });

    controllerRef.current = controller;
    callbacksRef.current.onControllerReady?.(controller);

    return () => {
      controller.destroy();
      controllerRef.current = null;
      callbacksRef.current.onControllerReady?.(null);
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setMode(mode);
  }, [mode]);

  useEffect(() => {
    controllerRef.current?.setPersona(persona);
  }, [persona]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Boiled egg peeling countertop"
      draggable={false}
      onContextMenu={(e) => e.preventDefault()}
      className="block h-full w-full touch-none select-none"
    />
  );
}
