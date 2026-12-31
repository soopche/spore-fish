import { useCallback, useEffect, useRef, useState } from 'react';
import { CellEditor } from './components/CellEditor';
import { CellHud } from './components/CellHud';
import { CoopModal } from './components/CoopModal';
import { CreaturePrototypeStage } from './components/CreaturePrototypeStage';
import { GalaxyMap } from './components/GalaxyMap';
import { TitleOverlay } from './components/TitleOverlay';
import type {
  MqttPlayerState,
  MqttRoomEvent,
  MqttRoomHandle,
  MqttRoomSnapshot,
  MqttWorldSnapshot,
} from './net/mqttRoom';
import {
  createInitialSaveState,
  createPortableSaveCapsule,
  loadSaveState,
  migrateCellToCreatureProgress,
  parsePortableSaveCapsule,
  persistSaveState,
} from './core/evolutionState';
import { resolveCellAppearance } from './core/appearance';
import { ORGAN_LIST } from './core/organCatalog';
import {
  buildStage2TransferPayload,
  buildStage2Url,
  copyTextToClipboard,
} from './core/stage2Transfer';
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

const INITIAL_COOP: MqttRoomSnapshot = {
  status: 'offline',
  roomCode: null,
  isHost: false,
  brokerName: 'EMQX',
  brokerUrl: null,
  selfPlayerId: '',
  playerCount: 1,
  maxPlayers: 4,
  pingMs: null,
  peers: [],
  errorMessage: null,
  friendlyFire: false,
};

interface CoopProfile {
  name: string;
  color: string;
}

const COOP_PROFILE_STORAGE_KEY = 'biogenesis_coop_profile_v1';

function loadCoopProfile(): CoopProfile {
  const fallback: CoopProfile = { name: 'Артур', color: '#38d8c4' };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(COOP_PROFILE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CoopProfile>;
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 18) : fallback.name,
      color: typeof parsed.color === 'string' && /^#[0-9a-f]{6}$/i.test(parsed.color) ? parsed.color : fallback.color,
    };
  } catch {
    return fallback;
  }
}

function saveCoopProfile(profile: CoopProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COOP_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

function parseUrlRoomCode(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '').slice(0, 2);
  if (digits.length !== 2) return null;
  const n = Number(digits);
  return Number.isInteger(n) && n >= 10 && n <= 99 ? String(n) : null;
}

const loadMqttRoomModule = () => import('./net/mqttRoom');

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

interface Stage2GoInvite {
  room: string;
  byName: string;
  receivedAt: number;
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
  const [coop, setCoop] = useState<MqttRoomSnapshot>(INITIAL_COOP);
  const [coopProfile, setCoopProfile] = useState<CoopProfile>(() => loadCoopProfile());
  const [allyRespawnCountdown, setAllyRespawnCountdown] = useState<number>(3);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [transferNotice, setTransferNotice] = useState<string | null>(null);
  const [miniPause, setMiniPause] = useState<EventMiniPause | null>(null);
  const [hudFocusLevel, setHudFocusLevel] = useState<0 | 1 | 2 | 3>(0);
  const [stage2GoInvite, setStage2GoInvite] = useState<Stage2GoInvite | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pauseImportRef = useRef<HTMLInputElement | null>(null);
  const simRef = useRef<CellSimulation | null>(null);
  const mqttRoomRef = useRef<MqttRoomHandle | null>(null);
  const connectTokenRef = useRef(0);
  const stage2RedirectTimerRef = useRef<number | null>(null);
  const saveRef = useRef(save);
  const screenRef = useRef(screen);
  const coopProfileRef = useRef(coopProfile);
  const morphDirtyRef = useRef(true);
  const lastFullStateSentAtRef = useRef(0);
  const lastSentStateRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    hp: number;
    dna: number;
    sizeTier: number;
    biteAnim: number;
    isDashing: boolean;
    alive: boolean;
    inEditor: boolean;
    sentAt: number;
  } | null>(null);
  const stage2ReadyRef = useRef(false);
  const worldSeqRef = useRef(0);
  const seenPeerIdsRef = useRef<Set<string>>(new Set());
  const miniPauseShownAtRef = useRef(0);

  saveRef.current = save;
  screenRef.current = screen;
  coopProfileRef.current = coopProfile;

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
        const room = mqttRoomRef.current;
        if (!room || room.getSnapshot().status !== 'connected') return;
        room.publishEvent({
          type: 'ability',
          playerId: room.selfPlayerId,
          ability,
          x: Math.round(x),
          y: Math.round(y),
          angle: Number(angle.toFixed(3)),
        });
      },
      onCoopKillAssist: (dnaBonus) => {
        const room = mqttRoomRef.current;
        if (!room || room.getSnapshot().status !== 'connected') return;
        room.publishEvent({
          type: 'dna_share',
          fromId: room.selfPlayerId,
          fromName: coopProfileRef.current.name || saveRef.current.morphology.speciesName,
          dnaAmount: Math.max(4, Math.round(dnaBonus)),
        });
      },
      onCoopEatFood: (foodId, kind, dnaValue, biomassValue) => {
        const room = mqttRoomRef.current;
        if (!room || room.getSnapshot().status !== 'connected') return;
        room.publishEvent({
          type: 'eat',
          foodId,
          playerId: room.selfPlayerId,
          confirmed: room.isHost,
          kind,
          dnaValue,
          biomassValue,
        });
      },
      onCoopHitNpc: (targetId, dmg) => {
        const room = mqttRoomRef.current;
        if (!room || room.getSnapshot().status !== 'connected') return;
        room.publishEvent({
          type: 'hit',
          targetId,
          dmg: Math.round(dmg),
          fromId: room.selfPlayerId,
          fromName: coopProfileRef.current.name || saveRef.current.morphology.speciesName,
        });
      },
      onCoopShelterPlace: (strip) => {
        const room = mqttRoomRef.current;
        if (!room || room.getSnapshot().status !== 'connected') return;
        room.publishEvent({
          type: 'shelter_place',
          playerId: room.selfPlayerId,
          playerName: coopProfileRef.current.name || saveRef.current.morphology.speciesName,
          strip,
        });
      },
      onCoopShelterDamage: (stripId, hp, broken) => {
        const room = mqttRoomRef.current;
        if (!room || room.getSnapshot().status !== 'connected') return;
        room.publishEvent({
          type: 'shelter_damage',
          stripId,
          hp,
          broken,
          fromId: room.selfPlayerId,
        });
      },
      onPlayerDefeated: (summary) => {
        setMiniPause(null);
        setDefeatStats(summary);
        setAllyRespawnCountdown(3);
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

  const buildLocalMqttState = useCallback(
    (
      includeParts: boolean,
      includeMorphology = false
    ): Omit<MqttPlayerState, 'playerId' | 'updatedAt'> | null => {
      const sim = simRef.current;
      if (!sim) return null;
      const local = sim.getLocalCoopSnapshot();
      const profile = coopProfileRef.current;
      const appearance = resolveCellAppearance(local.morphology);
      const payload: Omit<MqttPlayerState, 'playerId' | 'updatedAt'> = {
        x: local.x,
        y: local.y,
        vx: local.vx,
        vy: local.vy,
        angle: local.angle,
        size: local.radius,
        dna: local.dna,
        hp: local.hp,
        maxHp: local.maxHp,
        color: appearance.primaryColor || profile.color,
        diet: local.diet,
        name: profile.name.trim() || local.speciesName || 'Игрок',
        alive: local.alive && screenRef.current !== 'gameover',
        inEditor: screenRef.current === 'editor',
        sizeTier: local.sizeTier,
        biteAnim: local.biteAnim,
        isDashing: local.isDashing,
        stage2Ready: stage2ReadyRef.current,
        appearance,
      };
      if (includeParts || includeMorphology) {
        payload.parts = local.morphology.organs.map((o) => ({
          type: o.type,
          localX: Number(o.localX.toFixed(2)),
          localY: Number(o.localY.toFixed(2)),
          angle: Number(o.angle.toFixed(2)),
          scale: Number(o.scale.toFixed(2)),
        }));
      }
      if (includeMorphology) {
        payload.morphology = local.morphology;
      }
      return payload;
    },
    []
  );

  const connectMqttSession = useCallback(
    async (opts: { isHost: boolean; roomCode?: string; primaryBrokerUrl?: string }) => {
      const token = ++connectTokenRef.current;

      // Tear down any previous room handle cleanly first
      if (mqttRoomRef.current) {
        mqttRoomRef.current.disconnect();
        mqttRoomRef.current = null;
      }

      const profile = coopProfileRef.current;
      const safeName = profile.name.trim() || saveRef.current.morphology.speciesName || 'Артур';
      const { connectMqttRoom } = await loadMqttRoomModule();
      if (connectTokenRef.current !== token) return;

      morphDirtyRef.current = true;
      worldSeqRef.current = 0;

      let handle: MqttRoomHandle;
      try {
        handle = await connectMqttRoom({
        roomCode: opts.roomCode,
        isHost: opts.isHost,
        playerName: safeName,
        playerColor: profile.color,
        primaryBrokerUrl: opts.primaryBrokerUrl,
        onStatusChange: (nextSnap) => {
          if (connectTokenRef.current !== token) return;
          setCoop(nextSnap);
          const sim = simRef.current;
          if (!sim) return;
          if (nextSnap.status === 'connected') {
            sim.setCoopRole(nextSnap.isHost ? 'host' : 'client');
            const st = buildLocalMqttState(true, true);
            if (st) {
              mqttRoomRef.current?.publishState(st, true);
              lastFullStateSentAtRef.current = Date.now();
            }
            if (nextSnap.isHost) {
              const worldSnap = sim.exportWorldSnapshot(++worldSeqRef.current);
              mqttRoomRef.current?.publishWorldSnapshot(worldSnap);
            }
          } else if (nextSnap.status === 'offline' || nextSnap.status === 'error') {
            sim.setCoopRole('solo');
            sim.setCoopPeers([]);
          }
        },
        onPeersChange: (peers) => {
          if (connectTokenRef.current !== token) return;
          const sim = simRef.current;
          sim?.setCoopPeers(peers);

          // If Host sees a brand-new peer (even if join_request was missed), push a full world snapshot immediately!
          const room = mqttRoomRef.current;
          if (room && room.isHost && sim) {
            let sawNewPeer = false;
            for (const p of peers) {
              if (!seenPeerIdsRef.current.has(p.playerId)) {
                sawNewPeer = true;
                break;
              }
            }
            seenPeerIdsRef.current = new Set(peers.map((p) => p.playerId));
            if (sawNewPeer) {
              const worldSnap = sim.exportWorldSnapshot(++worldSeqRef.current);
              room.publishWorldSnapshot(worldSnap);
            }
          } else {
            seenPeerIdsRef.current = new Set(peers.map((p) => p.playerId));
          }
        },
        onWorldSnapshot: (snapshot: MqttWorldSnapshot) => {
          if (connectTokenRef.current !== token) return;
          const room = mqttRoomRef.current;
          if (room && room.isHost) return;
          const sim = simRef.current;
          if (!sim) return;
          sim.setCoopRole('client');
          sim.applyWorldSnapshot(snapshot);
        },
        onEvent: (ev: MqttRoomEvent) => {
          const room = mqttRoomRef.current;
          const sim = simRef.current;
          if (!room || !sim) return;

          if (ev.type === 'join_request' && room.isHost) {
            const worldSnap = sim.exportWorldSnapshot(++worldSeqRef.current);
            room.publishWorldSnapshot(worldSnap);
            const st = buildLocalMqttState(true, true);
            if (st) {
              room.publishState(st, true);
              lastFullStateSentAtRef.current = Date.now();
            }
            sim.showToast(`Союзник «${ev.name}» вошёл в комнату #${room.roomCode}`, 2.6);
            return;
          }

          if (ev.type === 'eat') {
            if (room.isHost && !ev.confirmed) {
              const confirmed = sim.confirmHostFoodEat(ev.foodId);
              if (confirmed) {
                room.publishEvent({
                  type: 'eat',
                  foodId: ev.foodId,
                  playerId: ev.playerId,
                  confirmed: true,
                  kind: confirmed.kind,
                  dnaValue: confirmed.dnaValue,
                  biomassValue: confirmed.biomassValue,
                });
              }
            } else if (ev.confirmed && ev.playerId !== room.selfPlayerId) {
              sim.applyConfirmedFoodRemoval(ev.foodId);
            }
            return;
          }

          if (ev.type === 'hit' && ev.fromId !== room.selfPlayerId) {
            const res = sim.applyRemoteNpcHit(ev.targetId, ev.dmg, ev.fromName);
            if (room.isHost && res.killed) {
              const npcSnap = sim.exportNpcSyncSnapshot(++worldSeqRef.current);
              room.publishWorldSnapshot(npcSnap);
            }
            return;
          }

          if (ev.type === 'evolve' && ev.playerId !== room.selfPlayerId) {
            sim.showToast(`«${ev.name}» эволюционировал в редакторе!`, 2.2);
            return;
          }

          if (ev.type === 'stage2_ready' && ev.playerId !== room.selfPlayerId) {
            sim.showToast(`«${ev.name}» готов к переходу на сушу (Этап 2)!`, 3.4);
            return;
          }

          if (ev.type === 'stage2_go') {
            if (ev.fromId && ev.fromId === room.selfPlayerId) return;
            if (!ev.fromId && room.isHost) return;
            const inviteRoom = ev.room || room.roomCode;
            const inviteByName = ev.byName?.trim() || 'Хост';
            setStage2GoInvite({
              room: inviteRoom,
              byName: inviteByName,
              receivedAt: Date.now(),
            });
            sim.showToast(
              `${inviteByName} вышел на сушу! Нажмите кнопку сверху — комната #${inviteRoom}`,
              4.8
            );
            return;
          }

          if (ev.type === 'dna_share' && ev.fromId !== room.selfPlayerId) {
            if (!ev.toId || ev.toId === room.selfPlayerId) {
              sim.grantCoopAssistDna(ev.fromName, ev.dnaAmount, Math.round(ev.dnaAmount * 0.45));
            }
            return;
          }

          if (ev.type === 'ability' && ev.playerId !== room.selfPlayerId) {
            sim.handleRemoteAbility({
              playerId: ev.playerId,
              ability: ev.ability,
              x: ev.x,
              y: ev.y,
              angle: ev.angle,
            });
            return;
          }

          if (ev.type === 'beacon' && ev.playerId !== room.selfPlayerId) {
            sim.handleRemotePing({
              fromName: ev.fromName,
              x: ev.x,
              y: ev.y,
            });
            return;
          }

          if (ev.type === 'shelter_place' && ev.playerId !== room.selfPlayerId) {
            sim.applyRemoteShelterPlace(ev.strip, ev.playerName);
            if (room.isHost) {
              const worldSnap = sim.exportWorldSnapshot(++worldSeqRef.current);
              room.publishWorldSnapshot(worldSnap);
            }
            return;
          }

          if (ev.type === 'shelter_damage' && ev.fromId !== room.selfPlayerId) {
            sim.applyRemoteShelterDamage(ev.stripId, ev.hp, ev.broken);
          }
        },
      });
      } catch {
        return;
      }

      if (connectTokenRef.current !== token) {
        handle.disconnect();
        return;
      }

      mqttRoomRef.current = handle;
      const initialSnap = handle.getSnapshot();
      setCoop(initialSnap);

      if (initialSnap.status === 'connected') {
        simRef.current?.setCoopRole(handle.isHost ? 'host' : 'client');
        const st = buildLocalMqttState(true, true);
        if (st) {
          handle.publishState(st, true);
          morphDirtyRef.current = false;
          lastFullStateSentAtRef.current = Date.now();
        }
        if (handle.isHost && simRef.current) {
          const worldSnap = simRef.current.exportWorldSnapshot(++worldSeqRef.current);
          handle.publishWorldSnapshot(worldSnap);
        }
      }

      // Update URL query with ?room=XX (and &b=hivemq if Host failed over) without reloading
      if (typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('room', handle.roomCode);
          if (initialSnap.brokerName === 'HiveMQ') {
            url.searchParams.set('b', 'hivemq');
          } else {
            url.searchParams.delete('b');
          }
          window.history.replaceState({}, '', url.toString());
        } catch {
          // Ignore restricted history API in sandboxed iframes
        }
      }
    },
    [buildLocalMqttState]
  );

  // Lazy auto-join `?room=XX` ONLY if present in URL — solo mode never loads `mqtt`
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const roomParam = parseUrlRoomCode(params.get('room'));
    if (roomParam) {
      const brokerHint = params.get('b')?.toLowerCase();
      const primaryBrokerUrl =
        brokerHint === 'hivemq' ? 'wss://broker.hivemq.com:8884/mqtt' : undefined;
      void connectMqttSession({ isHost: false, roomCode: roomParam, primaryBrokerUrl });
    }

    return () => {
      connectTokenRef.current += 1;
      if (stage2RedirectTimerRef.current !== null) {
        window.clearTimeout(stage2RedirectTimerRef.current);
        stage2RedirectTimerRef.current = null;
      }
      if (mqttRoomRef.current) {
        mqttRoomRef.current.disconnect();
        mqttRoomRef.current = null;
      }
    };
  }, [connectMqttSession]);

  // Low-latency ~18 Hz compact state broadcast + 200ms fast Host NPC sync + 1.1s full world sync
  useEffect(() => {
    const stateIntervalId = window.setInterval(() => {
      const room = mqttRoomRef.current;
      if (!room) return;
      if (room.getSnapshot().status !== 'connected') return;
      const now = Date.now();
      const forceMorph = morphDirtyRef.current;
      const sendPartsHeartbeat = forceMorph || now - lastFullStateSentAtRef.current >= 4000;
      const payload = buildLocalMqttState(sendPartsHeartbeat, forceMorph);
      if (!payload) return;

      const prev = lastSentStateRef.current;
      if (!forceMorph && !sendPartsHeartbeat && prev && now - prev.sentAt < 450) {
        const unchanged =
          Math.abs(payload.x - prev.x) < 1.5 &&
          Math.abs(payload.y - prev.y) < 1.5 &&
          Math.abs(payload.vx - prev.vx) < 4 &&
          Math.abs(payload.vy - prev.vy) < 4 &&
          Math.abs(payload.angle - prev.angle) < 0.03 &&
          payload.hp === prev.hp &&
          payload.dna === prev.dna &&
          payload.sizeTier === prev.sizeTier &&
          payload.biteAnim === prev.biteAnim &&
          payload.isDashing === prev.isDashing &&
          payload.alive === prev.alive &&
          payload.inEditor === prev.inEditor;
        if (unchanged) return;
      }

      room.publishState(payload, forceMorph);
      lastSentStateRef.current = {
        x: payload.x,
        y: payload.y,
        vx: payload.vx,
        vy: payload.vy,
        angle: payload.angle,
        hp: payload.hp,
        dna: payload.dna,
        sizeTier: payload.sizeTier,
        biteAnim: payload.biteAnim,
        isDashing: payload.isDashing,
        alive: payload.alive,
        inEditor: payload.inEditor,
        sentAt: now,
      };
      if (sendPartsHeartbeat) {
        lastFullStateSentAtRef.current = now;
      }
      morphDirtyRef.current = false;
    }, 55);

    const npcSyncIntervalId = window.setInterval(() => {
      const room = mqttRoomRef.current;
      const sim = simRef.current;
      if (!room || !sim || !room.isHost) return;
      const snapStatus = room.getSnapshot();
      if (snapStatus.status !== 'connected' || snapStatus.peers.length === 0) return;
      const npcSnap = sim.exportNpcSyncSnapshot(++worldSeqRef.current);
      room.publishWorldSnapshot(npcSnap);
    }, 200);

    const worldIntervalId = window.setInterval(() => {
      const room = mqttRoomRef.current;
      const sim = simRef.current;
      if (!room || !sim || !room.isHost) return;
      const snapStatus = room.getSnapshot();
      if (snapStatus.status !== 'connected' || snapStatus.peers.length === 0) return;
      const snap = sim.exportWorldSnapshot(++worldSeqRef.current);
      room.publishWorldSnapshot(snap);
    }, 1100);

    return () => {
      window.clearInterval(stateIntervalId);
      window.clearInterval(npcSyncIntervalId);
      window.clearInterval(worldIntervalId);
    };
  }, [buildLocalMqttState]);

  // Co-op 3-second countdown before respawning near an alive ally
  useEffect(() => {
    if (screen !== 'gameover') {
      setAllyRespawnCountdown(3);
      return;
    }
    setAllyRespawnCountdown(3);
    const id = window.setInterval(() => {
      setAllyRespawnCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [screen]);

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

  const buildCurrentStage2Payload = useCallback(
    (overrides?: { room?: string; isHost?: boolean }) => {
      const currentSave = saveRef.current;
      const room = mqttRoomRef.current;
      const activeRoom =
        overrides?.room ??
        (room && room.getSnapshot().status !== 'offline' && room.getSnapshot().status !== 'error'
          ? room.roomCode
          : coop.status !== 'offline' && coop.status !== 'error'
            ? coop.roomCode
            : null);
      const isHost =
        typeof overrides?.isHost === 'boolean'
          ? overrides.isHost
          : room
            ? room.isHost
            : coop.isHost;
      const playerName =
        coopProfileRef.current.name.trim() ||
        currentSave.morphology.speciesName.trim() ||
        'Игрок';
      const liveDna = simRef.current ? simRef.current.getLocalCoopSnapshot().dna : hud.dna;
      return buildStage2TransferPayload({
        morphology: currentSave.morphology,
        progress: currentSave.cellProgress,
        liveDna,
        coopRoomCode: activeRoom,
        isHost,
        playerName,
      });
    },
    [coop.isHost, coop.roomCode, coop.status, hud.dna]
  );

  const activeCoopRoomCode =
    coop.status !== 'offline' && coop.status !== 'error' ? coop.roomCode : null;
  const activePlayerName =
    coopProfile.name.trim() || save.morphology.speciesName.trim() || 'Игрок';

  const stage2Url = buildStage2Url(
    buildStage2TransferPayload({
      morphology: save.morphology,
      progress: save.cellProgress,
      liveDna: hud.dna,
      coopRoomCode: activeCoopRoomCode,
      isHost: coop.isHost,
      playerName: activePlayerName,
    })
  );

  const partnerStage2GoUrl = stage2GoInvite
    ? buildStage2Url(
        buildStage2TransferPayload({
          morphology: save.morphology,
          progress: save.cellProgress,
          liveDna: hud.dna,
          coopRoomCode: stage2GoInvite.room,
          isHost: false,
          playerName: activePlayerName,
        })
      )
    : '';

  const scheduleStage2SameTabRedirect = useCallback((freshUrl: string) => {
    if (stage2RedirectTimerRef.current !== null) {
      window.clearTimeout(stage2RedirectTimerRef.current);
    }
    stage2RedirectTimerRef.current = window.setTimeout(() => {
      stage2RedirectTimerRef.current = null;
      if (mqttRoomRef.current) {
        mqttRoomRef.current.disconnect();
        mqttRoomRef.current = null;
      }
      window.location.href = freshUrl;
    }, 120);
  }, []);

  const handleLaunchStage2 = useCallback(
    (anchorEl: HTMLAnchorElement) => {
      if (stage2RedirectTimerRef.current !== null) return;
      const payload = buildCurrentStage2Payload();
      const freshUrl = buildStage2Url(payload);
      anchorEl.href = freshUrl;

      stage2ReadyRef.current = true;
      const room = mqttRoomRef.current;
      if (room && room.getSnapshot().status === 'connected') {
        const byName =
          coopProfileRef.current.name.trim() || saveRef.current.morphology.speciesName;
        if (room.isHost) {
          room.publishEvent({
            type: 'stage2_go',
            room: room.roomCode,
            byName,
            fromId: room.selfPlayerId,
          });
        }
        room.publishEvent({
          type: 'stage2_ready',
          playerId: room.selfPlayerId,
          name: byName,
          dna: payload.dnaPoints,
        });
      }
      setSave((prev) => {
        const migrated = migrateCellToCreatureProgress(prev);
        persistSaveState(migrated);
        return migrated;
      });
      simRef.current?.showToast(
        payload.room
          ? `Переход на Этап 2 (комната #${payload.room}): ДНК «${payload.speciesName}» передан!`
          : `Переход на Этап 2: ДНК «${payload.speciesName}» передан в ссылку!`,
        3.2
      );
      scheduleStage2SameTabRedirect(freshUrl);
    },
    [buildCurrentStage2Payload, scheduleStage2SameTabRedirect]
  );

  const handleLaunchPartnerStage2 = useCallback(
    (anchorEl: HTMLAnchorElement, invite: Stage2GoInvite) => {
      if (stage2RedirectTimerRef.current !== null) return;
      const payload = buildCurrentStage2Payload({ room: invite.room, isHost: false });
      const freshUrl = buildStage2Url(payload);
      anchorEl.href = freshUrl;

      stage2ReadyRef.current = true;
      const room = mqttRoomRef.current;
      if (room && room.getSnapshot().status === 'connected') {
        room.publishEvent({
          type: 'stage2_ready',
          playerId: room.selfPlayerId,
          name: coopProfileRef.current.name.trim() || saveRef.current.morphology.speciesName,
          dna: payload.dnaPoints,
        });
      }
      setSave((prev) => {
        const migrated = migrateCellToCreatureProgress(prev);
        persistSaveState(migrated);
        return migrated;
      });
      simRef.current?.showToast(
        `Переход в 3D к ${invite.byName} (комната #${invite.room})!`,
        3.2
      );
      scheduleStage2SameTabRedirect(freshUrl);
    },
    [buildCurrentStage2Payload, scheduleStage2SameTabRedirect]
  );

  const handleCopyStage2Dna = useCallback(async (): Promise<boolean> => {
    const payload = buildCurrentStage2Payload();
    const jsonText = JSON.stringify(payload, null, 2);
    const ok = await copyTextToClipboard(jsonText);
    if (ok) {
      simRef.current?.showToast(
        `Код ДНК (JSON) для «${payload.speciesName}» скопирован в буфер обмена!`,
        3.0
      );
    } else {
      simRef.current?.showToast('Не удалось скопировать код ДНК в буфер обмена.', 3.0);
    }
    return ok;
  }, [buildCurrentStage2Payload]);

  const enterCreatureStage = useCallback(() => {
    setCoopOpen(false);
    stage2ReadyRef.current = true;
    const room = mqttRoomRef.current;
    if (room && room.getSnapshot().status === 'connected') {
      room.publishEvent({
        type: 'stage2_ready',
        playerId: room.selfPlayerId,
        name: coopProfileRef.current.name || saveRef.current.morphology.speciesName,
        dna: Math.round(saveRef.current.cellProgress.dna),
      });
    }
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

  const cycleHudFocus = useCallback(() => {
    setHudFocusLevel((prev) => ((prev + 1) % 4) as 0 | 1 | 2 | 3);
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

  // Enter fullscreen automatically on the very first click/tap anywhere on the screen
  useEffect(() => {
    let triggered = false;
    const onFirstInteraction = (e: Event) => {
      if (triggered) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[data-testid="hud-fullscreen-btn"], [aria-label="Полный экран"], [aria-label="На весь экран"], [aria-label="Выйти из полного экрана"]')) {
        triggered = true;
        cleanup();
        return;
      }
      triggered = true;
      cleanup();
      if (document.fullscreenElement) return;
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      try {
        const req = root.requestFullscreen
          ? root.requestFullscreen()
          : root.webkitRequestFullscreen?.();
        if (req && typeof (req as Promise<void>).catch === 'function') {
          (req as Promise<void>).catch(() => {});
        }
      } catch {
        // Silently ignore if restricted by iframe/browser policy
      }
    };
    const cleanup = () => {
      window.removeEventListener('pointerdown', onFirstInteraction, true);
      window.removeEventListener('click', onFirstInteraction, true);
    };
    window.addEventListener('pointerdown', onFirstInteraction, true);
    window.addEventListener('click', onFirstInteraction, true);
    return cleanup;
  }, []);

  const handleChangeCoopProfile = useCallback((name: string, color: string) => {
    const next: CoopProfile = { name, color };
    setCoopProfile(next);
    saveCoopProfile(next);
    morphDirtyRef.current = true;
  }, []);

  const handleCreateCoopRoom = useCallback(async () => {
    await connectMqttSession({ isHost: true });
  }, [connectMqttSession]);

  const handleJoinCoopRoom = useCallback(
    async (roomCode: string) => {
      await connectMqttSession({ isHost: false, roomCode });
    },
    [connectMqttSession]
  );

  const handleLeaveCoopRoom = useCallback(() => {
    connectTokenRef.current += 1;
    if (mqttRoomRef.current) {
      mqttRoomRef.current.disconnect();
      mqttRoomRef.current = null;
    }
    setCoop(INITIAL_COOP);
    setStage2GoInvite(null);
    simRef.current?.setCoopRole('solo');
    simRef.current?.setCoopPeers([]);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      } catch {
        // Ignore restricted history API
      }
    }
  }, []);

  const handleSendCoopPing = useCallback(() => {
    const room = mqttRoomRef.current;
    const sim = simRef.current;
    if (!room || !sim) return;
    if (room.getSnapshot().status !== 'connected') {
      sim.showToast('Подключитесь к комнате кооператива, чтобы отправлять маяки.', 2.6);
      return;
    }
    const local = sim.getLocalCoopSnapshot();
    room.publishEvent({
      type: 'beacon',
      playerId: room.selfPlayerId,
      fromName: coopProfileRef.current.name || local.speciesName,
      x: Math.round(local.x),
      y: Math.round(local.y),
    });
    sim.showToast('Маяк координат отправлен союзникам!', 2.2);
  }, []);

  const handleShareCoopDna = useCallback((amount = 15) => {
    const room = mqttRoomRef.current;
    const sim = simRef.current;
    if (!room || !sim) return;
    const snap = room.getSnapshot();
    if (snap.status !== 'connected' || snap.peers.length === 0) {
      sim.showToast('Нет подключённых союзников для передачи ДНК.', 2.4);
      return;
    }
    if (!sim.spendDnaForShare(amount)) return;
    room.publishEvent({
      type: 'dna_share',
      fromId: room.selfPlayerId,
      fromName: coopProfileRef.current.name || saveRef.current.morphology.speciesName,
      dnaAmount: amount,
    });
    sim.showToast(`Передано +${amount} ДНК союзникам!`, 2.4);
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

      const room = mqttRoomRef.current;
      if (room && room.getSnapshot().status === 'connected') {
        const appearance = resolveCellAppearance(morphology);
        room.publishEvent({
          type: 'evolve',
          playerId: room.selfPlayerId,
          name: coopProfileRef.current.name || morphology.speciesName,
          color: appearance.primaryColor || coopProfileRef.current.color,
          sizeTier: saveRef.current.cellProgress.sizeTier,
          appearance,
          parts: morphology.organs.map((o) => ({
            type: o.type,
            localX: Number(o.localX.toFixed(2)),
            localY: Number(o.localY.toFixed(2)),
            angle: Number(o.angle.toFixed(2)),
            scale: Number(o.scale.toFixed(2)),
          })),
          morphology,
        });
      }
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
    morphDirtyRef.current = true;
  }, []);

  const handleRespawnNearAlly = useCallback(() => {
    const aliveAlly = coop.peers.find((p) => p.alive);
    if (!aliveAlly) {
      handleRespawn();
      return;
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    simRef.current?.respawnNearAlly(aliveAlly.x, aliveAlly.y, aliveAlly.name);
    setDefeatStats(null);
    document.body.dataset.state = 'playing';
    setScreen('playing');
    morphDirtyRef.current = true;
  }, [coop.peers, handleRespawn]);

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
        } else if (e.code === 'KeyH') {
          e.preventDefault();
          cycleHudFocus();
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
  }, [
    coopOpen,
    cycleHudFocus,
    handleSendCoopPing,
    openEditor,
    openGalaxy,
    previousScreen,
    startPlaying,
    toggleMute,
  ]);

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
          coopRoomCode={coop.roomCode}
          coopPlayerCount={coop.playerCount}
          coopMaxPlayers={coop.maxPlayers}
          coopStatus={coop.status}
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
          focusLevel={hudFocusLevel}
          coop={coop}
          onOpenEditor={openEditor}
          onOpenCoop={() => setCoopOpen(true)}
          onSendPing={handleSendCoopPing}
          onSummonMate={() => simRef.current?.summonMate()}
          onOpenGalaxy={openGalaxy}
          stage2Url={stage2Url}
          onLaunchStage2={handleLaunchStage2}
          onCopyStage2Dna={handleCopyStage2Dna}
          onToggleMute={toggleMute}
          onToggleFullscreen={toggleFullscreen}
          onCycleFocus={cycleHudFocus}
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
          stage2Url={stage2Url}
          onChangeSeed={handleChangeGalaxySeed}
          onLaunchStage2={handleLaunchStage2}
          onCopyStage2Dna={handleCopyStage2Dna}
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

      {/* Lazy-Loaded MQTT Co-op Lobby Modal */}
      {coopOpen && (
        <CoopModal
          coop={coop}
          playerName={coopProfile.name}
          playerColor={coopProfile.color}
          currentDna={Math.round(hud.dna || save.cellProgress.dna)}
          onChangeProfile={handleChangeCoopProfile}
          onCreateRoom={handleCreateCoopRoom}
          onJoinRoom={handleJoinCoopRoom}
          onLeaveRoom={handleLeaveCoopRoom}
          onSendPing={handleSendCoopPing}
          onShareDna={handleShareCoopDna}
          onStartPlay={startPlaying}
          onClose={() => setCoopOpen(false)}
        />
      )}

      {/* Co-op Partner Stage 2 Transition Banner (triggered by Host's MQTT stage2_go event) */}
      {stage2GoInvite && (
        <div
          data-testid="coop-stage2-go-banner"
          role="region"
          aria-label="Приглашение на сушу (Этап 2)"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-[min(94vw,580px)] rounded-xl border-2 border-[#ffe899] bg-[#092432]/96 px-3.5 py-2.5 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <a
              href={partnerStage2GoUrl}
              data-testid="coop-stage2-go-link"
              onClick={(e) => {
                e.preventDefault();
                handleLaunchPartnerStage2(e.currentTarget, stage2GoInvite);
              }}
              className="flex-1 min-w-[200px] rounded-lg bg-[#e8b948] px-3.5 py-2 text-center text-xs sm:text-sm font-bold text-[#05161f] hover:bg-[#f5cb6e] transition-colors cursor-pointer"
            >
              {stage2GoInvite.byName} вышел на сушу! Перейти в 3D (комната #{stage2GoInvite.room})
            </a>
            <button
              type="button"
              onClick={() => handleCopyStage2Dna()}
              className="rounded-lg border border-[#ffe38a]/40 bg-[#0d3042] px-2.5 py-2 text-xs font-semibold text-[#ffe8a3] hover:bg-[#15455c] whitespace-nowrap cursor-pointer"
            >
              JSON
            </button>
            <button
              type="button"
              aria-label="Скрыть приглашение на Этап 2"
              onClick={() => setStage2GoInvite(null)}
              className="rounded-lg border border-[#74d4d6]/25 bg-[#0a2330] px-2.5 py-2 text-xs font-bold text-[#b8dce0] hover:bg-[#133b4f] cursor-pointer"
            >
              ×
            </button>
          </div>
        </div>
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
              {coop.status === 'connected' && coop.peers.some((p) => p.alive) && (() => {
                const ally = coop.peers.find((p) => p.alive)!;
                const waiting = allyRespawnCountdown > 0;
                return (
                  <button
                    type="button"
                    data-testid="coop-respawn-ally-btn"
                    disabled={waiting}
                    onClick={handleRespawnNearAlly}
                    className="w-full rounded-lg bg-[#3ad1c1] py-3 text-sm font-bold text-[#041820] hover:bg-[#5ae5d6] disabled:opacity-60 cursor-pointer"
                  >
                    {waiting
                      ? `Возрождение рядом с «${ally.name}» (${allyRespawnCountdown}с)...`
                      : `Возродиться рядом с «${ally.name}»`}
                  </button>
                );
              })()}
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
