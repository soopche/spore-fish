import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_FALLBACK_BROKER,
  DEFAULT_PRIMARY_BROKER,
  MAX_ROOM_PLAYERS,
  MQTT_TOPIC_PREFIX,
  PRIMARY_CONNECT_TIMEOUT_MS,
  STATE_PUBLISH_MIN_INTERVAL_MS,
  buildMorphologyFromPeerState,
  compactOrgansToParts,
  generateRoomCode,
  getBrokerLabel,
  getRoomTopics,
  lerpAngle,
  lerpNumber,
  normalizeRoomCode,
  resolvePrimaryBrokerUrl,
  type MqttPlayerState,
} from './mqttRoom';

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
  assert.ok(STATE_PUBLISH_MIN_INTERVAL_MS >= 65 && STATE_PUBLISH_MIN_INTERVAL_MS <= 85);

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
