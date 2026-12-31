import type { AppearancePattern, BodyPattern, CellAppearance, CellMorphology } from './types';

export interface AppearancePatternSpec {
  id: AppearancePattern;
  label: string;
  shortDesc: string;
}

export interface AppearancePreset {
  id: string;
  name: string;
  appearance: CellAppearance;
}

export const APPEARANCE_PATTERNS: ReadonlyArray<AppearancePatternSpec> = [
  { id: 'solid', label: 'Однотонный', shortDesc: 'Чистый окрас тела' },
  { id: 'spots', label: 'Пятнистый', shortDesc: 'Органические пятна' },
  { id: 'stripes', label: 'Полосатый', shortDesc: 'Тигровые и рыбьи полосы' },
  { id: 'gradient', label: 'Градиент', shortDesc: 'Плавный переход цветов' },
  { id: 'biolum', label: 'Биосвет', shortDesc: 'Светящиеся точки в воде' },
];

export const APPEARANCE_PRESETS: ReadonlyArray<AppearancePreset> = [
  {
    id: 'tropical',
    name: 'Тропический',
    appearance: {
      primaryColor: '#1ec7b6',
      secondaryColor: '#ff9a3c',
      patternColor: '#fff176',
      pattern: 'stripes',
    },
  },
  {
    id: 'abyssal_neon',
    name: 'Глубоководный неон',
    appearance: {
      primaryColor: '#1a3673',
      secondaryColor: '#0e1b40',
      patternColor: '#3ef7ff',
      pattern: 'biolum',
    },
  },
  {
    id: 'tiger',
    name: 'Тигровый',
    appearance: {
      primaryColor: '#f59b23',
      secondaryColor: '#fff0c2',
      patternColor: '#2a160c',
      pattern: 'stripes',
    },
  },
  {
    id: 'toxic',
    name: 'Токсик',
    appearance: {
      primaryColor: '#5be338',
      secondaryColor: '#1d4f2a',
      patternColor: '#e8ff47',
      pattern: 'spots',
    },
  },
  {
    id: 'coral',
    name: 'Коралл',
    appearance: {
      primaryColor: '#f2626b',
      secondaryColor: '#ffb88c',
      patternColor: '#ffe8a3',
      pattern: 'spots',
    },
  },
  {
    id: 'ice',
    name: 'Ледяной',
    appearance: {
      primaryColor: '#56c4f5',
      secondaryColor: '#d9f6ff',
      patternColor: '#ffffff',
      pattern: 'gradient',
    },
  },
  {
    id: 'reptile_emerald',
    name: 'Рептилия',
    appearance: {
      primaryColor: '#3cb357',
      secondaryColor: '#7be07d',
      patternColor: '#16522e',
      pattern: 'stripes',
    },
  },
  {
    id: 'magma_void',
    name: 'Лавовый',
    appearance: {
      primaryColor: '#3c1e2e',
      secondaryColor: '#9e2a2b',
      patternColor: '#ff8c2e',
      pattern: 'biolum',
    },
  },
];

export const QUICK_COLOR_SWATCHES: ReadonlyArray<string> = [
  '#2bb6a8',
  '#3cb357',
  '#5be338',
  '#56c4f5',
  '#1a3673',
  '#8c5bf5',
  '#f2626b',
  '#f59b23',
  '#ffe38a',
  '#e8fff8',
  '#1f2a38',
  '#ff4fd8',
];

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const VALID_PATTERNS = new Set<BodyPattern>([
  'solid',
  'spots',
  'stripes',
  'gradient',
  'biolum',
  'marble',
]);

export function sanitizeHexColor(raw: string | undefined | null, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (HEX_COLOR_RE.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeBodyPattern(raw: string | undefined | null, fallback: BodyPattern = 'spots'): BodyPattern {
  if (typeof raw === 'string' && VALID_PATTERNS.has(raw as BodyPattern)) {
    return raw as BodyPattern;
  }
  return fallback;
}

/**
 * Resolves a complete, normalized 3-color + pattern appearance from any CellMorphology
 * (seamlessly supporting both new `morphology.appearance` and legacy saves).
 */
export function resolveCellAppearance(
  morphology: Pick<CellMorphology, 'primaryColor' | 'secondaryColor' | 'accentColor' | 'pattern' | 'appearance'>
): CellAppearance {
  const src = morphology.appearance;
  const primaryColor = sanitizeHexColor(src?.primaryColor ?? morphology.primaryColor, '#2bb6a8');
  const secondaryColor = sanitizeHexColor(src?.secondaryColor ?? morphology.secondaryColor, '#0e4c5c');
  const patternColor = sanitizeHexColor(
    src?.patternColor ?? morphology.accentColor,
    '#ffe38a'
  );
  const pattern = sanitizeBodyPattern(src?.pattern ?? morphology.pattern, 'spots');
  return {
    primaryColor,
    secondaryColor,
    patternColor,
    pattern,
  };
}

/**
 * Applies a partial or full appearance update while keeping legacy root fields
 * (`primaryColor`, `secondaryColor`, `accentColor`, `pattern`) strictly synchronized.
 */
export function applyAppearanceToMorphology(
  morphology: CellMorphology,
  patch: Partial<CellAppearance>
): CellMorphology {
  const current = resolveCellAppearance(morphology);
  const nextAppearance: CellAppearance = {
    primaryColor: sanitizeHexColor(patch.primaryColor ?? current.primaryColor, current.primaryColor),
    secondaryColor: sanitizeHexColor(patch.secondaryColor ?? current.secondaryColor, current.secondaryColor),
    patternColor: sanitizeHexColor(patch.patternColor ?? current.patternColor, current.patternColor),
    pattern: sanitizeBodyPattern(patch.pattern ?? current.pattern, current.pattern),
  };
  return {
    ...morphology,
    primaryColor: nextAppearance.primaryColor,
    secondaryColor: nextAppearance.secondaryColor,
    accentColor: nextAppearance.patternColor,
    pattern: nextAppearance.pattern,
    appearance: nextAppearance,
  };
}

function hslToHex(hDeg: number, sPct: number, lPct: number): string {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;

  const hue2rgb = (p: number, q: number, tRaw: number): number => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  let r: number;
  let g: number;
  let b: number;
  if (s === 0) {
    r = l;
    g = l;
    b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  const toHex = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Generates a vibrant, harmonious 3-color + pattern combination (analogous, split-complementary, or triadic).
 */
export function generateRandomHarmoniousAppearance(rand = Math.random): CellAppearance {
  const r = () => Math.max(0, Math.min(0.999999, rand()));
  const baseHue = Math.floor(r() * 360);
  const schemeRoll = r();

  const patternPool: AppearancePattern[] = ['solid', 'spots', 'stripes', 'gradient', 'biolum'];
  const pattern = patternPool[Math.floor(r() * patternPool.length)];

  let primaryHue = baseHue;
  let secondaryHue: number;
  let patternHue: number;
  let primaryL = 44 + r() * 14;
  let secondaryL = 24 + r() * 20;
  let patternL = 62 + r() * 18;

  if (pattern === 'biolum') {
    // Deep rich aquatic body + bright luminous neon pattern dots
    primaryL = 26 + r() * 14;
    secondaryL = 16 + r() * 12;
    secondaryHue = baseHue + (r() < 0.5 ? 25 : -25);
    patternHue = baseHue + 140 + r() * 80;
    patternL = 64 + r() * 14;
  } else if (schemeRoll < 0.34) {
    // Analogous harmony (organic reef fish)
    secondaryHue = baseHue + 30 + r() * 25;
    patternHue = baseHue - 35 - r() * 25;
    secondaryL = 56 + r() * 16;
  } else if (schemeRoll < 0.68) {
    // Split-complementary (bold predator / tropical contrast)
    secondaryHue = baseHue + 150 + r() * 20;
    patternHue = baseHue + 205 + r() * 25;
  } else {
    // Triadic fantasy bioluminescence
    secondaryHue = baseHue + 120;
    patternHue = baseHue + 240;
  }

  return {
    primaryColor: hslToHex(primaryHue, 64 + r() * 24, primaryL),
    secondaryColor: hslToHex(secondaryHue, 58 + r() * 26, secondaryL),
    patternColor: hslToHex(patternHue, 74 + r() * 22, patternL),
    pattern,
  };
}
