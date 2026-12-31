import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSaveState } from './evolutionState';
import {
  STAGE2_URL,
  buildStage2TransferPayload,
  buildStage2Url,
  decodeBase64UrlToUtf8,
  decodeStage2Payload,
  encodeUtf8ToBase64Url,
} from './stage2Transfer';

test('UTF-8 Base64URL encoding safely round-trips Cyrillic species names without URL-unsafe characters', () => {
  const russianJson = JSON.stringify({
    speciesName: 'Глубоководная Акваспора Ёж-8',
    note: 'Проверка кириллицы + спецсимволов / ? # =',
  });

  const encoded = encodeUtf8ToBase64Url(russianJson);
  assert.ok(!encoded.includes('+'), 'Base64URL must not contain +');
  assert.ok(!encoded.includes('/'), 'Base64URL must not contain /');
  assert.ok(!encoded.includes('='), 'Base64URL must not contain = padding');

  const decoded = decodeBase64UrlToUtf8(encoded);
  assert.equal(decoded, russianJson);
});

test('buildStage2TransferPayload collects morphology, colors, DNA, traits, and duplicates room/isHost/playerName when co-op is active', () => {
  const save = createInitialSaveState(12345);
  save.morphology.speciesName = 'Красная Амфибия';
  save.morphology.primaryColor = '#3be3b8';
  save.morphology.secondaryColor = '#125d68';
  save.cellProgress.sizeTier = 8;
  save.cellProgress.dna = 640;

  const soloPayload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 715,
    coopRoomCode: null,
  });

  assert.equal(soloPayload.speciesName, 'Красная Амфибия');
  assert.equal(soloPayload.diet, 'herbivore');
  assert.equal(soloPayload.primaryColor, '#3be3b8');
  assert.equal(soloPayload.secondaryColor, '#125d68');
  assert.equal(soloPayload.dnaPoints, 715);
  assert.equal(soloPayload.traits.size, 8);
  assert.ok(soloPayload.traits.speed > 0);
  assert.ok(soloPayload.traits.health > 0);
  assert.ok(soloPayload.traits.attack > 0);
  assert.ok(soloPayload.traits.vision >= 20 && soloPayload.traits.vision <= 100);
  assert.equal('room' in soloPayload, false, 'inactive room should be omitted');
  assert.equal('isHost' in soloPayload, false, 'inactive isHost should be omitted');
  assert.equal('playerName' in soloPayload, false, 'inactive playerName should be omitted');

  const hostPayload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 715,
    coopRoomCode: '30',
    isHost: true,
    playerName: 'Артур',
  });
  assert.equal(hostPayload.room, '30');
  assert.equal(hostPayload.isHost, true);
  assert.equal(hostPayload.playerName, 'Артур');

  const guestPayload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 510,
    coopRoomCode: '30',
    isHost: false,
    playerName: 'Макс',
  });
  assert.equal(guestPayload.room, '30');
  assert.equal(guestPayload.isHost, false);
  assert.equal(guestPayload.playerName, 'Макс');
});

test('buildStage2Url formats solo URL and co-op URL with room, host (1/0), name, from, and #dna Base64URL', () => {
  const save = createInitialSaveState(999);
  save.morphology.speciesName = 'Акваспора';
  save.cellProgress.sizeTier = 7;

  // Solo URL
  const soloPayload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 480,
    coopRoomCode: null,
  });
  const soloUrl = buildStage2Url(soloPayload, {
    baseUrl: 'https://https://spore-man.vercel.app/',
    origin: 'https://spore-fish.vercel.app',
  });
  assert.ok(
    soloUrl.startsWith(
      'https://spore-man.vercel.app/?from=https%3A%2F%2Fspore-fish.vercel.app#dna='
    )
  );
  assert.deepEqual(decodeStage2Payload(soloUrl.split('#dna=')[1]), soloPayload);

  // Co-op Host URL (host=1)
  const hostPayload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 640,
    coopRoomCode: '42',
    isHost: true,
    playerName: 'Артур',
  });
  const hostUrl = buildStage2Url(hostPayload, {
    baseUrl: 'https://spore-man.vercel.app/',
    origin: 'https://spore-fish.vercel.app',
  });
  assert.ok(
    hostUrl.startsWith(
      `https://spore-man.vercel.app/?room=42&host=1&name=${encodeURIComponent('Артур')}&from=${encodeURIComponent('https://spore-fish.vercel.app')}#dna=`
    )
  );
  const decodedHost = decodeStage2Payload(hostUrl.split('#dna=')[1]);
  assert.deepEqual(decodedHost, hostPayload);
  assert.equal(decodedHost.room, '42');
  assert.equal(decodedHost.isHost, true);
  assert.equal(decodedHost.playerName, 'Артур');

  // Co-op Partner URL (host=0)
  const guestPayload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 390,
    coopRoomCode: '42',
    isHost: false,
    playerName: 'Напарник',
  });
  const guestUrl = buildStage2Url(guestPayload, {
    baseUrl: 'https://spore-man.vercel.app',
    origin: 'https://spore-fish.vercel.app',
  });
  assert.ok(
    guestUrl.startsWith(
      `https://spore-man.vercel.app/?room=42&host=0&name=${encodeURIComponent('Напарник')}&from=${encodeURIComponent('https://spore-fish.vercel.app')}#dna=`
    )
  );
  const decodedGuest = decodeStage2Payload(guestUrl.split('#dna=')[1]);
  assert.equal(decodedGuest.room, '42');
  assert.equal(decodedGuest.isHost, false);
  assert.equal(decodedGuest.playerName, 'Напарник');

  // Invalid env string falls back cleanly to real Stage 2 URL
  const fallbackUrl = buildStage2Url(soloPayload, {
    baseUrl: '1111',
    origin: 'https://spore-fish.vercel.app',
  });
  assert.ok(fallbackUrl.startsWith('https://spore-man.vercel.app/?from='));

  assert.equal(STAGE2_URL, 'https://spore-man.vercel.app');
});

test('buildStage2TransferPayload exports full appearance and aquatic parts (limbs, tail, snout, scales) alongside root colors', () => {
  const save = createInitialSaveState(777);
  save.cellProgress.sizeTier = 8;
  save.morphology.lengthScale = 1.35;
  save.morphology.widthScale = 1.12;
  save.morphology.primaryColor = '#1a3673';
  save.morphology.secondaryColor = '#0e1b40';
  save.morphology.accentColor = '#3ef7ff';
  save.morphology.pattern = 'biolum';
  save.morphology.appearance = {
    primaryColor: '#1a3673',
    secondaryColor: '#0e1b40',
    patternColor: '#3ef7ff',
    pattern: 'biolum',
  };
  save.morphology.morphStyle = {
    snoutStyle: 'predator',
    snoutScale: 1.25,
    tailFinStyle: 'shark',
    autoLimbs: false,
    showScales: true,
  };
  save.morphology.organs.push(
    { id: 'arm_1', type: 'claw_arm', localX: 0.45, localY: 0.88, angle: 0.2, scale: 1.4 },
    { id: 'leg_1', type: 'amphib_leg', localX: -0.34, localY: 0.9, angle: 0.4, scale: 1.3 }
  );

  const payload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 900,
    coopRoomCode: '55',
    isHost: true,
    playerName: 'Артур',
  });

  // Root compatibility colors
  assert.equal(payload.primaryColor, '#1a3673');
  assert.equal(payload.secondaryColor, '#0e1b40');
  // Full structured appearance
  assert.deepEqual(payload.appearance, {
    primaryColor: '#1a3673',
    secondaryColor: '#0e1b40',
    patternColor: '#3ef7ff',
    pattern: 'biolum',
  });
  // Full aquatic body & parts snapshot
  assert.equal(payload.parts.morphStage, 'amphibian_snout');
  assert.equal(payload.parts.lengthScale, 1.35);
  assert.equal(payload.parts.widthScale, 1.12);
  assert.equal(payload.parts.snoutStyle, 'predator');
  assert.equal(payload.parts.snoutScale, 1.25);
  assert.equal(payload.parts.tailFinStyle, 'shark');
  assert.equal(payload.parts.counts.arms, 1);
  assert.equal(payload.parts.counts.legs, 1);
  assert.ok(payload.parts.organs.some((o) => o.type === 'claw_arm' && o.scale === 1.4));
  assert.ok(payload.parts.organs.some((o) => o.type === 'amphib_leg' && o.scale === 1.3));

  const url = buildStage2Url(payload, { origin: 'https://spore-fish.vercel.app' });
  const decoded = decodeStage2Payload(url.split('#dna=')[1]);
  assert.deepEqual(decoded.appearance, payload.appearance);
  assert.deepEqual(decoded.parts, payload.parts);
});
