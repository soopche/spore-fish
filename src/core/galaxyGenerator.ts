export type StarSpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export interface ProceduralStarSystem {
  id: string;
  name: string;
  armIndex: number;
  /** Normalized galactic coords in [-1, 1] */
  x: number;
  y: number;
  spectralClass: StarSpectralClass;
  color: string;
  radius: number;
  planetsCount: number;
  habitableScore: number; // 0..100
  spiceType: 'Аква-кристалл' | 'Янтарная спора' | 'Био-кобальт' | 'Багровая соль' | 'Эфир';
  isHome: boolean;
  distanceFromCore: number;
}

const SYLLABLES_A = [
  'Аст',
  'Вел',
  'Кер',
  'Ом',
  'Тал',
  'Сир',
  'Зен',
  'Нар',
  'Кал',
  'Лир',
  'Эр',
  'Мор',
  'Дар',
  'Вор',
  'Сет',
];
const SYLLABLES_B = ['а', 'о', 'и', 'е', 'у', 'ан', 'ор', 'ис', 'ен', 'ар'];
const SYLLABLES_C = ['рис', 'дон', 'лекс', 'тар', 'ван', 'мир', 'гон', 'са', 'ра', 'тис', 'кон'];

const SPECTRAL_TABLE: Array<{ cls: StarSpectralClass; color: string; weight: number }> = [
  { cls: 'O', color: '#8ac6ff', weight: 4 },
  { cls: 'B', color: '#a8d8ff', weight: 8 },
  { cls: 'A', color: '#e6f2ff', weight: 14 },
  { cls: 'F', color: '#fff4d2', weight: 18 },
  { cls: 'G', color: '#ffe18f', weight: 22 },
  { cls: 'K', color: '#ffb570', weight: 20 },
  { cls: 'M', color: '#ff7d66', weight: 14 },
];

const SPICE_TYPES: ProceduralStarSystem['spiceType'][] = [
  'Аква-кристалл',
  'Янтарная спора',
  'Био-кобальт',
  'Багровая соль',
  'Эфир',
];

/** Deterministic Mulberry32 PRNG */
export function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateProceduralGalaxy(
  seed: number,
  starCount = 165,
  arms = 5
): ProceduralStarSystem[] {
  const rng = createSeededRng(seed);
  const systems: ProceduralStarSystem[] = [];

  // Home system sits on outer rim of Arm 0 (just like Spore!)
  systems.push({
    id: 'sys_home_0',
    name: 'Колыбель Биогенеза',
    armIndex: 0,
    x: 0.56,
    y: 0.34,
    spectralClass: 'G',
    color: '#ffe18f',
    radius: 5.5,
    planetsCount: 4,
    habitableScore: 96,
    spiceType: 'Аква-кристалл',
    isHome: true,
    distanceFromCore: 0.655,
  });

  const totalWeight = SPECTRAL_TABLE.reduce((acc, s) => acc + s.weight, 0);

  for (let i = 1; i < starCount; i++) {
    const armIndex = i % arms;
    const radialT = Math.pow(rng(), 0.72); // denser near core
    const dist = 0.08 + radialT * 0.86;
    const armAngle = (armIndex / arms) * Math.PI * 2;
    const spiralTwist = dist * 3.85;
    const scatterAngle = (rng() - 0.5) * (0.48 + dist * 0.32);
    const angle = armAngle + spiralTwist + scatterAngle;

    const x = Math.cos(angle) * dist;
    const y = Math.sin(angle) * dist;

    // Pick spectral class
    let pick = rng() * totalWeight;
    let spectral = SPECTRAL_TABLE[4];
    for (const entry of SPECTRAL_TABLE) {
      pick -= entry.weight;
      if (pick <= 0) {
        spectral = entry;
        break;
      }
    }

    const name = `${SYLLABLES_A[Math.floor(rng() * SYLLABLES_A.length)]}${
      SYLLABLES_B[Math.floor(rng() * SYLLABLES_B.length)]
    }${SYLLABLES_C[Math.floor(rng() * SYLLABLES_C.length)]}-${10 + Math.floor(rng() * 89)}`;

    const planetsCount = 1 + Math.floor(rng() * 7);
    const habitableScore = Math.round(
      Math.max(5, Math.min(98, (spectral.cls === 'G' || spectral.cls === 'K' ? 52 : 24) + rng() * 44))
    );

    systems.push({
      id: `sys_${i}`,
      name,
      armIndex,
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      spectralClass: spectral.cls,
      color: spectral.color,
      radius: Number((2.2 + rng() * 2.6).toFixed(2)),
      planetsCount,
      habitableScore,
      spiceType: SPICE_TYPES[Math.floor(rng() * SPICE_TYPES.length)],
      isHome: false,
      distanceFromCore: Number(dist.toFixed(3)),
    });
  }

  return systems;
}
