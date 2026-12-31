import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPEARANCE_PATTERNS,
  APPEARANCE_PRESETS,
  applyAppearanceToMorphology,
  generateRandomHarmoniousAppearance,
  resolveCellAppearance,
} from './appearance';
import { createStarterMorphology } from './organCatalog';

test('APPEARANCE_PATTERNS exposes all 5 requested patterns and presets cover all named themes', () => {
  assert.deepEqual(
    APPEARANCE_PATTERNS.map((p) => p.id),
    ['solid', 'spots', 'stripes', 'gradient', 'biolum']
  );

  const presetNames = APPEARANCE_PRESETS.map((p) => p.name);
  for (const required of [
    'Тропический',
    'Глубоководный неон',
    'Тигровый',
    'Токсик',
    'Коралл',
    'Ледяной',
  ]) {
    assert.ok(presetNames.includes(required), `Missing preset: ${required}`);
  }
});

test('applyAppearanceToMorphology keeps legacy root fields and structured appearance in strict sync', () => {
  const starter = createStarterMorphology();
  const updated = applyAppearanceToMorphology(starter, {
    primaryColor: '#1A3673',
    secondaryColor: '#0E1B40',
    patternColor: '#3EF7FF',
    pattern: 'gradient',
  });

  assert.equal(updated.primaryColor, '#1a3673');
  assert.equal(updated.secondaryColor, '#0e1b40');
  assert.equal(updated.accentColor, '#3ef7ff');
  assert.equal(updated.pattern, 'gradient');
  assert.deepEqual(updated.appearance, {
    primaryColor: '#1a3673',
    secondaryColor: '#0e1b40',
    patternColor: '#3ef7ff',
    pattern: 'gradient',
  });

  // Legacy saves without `appearance` resolve cleanly from root colors + accentColor
  const legacyMorph = { ...starter, appearance: undefined };
  const resolved = resolveCellAppearance(legacyMorph);
  assert.equal(resolved.primaryColor, starter.primaryColor.toLowerCase());
  assert.equal(resolved.secondaryColor, starter.secondaryColor.toLowerCase());
  assert.equal(resolved.patternColor, starter.accentColor.toLowerCase());
  assert.equal(resolved.pattern, starter.pattern);
});

test('generateRandomHarmoniousAppearance always returns valid hex colors and supported pattern', () => {
  const allowedPatterns = new Set(['solid', 'spots', 'stripes', 'gradient', 'biolum']);
  for (let i = 0; i < 40; i++) {
    const app = generateRandomHarmoniousAppearance();
    assert.match(app.primaryColor, /^#[0-9a-f]{6}$/);
    assert.match(app.secondaryColor, /^#[0-9a-f]{6}$/);
    assert.match(app.patternColor, /^#[0-9a-f]{6}$/);
    assert.ok(allowedPatterns.has(app.pattern), `unexpected pattern: ${app.pattern}`);
  }
});
