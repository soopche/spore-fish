import type {
  AttachedOrgan,
  CellGeneUpgrades,
  CellMorphology,
  ComputedCellStats,
  DietType,
  OrganDefinition,
  OrganType,
} from './types';
import { getMorphStageForTier, getStratumSpecByTier } from '../game/scaleSystem';

export interface ColorPalettePreset {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
}

export const COLOR_PALETTES: ColorPalettePreset[] = [
  {
    id: 'tidepool_teal',
    name: 'Лазурный планктон',
    primary: '#2bb6a8',
    secondary: '#125c63',
    accent: '#7bf1d8',
  },
  {
    id: 'coral_hunter',
    name: 'Коралловый хищник',
    primary: '#e05a47',
    secondary: '#7a2021',
    accent: '#ffbe6b',
  },
  {
    id: 'amber_spore',
    name: 'Янтарная спора',
    primary: '#d9962b',
    secondary: '#6b4212',
    accent: '#ffe38c',
  },
  {
    id: 'jade_kelp',
    name: 'Нефритовый лист',
    primary: '#4eb862',
    secondary: '#1c5730',
    accent: '#b6f786',
  },
  {
    id: 'abyss_amethyst',
    name: 'Аметист бездны',
    primary: '#8e62d4',
    secondary: '#3c2169',
    accent: '#d6b4ff',
  },
  {
    id: 'arctic_cobalt',
    name: 'Кобальт глубин',
    primary: '#3c8ce0',
    secondary: '#173a6e',
    accent: '#91d5ff',
  },
];

/**
 * Only bare survival essentials are unlocked from the start!
 * Jaws, Spikes, Cilia, Spitter, Proboscis, Poison, Jet, Electric, Ganglion, etc.
 * must be DISCOVERED by defeating carrier species or cracking primordial meteorites!
 */
export const ORGAN_CATALOG: Record<OrganType, OrganDefinition> = {
  filter_mouth: {
    type: 'filter_mouth',
    name: 'Фильтр-рот',
    category: 'mouth',
    dnaCost: 28,
    unlockedByDefault: true,
    minStratum: 1,
    shortRole: 'Поедает растения, волокна и мелкий планктон',
    description: 'Травоядный ротовой аппарат. Втягивает зелёные водоросли, волокна для жилища и микроспоры.',
    stats: {
      canEatPlant: true,
      biteDamage: 5,
      massCost: 0.4,
      metabolismCost: 0.1,
    },
  },
  jaws: {
    type: 'jaws',
    name: 'Жвалы',
    category: 'mouth',
    dnaCost: 55,
    unlockedByDefault: false,
    minStratum: 1,
    shortRole: 'Найдите у хищников · Мясо и откусывание кусков',
    description: 'Хищные челюсти. Вырывают куски плоти и наносят тяжёлый урон, но утяжеляют клетку.',
    stats: {
      canEatMeat: true,
      biteDamage: 18,
      massCost: 1.4,
      metabolismCost: 0.2,
    },
  },
  proboscis: {
    type: 'proboscis',
    name: 'Хоботок',
    category: 'mouth',
    dnaCost: 88,
    unlockedByDefault: false,
    minStratum: 3,
    shortRole: 'Всеядный: растения, мясо и высасывание',
    description: 'Универсальный орган питания. Поглощает любую органику и высасывает энергию врагов.',
    stats: {
      canEatPlant: true,
      canEatMeat: true,
      biteDamage: 14,
      massCost: 1.0,
      metabolismCost: 0.25,
    },
  },
  flagellum: {
    type: 'flagellum',
    name: 'Жгутик',
    category: 'locomotion',
    dnaCost: 32,
    unlockedByDefault: true,
    minStratum: 1,
    shortRole: 'Волновая тяга вперёд (могут откусить)',
    description: 'Многосегментный хвост с синусоидальной физикой волны. Увеличивает скорость плавания.',
    stats: {
      thrust: 145,
      turnTorque: 0.35,
      massCost: 0.25,
      metabolismCost: 0.15,
    },
  },
  cilia: {
    type: 'cilia',
    name: 'Реснички',
    category: 'locomotion',
    dnaCost: 48,
    unlockedByDefault: false,
    minStratum: 1,
    shortRole: 'Найдите у бегунков · Развороты и стрейф',
    description: 'Пучок микро-ресничек для мгновенного разворота и уклонения вбок от линейных атак.',
    stats: {
      thrust: 60,
      turnTorque: 1.65,
      strafe: 140,
      massCost: 0.3,
      metabolismCost: 0.15,
    },
  },
  jet: {
    type: 'jet',
    name: 'Реактивная помпа',
    category: 'locomotion',
    dnaCost: 95,
    unlockedByDefault: false,
    minStratum: 4,
    shortRole: 'Импульсный рывок [Пробел]',
    description: 'Выбрасывает струю воды для взрывного ускорения, спасает от гигантов и таранов.',
    keybind: 'Пробел',
    stats: {
      thrust: 90,
      dashPower: 310,
      massCost: 0.9,
      metabolismCost: 0.3,
    },
  },
  eyespot: {
    type: 'eyespot',
    name: 'Глаз-пятно',
    category: 'control',
    dnaCost: 22,
    unlockedByDefault: true,
    minStratum: 1,
    shortRole: 'Малый чёткий круг обзора (края размыты)',
    description: 'Примитивный светочувствительный глазок: даёт лишь небольшой чёткий круг вокруг клетки, остальной мир в мутной дымке.',
    stats: {
      visionZoomBonus: 0.06,
      visionClarityBonus: 0.11,
      nightVisionBonus: 0.04,
      radarRangeBonus: 150,
      controlDamping: 0.35,
      massCost: 0.15,
      metabolismCost: 0.05,
    },
  },
  stalk_eye: {
    type: 'stalk_eye',
    name: 'Стебельчатый глаз',
    category: 'control',
    dnaCost: 52,
    unlockedByDefault: false,
    minStratum: 2,
    shortRole: 'Средний радиус чёткого зрения и перископ',
    description: 'Глаз на гибком стебельке: заметно расширяет зону резкости вокруг клетки и лучше различает хищников в сумерках.',
    stats: {
      visionZoomBonus: 0.14,
      visionClarityBonus: 0.3,
      nightVisionBonus: 0.18,
      radarRangeBonus: 260,
      controlDamping: 0.45,
      massCost: 0.25,
      metabolismCost: 0.1,
    },
  },
  compound_eye: {
    type: 'compound_eye',
    name: 'Составной глаз',
    category: 'control',
    dnaCost: 86,
    unlockedByDefault: false,
    minStratum: 3,
    shortRole: 'Широкий чёткий обзор, радар и векторы угроз',
    description: 'Фасеточное зрение: убирает большую часть размытия экрана, раскрывает траекторию хищников и предупреждает о выпадах.',
    stats: {
      visionZoomBonus: 0.22,
      visionClarityBonus: 0.5,
      nightVisionBonus: 0.34,
      radarRangeBonus: 390,
      controlDamping: 0.55,
      reflexWarning: true,
      massCost: 0.35,
      metabolismCost: 0.15,
    },
  },
  predator_eye: {
    type: 'predator_eye',
    name: 'Хищный хрусталик',
    category: 'control',
    dnaCost: 134,
    unlockedByDefault: false,
    minStratum: 5,
    shortRole: 'Почти полный чёткий экран + ночное зрение',
    description: 'Хрусталиковый глаз с вертикальным зрачком: раскрывает чёткость почти на весь экран и просвечивает ночную мглу.',
    stats: {
      visionZoomBonus: 0.28,
      visionClarityBonus: 0.68,
      nightVisionBonus: 0.58,
      radarRangeBonus: 520,
      controlDamping: 0.75,
      reflexWarning: true,
      massCost: 0.42,
      metabolismCost: 0.2,
    },
  },
  abyssal_eye: {
    type: 'abyssal_eye',
    name: 'Глубинный глаз',
    category: 'control',
    dnaCost: 175,
    unlockedByDefault: false,
    minStratum: 6,
    shortRole: '100% обзор всего экрана даже глухой ночью',
    description: 'Биолюминесцентный телескопический глаз: полностью снимает размытие и идеально подсвечивает ночных охотников и боссов.',
    stats: {
      visionZoomBonus: 0.34,
      visionClarityBonus: 0.88,
      nightVisionBonus: 0.88,
      radarRangeBonus: 660,
      controlDamping: 0.9,
      reflexWarning: true,
      massCost: 0.5,
      metabolismCost: 0.24,
    },
  },
  chemoreceptor: {
    type: 'chemoreceptor',
    name: 'Хемосенсор',
    category: 'control',
    dnaCost: 58,
    unlockedByDefault: false,
    minStratum: 2,
    shortRole: 'Чует пещеры, питательные потоки и ДНК',
    description: 'Усики улавливают химический след пищи, коралловых пещер и редких осколков.',
    stats: {
      chemoSense: 520,
      radarRangeBonus: 220,
      massCost: 0.2,
      metabolismCost: 0.1,
    },
  },
  ganglion: {
    type: 'ganglion',
    name: 'Нейроузел',
    category: 'control',
    dnaCost: 112,
    unlockedByDefault: false,
    minStratum: 6,
    shortRole: 'Точное управление и рефлекс угрозы',
    description: 'Первичный мозговой узел. Стабилизирует инерцию в воде и ускоряет реакцию.',
    stats: {
      turnTorque: 1.2,
      controlDamping: 1.45,
      reflexWarning: true,
      massCost: 0.45,
      metabolismCost: 0.2,
    },
  },
  spike: {
    type: 'spike',
    name: 'Шип',
    category: 'defense',
    dnaCost: 58,
    unlockedByDefault: false,
    minStratum: 2,
    shortRole: 'Таранный урон · Чем крупнее, тем тяжелее',
    description: 'Твёрдый хитиновый шип. Увеличение размера усиливает пробитие, но снижает скорость плавания.',
    stats: {
      spikeDamage: 22,
      armor: 2,
      massCost: 2.3,
      metabolismCost: 0.12,
    },
  },
  tentacle_whip: {
    type: 'tentacle_whip',
    name: 'Щупальце-хлыст',
    category: 'defense',
    dnaCost: 85,
    unlockedByDefault: false,
    minStratum: 2,
    shortRole: 'Хлещет и замедляет добычу (могут откусить)',
    description: 'Гибкое хватательное щупальце: наносит урон с дистанции и притормаживает убегающих носителей.',
    stats: {
      tentacleDamage: 16,
      turnTorque: 0.45,
      massCost: 1.35,
      metabolismCost: 0.18,
    },
  },
  spitter: {
    type: 'spitter',
    name: 'Плевалка',
    category: 'defense',
    dnaCost: 84,
    unlockedByDefault: false,
    minStratum: 3,
    shortRole: 'Дальняя стрельба био-иглами [R]',
    description: 'Выстреливает едкий шип на дистанцию. Увеличение повышает урон и дальность, но замедляет клетку.',
    keybind: 'R',
    stats: {
      spitDamage: 18,
      spitRange: 380,
      massCost: 1.7,
      metabolismCost: 0.22,
    },
  },
  poison_gland: {
    type: 'poison_gland',
    name: 'Ядовитая железа',
    category: 'defense',
    dnaCost: 78,
    unlockedByDefault: false,
    minStratum: 3,
    shortRole: 'Облако токсина позади [Q]',
    description: 'Выпускает едкое облако, которое замедляет и травит преследователей.',
    keybind: 'Q',
    stats: {
      poisonPower: 18,
      massCost: 1.5,
      metabolismCost: 0.2,
    },
  },
  electric_organ: {
    type: 'electric_organ',
    name: 'Электроорган',
    category: 'defense',
    dnaCost: 118,
    unlockedByDefault: false,
    minStratum: 5,
    shortRole: 'Разряд с отложенным оглушением [F]',
    description: 'Насыщает врагов током: через ~0.8с происходит перегрузка с уроном и параличом.',
    keybind: 'F',
    stats: {
      electricPower: 26,
      massCost: 2.1,
      metabolismCost: 0.3,
    },
  },
  chitin_plate: {
    type: 'chitin_plate',
    name: 'Хитиновый щиток',
    category: 'defense',
    dnaCost: 68,
    unlockedByDefault: false,
    minStratum: 2,
    shortRole: '+28 HP и броня · Снижает шанс потери органа',
    description: 'Тяжёлая защитная пластина. Защищает мембрану от глубоких укусов и потери щупалец.',
    stats: {
      maxHpBonus: 28,
      armor: 6,
      massCost: 2.6,
      metabolismCost: 0.14,
    },
  },
  regen_gland: {
    type: 'regen_gland',
    name: 'Железа регенерации',
    category: 'vital',
    dnaCost: 75,
    unlockedByDefault: false,
    minStratum: 2,
    shortRole: 'Пассивно лечит HP и затягивает укусы',
    description: 'Внутренний био-орган: постоянно восстанавливает здоровье и постепенно заживляет откусанные участки тела.',
    stats: {
      hpRegenPerSec: 1.85,
      maxHpBonus: 12,
      massCost: 0.85,
      metabolismCost: 0.18,
    },
  },
  chloroplast: {
    type: 'chloroplast',
    name: 'Хлоропласт',
    category: 'vital',
    dnaCost: 65,
    unlockedByDefault: false,
    minStratum: 1,
    shortRole: 'Фотосинтез днём: энергия и лёгкое лечение',
    description: 'Поглощает дневной свет: восстанавливает энергию и здоровье в светлое время суток.',
    stats: {
      solarRegen: 1.5,
      massCost: 0.55,
      metabolismCost: -0.1,
    },
  },
  bio_heart: {
    type: 'bio_heart',
    name: 'Био-сердце',
    category: 'vital',
    dnaCost: 105,
    unlockedByDefault: false,
    minStratum: 4,
    shortRole: '+42 HP и −22% скорость усталости',
    description: 'Пульсирующий сосудистый орган: повышает выносливость, позволяет дольше плавать без сна.',
    stats: {
      maxHpBonus: 42,
      hpRegenPerSec: 0.65,
      fatigueResistance: 0.22,
      massCost: 1.25,
      metabolismCost: 0.15,
    },
  },
  air_sac: {
    type: 'air_sac',
    name: 'Воздушный мешок',
    category: 'vital',
    dnaCost: 92,
    unlockedByDefault: false,
    minStratum: 6,
    shortRole: '+45% запаса воздуха для всплытий на слоях 7–8',
    description: 'Прото-лёгкое: накапливает атмосферный кислород при всплытии [X], готовя организм к выходу на сушу.',
    stats: {
      oxygenBonus: 45,
      maxHpBonus: 14,
      massCost: 0.7,
      metabolismCost: 0.1,
    },
  },
  pectoral_fin: {
    type: 'pectoral_fin',
    name: 'Грудной плавник',
    category: 'limbs',
    dnaCost: 96,
    unlockedByDefault: false,
    minStratum: 6,
    shortRole: 'Плавник прото-рыбы: манёвренность и тяга',
    description: 'Широкий рыбий плавник (слой 6+). Увеличение размера усиливает поворотливость и скольжение, но стоит больше ДНК.',
    stats: {
      thrust: 58,
      turnTorque: 1.35,
      strafe: 72,
      massCost: 0.85,
      metabolismCost: 0.15,
    },
  },
  claw_arm: {
    type: 'claw_arm',
    name: 'Когтистая рука',
    category: 'limbs',
    dnaCost: 138,
    unlockedByDefault: false,
    minStratum: 7,
    shortRole: 'Боевая передняя лапа · Урон растёт от размера',
    description: 'Мускулистая рука с когтями (слой 7+): мощные удары в ближнем бою и бонус к Силе при переносе на сушу.',
    stats: {
      limbDamage: 24,
      thrust: 34,
      turnTorque: 0.65,
      maxHpBonus: 16,
      landAgilityBonus: 2,
      massCost: 1.65,
      metabolismCost: 0.22,
    },
  },
  grab_hand: {
    type: 'grab_hand',
    name: 'Хватательная рука',
    category: 'limbs',
    dnaCost: 126,
    unlockedByDefault: false,
    minStratum: 7,
    shortRole: 'Ловкая рука: сбор, захват и ремесло на суше',
    description: 'Пятипалая прото-ладонь (слой 7+): ускоряет захват добычи и даёт бонус к Смекалке и крафту в режиме суши.',
    stats: {
      limbDamage: 14,
      strafe: 64,
      turnTorque: 0.9,
      landAgilityBonus: 3,
      massCost: 1.15,
      metabolismCost: 0.18,
    },
  },
  webbed_leg: {
    type: 'webbed_leg',
    name: 'Перепончатая нога',
    category: 'limbs',
    dnaCost: 132,
    unlockedByDefault: false,
    minStratum: 7,
    shortRole: 'Задняя лапа-ласта: мощный рывок и тяга',
    description: 'Сильная толчковая нога с перепонками (слой 7+): огромный импульс рывка в воде и прыгучесть на суше.',
    stats: {
      thrust: 84,
      dashPower: 145,
      landAgilityBonus: 3,
      massCost: 1.4,
      metabolismCost: 0.22,
    },
  },
  amphib_leg: {
    type: 'amphib_leg',
    name: 'Опорная лапа',
    category: 'limbs',
    dnaCost: 158,
    unlockedByDefault: false,
    minStratum: 8,
    shortRole: 'Мощная земноводная нога для выхода на сушу',
    description: 'Тяжёлая суставчатая лапа амфибии (слой 8): броня, +HP, стабильность при таране и идеальная опора для ходьбы по суше.',
    stats: {
      thrust: 64,
      dashPower: 110,
      limbDamage: 18,
      maxHpBonus: 34,
      armor: 4,
      landAgilityBonus: 4,
      massCost: 2.0,
      metabolismCost: 0.24,
    },
  },
};

export const ORGAN_LIST: OrganDefinition[] = Object.values(ORGAN_CATALOG);

export const DEFAULT_UNLOCKED_ORGANS: OrganType[] = ORGAN_LIST.filter(
  (o) => o.unlockedByDefault
).map((o) => o.type);

export const DISCOVERABLE_ORGANS: OrganType[] = ORGAN_LIST.filter(
  (o) => !o.unlockedByDefault
).map((o) => o.type);

/**
 * Dynamic DNA cost based on organ scale (0.7..1.6).
 * Bigger organs cost progressively more DNA; shrinking refunds the difference.
 */
export function getScaledOrganDnaCost(type: OrganType, scale = 1.0): number {
  const def = ORGAN_CATALOG[type];
  if (!def) return 0;
  const clampedScale = Math.max(0.7, Math.min(1.6, scale));
  const multiplier = 0.68 + 0.32 * Math.pow(clampedScale, 1.55);
  return Math.max(5, Math.round(def.dnaCost * multiplier));
}

/**
 * Fins, arms, and legs strictly require reaching the Proto-Fish / Amphibian evolutionary stages (6+).
 * Cells on Strata 1–5 cannot equip fish fins or animal limbs!
 */
export function isOrganAllowedAtStratum(type: OrganType, sizeTier: number): boolean {
  const def = ORGAN_CATALOG[type];
  if (!def) return false;
  if (def.category === 'limbs') {
    return sizeTier >= Math.max(6, def.minStratum);
  }
  return true;
}

export function createStarterMorphology(): CellMorphology {
  return {
    speciesName: 'Акваспора',
    spineNodes: 4,
    lengthScale: 1.12,
    widthScale: 0.96,
    primaryColor: '#2bb6a8',
    secondaryColor: '#125c63',
    accentColor: '#7bf1d8',
    pattern: 'spots',
    organs: [
      {
        id: 'org_mouth_1',
        type: 'filter_mouth',
        localX: 1.0,
        localY: 0,
        angle: 0,
        scale: 1.0,
      },
      {
        id: 'org_eye_l',
        type: 'eyespot',
        localX: 0.56,
        localY: -0.42,
        angle: -0.35,
        scale: 1.0,
        mirrorId: 'org_eye_r',
      },
      {
        id: 'org_eye_r',
        type: 'eyespot',
        localX: 0.56,
        localY: 0.42,
        angle: 0.35,
        scale: 1.0,
        mirrorId: 'org_eye_l',
      },
      {
        id: 'org_flag_1',
        type: 'flagellum',
        localX: -1.02,
        localY: 0,
        angle: Math.PI,
        scale: 1.05,
      },
    ],
  };
}

export interface ComputeCellStatsOptions {
  sizeTier?: number;
  upgrades?: CellGeneUpgrades;
}

/**
 * Caps total multi-spitter salvo damage at 2× single-spitter damage (reached at 2 pairs / 4 spitters).
 * All mounted spitters still fire their own projectiles, with the capped total salvo damage divided
 * evenly across every shot so stacking 3+ pairs never breaks ranged DPS balance.
 */
export function computeCappedSpitterSalvo(
  spitterScales: number[],
  unitBaseDamage: number
): {
  count: number;
  multiplier: number;
  totalSalvoDamage: number;
  perShotDamage: number;
} {
  const count = spitterScales.length;
  if (count <= 0 || unitBaseDamage <= 0) {
    return { count: 0, multiplier: 0, totalSalvoDamage: 0, perShotDamage: 0 };
  }
  let avgPowerScale = 0;
  for (const rawSc of spitterScales) {
    const sc = Math.max(0.7, Math.min(1.6, rawSc));
    avgPowerScale += Math.pow(sc, 1.32);
  }
  avgPowerScale /= count;

  // 1 spitter = 1.0×, 2 (1 pair) = 1.5×, 3 = 1.75×, 4+ (2 pairs or more) = strictly capped at 2.0×!
  const multiplier =
    count === 1 ? 1.0 : count === 2 ? 1.5 : count === 3 ? 1.75 : 2.0;
  const totalSalvoDamage = unitBaseDamage * avgPowerScale * multiplier;
  const perShotDamage = totalSalvoDamage / count;

  return {
    count,
    multiplier,
    totalSalvoDamage,
    perShotDamage,
  };
}

export function computeCellStats(
  morphology: CellMorphology,
  options?: ComputeCellStatsOptions
): ComputedCellStats {
  const sizeTier = Math.max(1, Math.min(8, Math.round(options?.sizeTier ?? 3)));
  const upgrades: CellGeneUpgrades = options?.upgrades ?? {
    speed: 0,
    attack: 0,
    vitality: 0,
    metabolism: 0,
  };
  const stratum = getStratumSpecByTier(sizeTier);

  const speedGeneMult = 1 + upgrades.speed * 0.055;
  const attackGeneMult = 1 + upgrades.attack * 0.1;
  const vitalityGeneMult = 1 + upgrades.vitality * 0.1;
  const metabGeneMult = 1 + upgrades.metabolism * 0.08;

  let canEatPlant = false;
  let canEatMeat = false;
  let maxHp = 76 + Math.round((morphology.widthScale - 0.85) * 36);
  let armor = upgrades.vitality * 0.75;
  let organThrustRaw = 0;
  let turnRate = 2.4 + (sizeTier - 1) * 0.12 + upgrades.speed * 0.08;
  let strafePower = 32;
  let dashPower = 135;
  let biteDamage = 5;
  let spikeDamage = 0;
  let limbDamage = 0;
  let tentacleDamage = 0;
  const spitterScales: number[] = [];
  let spitRange = 0;
  let poisonPower = 0;
  let electricPower = 0;
  let hpRegenPerSec = 0;
  let solarRegen = 0;
  let oxygenBonus = 0;
  let fatigueResistance = 0;
  let visionZoomBonus = 0;
  // Base primitive vision without good eyes is narrow & blurry (0.24); eyes expand it to 1.0 full-screen!
  let bestEyeClarity = 0;
  let extraEyeClarity = 0;
  let nightVision = 0;
  let radarRange = 390 + (sizeTier - 1) * 45;
  let chemoRange = 0;
  let controlDamping = 1.6;
  let hasReflexWarning = false;
  let metabolismDrain = 0.65;
  let totalDnaValue = 0;
  let totalMass = 1.0 + (morphology.widthScale - 0.85) * 1.4;
  let flagellaCount = 0;
  let ciliaCount = 0;
  let jetCount = 0;
  let finCount = 0;
  let armCount = 0;
  let legCount = 0;
  let landAgilityBonus = 0;
  let controlScore = 0;

  for (const organ of morphology.organs) {
    const def = ORGAN_CATALOG[organ.type];
    if (!def) continue;
    const s = def.stats;
    const sc = Math.max(0.7, Math.min(1.6, organ.scale));
    // Combat, limbs & heavy organs scale power nonlinearly with size, AND scale mass & DNA cost!
    const powerScale = Math.pow(sc, 1.32);
    const massScale = Math.pow(sc, 1.65);

    totalDnaValue += getScaledOrganDnaCost(organ.type, sc);
    if (s.massCost) totalMass += s.massCost * massScale;

    if (s.canEatPlant) canEatPlant = true;
    if (s.canEatMeat) canEatMeat = true;
    if (s.maxHpBonus) maxHp += Math.round(s.maxHpBonus * powerScale);
    if (s.armor) armor += s.armor * powerScale;
    if (s.thrust) organThrustRaw += s.thrust * sc;
    if (s.turnTorque) turnRate += s.turnTorque * sc;
    if (s.strafe) strafePower += s.strafe * sc;
    if (s.dashPower) dashPower += s.dashPower * sc;
    if (s.biteDamage) biteDamage += s.biteDamage * powerScale;
    if (s.spikeDamage) spikeDamage += s.spikeDamage * powerScale;
    if (s.limbDamage) limbDamage += s.limbDamage * powerScale;
    if (s.tentacleDamage) tentacleDamage += s.tentacleDamage * powerScale;
    if (s.spitDamage) spitterScales.push(sc);
    if (s.spitRange) spitRange = Math.max(spitRange, Math.round(s.spitRange * (0.8 + sc * 0.25)));
    if (s.poisonPower) poisonPower += s.poisonPower * powerScale;
    if (s.electricPower) electricPower += s.electricPower * powerScale;
    if (s.hpRegenPerSec) hpRegenPerSec += s.hpRegenPerSec * sc;
    if (s.solarRegen) solarRegen += s.solarRegen * sc;
    if (s.oxygenBonus) oxygenBonus += s.oxygenBonus * sc;
    if (s.fatigueResistance) fatigueResistance += s.fatigueResistance * sc;
    if (s.visionZoomBonus) visionZoomBonus += s.visionZoomBonus * (0.85 + sc * 0.18);
    if (s.visionClarityBonus) {
      const scaledClarity = s.visionClarityBonus * (0.86 + sc * 0.16);
      if (scaledClarity > bestEyeClarity) {
        extraEyeClarity += bestEyeClarity * 0.24;
        bestEyeClarity = scaledClarity;
      } else {
        extraEyeClarity += scaledClarity * 0.24;
      }
    }
    if (s.nightVisionBonus) {
      nightVision = Math.max(nightVision, s.nightVisionBonus * (0.88 + sc * 0.15));
    }
    if (s.radarRangeBonus) radarRange += s.radarRangeBonus * (0.85 + sc * 0.18);
    if (s.chemoSense) chemoRange = Math.max(chemoRange, s.chemoSense);
    if (s.controlDamping) controlDamping += s.controlDamping;
    if (s.reflexWarning) hasReflexWarning = true;
    if (s.landAgilityBonus) landAgilityBonus += Math.round(s.landAgilityBonus * sc);
    if (s.metabolismCost) metabolismDrain += s.metabolismCost * (0.8 + sc * 0.25);

    if (organ.type === 'flagellum') flagellaCount++;
    if (organ.type === 'cilia') ciliaCount++;
    if (organ.type === 'jet') jetCount++;
    if (organ.type === 'pectoral_fin') finCount++;
    if (organ.type === 'claw_arm' || organ.type === 'grab_hand') armCount++;
    if (organ.type === 'webbed_leg' || organ.type === 'amphib_leg') legCount++;
    if (def.category === 'control') controlScore += 1;
    if (
      organ.type === 'ganglion' ||
      organ.type === 'compound_eye' ||
      organ.type === 'predator_eye' ||
      organ.type === 'abyssal_eye'
    ) {
      controlScore += 1;
    }
  }

  if (!canEatPlant && !canEatMeat) {
    canEatPlant = true;
  }

  let diet: DietType = 'herbivore';
  if (canEatPlant && canEatMeat) {
    diet = 'omnivore';
  } else if (canEatMeat) {
    diet = 'carnivore';
  }

  // Vision clarity: 0.14 blind -> ~0.27 starter eyespot pair -> ~0.50 stalk_eye -> ~0.72 compound -> ~0.92 predator -> 1.0 full-screen!
  const visionClarity = Number(
    Math.min(1.0, Math.max(0.14, 0.14 + bestEyeClarity + Math.min(0.16, extraEyeClarity * 0.72))).toFixed(2)
  );
  const clampedNightVision = Number(Math.min(1.0, nightVision).toFixed(2));

  // Heavy oversized spikes/armor/big limbs tangibly slow maxSpeed & turnRate!
  const excessMass = Math.max(0, totalMass - 2.2);
  const massSlowFactor = Math.max(0.54, 1 / (1 + excessMass * 0.052));
  const speedPenaltyPct = Math.round((1 - massSlowFactor) * 100);

  const effectiveOrganThrust =
    organThrustRaw <= 170
      ? organThrustRaw
      : 170 + Math.pow(organThrustRaw - 170, 0.74) * 3.2;
  const hydroFactor =
    (0.88 + morphology.lengthScale * 0.14 - (morphology.widthScale - 1) * 0.1) * massSlowFactor;
  const stratumSpeedCap = Math.round(stratum.speedCap * speedGeneMult);
  const stratumBaseFactor = 0.7 + (sizeTier - 1) * 0.135;
  const uncappedSpeed =
    (88 + effectiveOrganThrust * 0.5) * stratumBaseFactor * speedGeneMult * hydroFactor;
  const maxSpeed = Math.min(
    stratumSpeedCap,
    Math.max(88, Math.round(uncappedSpeed))
  );

  const forwardThrust = Math.round(
    (102 + effectiveOrganThrust * 0.88) * stratumBaseFactor * speedGeneMult * hydroFactor
  );
  const finalTurnRate = Number(
    Math.min(8.8, Math.max(1.4, turnRate * (0.72 + massSlowFactor * 0.28))).toFixed(2)
  );
  const controlTier = Math.min(5, Math.max(1, 1 + Math.floor(controlScore / 1.5)));

  const totalAttackMult = stratum.powerMult * attackGeneMult;
  const totalHpMult = stratum.hpMult * vitalityGeneMult;
  const adjustedMetabDrain = Math.max(0.28, metabolismDrain / metabGeneMult);
  const spitterUnitBase = ORGAN_CATALOG.spitter.stats.spitDamage ?? 16;
  const cappedSpitSalvo = computeCappedSpitterSalvo(spitterScales, spitterUnitBase * totalAttackMult);

  return {
    diet,
    canEatPlant,
    canEatMeat,
    maxHp: Math.max(48, Math.round(maxHp * totalHpMult)),
    armor: Math.round(armor),
    maxSpeed,
    forwardThrust,
    turnRate: finalTurnRate,
    strafePower: Math.round(strafePower * massSlowFactor * (0.75 + (sizeTier - 1) * 0.09)),
    dashPower: Math.round(
      dashPower * (0.68 + (sizeTier - 1) * 0.12) * speedGeneMult * (0.68 + massSlowFactor * 0.32)
    ),
    hasDash: flagellaCount > 0 || jetCount > 0 || ciliaCount > 0 || finCount > 0 || legCount > 0,
    biteDamage: Math.max(4, Math.round(biteDamage * totalAttackMult)),
    spikeDamage: spikeDamage > 0 ? Math.max(5, Math.round(spikeDamage * totalAttackMult)) : 0,
    limbDamage: limbDamage > 0 ? Math.max(6, Math.round(limbDamage * totalAttackMult)) : 0,
    hasSpitter: cappedSpitSalvo.count > 0,
    spitDamage: cappedSpitSalvo.count > 0 ? Math.max(5, Math.round(cappedSpitSalvo.totalSalvoDamage)) : 0,
    spitRange: spitRange > 0 ? Math.round(spitRange * (0.85 + (sizeTier - 1) * 0.08)) : 0,
    hasPoison: poisonPower > 0,
    poisonPower: poisonPower > 0 ? Math.max(4, Math.round(poisonPower * totalAttackMult)) : 0,
    hasElectric: electricPower > 0,
    electricPower: electricPower > 0 ? Math.max(6, Math.round(electricPower * totalAttackMult)) : 0,
    visionZoomBonus: Math.min(0.55, Number(visionZoomBonus.toFixed(2))),
    visionClarity,
    nightVision: clampedNightVision,
    radarRange: Math.min(2000, Math.round(radarRange)),
    chemoRange,
    controlTier,
    controlDamping: Number(Math.min(5.8, controlDamping).toFixed(2)),
    hasReflexWarning,
    totalMass: Number(totalMass.toFixed(2)),
    speedPenaltyPct,
    metabolismDrain: Number(adjustedMetabDrain.toFixed(2)),
    totalDnaValue,
    flagellaCount,
    ciliaCount,
    jetCount,
    finCount,
    armCount,
    legCount,
    landAgilityBonus,
    morphStage: getMorphStageForTier(sizeTier),
    stratumSpeedCap,
    maxEnergy: Math.round(100 * metabGeneMult),
    hpRegenPerSec: Number((hpRegenPerSec * (1 + upgrades.vitality * 0.06)).toFixed(2)),
    solarRegen: Number(solarRegen.toFixed(2)),
    maxOxygen: Math.round(100 + oxygenBonus),
    fatigueResistance: Number(Math.min(0.65, fatigueResistance + upgrades.metabolism * 0.025).toFixed(2)),
    tentacleDamage: tentacleDamage > 0 ? Math.max(5, Math.round(tentacleDamage * totalAttackMult)) : 0,
  };
}

/** Place an organ on the cell membrane with optional mirror symmetry. */
export function addOrganWithSymmetry(
  organs: AttachedOrgan[],
  type: OrganType,
  localX: number,
  localY: number,
  symmetry: boolean,
  availableDna: number,
  idPrefix: string,
  initialScale = 1.0
): { organs: AttachedOrgan[]; dnaSpent: number; error?: string } {
  const def = ORGAN_CATALOG[type];
  if (!def) return { organs, dnaSpent: 0, error: 'Неизвестный орган' };

  const isCenterline = Math.abs(localY) < 0.16;
  const clampedX = Math.max(-1.08, Math.min(1.08, localX));
  const clampedY = isCenterline && symmetry ? 0 : Math.max(-1.02, Math.min(1.02, localY));
  const clampedScale = Math.max(0.7, Math.min(1.6, initialScale));

  const willMirror = symmetry && !isCenterline;
  const unitCost = getScaledOrganDnaCost(type, clampedScale);
  const totalCost = willMirror ? unitCost * 2 : unitCost;

  if (availableDna < totalCost) {
    return {
      organs,
      dnaSpent: 0,
      error: `Недостаточно ДНК (нужно ${totalCost})`,
    };
  }

  const outwardAngle = Math.atan2(clampedY, clampedX);
  const primaryAngle =
    type === 'flagellum' || type === 'jet'
      ? Math.atan2(clampedY * 0.45, Math.min(-0.35, clampedX))
      : type === 'filter_mouth' || type === 'jaws' || type === 'proboscis' || type === 'spitter'
        ? Math.atan2(clampedY * 0.4, Math.max(0.4, clampedX))
        : outwardAngle;

  const primaryId = `${idPrefix}_a`;
  const mirrorId = willMirror ? `${idPrefix}_b` : undefined;

  const primary: AttachedOrgan = {
    id: primaryId,
    type,
    localX: Number(clampedX.toFixed(3)),
    localY: Number(clampedY.toFixed(3)),
    angle: Number(primaryAngle.toFixed(3)),
    scale: clampedScale,
    mirrorId,
  };

  if (!willMirror || !mirrorId) {
    return {
      organs: [...organs, primary],
      dnaSpent: unitCost,
    };
  }

  const mirrored: AttachedOrgan = {
    id: mirrorId,
    type,
    localX: Number(clampedX.toFixed(3)),
    localY: Number((-clampedY).toFixed(3)),
    angle: Number((-primaryAngle).toFixed(3)),
    scale: clampedScale,
    mirrorId: primaryId,
  };

  return {
    organs: [...organs, primary, mirrored],
    dnaSpent: totalCost,
  };
}

/**
 * Resizes an organ (and its mirror pair if symmetry is ON) while charging or refunding the exact DNA difference!
 */
export function resizeOrganWithDnaDelta(
  organs: AttachedOrgan[],
  organId: string,
  newScale: number,
  symmetry: boolean,
  availableDna: number
): { organs: AttachedOrgan[]; dnaDelta: number; error?: string } {
  const target = organs.find((o) => o.id === organId);
  if (!target) return { organs, dnaDelta: 0 };

  const clampedScale = Number(Math.max(0.7, Math.min(1.6, newScale)).toFixed(2));
  const ids = new Set<string>([target.id]);
  if (symmetry && target.mirrorId) {
    ids.add(target.mirrorId);
  }

  let oldTotalCost = 0;
  let newTotalCost = 0;
  for (const o of organs) {
    if (ids.has(o.id)) {
      oldTotalCost += getScaledOrganDnaCost(o.type, o.scale);
      newTotalCost += getScaledOrganDnaCost(o.type, clampedScale);
    }
  }

  const dnaDelta = newTotalCost - oldTotalCost;
  if (dnaDelta > availableDna) {
    return {
      organs,
      dnaDelta: 0,
      error: `Недостаточно ДНК для увеличения (нужно ещё ${dnaDelta})`,
    };
  }

  return {
    organs: organs.map((o) => (ids.has(o.id) ? { ...o, scale: clampedScale } : o)),
    dnaDelta,
  };
}

/** Remove an organ (and its mirror pair if symmetry is enabled) and refund 100% of its scaled DNA cost. */
export function removeOrganWithRefund(
  organs: AttachedOrgan[],
  organId: string,
  removePair: boolean
): { organs: AttachedOrgan[]; dnaRefunded: number } {
  const target = organs.find((o) => o.id === organId);
  if (!target) return { organs, dnaRefunded: 0 };

  const idsToRemove = new Set<string>([target.id]);
  if (removePair && target.mirrorId) {
    idsToRemove.add(target.mirrorId);
  }

  let refund = 0;
  const remaining: AttachedOrgan[] = [];
  for (const organ of organs) {
    if (idsToRemove.has(organ.id)) {
      refund += getScaledOrganDnaCost(organ.type, organ.scale);
    } else if (organ.mirrorId && idsToRemove.has(organ.mirrorId)) {
      remaining.push({ ...organ, mirrorId: undefined });
    } else {
      remaining.push(organ);
    }
  }

  return { organs: remaining, dnaRefunded: refund };
}

/**
 * Swaps an existing organ (and its mirror pair when symmetry is enabled) into another organ type
 * while keeping its exact position, angle, and scale — charging or refunding the exact DNA delta.
 */
export function swapOrganTypeWithDnaDelta(
  organs: AttachedOrgan[],
  organId: string,
  nextType: OrganType,
  symmetry: boolean,
  availableDna: number
): { organs: AttachedOrgan[]; dnaDelta: number; error?: string } {
  const target = organs.find((o) => o.id === organId);
  if (!target) return { organs, dnaDelta: 0 };
  if (target.type === nextType) return { organs, dnaDelta: 0 };
  if (!ORGAN_CATALOG[nextType]) return { organs, dnaDelta: 0, error: 'Неизвестный орган' };

  const ids = new Set<string>([target.id]);
  if (symmetry && target.mirrorId) {
    ids.add(target.mirrorId);
  }

  let oldCost = 0;
  let newCost = 0;
  for (const o of organs) {
    if (ids.has(o.id)) {
      oldCost += getScaledOrganDnaCost(o.type, o.scale);
      newCost += getScaledOrganDnaCost(nextType, o.scale);
    }
  }

  const dnaDelta = newCost - oldCost;
  if (dnaDelta > availableDna) {
    return {
      organs,
      dnaDelta: 0,
      error: `Недостаточно ДНК для замены (нужно ещё ${dnaDelta})`,
    };
  }

  return {
    organs: organs.map((o) => (ids.has(o.id) ? { ...o, type: nextType } : o)),
    dnaDelta,
  };
}

/**
 * Converts implicit Stage 6–8 fish/amphibian limbs into real editable AttachedOrgans on the player's
 * morphology (if not already customized/removed) and sets morphStyle.autoLimbs = false so deleting
 * limbs in the editor removes them permanently instead of falling back to hardcoded ghost limbs.
 */
export function materializeStageEvolutionLimbs(
  morphology: CellMorphology,
  sizeTier: number
): CellMorphology {
  if (sizeTier < 6) return morphology;

  const existingStyle = morphology.morphStyle ?? {};
  const nextStyle = {
    ...existingStyle,
    tailFinStyle: existingStyle.tailFinStyle ?? 'fish',
    snoutStyle: existingStyle.snoutStyle ?? (sizeTier >= 8 ? 'amphibian' : 'none'),
    snoutScale: existingStyle.snoutScale ?? 1.0,
    showScales: existingStyle.showScales ?? true,
    autoLimbs: false,
  };

  // If the player already explicitly customized or disabled auto limbs, preserve their organs as-is
  if (existingStyle.autoLimbs === false) {
    return {
      ...morphology,
      morphStyle: nextStyle,
    };
  }

  const nextOrgans = morphology.organs.map((o) => ({ ...o }));
  const hasFrontLimb = nextOrgans.some(
    (o) => o.type === 'pectoral_fin' || o.type === 'claw_arm' || o.type === 'grab_hand'
  );
  const hasBackLimb = nextOrgans.some(
    (o) => o.type === 'webbed_leg' || o.type === 'amphib_leg'
  );

  if (!hasFrontLimb) {
    const frontType: OrganType = sizeTier >= 7 ? 'claw_arm' : 'pectoral_fin';
    const lx = sizeTier >= 7 ? 0.34 : 0.22;
    const ly = 0.84;
    const ang = sizeTier >= 7 ? 0.85 : 1.05;
    nextOrgans.push(
      {
        id: `evo_front_l_${sizeTier}`,
        type: frontType,
        localX: lx,
        localY: -ly,
        angle: -ang,
        scale: 1.0,
        mirrorId: `evo_front_r_${sizeTier}`,
      },
      {
        id: `evo_front_r_${sizeTier}`,
        type: frontType,
        localX: lx,
        localY: ly,
        angle: ang,
        scale: 1.0,
        mirrorId: `evo_front_l_${sizeTier}`,
      }
    );
  }

  if (sizeTier >= 8 && !hasBackLimb) {
    nextOrgans.push(
      {
        id: `evo_back_l_${sizeTier}`,
        type: 'amphib_leg',
        localX: -0.34,
        localY: -0.82,
        angle: -2.05,
        scale: 1.0,
        mirrorId: `evo_back_r_${sizeTier}`,
      },
      {
        id: `evo_back_r_${sizeTier}`,
        type: 'amphib_leg',
        localX: -0.34,
        localY: 0.82,
        angle: 2.05,
        scale: 1.0,
        mirrorId: `evo_back_l_${sizeTier}`,
      }
    );
  }

  return {
    ...morphology,
    organs: nextOrgans,
    morphStyle: nextStyle,
  };
}

