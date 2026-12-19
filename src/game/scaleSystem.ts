import type { DietType, MorphStage, OrganType } from '../core/types';

export interface SizeTierSpec {
  tier: number;
  label: string;
  stratumName: string;
  micronsLabel: string;
  minBiomass: number;
  maxBiomass: number;
  baseRadius: number;
  cameraZoom: number;
  /** Ambient depth water palette that brightens as you ascend toward the surface like Spore! */
  waterTopHex: string;
  waterMidHex: string;
  waterDeepHex: string;
  difficultyMult: number;
  /** Metabolic swimming speed ceiling for this stratum before gene upgrades */
  speedCap: number;
  /** Biological attack power multiplier for this stratum */
  powerMult: number;
  /** Biological vitality/HP multiplier for this stratum */
  hpMult: number;
}

/**
 * 8 Deep Ecological Strata — Strata 1–6 stay brisk & punchy, while the final 2 strata (7 & 8)
 * require 2× more biomass (MAX_CELL_BIOMASS = 37800) for a meatier late-game fish -> amphibian journey!
 * Visibly morphs the organism from Cell (1–5) -> Proto-Fish (6) -> Fish with Arms (7) -> Proto-Amphibian (8).
 */
export const SIZE_TIERS: SizeTierSpec[] = [
  {
    tier: 1,
    label: 'Протоклетка',
    stratumName: 'Глубинный ил',
    micronsLabel: '4 мкм',
    minBiomass: 0,
    maxBiomass: 675,
    baseRadius: 11,
    cameraZoom: 1.84,
    waterTopHex: '#0b2f42',
    waterMidHex: '#061d2b',
    waterDeepHex: '#030e17',
    difficultyMult: 1.0,
    speedCap: 158,
    powerMult: 0.56,
    hpMult: 0.76,
  },
  {
    tier: 2,
    label: 'Микроспора',
    stratumName: 'Термальный ручей',
    micronsLabel: '10 мкм',
    minBiomass: 675,
    maxBiomass: 1800,
    baseRadius: 18,
    cameraZoom: 1.46,
    waterTopHex: '#0e3c4f',
    waterMidHex: '#082534',
    waterDeepHex: '#04131e',
    difficultyMult: 1.24,
    speedCap: 194,
    powerMult: 0.76,
    hpMult: 0.95,
  },
  {
    tier: 3,
    label: 'Подвижная клетка',
    stratumName: 'Придонный планктон',
    micronsLabel: '26 мкм',
    minBiomass: 1800,
    maxBiomass: 3900,
    baseRadius: 29,
    cameraZoom: 1.14,
    waterTopHex: '#114a5c',
    waterMidHex: '#092e3d',
    waterDeepHex: '#051722',
    difficultyMult: 1.48,
    speedCap: 232,
    powerMult: 1.0,
    hpMult: 1.18,
  },
  {
    tier: 4,
    label: 'Охотник прилива',
    stratumName: 'Течение водорослей',
    micronsLabel: '62 мкм',
    minBiomass: 3900,
    maxBiomass: 7050,
    baseRadius: 46,
    cameraZoom: 0.87,
    waterTopHex: '#135763',
    waterMidHex: '#0b3844',
    waterDeepHex: '#051d26',
    difficultyMult: 1.76,
    speedCap: 272,
    powerMult: 1.28,
    hpMult: 1.48,
  },
  {
    tier: 5,
    label: 'Хищник колонии',
    stratumName: 'Средние воды',
    micronsLabel: '140 мкм',
    minBiomass: 7050,
    maxBiomass: 11250,
    baseRadius: 72,
    cameraZoom: 0.65,
    waterTopHex: '#15646d',
    waterMidHex: '#0d414b',
    waterDeepHex: '#062129',
    difficultyMult: 2.08,
    speedCap: 315,
    powerMult: 1.6,
    hpMult: 1.84,
  },
  {
    tier: 6,
    label: 'Прото-рыба',
    stratumName: 'Солнечная толща',
    micronsLabel: '310 мкм',
    minBiomass: 11250,
    maxBiomass: 16200,
    baseRadius: 108,
    cameraZoom: 0.49,
    waterTopHex: '#1a737a',
    waterMidHex: '#104b53',
    waterDeepHex: '#07272e',
    difficultyMult: 2.42,
    speedCap: 360,
    powerMult: 1.98,
    hpMult: 2.26,
  },
  {
    tier: 7,
    label: 'Рыба с лапами',
    stratumName: 'Поверхностный риф',
    micronsLabel: '680 мкм',
    minBiomass: 16200,
    maxBiomass: 26700,
    baseRadius: 154,
    cameraZoom: 0.39,
    waterTopHex: '#208282',
    waterMidHex: '#13555a',
    waterDeepHex: '#082c32',
    difficultyMult: 2.8,
    speedCap: 406,
    powerMult: 2.38,
    hpMult: 2.76,
  },
  {
    tier: 8,
    label: 'Прото-амфибия',
    stratumName: 'Кромка суши',
    micronsLabel: '1400 мкм',
    minBiomass: 26700,
    maxBiomass: 37800,
    baseRadius: 205,
    cameraZoom: 0.31,
    waterTopHex: '#299188',
    waterMidHex: '#16605f',
    waterDeepHex: '#0a3336',
    difficultyMult: 3.22,
    speedCap: 458,
    powerMult: 2.85,
    hpMult: 3.35,
  },
];

export const MAX_CELL_BIOMASS = 37800;
export const MAX_GENE_UPGRADE_LEVEL = 10;

export const COLOSSAL_TITAN_BASE_RADIUS = 148;
export const MID_GIANT_BASE_RADIUS = 62;
export const SPIKED_HERBIVORE_BASE_RADIUS = 66;

export const ECOSYSTEM_GIANT_QUOTAS = {
  megaTitans: 1,
  midGiants: 3,
  spikedHerbivores: 2,
} as const;

export const GIANT_SPAWN_MIN_DIST = {
  megaTitan: 1280,
  midGiant: 860,
  spikedHerbivore: 820,
} as const;

/** Base Tier-1 speed caps for giants; they scale UP sharply from Tier 2 -> 8 via getStratumGiantSpeedMult! */
export const GIANT_MAX_SPEED = {
  megaTitanPatrol: 36,
  megaTitanChase: 52,
  midGiantPatrol: 48,
  midGiantChase: 68,
  spikedHerbivore: 40,
} as const;

export const ELECTRIC_STUN_DELAY_SEC = 0.85;
export const ELECTRIC_STUN_DURATION_SEC = 1.45;
export const CONTACT_ATTACK_COOLDOWN_SEC = 0.56;

/** Smooth morphological transition across Strata 1–5 (Cell) -> 6 (Proto-Fish) -> 7 (Fish with Arms) -> 8 (Amphibian with Snout & Legs) */
export function getMorphStageForTier(sizeTier: number): MorphStage {
  if (sizeTier >= 8) return 'amphibian_snout';
  if (sizeTier >= 7) return 'fish_arms';
  if (sizeTier >= 6) return 'fish';
  return 'cell';
}

export function getMorphStageLabel(stage: MorphStage): string {
  switch (stage) {
    case 'fish':
      return 'Стадия прото-рыбы (плавники и хвост)';
    case 'fish_arms':
      return 'Рыба с передними лапами';
    case 'amphibian_snout':
      return 'Амфибия с мордочкой, руками и ногами';
    default:
      return 'Клеточный организм';
  }
}

/**
 * Progressive enemy speed & aggressiveness scaling:
 * Tier 1 stays gentle; Tiers 2–8 ramp up steadily without overwhelming the player with hyper-fast swarms.
 */
export function getStratumEnemyProfile(sizeTier: number): {
  targetNpcCount: number;
  predatorSpeedMult: number;
  giantSpeedMult: number;
  predatorChance: number;
  aggressionRangeMult: number;
} {
  const t = Math.max(1, Math.min(8, Math.round(sizeTier)));
  return {
    targetNpcCount: 15 + Math.floor((t - 1) * 1.15), // 15 at Tier 1 -> 23 at Tier 8 (balanced!)
    predatorSpeedMult: Number((0.76 + (t - 1) * 0.075).toFixed(2)), // 0.76x at Tier 1 -> 1.29x at Tier 8
    giantSpeedMult: Number((1.0 + Math.max(0, t - 1) * 0.22).toFixed(2)), // 1.0x at Tier 1 -> 2.54x by Tier 8
    predatorChance: Number(Math.min(0.66, 0.42 + (t - 1) * 0.036).toFixed(2)), // Always keeps ~34%+ herbivores alive!
    aggressionRangeMult: Number((0.9 + (t - 1) * 0.08).toFixed(2)),
  };
}

/**
 * Nocturnal hazard escalation: nights stay tense and dangerous from Stage 4+,
 * but hunter count, speed, and damage are tuned so upper stages remain fair and tactical.
 */
export function getNightThreatProfile(sizeTier: number): {
  stalkerQuota: number;
  stalkerSpeedMult: number;
  stalkerDamageMult: number;
  shelterAggroRadiusMult: number;
} {
  const t = Math.max(1, Math.min(8, Math.round(sizeTier)));
  if (t <= 2) {
    return { stalkerQuota: 1, stalkerSpeedMult: 0.92, stalkerDamageMult: 0.9, shelterAggroRadiusMult: 1.0 };
  }
  if (t === 3) {
    return { stalkerQuota: 2, stalkerSpeedMult: 1.0, stalkerDamageMult: 1.0, shelterAggroRadiusMult: 1.12 };
  }
  // Stage 4+: dangerous diverse hunters (fast, spitter, shocker, venom) without overwhelming hordes
  return {
    stalkerQuota: Math.min(4, 2 + Math.floor((t - 3) * 0.45)), // 2 at T4 -> 3 at T5-T7 -> 4 max at T8
    stalkerSpeedMult: Number((1.06 + (t - 4) * 0.035).toFixed(2)), // 1.06x -> 1.20x max
    stalkerDamageMult: Number((1.06 + (t - 4) * 0.055).toFixed(2)), // 1.06x -> 1.28x max
    shelterAggroRadiusMult: Number((1.22 + (t - 4) * 0.05).toFixed(2)),
  };
}

export const SURFACE_DODGE_DURATION_SEC = 1.15;

/**
 * Escalates hostile predator strength on the final 2 strata (Tiers 7 & 8),
 * with an extra multiplier in co-op so 2–4 players still face intense late-game survival tension.
 */
export function getLateStagePredatorScaling(
  sizeTier: number,
  coopPlayerCount = 1
): { hpMult: number; damageMult: number; speedMult: number } {
  const t = Math.max(1, Math.min(8, Math.round(sizeTier)));
  const players = Math.max(1, Math.min(4, Math.round(coopPlayerCount)));
  const extraPlayers = players - 1;

  if (t <= 6) {
    return {
      hpMult: Number((1 + extraPlayers * 0.22).toFixed(2)),
      damageMult: Number((1 + extraPlayers * 0.1).toFixed(2)),
      speedMult: 1.0,
    };
  }

  if (t === 7) {
    return {
      hpMult: Number((1.32 + extraPlayers * 0.52).toFixed(2)),
      damageMult: Number((1.28 + extraPlayers * 0.26).toFixed(2)),
      speedMult: Number(Math.min(1.22, 1.07 + extraPlayers * 0.04).toFixed(2)),
    };
  }

  // Tier 8 (final stratum): apex predators & bosses hit much harder and tougher, especially in co-op!
  return {
    hpMult: Number((1.52 + extraPlayers * 0.62).toFixed(2)),
    damageMult: Number((1.44 + extraPlayers * 0.32).toFixed(2)),
    speedMult: Number(Math.min(1.25, 1.12 + extraPlayers * 0.05).toFixed(2)),
  };
}

export const BOSS_MAX_CHASE_SEC = 7.2;

export function getBossLeashRadii(bossRadius: number): {
  aggroRadius: number;
  breakOffPlayerDist: number;
  maxHomeDist: number;
} {
  return {
    aggroRadius: Math.max(460, bossRadius * 7.2),
    breakOffPlayerDist: Math.max(600, bossRadius * 9.0),
    maxHomeDist: Math.max(820, bossRadius * 11.2),
  };
}

export const MAX_SHELTER_UPGRADE_LEVEL = 4; // 0..4 => 3, 4, 5, 6, 7 hits per leaf strip!

export function getShelterUpgradeCost(currentLevel: number): number {
  const lvl = Math.max(0, Math.min(MAX_SHELTER_UPGRADE_LEVEL - 1, Math.floor(currentLevel)));
  return [26, 48, 78, 118][lvl] ?? 118;
}

export function getShelterUpgradeRequiredStratum(nextLevel: number): number {
  const n = Math.max(1, Math.min(MAX_SHELTER_UPGRADE_LEVEL, Math.floor(nextLevel)));
  return [1, 2, 4, 6][n - 1] ?? 6;
}

export interface StratumBossSpec {
  tier: number;
  name: string;
  title: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  radiusMult: number;
  hpMult: number;
  speedMult: number;
  specialStyle: 'berserker' | 'electric' | 'toxic' | 'spiked_fish' | 'apex_amphibian';
  guaranteedDrops: OrganType[];
}

const STRATUM_BOSSES: Record<number, StratumBossSpec> = {
  4: {
    tier: 4,
    name: 'Кровавый Жнец',
    title: 'Босс слоя 4 · Бронированный хищник',
    primaryColor: '#c92a3e',
    secondaryColor: '#4d0a17',
    accentColor: '#ff9678',
    radiusMult: 2.35,
    hpMult: 4.2,
    speedMult: 1.0,
    specialStyle: 'berserker',
    guaranteedDrops: ['predator_eye', 'tentacle_whip', 'bio_heart'],
  },
  5: {
    tier: 5,
    name: 'Электро-Кракен',
    title: 'Босс слоя 5 · Грозовой глубинный тиран',
    primaryColor: '#2d68b8',
    secondaryColor: '#0e1f45',
    accentColor: '#7cf2ff',
    radiusMult: 2.45,
    hpMult: 4.8,
    speedMult: 1.04,
    specialStyle: 'electric',
    guaranteedDrops: ['electric_organ', 'predator_eye', 'ganglion'],
  },
  6: {
    tier: 6,
    name: 'Ядовитый Левиафан',
    title: 'Босс слоя 6 · Токсичный прото-рыб',
    primaryColor: '#3a9c4e',
    secondaryColor: '#133b20',
    accentColor: '#c8ff6b',
    radiusMult: 2.5,
    hpMult: 5.2,
    speedMult: 1.08,
    specialStyle: 'toxic',
    guaranteedDrops: ['abyssal_eye', 'pectoral_fin', 'poison_gland'],
  },
  7: {
    tier: 7,
    name: 'Костяной Тиран',
    title: 'Босс слоя 7 · Вооружённый когтистый монстр',
    primaryColor: '#a86b32',
    secondaryColor: '#3b200b',
    accentColor: '#ffe08c',
    radiusMult: 2.55,
    hpMult: 5.8,
    speedMult: 1.1,
    specialStyle: 'spiked_fish',
    guaranteedDrops: ['claw_arm', 'webbed_leg', 'air_sac'],
  },
  8: {
    tier: 8,
    name: 'Владыка Прилива',
    title: 'Финальный босс слоя 8 · Страж выхода на сушу',
    primaryColor: '#7b32a8',
    secondaryColor: '#250b3d',
    accentColor: '#ffbf69',
    radiusMult: 2.65,
    hpMult: 6.4,
    speedMult: 1.12,
    specialStyle: 'apex_amphibian',
    guaranteedDrops: ['amphib_leg', 'grab_hand', 'abyssal_eye'],
  },
};

export function getStratumBossSpec(sizeTier: number): StratumBossSpec | null {
  const t = Math.round(sizeTier);
  return STRATUM_BOSSES[t] ?? null;
}

/**
 * Ranged Spitter pacing per stratum:
 * Slow & gentle at Tier 1, faster & more tactical in upper strata!
 */
export function getSpitterParamsForStratum(sizeTier: number): {
  maxCount: number;
  maxSpeed: number;
  projectileSpeed: number;
  fireCooldown: number;
  maxUnprovokedChaseSec: number;
  leashMultiplier: number;
} {
  const t = Math.max(1, Math.min(8, Math.round(sizeTier)));
  return {
    maxCount: t <= 2 ? 1 : t <= 5 ? 2 : 3,
    maxSpeed: Math.round(56 + (t - 1) * 20),
    projectileSpeed: Math.round(145 + (t - 1) * 22),
    fireCooldown: Number(Math.max(2.05, 3.85 - (t - 1) * 0.25).toFixed(2)),
    maxUnprovokedChaseSec: 4.0 + Math.max(0, t - 2) * 0.45,
    leashMultiplier: 7.2 + Math.max(0, t - 2) * 0.5,
  };
}

/** DNA cost for upgrading a cellular gene trait (level 0 -> 10) */
export function getGeneUpgradeCost(currentLevel: number): number {
  const lvl = Math.max(0, Math.min(MAX_GENE_UPGRADE_LEVEL - 1, Math.floor(currentLevel)));
  return Math.round(18 + lvl * 12 + lvl * lvl * 3.2);
}

/** Minimum stratum tier required to unlock the next gene upgrade level (1..10) */
export function getGeneUpgradeRequiredStratum(nextLevel: number): number {
  const n = Math.max(1, Math.min(MAX_GENE_UPGRADE_LEVEL, Math.floor(nextLevel)));
  if (n <= 2) return 1;
  if (n <= 4) return 2;
  if (n === 5) return 3;
  if (n === 6) return 4;
  if (n === 7) return 5;
  if (n === 8) return 6;
  if (n === 9) return 7;
  return 8;
}

export function getStratumSpecByTier(tier: number): SizeTierSpec {
  const idx = Math.max(0, Math.min(SIZE_TIERS.length - 1, Math.round(tier) - 1));
  return SIZE_TIERS[idx];
}

/**
 * Prevents giants from one-shotting the player on a single accidental graze:
 * you bounce back with a clear warning and only die if you repeatedly swim into danger.
 */
export function capGiantContactDamage(
  rawDamage: number,
  defenderMaxHp: number,
  giantKind: 'mega_titan' | 'mid_giant' | 'spiked_herbivore'
): number {
  const ratioCap =
    giantKind === 'mega_titan'
      ? 0.42
      : giantKind === 'mid_giant'
        ? 0.3
        : 0.22;
  const maxAllowed = Math.max(8, Math.round(defenderMaxHp * ratioCap));
  return Math.max(4, Math.min(Math.round(rawDamage), maxAllowed));
}

export function getSizeTierForBiomass(biomass: number): SizeTierSpec {
  const clamped = Math.max(0, biomass);
  for (let i = SIZE_TIERS.length - 1; i >= 0; i--) {
    if (clamped >= SIZE_TIERS[i].minBiomass) {
      return SIZE_TIERS[i];
    }
  }
  return SIZE_TIERS[0];
}

/** Smooth continuous radius scaling across all 8 ecological strata (11px -> 229px = >20x growth!) */
export function computeRadiusFromBiomass(biomass: number): number {
  const clamped = Math.max(0, Math.min(MAX_CELL_BIOMASS * 1.1, biomass));
  const tier = getSizeTierForBiomass(clamped);
  const nextTier = SIZE_TIERS[Math.min(SIZE_TIERS.length - 1, tier.tier)];
  const span = Math.max(1, tier.maxBiomass - tier.minBiomass);
  const t = Math.max(0, Math.min(1, (clamped - tier.minBiomass) / span));
  const targetNext = nextTier === tier ? tier.baseRadius * 1.12 : nextTier.baseRadius;
  return Number((tier.baseRadius + (targetNext - tier.baseRadius) * t).toFixed(2));
}

/** Smooth dynamic camera zoom-out as the player ascends through 8 strata + vision organ bonus */
export function computeCameraZoom(biomass: number, visionZoomBonus: number): number {
  const clamped = Math.max(0, Math.min(MAX_CELL_BIOMASS, biomass));
  const tier = getSizeTierForBiomass(clamped);
  const nextTier = SIZE_TIERS[Math.min(SIZE_TIERS.length - 1, tier.tier)];
  const span = Math.max(1, tier.maxBiomass - tier.minBiomass);
  const t = Math.max(0, Math.min(1, (clamped - tier.minBiomass) / span));
  const baseZoom =
    nextTier === tier
      ? tier.cameraZoom
      : tier.cameraZoom + (nextTier.cameraZoom - tier.cameraZoom) * t;

  const adjusted = baseZoom * (1 - Math.min(0.26, visionZoomBonus * 0.5));
  return Number(Math.max(0.24, Math.min(1.92, adjusted)).toFixed(3));
}

export function computeEvolutionProgress(biomass: number): number {
  return Math.max(0, Math.min(100, Number(((biomass / MAX_CELL_BIOMASS) * 100).toFixed(1))));
}

/**
 * Evaluates whether a larger cell can swallow a smaller microbe whole.
 */
export function canSwallowMicrobeWhole(
  predatorRadius: number,
  preyRadius: number,
  predatorDiet: DietType
): boolean {
  if (preyRadius <= 0) return false;
  const ratio = predatorRadius / preyRadius;
  if (predatorDiet === 'carnivore' || predatorDiet === 'omnivore') {
    return ratio >= 1.3;
  }
  return ratio >= 1.85;
}

/**
 * Momentum-gated combat damage: ramming / lunging impacts hit noticeably harder
 * than gentle nudges, while armor and size ratios scale damage cleanly.
 */
export function computeCombatDamage(
  baseDamage: number,
  attackerRadius: number,
  defenderRadius: number,
  defenderArmor: number,
  closingSpeed = 140
): number {
  const sizeRatio = Math.max(0.45, Math.min(2.1, attackerRadius / Math.max(10, defenderRadius)));
  const speedFactor = Math.max(0.55, Math.min(1.65, 0.65 + (closingSpeed / 260) * 0.8));
  const scaled = baseDamage * sizeRatio * speedFactor;
  const mitigated = Math.max(3, scaled - defenderArmor * 0.72);
  return Math.round(mitigated);
}

/**
 * Mass-weighted elastic bounce impulse for proper physical collisions so cells never stick
 * and machine-gun each other to death!
 */
export function computeElasticRecoil(params: {
  nx: number;
  ny: number;
  massA: number;
  massB: number;
  vxA: number;
  vyA: number;
  vxB: number;
  vyB: number;
  restitution?: number;
  minBounceSpeed?: number;
}): { dvxA: number; dvyA: number; dvxB: number; dvyB: number; closingSpeed: number } {
  const {
    nx,
    ny,
    massA,
    massB,
    vxA,
    vyA,
    vxB,
    vyB,
    restitution = 0.72,
    minBounceSpeed = 165,
  } = params;

  const invMassA = 1 / Math.max(0.2, massA);
  const invMassB = 1 / Math.max(0.2, massB);
  const relVx = vxB - vxA;
  const relVy = vyB - vyA;
  const velAlongNormal = relVx * nx + relVy * ny;
  const closingSpeed = Math.max(0, -velAlongNormal);

  const effectiveSpeed = Math.max(minBounceSpeed, closingSpeed * (1 + restitution));
  const j = effectiveSpeed / (invMassA + invMassB);

  return {
    dvxA: -nx * j * invMassA,
    dvyA: -ny * j * invMassA,
    dvxB: nx * j * invMassB,
    dvyB: ny * j * invMassB,
    closingSpeed,
  };
}
