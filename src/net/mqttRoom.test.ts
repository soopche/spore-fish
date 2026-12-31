import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_FALLBACK_BROKER,
  DEFAULT_PRIMARY_BROKER,
  MAX_ROOM_PLAYERS,
  MQTT_TOPIC_PREFIX,
  PRIMARY_CONNECT_TIMEOUT_MS,
  STATE_PUBLISH_MIN_INTERVAL_MS,
  buildEcoPresencePayload,
  buildMorphologyFromPeerState,
  compactOrgansToParts,
  electAuthoritativeHostId,
  extrapolatePosition,
  generateRoomCode,
  getBrokerLabel,
  getEcoPresenceTopic,
  getRoomTopics,
  lerpAngle,
  lerpNumber,
  normalizeRoomCode,
  reconcileSharedShelters,
  resolvePrimaryBrokerUrl,
  type MqttPlayerState,
  type MqttRoomEvent,
  type MqttWorldShelterStrip,
  type MqttWorldSnapshot,
} from './mqttRoom';
import { createShelterStrip, evaluateStripShelterStatus } from '../game/survivalMechanics';

test('generateRoomCode always yields a 2-digit code between 10 and 99', () => {
  assert.equal(generateRoomCode(() => 0), '10');
  assert.equal(generateRoomCode(() => 0.999999), '99');
  for (let i = 0; i < 60; i++) {
    const code = generateRoomCode();
    assert.match(code, /^\d{2}$/);
    const n = Number(code);
    assert.ok(n >= 10 && n <= 99, `expected 10..99, got ${n}`);
  }
});

test('normalizeRoomCode validates 10..99 codes and rejects invalid inputs', () => {
  assert.equal(normalizeRoomCode('10'), '10');
  assert.equal(normalizeRoomCode('42'), '42');
  assert.equal(normalizeRoomCode('#99'), '99');
  assert.equal(normalizeRoomCode(' room 77 '), '77');
  assert.equal(normalizeRoomCode('09'), null);
  assert.equal(normalizeRoomCode('00'), null);
  assert.equal(normalizeRoomCode('5'), null);
  assert.equal(normalizeRoomCode(''), null);
  assert.equal(normalizeRoomCode(null), null);
});

test('broker resolution, failover constants, and broker labels match specification', () => {
  assert.equal(DEFAULT_PRIMARY_BROKER, 'wss://broker.emqx.io:8084/mqtt');
  assert.equal(DEFAULT_FALLBACK_BROKER, 'wss://broker.hivemq.com:8884/mqtt');
  assert.equal(PRIMARY_CONNECT_TIMEOUT_MS, 5000);
  assert.equal(MAX_ROOM_PLAYERS, 4);
  assert.ok(STATE_PUBLISH_MIN_INTERVAL_MS >= 45 && STATE_PUBLISH_MIN_INTERVAL_MS <= 65);

  assert.equal(resolvePrimaryBrokerUrl(), DEFAULT_PRIMARY_BROKER);
  assert.equal(
    resolvePrimaryBrokerUrl('wss://custom.broker.example/mqtt'),
    'wss://custom.broker.example/mqtt'
  );
  assert.equal(getBrokerLabel(DEFAULT_PRIMARY_BROKER), 'EMQX');
  assert.equal(getBrokerLabel(DEFAULT_FALLBACK_BROKER), 'HiveMQ');
  assert.equal(getBrokerLabel('wss://custom.broker.example/mqtt'), 'MQTT');
});

test('getRoomTopics builds isolated room topics under artur-spore-cell-coop-v1', () => {
  const topics = getRoomTopics('42');
  assert.equal(topics.base, `${MQTT_TOPIC_PREFIX}/room/42`);
  assert.equal(topics.stateWildcard, 'artur-spore-cell-coop-v1/room/42/state/+');
  assert.equal(topics.stateFor('p_abc'), 'artur-spore-cell-coop-v1/room/42/state/p_abc');
  assert.equal(topics.worldSnapshot, 'artur-spore-cell-coop-v1/room/42/world/snapshot');
  assert.equal(topics.events, 'artur-spore-cell-coop-v1/room/42/events');
});

test('compactOrgansToParts and buildMorphologyFromPeerState reconstruct remote cells cleanly', () => {
  const compact = compactOrgansToParts([
    { id: 'o1', type: 'flagellum', localX: -1.023, localY: 0.004, angle: Math.PI, scale: 1.156 },
    { id: 'o2', type: 'jaws', localX: 1.045, localY: 0, angle: 0, scale: 1.2 },
  ]);
  assert.equal(compact.length, 2);
  assert.equal(compact[0].localX, -1.02);
  assert.equal(compact[1].type, 'jaws');

  const peer: MqttPlayerState = {
    playerId: 'peer_2',
    x: 120,
    y: -80,
    vx: 10,
    vy: -5,
    angle: 0.4,
    size: 24,
    dna: 60,
    hp: 90,
    maxHp: 100,
    color: '#f2b84b',
    diet: 'omnivore',
    name: 'Игрок 2',
    alive: true,
    inEditor: false,
    sizeTier: 2,
    biteAnim: 0,
    isDashing: false,
    parts: compact,
    updatedAt: Date.now(),
  };

  const rebuilt = buildMorphologyFromPeerState(peer);
  assert.equal(rebuilt.speciesName, 'Игрок 2');
  assert.equal(rebuilt.primaryColor, '#f2b84b');
  assert.equal(rebuilt.organs.length, 2);
  assert.equal(rebuilt.organs[0].type, 'flagellum');
});

test('lerpNumber and lerpAngle interpolate smoothly including wrap-around across pi', () => {
  assert.equal(lerpNumber(10, 20, 0.5), 15);
  assert.equal(lerpNumber(10, 20, 2), 20);

  const wrapped = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(
    Math.abs(Math.abs(wrapped) - Math.PI) < 0.02,
    `expected angle near ±pi, got ${wrapped}`
  );
});

test('shared co-op shelters reconcile host snapshots, preserve newly placed client strips, and enclose both players together', () => {
  const hostStrip1: MqttWorldShelterStrip = {
    id: 'strip_h1_1',
    x: 0,
    y: -90,
    angle: 0,
    length: 72,
    thickness: 10,
    hp: 3,
    maxHp: 3,
  };
  const hostStrip2: MqttWorldShelterStrip = {
    id: 'strip_h1_2',
    x: 90,
    y: 40,
    angle: Math.PI * 0.55,
    length: 72,
    thickness: 10,
    hp: 2,
    maxHp: 3,
  };
  const clientNewStrip = createShelterStrip('strip_c2_1', -90, 40, -Math.PI * 0.55, 22, 0);
  const now = 10_000;
  const localPlacedAt = new Map<string, number>([['strip_c2_1', now - 800]]);

  // Client reconciles Host snapshot before Host echoes clientNewStrip back
  const merged = reconcileSharedShelters(
    [clientNewStrip],
    [hostStrip1, hostStrip2],
    localPlacedAt,
    now,
    4500,
    (r) => ({ ...r, hitFlash: 0, underAttackTimer: 0 })
  );
  assert.equal(merged.length, 3);
  assert.ok(merged.some((s) => s.id === 'strip_h1_1'));
  assert.ok(merged.some((s) => s.id === 'strip_h1_2' && s.hp === 2));
  assert.ok(merged.some((s) => s.id === 'strip_c2_1'));

  // Two players standing inside their jointly built 3-strip shelter are BOTH sheltered!
  const player1Status = evaluateStripShelterStatus(-25, 0, 22, merged);
  const player2Status = evaluateStripShelterStatus(25, 5, 22, merged);
  assert.equal(player1Status.inShelter, true);
  assert.equal(player2Status.inShelter, true);
  assert.equal(player1Status.nearbyStripCount, 3);
  assert.equal(player2Status.nearbyStripCount, 3);
});

test('extrapolatePosition advances smoothly and clamps lead horizon for dead-reckoning', () => {
  const normal = extrapolatePosition(100, 200, 150, -50, 0.1, 0.16);
  assert.equal(normal.x, 115);
  assert.equal(normal.y, 195);

  const clamped = extrapolatePosition(100, 200, 150, -50, 1.2, 0.16);
  assert.equal(clamped.x, 124);
  assert.equal(clamped.y, 192);

  const negativeLead = extrapolatePosition(100, 200, 150, -50, -0.5, 0.16);
  assert.equal(negativeLead.x, 100);
  assert.equal(negativeLead.y, 200);
});

test('fast NPC-only MqttWorldSnapshot allows omitting foods and shelters to minimize broker lag', () => {
  const fastNpcTick: MqttWorldSnapshot = {
    hostId: 'host_1',
    seq: 12,
    timestamp: Date.now(),
    dayTime: 0.42,
    npcs: [
      {
        id: 7,
        archetype: 'hunter',
        x: 320,
        y: -140,
        vx: 45,
        vy: -20,
        angle: -0.4,
        radius: 26,
        hp: 80,
        maxHp: 100,
        color: '#f06a6a',
      },
    ],
  };
  assert.equal(fastNpcTick.foods, undefined);
  assert.equal(fastNpcTick.shelters, undefined);
  assert.equal(fastNpcTick.npcs.length, 1);
});

test('electAuthoritativeHostId deterministically elects the same single Host across all peers', () => {
  const peerA = 'p_m1a_001';
  const peerB = 'p_m1a_002';
  const peerC = 'p_m1a_003';
  assert.equal(electAuthoritativeHostId(peerA, [peerB, peerC]), peerA);
  assert.equal(electAuthoritativeHostId(peerB, [peerC, peerA]), peerA);
  assert.equal(electAuthoritativeHostId(peerC, [peerB, peerA]), peerA);
  // After peerA disconnects, remaining peers deterministically agree on peerB!
  assert.equal(electAuthoritativeHostId(peerB, [peerC]), peerB);
  assert.equal(electAuthoritativeHostId(peerC, [peerB]), peerB);
});

test('stage2_go event carries room code and host name over the room events topic', () => {
  const topics = getRoomTopics('30');
  const goEvent: MqttRoomEvent = {
    type: 'stage2_go',
    room: '30',
    byName: 'Артур',
    fromId: 'p_host_1',
  };
  assert.equal(topics.events, `${MQTT_TOPIC_PREFIX}/room/30/events`);
  assert.equal(goEvent.type, 'stage2_go');
  assert.equal(goEvent.room, '30');
  assert.equal(goEvent.byName, 'Артур');
});

test('MQTT peer state and evolve events preserve full 3-color + pattern appearance', () => {
  const peerWithAppearance: MqttPlayerState = {
    playerId: 'peer_neon',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    size: 28,
    dna: 120,
    hp: 100,
    maxHp: 100,
    color: '#1a3673',
    diet: 'carnivore',
    name: 'Неончик',
    alive: true,
    inEditor: false,
    sizeTier: 6,
    biteAnim: 0,
    isDashing: false,
    appearance: {
      primaryColor: '#1a3673',
      secondaryColor: '#ff9a3c',
      patternColor: '#3ef7ff',
      pattern: 'gradient',
    },
    parts: [],
    updatedAt: Date.now(),
  };

  const rebuilt = buildMorphologyFromPeerState(peerWithAppearance);
  assert.equal(rebuilt.primaryColor, '#1a3673');
  assert.equal(rebuilt.secondaryColor, '#ff9a3c');
  assert.equal(rebuilt.accentColor, '#3ef7ff');
  assert.equal(rebuilt.pattern, 'gradient');
  assert.deepEqual(rebuilt.appearance, peerWithAppearance.appearance);
});

test('ecosystem cross-site presence beacon uses artur-spore-eco-v1 topic and exact Stage 1 payload format', () => {
  assert.equal(getEcoPresenceTopic('42'), 'artur-spore-eco-v1/room/42/presence');
  const payload = buildEcoPresencePayload('p_cell_7', 'Артур', 1735647000000);
  assert.deepEqual(payload, {
    peerId: 'p_cell_7',
    playerName: 'Артур',
    site: 'cell',
    location: 'Этап 1 · Клетка / Рыба',
    ts: 1735647000000,
  });
});
