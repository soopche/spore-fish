import mqtt, { type IClientOptions, type MqttClient } from 'mqtt';
import { applyAppearanceToMorphology, resolveCellAppearance } from '../core/appearance';
import type { AttachedOrgan, CellAppearance, CellMorphology, DietType, OrganType } from '../core/types';

export const MQTT_TOPIC_PREFIX = 'artur-spore-cell-coop-v1';
export const DEFAULT_PRIMARY_BROKER = 'wss://broker.emqx.io:8084/mqtt';
export const DEFAULT_FALLBACK_BROKER = 'wss://broker.hivemq.com:8884/mqtt';
export const PRIMARY_CONNECT_TIMEOUT_MS = 5000;
export const STATE_PUBLISH_MIN_INTERVAL_MS = 52; // ~19 Hz responsive co-op movement with compact delta packets
export const MAX_ROOM_PLAYERS = 4;
export const PEER_STALE_TIMEOUT_MS = 11000;

export type BrokerLabel = 'EMQX' | 'HiveMQ' | 'MQTT';
export type MqttRoomStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export const COOP_COLOR_PRESETS: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Бирюзовый', hex: '#38d8c4' },
  { label: 'Янтарный', hex: '#f2b84b' },
  { label: 'Коралловый', hex: '#f06a6a' },
  { label: 'Лавандовый', hex: '#a47bf5' },
  { label: 'Изумрудный', hex: '#52e07c' },
  { label: 'Небесный', hex: '#58b4ff' },
];

export interface CompactPartState {
  type: OrganType;
  localX: number;
  localY: number;
  angle: number;
  scale: number;
}

export interface MqttPlayerState {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  size: number;
  dna: number;
  hp: number;
  maxHp: number;
  color: string;
  diet: DietType;
  name: string;
  alive: boolean;
  inEditor: boolean;
  sizeTier: number;
  biteAnim: number;
  isDashing: boolean;
  stage2Ready?: boolean;
  appearance?: CellAppearance;
  parts?: CompactPartState[];
  morphology?: CellMorphology;
  updatedAt: number;
}

export interface MqttWorldFoodItem {
  id: number;
  x: number;
  y: number;
  kind: 'plant' | 'meat';
  radius: number;
  dnaValue: number;
  biomassValue: number;
}

export interface MqttWorldNpcItem {
  id: number;
  archetype: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  color: string;
  hunterVariant?: string;
  bossTier?: number;
  bossName?: string;
  bossTitle?: string;
}

export interface MqttWorldShelterStrip {
  id: string;
  x: number;
  y: number;
  angle: number;
  length: number;
  thickness: number;
  hp: number;
  maxHp: number;
}

export interface MqttWorldSnapshot {
  hostId: string;
  seq: number;
  timestamp: number;
  dayTime: number;
  foods?: MqttWorldFoodItem[];
  npcs: MqttWorldNpcItem[];
  shelters?: MqttWorldShelterStrip[];
}

export type MqttRoomEvent =
  | {
      type: 'eat';
      foodId: number;
      playerId: string;
      confirmed?: boolean;
      dnaValue?: number;
      biomassValue?: number;
      kind?: 'plant' | 'meat';
    }
  | {
      type: 'hit';
      targetId: number;
      dmg: number;
      fromId: string;
      fromName?: string;
      killed?: boolean;
    }
  | {
      type: 'evolve';
      playerId: string;
      name: string;
      color: string;
      sizeTier: number;
      appearance?: CellAppearance;
      parts: CompactPartState[];
      morphology: CellMorphology;
    }
  | {
      type: 'ping';
      id: string;
      fromId: string;
      sentAt: number;
    }
  | {
      type: 'pong';
      id: string;
      fromId: string;
      toId: string;
      sentAt: number;
    }
  | {
      type: 'stage2_ready';
      playerId: string;
      name: string;
      dna: number;
    }
  | {
      type: 'stage2_go';
      room: string;
      byName: string;
      fromId?: string;
    }
  | {
      type: 'dna_share';
      fromId: string;
      fromName: string;
      toId?: string;
      dnaAmount: number;
    }
  | {
      type: 'ability';
      playerId: string;
      ability: string;
      x: number;
      y: number;
      angle: number;
    }
  | {
      type: 'beacon';
      playerId: string;
      fromName: string;
      x: number;
      y: number;
    }
  | {
      type: 'join_request';
      playerId: string;
      name: string;
    }
  | {
      type: 'shelter_place';
      playerId: string;
      playerName: string;
      strip: MqttWorldShelterStrip;
    }
  | {
      type: 'shelter_damage';
      stripId: string;
      hp: number;
      broken: boolean;
      fromId: string;
    }
  | {
      type: 'leave';
      playerId: string;
    };

export interface MqttRoomSnapshot {
  status: MqttRoomStatus;
  roomCode: string | null;
  isHost: boolean;
  brokerName: BrokerLabel;
  brokerUrl: string | null;
  selfPlayerId: string;
  playerCount: number;
  maxPlayers: number;
  pingMs: number | null;
  peers: MqttPlayerState[];
  errorMessage: string | null;
  friendlyFire: boolean;
}

export interface ConnectMqttRoomOptions {
  roomCode?: string;
  isHost: boolean;
  playerName: string;
  playerColor: string;
  selfPlayerId?: string;
  primaryBrokerUrl?: string;
  fallbackBrokerUrl?: string;
  friendlyFire?: boolean;
  onStatusChange: (snapshot: MqttRoomSnapshot) => void;
  onPeersChange: (peers: MqttPlayerState[]) => void;
  onWorldSnapshot?: (snapshot: MqttWorldSnapshot) => void;
  onEvent?: (event: MqttRoomEvent) => void;
}

export interface MqttRoomHandle {
  readonly roomCode: string;
  readonly isHost: boolean;
  readonly selfPlayerId: string;
  getSnapshot: () => MqttRoomSnapshot;
  publishState: (state: Omit<MqttPlayerState, 'playerId' | 'updatedAt'>, force?: boolean) => void;
  publishWorldSnapshot: (snapshot: Omit<MqttWorldSnapshot, 'hostId' | 'timestamp'>) => void;
  publishEvent: (event: MqttRoomEvent) => void;
  disconnect: () => void;
}

/** Generates a 2-digit room code in the inclusive range 10..99 */
export function generateRoomCode(rand = Math.random): string {
  const num = 10 + Math.floor(Math.max(0, Math.min(0.999999, rand())) * 90);
  return String(num);
}

/** Validates and normalizes a 2-digit room code (10..99). Returns null if invalid. */
export function normalizeRoomCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '').slice(0, 2);
  if (digits.length !== 2) return null;
  const parsed = Number(digits);
  if (!Number.isInteger(parsed) || parsed < 10 || parsed > 99) return null;
  return String(parsed);
}

/** Resolves primary MQTT broker URL from Vite env or default EMQX wss endpoint */
export function resolvePrimaryBrokerUrl(override?: string): string {
  if (override && override.trim()) return override.trim();
  const envUrl =
    typeof import.meta !== 'undefined' &&
    typeof (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MQTT_URL ===
      'string'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MQTT_URL?.trim()
      : undefined;
  return envUrl || DEFAULT_PRIMARY_BROKER;
}

/** Human-friendly broker label for Lobby & HUD */
export function getBrokerLabel(url: string | null | undefined): BrokerLabel {
  if (!url) return 'MQTT';
  const lower = url.toLowerCase();
  if (lower.includes('emqx')) return 'EMQX';
  if (lower.includes('hivemq')) return 'HiveMQ';
  return 'MQTT';
}

/** Builds all scoped MQTT topics for a room */
export function getRoomTopics(roomCode: string) {
  const base = `${MQTT_TOPIC_PREFIX}/room/${roomCode}`;
  return {
    base,
    stateWildcard: `${base}/state/+`,
    stateFor: (playerId: string) => `${base}/state/${playerId}`,
    worldSnapshot: `${base}/world/snapshot`,
    events: `${base}/events`,
  };
}

export const ECO_PRESENCE_TOPIC_PREFIX = 'artur-spore-eco-v1';

export interface EcoPresencePayload {
  peerId: string;
  playerName: string;
  site: 'cell';
  location: string;
  ts: number;
}

/** Builds the shared cross-site ecosystem presence topic for a 10–99 room code */
export function getEcoPresenceTopic(roomCode: string): string {
  return `${ECO_PRESENCE_TOPIC_PREFIX}/room/${roomCode}/presence`;
}

/** Builds the compact cross-site presence beacon payload for Stage 1 (Cell / Fish) */
export function buildEcoPresencePayload(
  peerId: string,
  playerName: string,
  ts = Date.now()
): EcoPresencePayload {
  return {
    peerId,
    playerName,
    site: 'cell',
    location: 'Этап 1 · Клетка / Рыба',
    ts,
  };
}

/** Converts full AttachedOrgan[] into compact network part list */
export function compactOrgansToParts(organs: AttachedOrgan[]): CompactPartState[] {
  return organs.map((o) => ({
    type: o.type,
    localX: Number(o.localX.toFixed(2)),
    localY: Number(o.localY.toFixed(2)),
    angle: Number(o.angle.toFixed(2)),
    scale: Number(o.scale.toFixed(2)),
  }));
}

/** Rebuilds a renderable CellMorphology from compact MQTT peer state if full morphology hasn't arrived yet */
export function buildMorphologyFromPeerState(peer: MqttPlayerState): CellMorphology {
  if (peer.morphology) {
    const base: CellMorphology = {
      ...peer.morphology,
      speciesName: peer.name || peer.morphology.speciesName,
    };
    const resolved = peer.appearance
      ? applyAppearanceToMorphology(base, peer.appearance)
      : applyAppearanceToMorphology(base, {});
    return resolved;
  }

  const baseMorph: CellMorphology = {
    speciesName: peer.name || 'Союзник',
    spineNodes: 4,
    lengthScale: 1.08,
    widthScale: 0.96,
    primaryColor: peer.appearance?.primaryColor || peer.color || '#38d8c4',
    secondaryColor: peer.appearance?.secondaryColor || '#0e3c4c',
    accentColor: peer.appearance?.patternColor || '#ffe38a',
    pattern: peer.appearance?.pattern || 'biolum',
    organs: (peer.parts ?? []).map((p, idx) => ({
      id: `remote_${peer.playerId}_${idx}`,
      type: p.type,
      localX: p.localX,
      localY: p.localY,
      angle: p.angle,
      scale: p.scale,
    })),
  };

  return peer.appearance ? applyAppearanceToMorphology(baseMorph, peer.appearance) : baseMorph;
}

/** Shortest-path angle interpolation for smooth cell/enemy rotation */
export function lerpAngle(from: number, to: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + diff * clamped;
}

/** Linear interpolation helper */
export function lerpNumber(from: number, to: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return from + (to - from) * clamped;
}

/** Velocity-based dead-reckoning helper with clamped lead horizon to mask network jitter */
export function extrapolatePosition(
  x: number,
  y: number,
  vx: number,
  vy: number,
  leadSec: number,
  maxLeadSec = 0.16
): { x: number; y: number } {
  const clampedLead = Math.max(0, Math.min(maxLeadSec, leadSec));
  return {
    x: x + vx * clampedLead,
    y: y + vy * clampedLead,
  };
}

/**
 * Deterministic Host election: every connected player sorts all active playerIds
 * lexicographically and picks the lowest ID so rooms never get stuck host-less
 * (e.g. when both players join via `?room=XX` or the original Host refreshes).
 */
export function electAuthoritativeHostId(
  selfPlayerId: string,
  peerIds: Iterable<string>
): string {
  const all = [selfPlayerId];
  for (const id of peerIds) {
    if (id && id !== selfPlayerId) all.push(id);
  }
  all.sort();
  return all[0];
}

/**
 * Reconciles a client's local shelter strips with Host's authoritative snapshot,
 * preserving strips newly placed by this client within `graceMs` so they never flicker
 * before Host receives `shelter_place` and echoes them in the next snapshot.
 */
export function reconcileSharedShelters<T extends MqttWorldShelterStrip>(
  localStrips: T[],
  hostStrips: MqttWorldShelterStrip[],
  localPlacedAt: Map<string, number>,
  nowMs: number,
  graceMs = 4500,
  createFromRemote?: (s: MqttWorldShelterStrip) => T
): T[] {
  const localById = new Map<string, T>();
  for (const s of localStrips) {
    localById.set(s.id, s);
  }

  const hostIds = new Set<string>();
  const merged: T[] = [];

  for (const remote of hostStrips) {
    if (remote.hp <= 0) continue;
    hostIds.add(remote.id);
    const existing = localById.get(remote.id);
    if (existing) {
      existing.x = remote.x;
      existing.y = remote.y;
      existing.angle = remote.angle;
      existing.length = remote.length;
      existing.thickness = remote.thickness;
      existing.hp = Math.min(existing.hp, remote.hp);
      existing.maxHp = remote.maxHp;
      if (existing.hp > 0) merged.push(existing);
    } else if (createFromRemote) {
      merged.push(createFromRemote(remote));
    } else {
      merged.push({ ...remote } as T);
    }
  }

  // Keep recently placed local strips until Host includes them
  for (const local of localStrips) {
    if (local.hp <= 0 || hostIds.has(local.id)) continue;
    const placedTs = localPlacedAt.get(local.id);
    if (placedTs !== undefined && nowMs - placedTs <= graceMs) {
      merged.push(local);
    }
  }

  return merged.slice(-96);
}

function createUniqueClientId(roomCode: string, selfPlayerId: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `artur_spore_${roomCode}_${selfPlayerId.slice(-6)}_${rand}`;
}

function getMqttConnectFn(): typeof mqtt.connect {
  if (typeof mqtt?.connect === 'function') {
    return mqtt.connect;
  }
  const fallbackDefault = (mqtt as unknown as { default?: { connect?: typeof mqtt.connect } }).default;
  if (fallbackDefault && typeof fallbackDefault.connect === 'function') {
    return fallbackDefault.connect;
  }
  throw new Error('MQTT client connect() is unavailable in this bundle');
}

function safeJsonParse<T>(raw: Uint8Array | string): T | null {
  try {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * Connects to a 2–4 player MQTT over WebSockets co-op room with automatic 5s failover
 * from EMQX (or VITE_MQTT_URL) to HiveMQ, throttled ~13.5 Hz state sync, ping/pong RTT,
 * and safe client.end(true) cleanup.
 */
export async function connectMqttRoom(options: ConnectMqttRoomOptions): Promise<MqttRoomHandle> {
  const roomCode = normalizeRoomCode(options.roomCode) ?? generateRoomCode();
  const selfPlayerId =
    options.selfPlayerId ||
    `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const primaryUrl = resolvePrimaryBrokerUrl(options.primaryBrokerUrl);
  const fallbackUrl = options.fallbackBrokerUrl || DEFAULT_FALLBACK_BROKER;
  const topics = getRoomTopics(roomCode);
  const friendlyFire = options.friendlyFire ?? false;

  const peers = new Map<string, MqttPlayerState>();
  const pendingPings = new Map<string, number>();

  let client: MqttClient | null = null;
  let status: MqttRoomStatus = 'connecting';
  let effectiveIsHost = options.isHost;
  let connectedAt = Date.now();
  let lastHostSnapshotAt = 0;
  let activeBrokerUrl = primaryUrl;
  let pingMs: number | null = null;
  let errorMessage: string | null = null;
  let closed = false;
  let lastStateSentAt = 0;
  let pingIntervalId: ReturnType<typeof setInterval> | null = null;
  let pruneIntervalId: ReturnType<typeof setInterval> | null = null;

  const buildSnapshot = (): MqttRoomSnapshot => ({
    status,
    roomCode,
    isHost: effectiveIsHost,
    brokerName: getBrokerLabel(activeBrokerUrl),
    brokerUrl: activeBrokerUrl,
    selfPlayerId,
    playerCount: Math.min(MAX_ROOM_PLAYERS, 1 + peers.size),
    maxPlayers: MAX_ROOM_PLAYERS,
    pingMs,
    peers: Array.from(peers.values()),
    errorMessage,
    friendlyFire,
  });

  const emitStatus = () => {
    options.onStatusChange(buildSnapshot());
  };

  const emitPeers = () => {
    options.onPeersChange(Array.from(peers.values()));
    emitStatus();
  };

  const publishJson = (topic: string, payload: unknown, qos: 0 | 1 = 0) => {
    if (closed || !client || !client.connected) return;
    try {
      client.publish(topic, JSON.stringify(payload), { qos, retain: false });
    } catch {
      // Ignore transient publish failure during reconnect
    }
  };

  const handleMessage = (topic: string, rawPayload: Uint8Array) => {
    if (closed) return;

    if (topic.startsWith(`${topics.base}/state/`)) {
      const incoming = safeJsonParse<MqttPlayerState>(rawPayload);
      if (!incoming || !incoming.playerId || incoming.playerId === selfPlayerId) return;
      // Enforce 4-player cap cleanly (ignore 5th+ newcomer if room is full)
      if (!peers.has(incoming.playerId) && peers.size >= MAX_ROOM_PLAYERS - 1) return;

      const prev = peers.get(incoming.playerId);
      const merged: MqttPlayerState = {
        ...incoming,
        appearance: incoming.appearance ?? prev?.appearance,
        parts: incoming.parts ?? prev?.parts ?? [],
        morphology: incoming.morphology ?? prev?.morphology,
        stage2Ready: incoming.stage2Ready ?? prev?.stage2Ready,
        updatedAt: Date.now(),
      };
      const isNewPeer = !prev;
      const appearanceChanged =
        prev?.appearance?.primaryColor !== merged.appearance?.primaryColor ||
        prev?.appearance?.secondaryColor !== merged.appearance?.secondaryColor ||
        prev?.appearance?.patternColor !== merged.appearance?.patternColor ||
        prev?.appearance?.pattern !== merged.appearance?.pattern;
      const metaChanged =
        isNewPeer ||
        appearanceChanged ||
        prev.name !== merged.name ||
        prev.color !== merged.color ||
        prev.inEditor !== merged.inEditor ||
        prev.alive !== merged.alive ||
        prev.sizeTier !== merged.sizeTier ||
        Math.abs(prev.hp - merged.hp) >= 8;

      peers.set(incoming.playerId, merged);
      options.onPeersChange(Array.from(peers.values()));
      if (metaChanged) {
        emitStatus();
      }
      return;
    }

    if (topic === topics.worldSnapshot) {
      const snap = safeJsonParse<MqttWorldSnapshot>(rawPayload);
      if (!snap || !snap.hostId || snap.hostId === selfPlayerId) return;
      lastHostSnapshotAt = Date.now();
      if (effectiveIsHost) {
        // Split-brain tie-breaker: if another Host has a lexicographically smaller ID, yield cleanly
        if (snap.hostId < selfPlayerId) {
          effectiveIsHost = false;
          emitStatus();
        } else {
          return;
        }
      }
      options.onWorldSnapshot?.(snap);
      return;
    }

    if (topic === topics.events) {
      const ev = safeJsonParse<MqttRoomEvent>(rawPayload);
      if (!ev || !ev.type) return;

      if (ev.type === 'ping') {
        if (ev.fromId === selfPlayerId) {
          // Broker loopback RTT fallback when solo in the room
          if (peers.size === 0 && pendingPings.has(ev.id)) {
            const rtt = Math.max(1, Math.round(Date.now() - ev.sentAt));
            pendingPings.delete(ev.id);
            pingMs = rtt;
            emitStatus();
          }
        } else {
          // Reply with pong so peer can measure real end-to-end RTT
          publishJson(topics.events, {
            type: 'pong',
            id: ev.id,
            fromId: selfPlayerId,
            toId: ev.fromId,
            sentAt: ev.sentAt,
          } satisfies MqttRoomEvent);
        }
        return;
      }

      if (ev.type === 'pong') {
        if (ev.toId === selfPlayerId && pendingPings.has(ev.id)) {
          const rtt = Math.max(1, Math.round(Date.now() - ev.sentAt));
          pendingPings.delete(ev.id);
          pingMs = rtt;
          emitStatus();
        }
        return;
      }

      if (ev.type === 'leave') {
        if (ev.playerId !== selfPlayerId && peers.delete(ev.playerId)) {
          emitPeers();
        }
        return;
      }

      if (ev.type === 'evolve') {
        if (ev.playerId !== selfPlayerId) {
          const prev = peers.get(ev.playerId);
          const nextAppearance = ev.appearance ?? resolveCellAppearance(ev.morphology);
          if (prev) {
            peers.set(ev.playerId, {
              ...prev,
              name: ev.name || prev.name,
              color: nextAppearance.primaryColor || ev.color || prev.color,
              sizeTier: ev.sizeTier ?? prev.sizeTier,
              appearance: nextAppearance,
              parts: ev.parts ?? prev.parts,
              morphology: applyAppearanceToMorphology(ev.morphology, nextAppearance),
              inEditor: false,
              updatedAt: Date.now(),
            });
            emitPeers();
          }
          options.onEvent?.(ev);
        }
        return;
      }

      if (ev.type === 'stage2_ready') {
        if (ev.playerId !== selfPlayerId) {
          const prev = peers.get(ev.playerId);
          if (prev) {
            peers.set(ev.playerId, { ...prev, stage2Ready: true, updatedAt: Date.now() });
            emitPeers();
          }
          options.onEvent?.(ev);
        }
        return;
      }

      if (ev.type === 'stage2_go') {
        if (!ev.fromId || ev.fromId !== selfPlayerId) {
          if (ev.fromId) {
            const prev = peers.get(ev.fromId);
            if (prev) {
              peers.set(ev.fromId, { ...prev, stage2Ready: true, updatedAt: Date.now() });
              emitPeers();
            }
          }
          options.onEvent?.(ev);
        }
        return;
      }

      // Forward all other game events (eat, hit, dna_share, ability, beacon, join_request)
      options.onEvent?.(ev);
    }
  };

  const connectSingleBroker = (brokerUrl: string): Promise<MqttClient> => {
    return new Promise((resolve, reject) => {
      const connectFn = getMqttConnectFn();
      const opts: IClientOptions = {
        clientId: createUniqueClientId(roomCode, selfPlayerId),
        clean: true,
        connectTimeout: PRIMARY_CONNECT_TIMEOUT_MS,
        reconnectPeriod: 2500,
        keepalive: 25,
        will: {
          topic: topics.events,
          payload: JSON.stringify({ type: 'leave', playerId: selfPlayerId } satisfies MqttRoomEvent),
          qos: 0,
          retain: false,
        },
      };

      const candidate = connectFn(brokerUrl, opts);
      let settled = false;
      let errorCount = 0;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        candidate.off('connect', onInitialConnect);
        candidate.off('error', onInitialError);
        try {
          candidate.end(true);
        } catch {
          // ignore
        }
        reject(new Error(`Таймаут подключения к ${getBrokerLabel(brokerUrl)} (5с)`));
      }, PRIMARY_CONNECT_TIMEOUT_MS);

      const onInitialConnect = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        candidate.off('error', onInitialError);
        resolve(candidate);
      };

      const onInitialError = (err: Error) => {
        if (settled) return;
        errorCount += 1;
        if (errorCount < 2) return;
        settled = true;
        clearTimeout(timer);
        candidate.off('connect', onInitialConnect);
        candidate.off('error', onInitialError);
        try {
          candidate.end(true);
        } catch {
          // ignore
        }
        reject(err);
      };

      candidate.once('connect', onInitialConnect);
      candidate.on('error', onInitialError);
    });
  };

  emitStatus();

  try {
    activeBrokerUrl = primaryUrl;
    client = await connectSingleBroker(primaryUrl);
  } catch {
    if (closed) {
      throw new Error('Подключение отменено');
    }
    if (fallbackUrl && fallbackUrl !== primaryUrl) {
      activeBrokerUrl = fallbackUrl;
      errorMessage = `Основной брокер ${getBrokerLabel(primaryUrl)} не ответил — переключение на ${getBrokerLabel(fallbackUrl)}...`;
      emitStatus();
      try {
        client = await connectSingleBroker(fallbackUrl);
      } catch {
        status = 'error';
        errorMessage = 'Не удалось подключиться ни к EMQX, ни к HiveMQ. Проверьте интернет.';
        emitStatus();
        throw new Error(errorMessage);
      }
    } else {
      status = 'error';
      errorMessage = `Не удалось подключиться к брокеру ${getBrokerLabel(primaryUrl)}.`;
      emitStatus();
      throw new Error(errorMessage);
    }
  }

  if (closed && client) {
    try {
      client.end(true);
    } catch {
      // ignore
    }
    throw new Error('Подключение отменено');
  }

  const ecoPresenceTopic = getEcoPresenceTopic(roomCode);
  const publishEcoPresence = () => {
    publishJson(ecoPresenceTopic, buildEcoPresencePayload(selfPlayerId, options.playerName), 0);
  };

  // Subscribe to all room topics
  const activeClient = client!;
  activeClient.on('message', handleMessage);
  activeClient.on('reconnect', () => {
    if (closed) return;
    status = 'reconnecting';
    errorMessage = 'Переподключение к MQTT брокеру...';
    emitStatus();
  });
  activeClient.on('connect', () => {
    if (closed) return;
    status = 'connected';
    errorMessage = null;
    activeClient.subscribe([topics.stateWildcard, topics.worldSnapshot, topics.events], { qos: 0 });
    publishJson(topics.events, {
      type: 'join_request',
      playerId: selfPlayerId,
      name: options.playerName,
    } satisfies MqttRoomEvent);
    publishEcoPresence();
    emitStatus();
  });
  activeClient.on('offline', () => {
    if (closed) return;
    status = 'reconnecting';
    emitStatus();
  });
  activeClient.on('error', () => {
    if (closed) return;
    errorMessage = 'Сетевая ошибка MQTT, выполняется переподключение...';
    emitStatus();
  });

  // Initial subscribe + announce join
  activeClient.subscribe([topics.stateWildcard, topics.worldSnapshot, topics.events], { qos: 0 });
  connectedAt = Date.now();
  status = 'connected';
  errorMessage = null;
  emitStatus();

  publishJson(topics.events, {
    type: 'join_request',
    playerId: selfPlayerId,
    name: options.playerName,
  } satisfies MqttRoomEvent);

  // Periodic ping/pong latency measurement & cross-site ecosystem presence beacon (every 3s)
  const sendPingNow = () => {
    if (closed || !client || !client.connected) return;
    const id = `${selfPlayerId.slice(-4)}_${Date.now().toString(36)}`;
    const sentAt = Date.now();
    pendingPings.set(id, sentAt);
    if (pendingPings.size > 10) {
      const oldestKey = pendingPings.keys().next().value;
      if (oldestKey) pendingPings.delete(oldestKey);
    }
    publishJson(topics.events, {
      type: 'ping',
      id,
      fromId: selfPlayerId,
      sentAt,
    } satisfies MqttRoomEvent);
    publishEcoPresence();
  };
  sendPingNow();
  pingIntervalId = setInterval(sendPingNow, 3000);

  // Prune stale disconnected peers & run automatic Host election every 1.2s
  pruneIntervalId = setInterval(() => {
    if (closed) return;
    const now = Date.now();
    let changed = false;
    for (const [pid, p] of peers.entries()) {
      if (now - p.updatedAt > PEER_STALE_TIMEOUT_MS) {
        peers.delete(pid);
        changed = true;
      }
    }
    if (changed) {
      emitPeers();
    }

    // Automatic deterministic Host election if no Host snapshot has arrived for >= 2.2s
    // (fixes `?room=XX` reloads, host disconnects, or two friends joining the same room link!)
    if (status === 'connected' && !effectiveIsHost) {
      const silentForMs = now - Math.max(connectedAt, lastHostSnapshotAt);
      if (silentForMs >= 2200) {
        const elected = electAuthoritativeHostId(selfPlayerId, peers.keys());
        if (elected === selfPlayerId) {
          effectiveIsHost = true;
          emitStatus();
        } else {
          publishJson(topics.events, {
            type: 'join_request',
            playerId: selfPlayerId,
            name: options.playerName,
          } satisfies MqttRoomEvent);
        }
      }
    }
  }, 1200);

  return {
    roomCode,
    get isHost() {
      return effectiveIsHost;
    },
    selfPlayerId,
    getSnapshot: buildSnapshot,
    publishState: (state, force = false) => {
      const now = Date.now();
      if (!force && now - lastStateSentAt < STATE_PUBLISH_MIN_INTERVAL_MS) return;
      lastStateSentAt = now;
      const full: MqttPlayerState = {
        ...state,
        playerId: selfPlayerId,
        updatedAt: now,
      };
      publishJson(topics.stateFor(selfPlayerId), full, 0);
    },
    publishWorldSnapshot: (snapshot) => {
      if (!effectiveIsHost) return;
      const full: MqttWorldSnapshot = {
        ...snapshot,
        hostId: selfPlayerId,
        timestamp: Date.now(),
      };
      publishJson(topics.worldSnapshot, full, 0);
    },
    publishEvent: (event) => {
      publishJson(topics.events, event, 0);
    },
    disconnect: () => {
      if (closed) return;
      closed = true;
      if (pingIntervalId) {
        clearInterval(pingIntervalId);
        pingIntervalId = null;
      }
      if (pruneIntervalId) {
        clearInterval(pruneIntervalId);
        pruneIntervalId = null;
      }
      if (client) {
        try {
          if (client.connected) {
            client.publish(
              topics.events,
              JSON.stringify({ type: 'leave', playerId: selfPlayerId } satisfies MqttRoomEvent),
              { qos: 0 }
            );
          }
          client.end(true);
        } catch {
          // ignore
        }
        client = null;
      }
      peers.clear();
      pendingPings.clear();
      status = 'offline';
      pingMs = null;
      errorMessage = null;
      emitPeers();
    },
  };
}
