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

test('buildStage2TransferPayload collects morphology, colors, DNA, traits, and optional active co-op room', () => {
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

  const coopPayload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 715,
    coopRoomCode: '30',
  });
  assert.equal(coopPayload.room, '30');
});

test('buildStage2Url formats origin query parameter and #dna Base64URL hash cleanly', () => {
  const save = createInitialSaveState(999);
  save.morphology.speciesName = 'Акваспора';
  save.cellProgress.sizeTier = 7;

  const payload = buildStage2TransferPayload({
    morphology: save.morphology,
    progress: save.cellProgress,
    liveDna: 480,
    coopRoomCode: '42',
  });

  const url = buildStage2Url(payload, {
    baseUrl: 'https://https://spore-man.vercel.app/',
    origin: 'https://spore-fish.vercel.app',
  });

  assert.ok(
    url.startsWith(
      'https://spore-man.vercel.app/?from=https%3A%2F%2Fspore-fish.vercel.app#dna='
    )
  );

  const hashPart = url.split('#dna=')[1];
  assert.ok(hashPart && hashPart.length > 10);
  const decoded = decodeStage2Payload(hashPart);
  assert.deepEqual(decoded, payload);

  assert.equal(STAGE2_URL, 'https://spore-man.vercel.app');
});
