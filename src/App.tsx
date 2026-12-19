import { useCallback, useEffect, useRef, useState } from 'react';
import { CellEditor } from './components/CellEditor';
import { CellHud } from './components/CellHud';
import { CoopModal } from './components/CoopModal';
import { CreaturePrototypeStage } from './components/CreaturePrototypeStage';
import { GalaxyMap } from './components/GalaxyMap';
import { TitleOverlay } from './components/TitleOverlay';
import {
  CoopWebSocketClient,
  type CoopSessionState,
} from './core/coopClient';
import {
  createInitialSaveState,
  createPortableSaveCapsule,
  loadSaveState,
  migrateCellToCreatureProgress,
  parsePortableSaveCapsule,
  persistSaveState,
} from './core/evolutionState';
import { ORGAN_LIST } from './core/organCatalog';
import type {
  AppScreen,
  CellGeneUpgrades,
  CellMorphology,
  CellStageProgress,
  CreatureStageProgress,
  EvolutionSaveState,
} from './core/types';
import {
  CellSimulation,
  type EventMiniPause,
  type HudTelemetrySnapshot,
} from './game/cellSimulation';
import { soundEngine } from './game/soundEngine';

const INITIAL_HUD: HudTelemetrySnapshot = {
  hp: 58,
  maxHp: 58,
  trailingHp: 58,
  energy: 100,
  maxEnergy: 100,
  dna: 35,
  biomass: 0,
  sizeTier: 1,
  tierLabel: 'Протоклетка',
  stratumName: 'Глубинный ил',
  micronsLabel: '4 мкм',
  evolutionProgress: 0,
  readyForLand: false,
  diet: 'herbivore',
  controlTier: 2,
  speedDisplay: 0,
  speedPenaltyPct: 0,
  dashCooldownRatio: 0,
  dodgeCooldownRatio: 0,
  isDodging: false,
  spitCooldownRatio: 0,
  poisonCooldownRatio: 0,
  electricCooldownRatio: 0,
  hasSpitter: false,
  hasPoison: false,
  hasElectric: false,
  hasReflexWarning: false,
  threatWarning: false,
  playerShockCharging: false,
  playerStunned: false,
  mateNearby: false,
  unlockedOrganCount: 3,
  totalOrganCount: ORGAN_LIST.length,
  plantFibers: 0,
  fatigue: 0,
  isSleeping: false,
  inShelter: false,
  buildMode: false,
  nearbyStripCount: 0,
  shelterHp: 0,
  shelterMaxHp: 100,
  shelterUnderAttack: false,
  dayPhase: 'day',
  dayPhaseLabel: 'День',
  clockText: '09:21',
  needsBreathing: false,
  oxygen: 100,
  maxOxygen: 100,
  isSurfaced: false,
  woundCount: 0,
  visionClarityPct: 27,
  morphStage: 'cell',
  activeBoss: null,
  nightStalkerCount: 0,
  toastText: null,
  radarBlips: [],
  cellsConsumed: 0,
  nutrientsConsumed: 0,
  predatorsDefeated: 0,
};

const INITIAL_COOP: CoopSessionState = {
  status: 'offline',
  roomCode: null,
  selfPlayerId: '',
  peers: [],
  errorMessage: null,
};

interface DefeatSnapshot {
  dna: number;
  biomass: number;
  sizeTier: number;
  cellsConsumed: number;
  predatorsDefeated: number;
  timeSurvivedSec: number;
  dnaLost: number;
  biomassLost: number;
  evolutionLostPct: number;
}

export default function App() {
  const [save, setSave] = useState<EvolutionSaveState>(() => loadSaveState());
  const [screen, setScreen] = useState<AppScreen>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('room')) return 'playing';
    }
    return 'title';
  });
  const [previousScreen, setPreviousScreen] = useState<AppScreen>('title');
  const [hud, setHud] = useState<HudTelemetrySnapshot>(INITIAL_HUD);
  const [defeatStats, setDefeatStats] = useState<DefeatSnapshot | null>(null);
  const [coopOpen, setCoopOpen] = useState<boolean>(false);
  const [coop, setCoop] = useState<CoopSessionState>(INITIAL_COOP);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [transferNotice, setTransferNotice] = useState<string | null>(null);
  const [miniPause, setMiniPause] = useState<EventMiniPause | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pauseImportRef = useRef<HTMLInputElement | null>(null);
  const simRef = useRef<CellSimulation | null>(null);
  const coopClientRef = useRef<CoopWebSocketClient | null>(null);
  const saveRef = useRef(save);
  const screenRef = useRef(screen);
  const morphDirtyRef = useRef(true);
  const miniPauseShownAtRef = useRef(0);

  saveRef.current = save;
  screenRef.current = screen;

  // Sync mute state
  useEffect(() => {
    soundEngine.setMuted(save.settings.muted);
  }, [save.settings.muted]);

  // Mirror state machine to document.body.dataset.state for clean inspection & testing
  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  // Keep Fullscreen button state synced with browser fullscreen changes (including Esc / F11)
  useEffect(() => {
    const syncFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
    };
  }, []);

  // Mount Canvas2D CellSimulation ONCE (decoupled from React HUD re-renders!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialSave = saveRef.current;
    const sim = new CellSimulation(canvas, initialSave.morphology, initialSave.cellProgress, {
      onHudUpdate: (snap) => {
        setHud(snap);
      },
      onProgressSync: (progress: CellStageProgress) => {
        setSave((prev) => {
          const next: EvolutionSaveState = {
            ...prev,
            cellProgress: { ...progress, unlockedOrgans: [...progress.unlockedOrgans] },
          };
          persistSaveState(next);
          return next;
        });
      },
      onMorphologyMutated: (mutatedMorphology: CellMorphology) => {
        morphDirtyRef.current = true;
        setSave((prev) => {
          const next: EvolutionSaveState = {
            ...prev,
            morphology: {
              ...mutatedMorphology,
              organs: mutatedMorphology.organs.map((o) => ({ ...o })),
            },
          };
          persistSaveState(next);
          return next;
        });
      },
      onOrganUnlocked: (_organ, _name) => {
        // Toast & persistence handled directly inside simulation + progress sync
      },
      onMateReached: () => {
        setPreviousScreen('playing');
        setScreen('editor');
      },
      onEventMiniPause: (event) => {
        miniPauseShownAtRef.current = Date.now();
        setMiniPause(event);
      },
      onCoopAbility: (ability, x, y, angle) => {
        coopClientRef.current?.sendAbility(ability, x, y, angle);
      },
      onCoopKillAssist: (dnaBonus) => {
        coopClientRef.current?.sendAssistDna(dnaBonus);
      },
      onPlayerDefeated: (summary) => {
        setMiniPause(null);
        setDefeatStats(summary);
        setScreen('gameover');
      },
    });

    simRef.current = sim;
    sim.setMode(screenRef.current === 'playing' ? 'playing' : 'title');
    sim.start();

    return () => {
      sim.destroy();
      simRef.current = null;
    };
  }, []);

  // Mount real WebSocket Co-op client + auto-join `?room=` if present in URL
  useEffect(() => {
    const client = new CoopWebSocketClient({
      onStateChange: (nextState) => {
        setCoop(nextState);
        simRef.current?.setCoopPeers(nextState.peers);
      },
      onRemoteAbility: (ev) => {
        simRef.current?.handleRemoteAbility(ev);
      },
      onAssistDna: (ev) => {
        simRef.current?.grantCoopAssistDna(ev.fromName, ev.dnaBonus, ev.biomassBonus);
      },
      onRemotePing: (ev) => {
        simRef.current?.handleRemotePing(ev);
      },
    });
    coopClientRef.current = client;
    setCoop(client.getState());

    if (typeof window !== 'undefined') {
      const roomParam = new URLSearchParams(window.location.search).get('room');
      if (roomParam) {
        const snap = simRef.current?.getLocalCoopSnapshot();
        const curSave = saveRef.current;
        client.joinRoom(roomParam, {
          speciesName: curSave.morphology.speciesName,
          morphology: curSave.morphology,
          x: snap?.x ?? 0,
          y: snap?.y ?? 0,
          radius: snap?.radius ?? 18,
          hp: snap?.hp ?? 84,
          maxHp: snap?.maxHp ?? 84,
          sizeTier: curSave.cellProgress.sizeTier,
          dna: curSave.cellProgress.dna,
        });
      }
    }

    // ~14 Hz co-op network snapshot broadcast & peer interpolation sync
    const intervalId = window.setInterval(() => {
      const c = coopClientRef.current;
      const sim = simRef.current;
      if (!c || !sim) return;
      const st = c.getState();
      if (st.status !== 'connected') return;

      sim.setCoopPeers(c.getPeersSnapshot());
      const local = sim.getLocalCoopSnapshot();
      c.sendSnapshot({
        speciesName: local.speciesName,
        x: local.x,
        y: local.y,
        vx: local.vx,
        vy: local.vy,
        angle: local.angle,
        radius: local.radius,
        hp: local.hp,
        maxHp: local.maxHp,
        sizeTier: local.sizeTier,
        dna: local.dna,
        biteAnim: local.biteAnim,
        isDashing: local.isDashing,
        morphology: morphDirtyRef.current ? local.morphology : undefined,
      });
      morphDirtyRef.current = false;
    }, 72);

    return () => {
      window.clearInterval(intervalId);
      client.disconnect(false);
      coopClientRef.current = null;
    };
  }, []);

  // Keep simulation mode synchronized with UI screen transitions & milestone mini-pauses
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    if (coopOpen || miniPause) {
      sim.setMode('paused');
    } else if (screen === 'playing') {
      sim.setMode('playing');
    } else if (screen === 'title') {
      sim.setMode('title');
    } else if (screen === 'gameover') {
      sim.setMode('gameover');
    } else {
      sim.setMode('paused');
    }
  }, [screen, coopOpen, miniPause]);

  // Milestone mini-pause instantly unpauses on ANY key press or mouse click!
  useEffect(() => {
    if (!miniPause) return;
    const dismissKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (Date.now() - miniPauseShownAtRef.current < 160) return;
      e.preventDefault();
      e.stopPropagation();
      setMiniPause(null);
    };
    const dismissPointer = (e: PointerEvent) => {
      if (Date.now() - miniPauseShownAtRef.current < 160) return;
      e.preventDefault();
      e.stopPropagation();
      setMiniPause(null);
    };
    window.addEventListener('keydown', dismissKey, true);
    window.addEventListener('pointerdown', dismissPointer, true);
    return () => {
      window.removeEventListener('keydown', dismissKey, true);
      window.removeEventListener('pointerdown', dismissPointer, true);
    };
  }, [miniPause]);

  const startPlaying = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    document.body.dataset.state = 'playing';
    setDefeatStats(null);
    setCoopOpen(false);
    setScreen('playing');
    simRef.current?.setMode('playing');
  }, []);

  const openEditor = useCallback(() => {
    setCoopOpen(false);
    setPreviousScreen(screenRef.current === 'playing' ? 'playing' : 'title');
    setScreen('editor');
  }, []);

  const openGalaxy = useCallback(() => {
    setCoopOpen(false);
    setPreviousScreen(screenRef.current);
    setScreen('galaxy');
  }, []);

  const enterCreatureStage = useCallback(() => {
    setCoopOpen(false);
    setSave((prev) => {
      const migrated = migrateCellToCreatureProgress(prev);
      persistSaveState(migrated);
      return migrated;
    });
    setScreen('creature_proto');
  }, []);

  const toggleMute = useCallback(() => {
    setSave((prev) => {
      const next: EvolutionSaveState = {
        ...prev,
        settings: { ...prev.settings, muted: !prev.settings.muted },
      };
      persistSaveState(next);
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        simRef.current?.showToast('Полноэкранный режим не поддерживается этим браузером.', 3.0);
      }
    } catch {
      simRef.current?.showToast(
        'Полный экран ограничен окном предпросмотра — нажмите F11 или откройте в отдельной вкладке.',
        3.4
      );
    }
  }, []);

  const buildCoopInitialPayload = useCallback(() => {
    const snap = simRef.current?.getLocalCoopSnapshot();
    const curSave = saveRef.current;
    return {
      speciesName: curSave.morphology.speciesName,
      morphology: curSave.morphology,
      x: snap?.x ?? 0,
      y: snap?.y ?? 0,
      radius: snap?.radius ?? 18,
      hp: snap?.hp ?? 84,
      maxHp: snap?.maxHp ?? 84,
      sizeTier: curSave.cellProgress.sizeTier,
      dna: curSave.cellProgress.dna,
    };
  }, []);

  const handleCreateCoopRoom = useCallback(async () => {
    const client = coopClientRef.current;
    if (!client) return;
    morphDirtyRef.current = true;
    await client.createAndJoinRoom(buildCoopInitialPayload());
  }, [buildCoopInitialPayload]);

  const handleJoinCoopRoom = useCallback(
    (roomCode: string) => {
      const client = coopClientRef.current;
      if (!client) return;
      morphDirtyRef.current = true;
      client.joinRoom(roomCode, buildCoopInitialPayload());
    },
    [buildCoopInitialPayload]
  );

  const handleLeaveCoopRoom = useCallback(() => {
    coopClientRef.current?.disconnect(true);
    simRef.current?.setCoopPeers([]);
  }, []);

  const handleSendCoopPing = useCallback(() => {
    const client = coopClientRef.current;
    const sim = simRef.current;
    if (!client || !sim) return;
    if (client.getState().status !== 'connected') {
      sim.showToast('Подключитесь к комнате кооператива, чтобы отправлять маяки.', 2.6);
      return;
    }
    const local = sim.getLocalCoopSnapshot();
    client.sendPing(local.x, local.y);
    sim.showToast('Маяк координат отправлен союзникам!', 2.2);
  }, []);

  const handleApplyEditor = useCallback(
    (morphology: CellMorphology, remainingDna: number, upgrades: CellGeneUpgrades) => {
      morphDirtyRef.current = true;
      setSave((prev) => {
        const updatedProgress: CellStageProgress = {
          ...prev.cellProgress,
          dna: remainingDna,
          upgrades: { ...upgrades },
        };
        const next: EvolutionSaveState = {
          ...prev,
          morphology,
          cellProgress: updatedProgress,
        };
        persistSaveState(next);
        simRef.current?.applyMorphologyAndProgress(morphology, updatedProgress);
        return next;
      });
      setScreen('playing');
    },
    []
  );

  const handleExportTransferSave = useCallback(() => {
    const currentSave = saveRef.current;
    const capsule = createPortableSaveCapsule(currentSave);
    const safeName =
      currentSave.morphology.speciesName
        .toLowerCase()
        .replace(/[^a-zа-яё0-9_-]+/gi, '_')
        .replace(/^_+|_+$/g, '') || 'species';
    const blob = new Blob([JSON.stringify(capsule, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `biogenesis_${safeName}_save.json`;
    a.click();
    URL.revokeObjectURL(url);
    const msg = `Капсула сохранения «${currentSave.morphology.speciesName}» выгружена для переноса.`;
    setTransferNotice(msg);
    simRef.current?.showToast(msg, 3.4);
  }, []);

  const handleImportTransferSave = useCallback((rawJson: string) => {
    const parsed = parsePortableSaveCapsule(rawJson);
    if (!parsed.save) {
      const errMsg = parsed.error ?? 'Ошибка импорта сохранения.';
      setTransferNotice(errMsg);
      simRef.current?.showToast(errMsg, 3.2);
      return;
    }
    const imported = parsed.save;
    morphDirtyRef.current = true;
    persistSaveState(imported);
    setSave(imported);
    simRef.current?.applyMorphologyAndProgress(imported.morphology, imported.cellProgress);
    const okMsg = `Импортирован вид «${imported.morphology.speciesName}» (Слой ${imported.cellProgress.sizeTier}/8).`;
    setTransferNotice(okMsg);
    simRef.current?.showToast(okMsg, 3.4);
  }, []);

  const handleResetSave = useCallback(() => {
    const fresh = createInitialSaveState(Math.floor(10000 + Math.random() * 89999));
    morphDirtyRef.current = true;
    persistSaveState(fresh);
    setSave(fresh);
    simRef.current?.applyMorphologyAndProgress(fresh.morphology, fresh.cellProgress);
    simRef.current?.respawnFromSpore();
    setDefeatStats(null);
    setScreen('playing');
  }, []);

  const handleRespawn = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    simRef.current?.respawnFromSpore();
    setDefeatStats(null);
    document.body.dataset.state = 'playing';
    setScreen('playing');
  }, []);

  const handleChangeGalaxySeed = useCallback((newSeed: number) => {
    setSave((prev) => {
      const next: EvolutionSaveState = {
        ...prev,
        galaxy: { ...prev.galaxy, seed: newSeed },
      };
      persistSaveState(next);
      return next;
    });
  }, []);

  const handleUpdateCreatureProgress = useCallback((nextCreature: CreatureStageProgress) => {
    setSave((prev) => {
      const next: EvolutionSaveState = {
        ...prev,
        creatureProgress: nextCreature,
      };
      persistSaveState(next);
      return next;
    });
  }, []);

  // Global keyboard shortcuts (Title Enter/Space, Pause Esc/P, Editor E, Galaxy G, Ping V, Mute M)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (coopOpen && e.code === 'Escape') {
        e.preventDefault();
        setCoopOpen(false);
        return;
      }
      if (coopOpen) return;

      const cur = screenRef.current;
      if (cur === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startPlaying();
        return;
      }

      if (e.code === 'KeyM') {
        toggleMute();
        return;
      }

      if (cur === 'playing') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          setScreen('paused');
        } else if (e.code === 'KeyE') {
          e.preventDefault();
          openEditor();
        } else if (e.code === 'KeyG') {
          e.preventDefault();
          openGalaxy();
        } else if (e.code === 'KeyV') {
          e.preventDefault();
          handleSendCoopPing();
        }
      } else if (cur === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          setScreen('playing');
        }
      } else if (cur === 'editor' && e.code === 'Escape') {
        setScreen('playing');
      } else if (cur === 'galaxy' && e.code === 'Escape') {
        setScreen(previousScreen === 'playing' ? 'playing' : 'title');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [coopOpen, handleSendCoopPing, openEditor, openGalaxy, previousScreen, startPlaying, toggleMute]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#05151e]">
      {/* Isolated Full-Bleed Primordial Tidepool Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="tidepool-canvas"
        className="block h-full w-full"
      />

      {/* Title Screen Overlay over live animated world */}
      {screen === 'title' && (
        <TitleOverlay
          save={save}
          coopRoomCode={coop.status === 'connected' ? coop.roomCode : null}
          isFullscreen={isFullscreen}
          transferNotice={transferNotice}
          onStart={startPlaying}
          onOpenCoop={() => setCoopOpen(true)}
          onOpenGalaxy={openGalaxy}
          onToggleFullscreen={toggleFullscreen}
          onExportSave={handleExportTransferSave}
          onImportSave={handleImportTransferSave}
          onResetSave={handleResetSave}
        />
      )}

      {/* Active Cell Stage HUD */}
      {screen === 'playing' && (
        <CellHud
          hud={hud}
          speciesName={save.morphology.speciesName}
          muted={save.settings.muted}
          isFullscreen={isFullscreen}
          coop={coop}
          onOpenEditor={openEditor}
          onOpenCoop={() => setCoopOpen(true)}
          onSendPing={handleSendCoopPing}
          onSummonMate={() => simRef.current?.summonMate()}
          onOpenGalaxy={openGalaxy}
          onEnterCreatureStage={enterCreatureStage}
          onToggleMute={toggleMute}
          onToggleFullscreen={toggleFullscreen}
          onPause={() => setScreen('paused')}
          onTriggerDash={() => simRef.current?.triggerDash()}
          onTriggerSpit={() => simRef.current?.triggerSpit()}
          onTriggerPoison={() => simRef.current?.triggerPoison()}
          onTriggerElectric={() => simRef.current?.triggerElectric()}
          onBuildShelter={() => simRef.current?.toggleBuildMode()}
          onToggleSleep={() => simRef.current?.toggleSleep()}
          onToggleSurface={() => simRef.current?.toggleSurfaceDive()}
        />
      )}

      {/* Interactive Cell Editor */}
      {screen === 'editor' && (
        <CellEditor
          initialMorphology={save.morphology}
          initialDna={Math.round(hud.dna || save.cellProgress.dna)}
          sizeTier={hud.sizeTier || save.cellProgress.sizeTier}
          initialUpgrades={save.cellProgress.upgrades}
          unlockedOrgans={save.cellProgress.unlockedOrgans}
          onApply={handleApplyEditor}
          onCancel={() => setScreen('playing')}
        />
      )}

      {/* Procedural Galaxy & 3-Stage Evolution Roadmap */}
      {screen === 'galaxy' && (
        <GalaxyMap
          save={save}
          onChangeSeed={handleChangeGalaxySeed}
          onEnterCreatureStage={enterCreatureStage}
          onBack={() => setScreen(previousScreen === 'playing' ? 'playing' : 'title')}
        />
      )}

      {/* Stage 2 Early Playable Creature & Tech Prototype */}
      {screen === 'creature_proto' && (
        <CreaturePrototypeStage
          save={save}
          onUpdateCreatureProgress={handleUpdateCreatureProgress}
          onExportTransferSave={handleExportTransferSave}
          onReturnToCell={() => setScreen('playing')}
        />
      )}

      {/* Real-time WebSocket Co-op Lobby Modal */}
      {coopOpen && (
        <CoopModal
          coop={coop}
          speciesName={save.morphology.speciesName}
          onCreateRoom={handleCreateCoopRoom}
          onJoinRoom={handleJoinCoopRoom}
          onLeaveRoom={handleLeaveCoopRoom}
          onSendPing={handleSendCoopPing}
          onClose={() => setCoopOpen(false)}
        />
      )}

      {/* Milestone Mini-Pause Alert (Stratum Cleared / 1 Hour Before Night) — instant dismiss on any key or click */}
      {miniPause && screen === 'playing' && !coopOpen && (
        <div
          data-testid="event-minipause"
          role="alertdialog"
          aria-label={miniPause.title}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#031018]/55 p-4"
        >
          <div
            className={`w-full max-w-md rounded-xl border px-6 py-5 text-center shadow-2xl ${
              miniPause.kind === 'night_warning'
                ? 'border-[#ffb56b]/75 bg-[#191529]/95'
                : 'border-[#6ee7d4]/75 bg-[#082433]/95'
            }`}
          >
            <div
              className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                miniPause.kind === 'night_warning' ? 'text-[#ffc37d]' : 'text-[#7bf1d8]'
              }`}
            >
              {miniPause.badge}
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-bold text-[#f3fcfb]">
              {miniPause.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#b9dce0]">
              {miniPause.subtitle}
            </p>
            <div className="mt-4 border-t border-[#74d4d6]/20 pt-3 text-xs font-semibold text-[#ffe38a]">
              Нажмите любую клавишу или кликните, чтобы продолжить
            </div>
          </div>
        </div>
      )}

      {/* Focused Pause Modal Card */}
      {screen === 'paused' && !coopOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#031018]/78 p-4"
          role="dialog"
          aria-label="Пауза"
        >
          <div className="hud-surface w-full max-w-sm rounded-xl p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-[#eefbf9]">Пауза</h2>
            <p className="mt-1 text-xs text-[#91bbc0]">
              Вид «{save.morphology.speciesName}» · Слой {hud.sizeTier}/8 ({hud.stratumName})
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[#051822] p-2.5">
                <div className="text-[10px] text-[#83aeb3]">ДНК</div>
                <div className="font-mono-num text-base font-bold text-[#ffe38a]">{hud.dna}</div>
              </div>
              <div className="rounded-lg bg-[#051822] p-2.5">
                <div className="text-[10px] text-[#83aeb3]">Слой</div>
                <div className="font-mono-num text-base font-bold text-[#7bf1d8]">
                  {hud.sizeTier}/8
                </div>
              </div>
              <div className="rounded-lg bg-[#051822] p-2.5">
                <div className="text-[10px] text-[#83aeb3]">Поглощено</div>
                <div className="font-mono-num text-base font-bold text-[#e6f7f5]">
                  {hud.cellsConsumed}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setScreen('playing')}
                className="w-full rounded-lg bg-[#2bb6a8] py-2.5 text-sm font-bold text-[#041820] hover:bg-[#3ad1c1] cursor-pointer"
              >
                Продолжить
              </button>
              <button
                type="button"
                onClick={openEditor}
                className="w-full rounded-lg border border-[#74d4d6]/25 bg-[#0b2a3b] py-2.5 text-sm font-semibold text-[#d4f2f2] hover:bg-[#123d54] cursor-pointer"
              >
                Редактор клетки
              </button>
              <button
                type="button"
                onClick={() => setCoopOpen(true)}
                className="w-full rounded-lg border border-[#5de0cf]/35 bg-[#0d3545] py-2.5 text-sm font-semibold text-[#ccf9f2] hover:bg-[#144c61] cursor-pointer"
              >
                Кооператив {coop.roomCode ? `(${coop.roomCode})` : ''}
              </button>
              <button
                type="button"
                onClick={openGalaxy}
                className="w-full rounded-lg border border-[#74d4d6]/25 bg-[#0b2a3b] py-2.5 text-sm font-semibold text-[#d4f2f2] hover:bg-[#123d54] cursor-pointer"
              >
                Галактика и этап существа
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="pause-export-save-btn"
                  onClick={handleExportTransferSave}
                  className="rounded-lg border border-[#ffe38a]/30 bg-[#0d2d3a] py-2 text-xs font-semibold text-[#ffe8a3] hover:bg-[#144052] cursor-pointer"
                >
                  Экспорт переноса
                </button>
                <button
                  type="button"
                  data-testid="pause-import-save-btn"
                  onClick={() => pauseImportRef.current?.click()}
                  className="rounded-lg border border-[#74d4d6]/25 bg-[#0b2a3b] py-2 text-xs font-semibold text-[#c5e8ea] hover:bg-[#123d54] cursor-pointer"
                >
                  Импорт переноса
                </button>
                <input
                  ref={pauseImportRef}
                  type="file"
                  accept="application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => handleImportTransferSave(String(reader.result ?? ''));
                    reader.readAsText(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>
              <button
                type="button"
                onClick={() => setScreen('title')}
                className="w-full rounded-lg border border-[#74d4d6]/15 bg-[#061b26] py-2 text-xs font-semibold text-[#94bcc0] hover:text-white cursor-pointer"
              >
                В главное меню
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Focused Game Over / Spore Respawn Modal Card */}
      {screen === 'gameover' && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#060f16]/82 p-4"
          role="dialog"
          aria-label="Клетка погибла"
        >
          <div className="hud-surface w-full max-w-md rounded-xl p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-[#ff9d8f]">Клетка разрушена</h2>
            <p className="mt-1.5 text-xs text-[#a5c5c9]">
              Споры сохранили вид, но гибель отняла <strong className="text-[#ff9d8f]">−20% ДНК</strong> и{' '}
              <strong className="text-[#ff9d8f]">−20% прогресса эволюции</strong>.
            </p>

            {defeatStats && (
              <div className="mt-5 grid grid-cols-3 gap-2.5">
                <div className="rounded-lg bg-[#051822] p-3">
                  <div className="text-[10px] text-[#83aeb3]">Потеря ДНК</div>
                  <div className="font-mono-num text-lg font-bold text-[#ff8a7a]">
                    −{defeatStats.dnaLost}
                  </div>
                  <div className="font-mono-num text-[10px] text-[#ffe38a]">
                    осталось {defeatStats.dna}
                  </div>
                </div>
                <div className="rounded-lg bg-[#051822] p-3">
                  <div className="text-[10px] text-[#83aeb3]">Откат эволюции</div>
                  <div className="font-mono-num text-lg font-bold text-[#ff8a7a]">
                    −{defeatStats.evolutionLostPct}%
                  </div>
                  <div className="font-mono-num text-[10px] text-[#7bf1d8]">
                    слой {defeatStats.sizeTier}/8
                  </div>
                </div>
                <div className="rounded-lg bg-[#051822] p-3">
                  <div className="text-[10px] text-[#83aeb3]">Поглощено</div>
                  <div className="font-mono-num text-lg font-bold text-[#e6f7f5]">
                    {defeatStats.cellsConsumed}
                  </div>
                  <div className="font-mono-num text-[10px] text-[#92bcc1]">
                    врагов: {defeatStats.predatorsDefeated}
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={handleRespawn}
                className="w-full rounded-lg bg-[#2bb6a8] py-3 text-sm font-bold text-[#041820] hover:bg-[#3ad1c1] cursor-pointer"
              >
                Возродиться из споры
              </button>
              <button
                type="button"
                onClick={openEditor}
                className="w-full rounded-lg border border-[#ffe38a]/35 bg-[#123340] py-2.5 text-sm font-semibold text-[#ffe8a3] hover:bg-[#1a4657] cursor-pointer"
              >
                Улучшить клетку в редакторе
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
