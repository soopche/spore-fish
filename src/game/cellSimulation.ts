import type {
  MqttPlayerState,
  MqttWorldFoodItem,
  MqttWorldNpcItem,
  MqttWorldShelterStrip,
  MqttWorldSnapshot,
} from '../net/mqttRoom';
import {
  computeCappedSpitterSalvo,
  computeCellStats,
  DISCOVERABLE_ORGANS,
  isOrganAllowedAtStratum,
  materializeStageEvolutionLimbs,
  ORGAN_CATALOG,
} from '../core/organCatalog';
import type {
  AttachedOrgan,
  CellMorphology,
  CellStageProgress,
  ComputedCellStats,
  MorphStage,
  OrganType,
} from '../core/types';
import { renderOrganicCell } from './cellRenderer';
import { computeFlagellumChain, computeOrganPropulsion } from './flagellaPhysics';
import {
  BOSS_MAX_CHASE_SEC,
  canSwallowMicrobeWhole,
  capGiantContactDamage,
  COLOSSAL_TITAN_BASE_RADIUS,
  computeCameraZoom,
  computeCombatDamage,
  computeElasticRecoil,
  computeEvolutionProgress,
  computeRadiusFromBiomass,
  CONTACT_ATTACK_COOLDOWN_SEC,
  ECOSYSTEM_GIANT_QUOTAS,
  ELECTRIC_STUN_DELAY_SEC,
  ELECTRIC_STUN_DURATION_SEC,
  getBossLeashRadii,
  getMorphStageForTier,
  getMorphStageLabel,
  getNightThreatProfile,
  getSizeTierForBiomass,
  getSpitterParamsForStratum,
  getStratumBossSpec,
  getStratumEnemyProfile,
  GIANT_MAX_SPEED,
  GIANT_SPAWN_MIN_DIST,
  MAX_CELL_BIOMASS,
  MID_GIANT_BASE_RADIUS,
  SPIKED_HERBIVORE_BASE_RADIUS,
  type SizeTierSpec,
  type StratumBossSpec,
} from './scaleSystem';
import { soundEngine } from './soundEngine';
import {
  addBiteWound,
  applyDeathPenalty,
  biteEdiblePlant,
  createShelterStrip,
  evaluateStripShelterStatus,
  FULL_DAY_CYCLE_SEC,
  generateCoralCaves,
  generateEdiblePlants,
  getDayCycleInfo,
  getShelterStripMaxHp,
  healBiteWounds,
  hitShelterStrip,
  intersectCircleWithSegment,
  intersectCircleWithStrip,
  requiresSurfaceBreathing,
  selectSeverableOrgan,
  SHELTER_FIBER_COST,
  SHELTER_MAX_HP,
  SHELTER_STRIP_MAX_HP,
  SLEEP_TIME_ACCELERATION,
  tickEdiblePlant,
  type BiteWound,
  type CoralCave,
  type DayPhase,
  type EdiblePlant,
  type ShelterStrip,
} from './survivalMechanics';

export type NpcArchetype =
  | 'grazer'
  | 'swift_sprinter'
  | 'line_charger'
  | 'ranged_spitter'
  | 'toxic_kiter'
  | 'electric_orbiter'
  | 'armored_rammer'
  | 'abyssal_hunter'
  | 'night_stalker'
  | 'stratum_boss'
  | 'mid_giant'
  | 'spiked_herbivore'
  | 'mega_titan'
  | 'mate_cell';

interface NutrientItem {
  id: number;
  kind: 'plant' | 'meat';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  dnaValue: number;
  biomassValue: number;
  pulsePhase: number;
}

interface OrganDrop {
  id: number;
  organType: OrganType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  pulsePhase: number;
}

interface BioProjectile {
  id: number;
  fromPlayer: boolean;
  fromAlly?: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FossilMeteor {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  rot: number;
  rotSpeed: number;
  unlockOrgan: OrganType;
  hitFlash: number;
}

interface PoisonCloud {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  fromPlayer: boolean;
  damagePerSec: number;
}

interface ShockWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  fromPlayer: boolean;
  color?: string;
}

interface CoopPingMarker {
  fromName: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

interface NpcMicrobe {
  id: number;
  archetype: NpcArchetype;
  morphology: CellMorphology;
  stats: ComputedCellStats;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  radius: number;
  hp: number;
  maxHp: number;
  flagellaPhase: number;
  biteAnim: number;
  hitFlash: number;
  attackCooldown: number;
  hurtCooldown: number;
  shockChargeTimer: number;
  shockChargeMax: number;
  shockChargeDamage: number;
  stunTimer: number;
  koTimer: number;
  aiState: 'wander' | 'seek_food' | 'flee' | 'stalk' | 'windup' | 'line_charge' | 'kite' | 'orbit';
  aiTimer: number;
  telegraphTimer: number;
  telegraphMax: number;
  lungeDirX: number;
  lungeDirY: number;
  abilityCooldown: number;
  orbitDir: number;
  aggroTimer: number;
  provokedTimer: number;
  disengageTimer: number;
  unlockDrop?: OrganType;
  wounds: BiteWound[];
  bossTier?: number;
  bossName?: string;
  bossTitle?: string;
  bossStyle?: StratumBossSpec['specialStyle'];
  morphStage?: MorphStage;
  hunterVariant?: 'fast' | 'spitter' | 'shocker' | 'venom' | 'bruiser';
  homeX?: number;
  homeY?: number;
  bossChaseTimer?: number;
  /** Target interpolation coordinates synced from MQTT Co-op Host on clients */
  netTargetX?: number;
  netTargetY?: number;
  netTargetAngle?: number;
  netUpdatedAt?: number;
}

interface SeverDebris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  organ: AttachedOrgan;
  radius: number;
  color: string;
  accentColor: string;
  life: number;
  maxLife: number;
}

interface DeepLeviathan {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  scale: number;
  phase: number;
  depth: number;
}

interface AmbientAlgae {
  x: number;
  y: number;
  length: number;
  phase: number;
  depth: number;
  hue: string;
}

interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'bubble' | 'spark' | 'glow' | 'ring';
}

export interface HudTelemetrySnapshot {
  hp: number;
  maxHp: number;
  trailingHp: number;
  energy: number;
  maxEnergy: number;
  dna: number;
  biomass: number;
  sizeTier: number;
  tierLabel: string;
  stratumName: string;
  micronsLabel: string;
  evolutionProgress: number;
  readyForLand: boolean;
  diet: ComputedCellStats['diet'];
  controlTier: number;
  speedDisplay: number;
  speedPenaltyPct: number;
  dashCooldownRatio: number;
  dodgeCooldownRatio: number;
  isDodging: boolean;
  spitCooldownRatio: number;
  poisonCooldownRatio: number;
  electricCooldownRatio: number;
  hasSpitter: boolean;
  hasPoison: boolean;
  hasElectric: boolean;
  hasReflexWarning: boolean;
  threatWarning: boolean;
  playerShockCharging: boolean;
  playerStunned: boolean;
  mateNearby: boolean;
  unlockedOrganCount: number;
  totalOrganCount: number;
  plantFibers: number;
  fatigue: number;
  isSleeping: boolean;
  inShelter: boolean;
  buildMode: boolean;
  nearbyStripCount: number;
  shelterHp: number;
  shelterMaxHp: number;
  shelterUnderAttack: boolean;
  dayPhase: DayPhase;
  dayPhaseLabel: string;
  clockText: string;
  needsBreathing: boolean;
  oxygen: number;
  maxOxygen: number;
  isSurfaced: boolean;
  woundCount: number;
  visionClarityPct: number;
  morphStage: MorphStage;
  activeBoss: {
    name: string;
    title: string;
    hp: number;
    maxHp: number;
  } | null;
  nightStalkerCount: number;
  toastText: string | null;
  radarBlips: Array<{
    dx: number;
    dy: number;
    kind:
      | 'predator'
      | 'night_stalker'
      | 'boss'
      | 'mid_giant'
      | 'spiked_herbivore'
      | 'titan'
      | 'prey'
      | 'plant'
      | 'meat'
      | 'mate'
      | 'fossil'
      | 'organ_shard'
      | 'ally'
      | 'cave'
      | 'shelter';
  }>;
  cellsConsumed: number;
  nutrientsConsumed: number;
  predatorsDefeated: number;
}

export interface EventMiniPause {
  kind: 'stratum_cleared' | 'night_warning';
  badge: string;
  title: string;
  subtitle: string;
}

export interface SimulationCallbacks {
  onHudUpdate: (snapshot: HudTelemetrySnapshot) => void;
  onProgressSync: (progress: CellStageProgress) => void;
  onMorphologyMutated?: (morphology: CellMorphology) => void;
  onOrganUnlocked: (organ: OrganType, name: string) => void;
  onMateReached: () => void;
  onEventMiniPause?: (event: EventMiniPause) => void;
  onCoopAbility?: (ability: string, x: number, y: number, angle: number) => void;
  onCoopKillAssist?: (dnaBonus: number) => void;
  onCoopEatFood?: (foodId: number, kind: 'plant' | 'meat', dnaValue: number, biomassValue: number) => void;
  onCoopHitNpc?: (targetId: number, dmg: number) => void;
  onCoopShelterPlace?: (strip: MqttWorldShelterStrip) => void;
  onCoopShelterDamage?: (stripId: string, hp: number, broken: boolean) => void;
  onPlayerDefeated: (summary: {
    dna: number;
    biomass: number;
    sizeTier: number;
    cellsConsumed: number;
    predatorsDefeated: number;
    timeSurvivedSec: number;
    dnaLost: number;
    biomassLost: number;
    evolutionLostPct: number;
  }) => void;
}

const PARTICLE_POOL_SIZE = 440;
const TOTAL_ORGAN_COUNT = Object.keys(ORGAN_CATALOG).length;

function createNpcMorphology(archetype: NpcArchetype): CellMorphology {
  switch (archetype) {
    case 'grazer':
      return {
        speciesName: 'Фитопланкт',
        spineNodes: 3,
        lengthScale: 1.0,
        widthScale: 0.92,
        primaryColor: '#48b878',
        secondaryColor: '#1b573b',
        accentColor: '#b7ffba',
        pattern: 'spots',
        organs: [
          { id: 'n_m', type: 'filter_mouth', localX: 1.0, localY: 0, angle: 0, scale: 0.95 },
          { id: 'n_e1', type: 'eyespot', localX: 0.48, localY: -0.45, angle: -0.3, scale: 0.9 },
          { id: 'n_e2', type: 'eyespot', localX: 0.48, localY: 0.45, angle: 0.3, scale: 0.9 },
          { id: 'n_f1', type: 'flagellum', localX: -1.0, localY: 0, angle: Math.PI, scale: 0.95 },
        ],
      };

    case 'swift_sprinter':
      return {
        speciesName: 'Стриж-жгутик',
        spineNodes: 4,
        lengthScale: 1.44,
        widthScale: 0.78,
        primaryColor: '#2dc7d6',
        secondaryColor: '#0e4c63',
        accentColor: '#a6fcff',
        pattern: 'stripes',
        organs: [
          { id: 'n_m', type: 'jaws', localX: 1.04, localY: 0, angle: 0, scale: 0.85 },
          { id: 'n_c1', type: 'cilia', localX: 0.05, localY: -0.95, angle: -Math.PI / 2, scale: 1.1 },
          { id: 'n_c2', type: 'cilia', localX: 0.05, localY: 0.95, angle: Math.PI / 2, scale: 1.1 },
          { id: 'n_f1', type: 'flagellum', localX: -1.02, localY: -0.18, angle: Math.PI + 0.1, scale: 1.25 },
          { id: 'n_f2', type: 'flagellum', localX: -1.02, localY: 0.18, angle: Math.PI - 0.1, scale: 1.25 },
          { id: 'n_e1', type: 'eyespot', localX: 0.54, localY: -0.38, angle: -0.25, scale: 0.9 },
          { id: 'n_e2', type: 'eyespot', localX: 0.54, localY: 0.38, angle: 0.25, scale: 0.9 },
        ],
      };

    case 'line_charger':
      return {
        speciesName: 'Копьеносец',
        spineNodes: 5,
        lengthScale: 1.26,
        widthScale: 1.05,
        primaryColor: '#d95838',
        secondaryColor: '#691f13',
        accentColor: '#ffcb7d',
        pattern: 'marble',
        organs: [
          { id: 'n_s0', type: 'spike', localX: 1.06, localY: 0, angle: 0, scale: 1.4 },
          { id: 'n_s1', type: 'spike', localX: 0.88, localY: -0.45, angle: -0.25, scale: 1.05 },
          { id: 'n_s2', type: 'spike', localX: 0.88, localY: 0.45, angle: 0.25, scale: 1.05 },
          { id: 'n_p1', type: 'chitin_plate', localX: 0.05, localY: -0.95, angle: -Math.PI / 2, scale: 1.0 },
          { id: 'n_p2', type: 'chitin_plate', localX: 0.05, localY: 0.95, angle: Math.PI / 2, scale: 1.0 },
          { id: 'n_j1', type: 'jet', localX: -1.04, localY: 0, angle: Math.PI, scale: 1.2 },
          { id: 'n_e1', type: 'eyespot', localX: 0.42, localY: -0.34, angle: -0.2, scale: 0.95 },
          { id: 'n_e2', type: 'eyespot', localX: 0.42, localY: 0.34, angle: 0.2, scale: 0.95 },
        ],
      };

    case 'ranged_spitter':
      return {
        speciesName: 'Кислоплюй',
        spineNodes: 4,
        lengthScale: 1.08,
        widthScale: 0.98,
        primaryColor: '#9450cc',
        secondaryColor: '#3f1966',
        accentColor: '#e2ff85',
        pattern: 'biolum',
        organs: [
          { id: 'n_sp', type: 'spitter', localX: 1.04, localY: 0, angle: 0, scale: 1.15 },
          { id: 'n_ch', type: 'chemoreceptor', localX: 0.65, localY: 0, angle: 0, scale: 1.0 },
          { id: 'n_c1', type: 'cilia', localX: -0.1, localY: -0.95, angle: -Math.PI / 2, scale: 1.0 },
          { id: 'n_c2', type: 'cilia', localX: -0.1, localY: 0.95, angle: Math.PI / 2, scale: 1.0 },
          { id: 'n_f1', type: 'flagellum', localX: -1.0, localY: 0, angle: Math.PI, scale: 1.0 },
          { id: 'n_e1', type: 'eyespot', localX: 0.44, localY: -0.45, angle: -0.3, scale: 0.95 },
          { id: 'n_e2', type: 'eyespot', localX: 0.44, localY: 0.45, angle: 0.3, scale: 0.95 },
        ],
      };

    case 'toxic_kiter':
      return {
        speciesName: 'Ядоспор',
        spineNodes: 4,
        lengthScale: 1.08,
        widthScale: 0.95,
        primaryColor: '#69ad42',
        secondaryColor: '#294f1d',
        accentColor: '#d9ff70',
        pattern: 'biolum',
        organs: [
          { id: 'n_m', type: 'proboscis', localX: 1.0, localY: 0, angle: 0, scale: 0.95 },
          { id: 'n_pg', type: 'poison_gland', localX: -0.95, localY: 0, angle: Math.PI, scale: 1.15 },
          { id: 'n_c1', type: 'cilia', localX: 0.0, localY: -0.95, angle: -Math.PI / 2, scale: 1.0 },
          { id: 'n_c2', type: 'cilia', localX: 0.0, localY: 0.95, angle: Math.PI / 2, scale: 1.0 },
          { id: 'n_e1', type: 'eyespot', localX: 0.52, localY: -0.38, angle: -0.3, scale: 0.9 },
          { id: 'n_e2', type: 'eyespot', localX: 0.52, localY: 0.38, angle: 0.3, scale: 0.9 },
        ],
      };

    case 'electric_orbiter':
      return {
        speciesName: 'Вольт-медуза',
        spineNodes: 4,
        lengthScale: 0.96,
        widthScale: 1.08,
        primaryColor: '#3f78e0',
        secondaryColor: '#152e66',
        accentColor: '#99f4ff',
        pattern: 'biolum',
        organs: [
          { id: 'n_el1', type: 'electric_organ', localX: 0.0, localY: -0.95, angle: -Math.PI / 2, scale: 1.1 },
          { id: 'n_el2', type: 'electric_organ', localX: 0.0, localY: 0.95, angle: Math.PI / 2, scale: 1.1 },
          { id: 'n_m', type: 'proboscis', localX: 0.95, localY: 0, angle: 0, scale: 0.9 },
          { id: 'n_f1', type: 'flagellum', localX: -0.95, localY: 0, angle: Math.PI, scale: 1.0 },
          { id: 'n_g', type: 'ganglion', localX: 0.2, localY: 0, angle: 0, scale: 0.95 },
        ],
      };

    case 'armored_rammer':
      return {
        speciesName: 'Панцирный таран',
        spineNodes: 5,
        lengthScale: 1.22,
        widthScale: 1.16,
        primaryColor: '#c9742e',
        secondaryColor: '#59290d',
        accentColor: '#ffe08a',
        pattern: 'marble',
        organs: [
          { id: 'ar_s0', type: 'spike', localX: 1.06, localY: 0, angle: 0, scale: 1.38 },
          { id: 'ar_s1', type: 'spike', localX: 0.78, localY: -0.62, angle: -0.4, scale: 1.15 },
          { id: 'ar_s2', type: 'spike', localX: 0.78, localY: 0.62, angle: 0.4, scale: 1.15 },
          { id: 'ar_p1', type: 'chitin_plate', localX: 0.0, localY: -0.98, angle: -Math.PI / 2, scale: 1.3 },
          { id: 'ar_p2', type: 'chitin_plate', localX: 0.0, localY: 0.98, angle: Math.PI / 2, scale: 1.3 },
          { id: 'ar_j1', type: 'jet', localX: -1.04, localY: 0, angle: Math.PI, scale: 1.2 },
          { id: 'ar_e1', type: 'compound_eye', localX: 0.45, localY: -0.38, angle: -0.25, scale: 1.0 },
          { id: 'ar_e2', type: 'compound_eye', localX: 0.45, localY: 0.38, angle: 0.25, scale: 1.0 },
        ],
      };

    case 'abyssal_hunter':
      return {
        speciesName: 'Глубинный жнец',
        spineNodes: 6,
        lengthScale: 1.3,
        widthScale: 1.06,
        primaryColor: '#7a2eb8',
        secondaryColor: '#270d47',
        accentColor: '#8cf8ff',
        pattern: 'biolum',
        organs: [
          { id: 'ah_j', type: 'jaws', localX: 1.05, localY: 0, angle: 0, scale: 1.32 },
          { id: 'ah_sp', type: 'spitter', localX: 0.85, localY: -0.45, angle: -0.2, scale: 1.1 },
          { id: 'ah_el', type: 'electric_organ', localX: 0.0, localY: 0.96, angle: Math.PI / 2, scale: 1.18 },
          { id: 'ah_p', type: 'chitin_plate', localX: 0.0, localY: -0.96, angle: -Math.PI / 2, scale: 1.15 },
          { id: 'ah_f1', type: 'flagellum', localX: -1.04, localY: -0.22, angle: Math.PI + 0.1, scale: 1.2 },
          { id: 'ah_f2', type: 'flagellum', localX: -1.04, localY: 0.22, angle: Math.PI - 0.1, scale: 1.2 },
          { id: 'ah_e1', type: 'compound_eye', localX: 0.5, localY: -0.4, angle: -0.25, scale: 1.05 },
          { id: 'ah_e2', type: 'compound_eye', localX: 0.5, localY: 0.4, angle: 0.25, scale: 1.05 },
        ],
      };

    case 'mid_giant':
      return {
        speciesName: 'Глубинный хищник',
        spineNodes: 5,
        lengthScale: 1.2,
        widthScale: 1.12,
        primaryColor: '#cf5b38',
        secondaryColor: '#5c1f14',
        accentColor: '#ffcb80',
        pattern: 'stripes',
        organs: [
          { id: 'mg_j1', type: 'jaws', localX: 1.04, localY: 0, angle: 0, scale: 1.28 },
          { id: 'mg_s1', type: 'spike', localX: 0.68, localY: -0.74, angle: -0.45, scale: 1.08 },
          { id: 'mg_s2', type: 'spike', localX: 0.68, localY: 0.74, angle: 0.45, scale: 1.08 },
          { id: 'mg_p1', type: 'chitin_plate', localX: -0.05, localY: -0.95, angle: -Math.PI / 2, scale: 1.15 },
          { id: 'mg_p2', type: 'chitin_plate', localX: -0.05, localY: 0.95, angle: Math.PI / 2, scale: 1.15 },
          { id: 'mg_e1', type: 'compound_eye', localX: 0.48, localY: -0.42, angle: -0.25, scale: 1.0 },
          { id: 'mg_e2', type: 'compound_eye', localX: 0.48, localY: 0.42, angle: 0.25, scale: 1.0 },
          { id: 'mg_f1', type: 'flagellum', localX: -1.02, localY: -0.22, angle: Math.PI + 0.1, scale: 1.1 },
          { id: 'mg_f2', type: 'flagellum', localX: -1.02, localY: 0.22, angle: Math.PI - 0.1, scale: 1.1 },
        ],
      };

    case 'spiked_herbivore':
      return {
        speciesName: 'Шипопанцирник',
        spineNodes: 5,
        lengthScale: 1.08,
        widthScale: 1.18,
        primaryColor: '#3ea875',
        secondaryColor: '#164d3b',
        accentColor: '#d9ff9e',
        pattern: 'spots',
        organs: [
          { id: 'sh_m', type: 'filter_mouth', localX: 1.02, localY: 0, angle: 0, scale: 1.12 },
          { id: 'sh_s1', type: 'spike', localX: 0.58, localY: -0.82, angle: -0.95, scale: 1.24 },
          { id: 'sh_s2', type: 'spike', localX: 0.58, localY: 0.82, angle: 0.95, scale: 1.24 },
          { id: 'sh_s3', type: 'spike', localX: -0.05, localY: -0.98, angle: -Math.PI / 2, scale: 1.32 },
          { id: 'sh_s4', type: 'spike', localX: -0.05, localY: 0.98, angle: Math.PI / 2, scale: 1.32 },
          { id: 'sh_s5', type: 'spike', localX: -0.68, localY: -0.76, angle: -2.25, scale: 1.2 },
          { id: 'sh_s6', type: 'spike', localX: -0.68, localY: 0.76, angle: 2.25, scale: 1.2 },
          { id: 'sh_e1', type: 'eyespot', localX: 0.54, localY: -0.38, angle: -0.22, scale: 1.05 },
          { id: 'sh_e2', type: 'eyespot', localX: 0.54, localY: 0.38, angle: 0.22, scale: 1.05 },
          { id: 'sh_f1', type: 'flagellum', localX: -1.04, localY: 0, angle: Math.PI, scale: 1.05 },
        ],
      };

    case 'mega_titan':
      return {
        speciesName: 'Левиафан глубин',
        spineNodes: 6,
        lengthScale: 1.24,
        widthScale: 1.18,
        primaryColor: '#b52f3c',
        secondaryColor: '#4a0d19',
        accentColor: '#ffaa70',
        pattern: 'marble',
        organs: [
          { id: 't_j1', type: 'jaws', localX: 1.04, localY: 0, angle: 0, scale: 1.42 },
          { id: 't_s1', type: 'spike', localX: 0.65, localY: -0.78, angle: -0.55, scale: 1.25 },
          { id: 't_s2', type: 'spike', localX: 0.65, localY: 0.78, angle: 0.55, scale: 1.25 },
          { id: 't_p1', type: 'chitin_plate', localX: -0.05, localY: -0.96, angle: -Math.PI / 2, scale: 1.3 },
          { id: 't_p2', type: 'chitin_plate', localX: -0.05, localY: 0.96, angle: Math.PI / 2, scale: 1.3 },
          { id: 't_e1', type: 'compound_eye', localX: 0.52, localY: -0.44, angle: -0.25, scale: 1.1 },
          { id: 't_e2', type: 'compound_eye', localX: 0.52, localY: 0.44, angle: 0.25, scale: 1.1 },
          { id: 't_f1', type: 'flagellum', localX: -1.04, localY: -0.28, angle: Math.PI + 0.12, scale: 1.25 },
          { id: 't_f2', type: 'flagellum', localX: -1.04, localY: 0.28, angle: Math.PI - 0.12, scale: 1.25 },
        ],
      };

    case 'night_stalker':
      return {
        speciesName: 'Ночной Охотник',
        spineNodes: 5,
        lengthScale: 1.38,
        widthScale: 0.84,
        primaryColor: '#5c1f99',
        secondaryColor: '#1b0736',
        accentColor: '#e288ff',
        pattern: 'biolum',
        organs: [
          { id: 'ns_j', type: 'jaws', localX: 1.05, localY: 0, angle: 0, scale: 1.24 },
          { id: 'ns_s1', type: 'spike', localX: 0.72, localY: -0.62, angle: -0.35, scale: 1.08 },
          { id: 'ns_s2', type: 'spike', localX: 0.72, localY: 0.62, angle: 0.35, scale: 1.08 },
          { id: 'ns_e1', type: 'predator_eye', localX: 0.5, localY: -0.36, angle: -0.22, scale: 1.05 },
          { id: 'ns_e2', type: 'predator_eye', localX: 0.5, localY: 0.36, angle: 0.22, scale: 1.05 },
          { id: 'ns_f1', type: 'flagellum', localX: -1.04, localY: -0.22, angle: Math.PI + 0.12, scale: 1.3 },
          { id: 'ns_f2', type: 'flagellum', localX: -1.04, localY: 0.22, angle: Math.PI - 0.12, scale: 1.3 },
        ],
      };

    case 'stratum_boss':
      return {
        speciesName: 'Босс слоя',
        spineNodes: 6,
        lengthScale: 1.32,
        widthScale: 1.12,
        primaryColor: '#c92a3e',
        secondaryColor: '#4d0a17',
        accentColor: '#ff9678',
        pattern: 'marble',
        organs: [
          { id: 'sb_j', type: 'jaws', localX: 1.06, localY: 0, angle: 0, scale: 1.4 },
          { id: 'sb_s1', type: 'spike', localX: 0.72, localY: -0.74, angle: -0.45, scale: 1.3 },
          { id: 'sb_s2', type: 'spike', localX: 0.72, localY: 0.74, angle: 0.45, scale: 1.3 },
          { id: 'sb_p1', type: 'chitin_plate', localX: -0.05, localY: -0.96, angle: -Math.PI / 2, scale: 1.3 },
          { id: 'sb_p2', type: 'chitin_plate', localX: -0.05, localY: 0.96, angle: Math.PI / 2, scale: 1.3 },
          { id: 'sb_e1', type: 'predator_eye', localX: 0.5, localY: -0.42, angle: -0.22, scale: 1.15 },
          { id: 'sb_e2', type: 'predator_eye', localX: 0.5, localY: 0.42, angle: 0.22, scale: 1.15 },
          { id: 'sb_f1', type: 'flagellum', localX: -1.04, localY: -0.24, angle: Math.PI + 0.12, scale: 1.3 },
          { id: 'sb_f2', type: 'flagellum', localX: -1.04, localY: 0.24, angle: Math.PI - 0.12, scale: 1.3 },
        ],
      };

    case 'mate_cell':
      return {
        speciesName: 'Партнёр',
        spineNodes: 4,
        lengthScale: 1.1,
        widthScale: 0.95,
        primaryColor: '#e8b948',
        secondaryColor: '#7a5414',
        accentColor: '#fff2b0',
        pattern: 'biolum',
        organs: [
          { id: 'n_e1', type: 'eyespot', localX: 0.5, localY: -0.4, angle: -0.3, scale: 1.0 },
          { id: 'n_e2', type: 'eyespot', localX: 0.5, localY: 0.4, angle: 0.3, scale: 1.0 },
          { id: 'n_f1', type: 'flagellum', localX: -1.0, localY: 0, angle: Math.PI, scale: 1.0 },
        ],
      };
  }
}

export class CellSimulation {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: SimulationCallbacks;

  private mode: 'title' | 'playing' | 'paused' | 'gameover' = 'title';
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private simTime = 0;
  private hitstopTimer = 0;
  private trauma = 0;

  private viewportWidth = 1280;
  private viewportHeight = 720;
  private dpr = 1;
  private currentRenderedStratum = 1;

  // Player state
  private morphology: CellMorphology;
  private stats: ComputedCellStats;
  private progress: CellStageProgress;
  private player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVel: 0,
    radius: 18,
    hp: 85,
    maxHp: 85,
    trailingHp: 85,
    energy: 100,
    maxEnergy: 100,
    flagellaPhase: 0,
    biteAnim: 0,
    hitFlash: 0,
    invulnTimer: 4.0,
    attackCooldown: 0,
    hurtCooldown: 0,
    shockChargeTimer: 0,
    shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
    shockChargeDamage: 0,
    stunTimer: 0,
    scaleX: 1,
    scaleY: 1,
    dashCooldown: 0,
    dashMaxCooldown: 1.35,
    dashActiveTimer: 0,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeMaxCooldown: 4.5,
    spitCooldown: 0,
    spitMaxCooldown: 0.62,
    poisonCooldown: 0,
    poisonMaxCooldown: 4.2,
    electricCooldown: 0,
    electricMaxCooldown: 5.5,
    defeatDelayTimer: -1,
    wounds: [] as BiteWound[],
    severCooldown: 0,
    fatigue: 0,
    oxygen: 100,
    maxOxygen: 100,
    isSleeping: false,
    isSurfaced: false,
    surfaceTransition: 0,
    lastDeathPenalty: { dnaLost: 0, biomassLost: 0, evolutionLostPct: 20 },
  };

  // Camera
  private camera = {
    x: 0,
    y: 0,
    zoom: 1.4,
  };

  // Inputs
  private keys = new Set<string>();
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private mouseActive = false;
  private mouseDown = false;
  private dashBufferTimer = 0;

  // World entities
  private nextId = 1;
  private nutrients: NutrientItem[] = [];
  private organDrops: OrganDrop[] = [];
  private projectiles: BioProjectile[] = [];
  private npcs: NpcMicrobe[] = [];
  private fossils: FossilMeteor[] = [];
  private caves: CoralCave[] = [];
  private ediblePlants: EdiblePlant[] = [];
  private shelterStrips: ShelterStrip[] = [];
  private stripUidPrefix = Math.random().toString(36).slice(2, 6);
  private localPlacedStripAt = new Map<string, number>();
  private buildMode = false;
  private buildStripAngleOffset = 0;
  private defeatedBossTiers = new Set<number>();
  private lastDayPhase: DayPhase = 'day';
  private severDebris: SeverDebris[] = [];
  private poisonClouds: PoisonCloud[] = [];
  private shockWaves: ShockWave[] = [];
  private popups: FloatingPopup[] = [];
  private coopPings: CoopPingMarker[] = [];
  private leviathans: DeepLeviathan[] = [];
  private algae: AmbientAlgae[] = [];
  private particles: PooledParticle[] = [];
  private particleCursor = 0;
  private dayTime = 0.14;
  private breathWarningCooldown = 0;
  private nightWarningShownToday = false;

  // Co-op remote teammates (interpolated smoothly on every frame)
  private coopRole: 'solo' | 'host' | 'client' = 'solo';
  private syncedHostId: string | null = null;
  private coopPeers: MqttPlayerState[] = [];
  private coopPeerRenderMap = new Map<
    string,
    {
      peer: MqttPlayerState;
      renderX: number;
      renderY: number;
      renderAngle: number;
      lastNetAt: number;
      partsSig: string;
      morphology: CellMorphology;
    }
  >();

  private hudSyncAccum = 0;
  private progressSyncAccum = 0;
  private toastText: string | null = null;
  private toastTimer = 0;
  private resizeObserver: ResizeObserver | null = null;
  private bgBitmap: HTMLCanvasElement | null = null;
  private visionBlurCanvas: HTMLCanvasElement | null = null;
  private visionBlurCanvas2: HTMLCanvasElement | null = null;
  private lastRenderPaused = false;

  constructor(
    canvas: HTMLCanvasElement,
    initialMorphology: CellMorphology,
    initialProgress: CellStageProgress,
    callbacks: SimulationCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas2D context unavailable');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    this.morphology = initialMorphology;
    this.progress = {
      ...initialProgress,
      plantFibers: initialProgress.plantFibers ?? 0,
      unlockedOrgans: [...initialProgress.unlockedOrgans],
      upgrades: {
        speed: initialProgress.upgrades?.speed ?? 0,
        attack: initialProgress.upgrades?.attack ?? 0,
        vitality: initialProgress.upgrades?.vitality ?? 0,
        metabolism: initialProgress.upgrades?.metabolism ?? 0,
      },
    };
    this.stats = computeCellStats(initialMorphology, {
      sizeTier: this.progress.sizeTier,
      upgrades: this.progress.upgrades,
    });

    this.initParticlePool();
    this.syncPlayerMetrics(true);
    this.currentRenderedStratum = this.progress.sizeTier;
    this.seedWorldAroundPlayer();
    this.bindEvents();
    this.handleResize();
  }

  private initParticlePool(): void {
    this.particles = [];
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 2,
        life: 0,
        maxLife: 1,
        color: '#88f0e8',
        kind: 'bubble',
      });
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    maxLife: number,
    color: string,
    kind: PooledParticle['kind'] = 'bubble'
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.radius = radius;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.kind = kind;
  }

  private addPopup(x: number, y: number, text: string, color: string): void {
    if (this.popups.length > 28) {
      this.popups.shift();
    }
    this.popups.push({
      x,
      y,
      vy: -40,
      text,
      color,
      life: 1.15,
      maxLife: 1.15,
    });
  }

  public showToast(text: string, duration = 3.4): void {
    this.toastText = text;
    this.toastTimer = duration;
  }

  // ==================== CO-OP PUBLIC HOOKS ====================

  public setCoopRole(role: 'solo' | 'host' | 'client'): void {
    this.coopRole = role;
    if (role !== 'client') {
      this.syncedHostId = null;
    }
    if (role === 'solo') {
      this.coopPeers = [];
      this.coopPeerRenderMap.clear();
      for (const npc of this.npcs) {
        npc.netTargetX = undefined;
        npc.netTargetY = undefined;
        npc.netTargetAngle = undefined;
        npc.netUpdatedAt = undefined;
      }
    }
  }

  public setCoopPeers(peers: MqttPlayerState[]): void {
    this.coopPeers = peers;
    const now = Date.now();
    const activeIds = new Set<string>();
    for (const peer of peers) {
      activeIds.add(peer.playerId);
      const existing = this.coopPeerRenderMap.get(peer.playerId);
      const nextPartsSig =
        peer.parts && peer.parts.length > 0
          ? peer.parts
              .map((pt) => `${pt.type}:${pt.localX}:${pt.localY}:${pt.angle}:${pt.scale}`)
              .join('|')
          : '';

      if (existing) {
        const metaChanged =
          Boolean(peer.morphology) ||
          (nextPartsSig.length > 0 && nextPartsSig !== existing.partsSig) ||
          existing.morphology.speciesName !== (peer.name || existing.morphology.speciesName) ||
          existing.morphology.primaryColor !== (peer.color || existing.morphology.primaryColor);

        if (metaChanged) {
          if (peer.morphology) {
            existing.morphology = {
              ...peer.morphology,
              speciesName: peer.name || peer.morphology.speciesName,
              primaryColor: peer.color || peer.morphology.primaryColor,
            };
          } else if (nextPartsSig.length > 0 && nextPartsSig !== existing.partsSig) {
            existing.morphology = {
              ...existing.morphology,
              speciesName: peer.name || existing.morphology.speciesName,
              primaryColor: peer.color || existing.morphology.primaryColor,
              organs: (peer.parts ?? []).map((pt, idx) => ({
                id: `peer_${peer.playerId}_${idx}`,
                type: pt.type,
                localX: pt.localX,
                localY: pt.localY,
                angle: pt.angle,
                scale: pt.scale,
              })),
            };
          } else {
            existing.morphology = {
              ...existing.morphology,
              speciesName: peer.name || existing.morphology.speciesName,
              primaryColor: peer.color || existing.morphology.primaryColor,
            };
          }
          if (nextPartsSig.length > 0) {
            existing.partsSig = nextPartsSig;
          }
        }

        if (
          existing.peer.updatedAt !== peer.updatedAt ||
          existing.peer.x !== peer.x ||
          existing.peer.y !== peer.y
        ) {
          existing.lastNetAt = now;
        }
        existing.peer = peer;
      } else {
        const initialMorph: CellMorphology = peer.morphology
          ? {
              ...peer.morphology,
              speciesName: peer.name || peer.morphology.speciesName,
              primaryColor: peer.color || peer.morphology.primaryColor,
            }
          : {
              speciesName: peer.name || 'Союзник',
              spineNodes: 4,
              lengthScale: 1.08,
              widthScale: 0.96,
              primaryColor: peer.color || '#38d8c4',
              secondaryColor: '#0e3c4c',
              accentColor: '#ffe38a',
              pattern: 'biolum',
              organs: (peer.parts ?? []).map((pt, idx) => ({
                id: `peer_${peer.playerId}_${idx}`,
                type: pt.type,
                localX: pt.localX,
                localY: pt.localY,
                angle: pt.angle,
                scale: pt.scale,
              })),
            };
        this.coopPeerRenderMap.set(peer.playerId, {
          peer,
          renderX: peer.x,
          renderY: peer.y,
          renderAngle: peer.angle,
          lastNetAt: now,
          partsSig: nextPartsSig,
          morphology: initialMorph,
        });
      }
    }
    for (const id of Array.from(this.coopPeerRenderMap.keys())) {
      if (!activeIds.has(id)) {
        this.coopPeerRenderMap.delete(id);
      }
    }
  }

  public getLocalCoopSnapshot() {
    return {
      speciesName: this.morphology.speciesName,
      x: Number(this.player.x.toFixed(1)),
      y: Number(this.player.y.toFixed(1)),
      vx: Number(this.player.vx.toFixed(1)),
      vy: Number(this.player.vy.toFixed(1)),
      angle: Number(this.player.angle.toFixed(3)),
      radius: Number(this.player.radius.toFixed(1)),
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      sizeTier: this.progress.sizeTier,
      dna: Math.round(this.progress.dna),
      diet: this.stats.diet,
      alive: this.player.hp > 0 && this.player.defeatDelayTimer <= 0,
      biteAnim: Number(this.player.biteAnim.toFixed(2)),
      isDashing: this.player.dashActiveTimer > 0,
      morphology: this.morphology,
    };
  }

  /** Minimum squared distance from a world point to Host or any connected co-op teammate */
  private minSqDistToCoopPlayers(x: number, y: number): number {
    let best = (x - this.player.x) ** 2 + (y - this.player.y) ** 2;
    for (const peer of this.coopPeers) {
      const d = (x - peer.x) ** 2 + (y - peer.y) ** 2;
      if (d < best) best = d;
    }
    return best;
  }

  /** Picks a spawn anchor among Host and alive connected co-op allies so enemies & food populate around everyone */
  private pickCoopSpawnAnchor(): { x: number; y: number } {
    if (this.coopRole !== 'host' || this.coopPeers.length === 0) {
      return { x: this.player.x, y: this.player.y };
    }
    const anchors: Array<{ x: number; y: number }> = [{ x: this.player.x, y: this.player.y }];
    for (const peer of this.coopPeers) {
      if (peer.alive) {
        anchors.push({ x: peer.x, y: peer.y });
      }
    }
    return anchors[Math.floor(Math.random() * anchors.length)];
  }

  private collectSyncedNpcs(): MqttWorldNpcItem[] {
    return this.npcs
      .filter((n) => n.koTimer <= 0 && n.archetype !== 'mate_cell')
      .sort(
        (a, b) =>
          this.minSqDistToCoopPlayers(a.x, a.y) - this.minSqDistToCoopPlayers(b.x, b.y)
      )
      .slice(0, 52)
      .map((n) => {
        const item: MqttWorldNpcItem = {
          id: n.id,
          archetype: n.archetype,
          x: Math.round(n.x),
          y: Math.round(n.y),
          vx: Math.round(n.vx),
          vy: Math.round(n.vy),
          angle: Number(n.angle.toFixed(2)),
          radius: Number(n.radius.toFixed(1)),
          hp: Math.round(n.hp),
          maxHp: Math.round(n.maxHp),
          color: n.morphology.primaryColor,
        };
        if (n.hunterVariant) item.hunterVariant = n.hunterVariant;
        if (n.bossTier !== undefined) item.bossTier = n.bossTier;
        if (n.bossName) item.bossName = n.bossName;
        if (n.bossTitle) item.bossTitle = n.bossTitle;
        return item;
      });
  }

  /** Fast lightweight 5 Hz NPC-only snapshot so co-op clients see smooth enemy motion without lag */
  public exportNpcSyncSnapshot(seq: number): Omit<MqttWorldSnapshot, 'hostId' | 'timestamp'> {
    return {
      seq,
      dayTime: Number(this.dayTime.toFixed(4)),
      npcs: this.collectSyncedNpcs(),
    };
  }

  /** Host exports live authoritative food, enemy & shelter snapshot for MQTT clients (~1.1s interval + on join) */
  public exportWorldSnapshot(seq: number): Omit<MqttWorldSnapshot, 'hostId' | 'timestamp'> {
    const foods: MqttWorldFoodItem[] = this.nutrients
      .slice()
      .sort(
        (a, b) =>
          this.minSqDistToCoopPlayers(a.x, a.y) - this.minSqDistToCoopPlayers(b.x, b.y)
      )
      .slice(0, 54)
      .map((n) => ({
        id: n.id,
        x: Math.round(n.x),
        y: Math.round(n.y),
        kind: n.kind,
        radius: Number(n.radius.toFixed(1)),
        dnaValue: n.dnaValue,
        biomassValue: n.biomassValue,
      }));

    const npcs = this.collectSyncedNpcs();

    const shelters: MqttWorldShelterStrip[] = this.shelterStrips
      .filter((s) => s.hp > 0)
      .slice(-96)
      .map((s) => ({
        id: s.id,
        x: Math.round(s.x),
        y: Math.round(s.y),
        angle: Number(s.angle.toFixed(3)),
        length: Math.round(s.length),
        thickness: Number(s.thickness.toFixed(1)),
        hp: s.hp,
        maxHp: s.maxHp,
      }));

    return {
      seq,
      dayTime: Number(this.dayTime.toFixed(4)),
      foods,
      npcs,
      shelters,
    };
  }

  /** Client reconciles Host's world snapshot (full or fast NPC-only tick) with dead-reckoning targets */
  public applyWorldSnapshot(snapshot: MqttWorldSnapshot): void {
    if (this.coopRole !== 'client') return;
    const nowMs = Date.now();
    const hostChanged = this.syncedHostId !== snapshot.hostId;
    if (hostChanged) {
      this.syncedHostId = snapshot.hostId;
    }
    if (typeof snapshot.dayTime === 'number' && Number.isFinite(snapshot.dayTime)) {
      this.dayTime = snapshot.dayTime;
    }

    // Reconcile nutrients by ID only when full world snapshot includes foods
    if (Array.isArray(snapshot.foods)) {
      const existingFoods = new Map<number, NutrientItem>();
      if (!hostChanged) {
        for (const n of this.nutrients) {
          existingFoods.set(n.id, n);
        }
      }
      const nextFoods: NutrientItem[] = [];
      for (const f of snapshot.foods) {
        const prev = existingFoods.get(f.id);
        if (
          prev &&
          prev.kind === f.kind &&
          prev.dnaValue === f.dnaValue &&
          Math.hypot(f.x - prev.x, f.y - prev.y) < 320
        ) {
          prev.x += (f.x - prev.x) * 0.5;
          prev.y += (f.y - prev.y) * 0.5;
          nextFoods.push(prev);
        } else {
          nextFoods.push({
            id: f.id,
            kind: f.kind,
            x: f.x,
            y: f.y,
            vx: 0,
            vy: 0,
            radius: f.radius,
            dnaValue: f.dnaValue,
            biomassValue: f.biomassValue,
            pulsePhase: (f.id % 17) * 0.4,
          });
        }
      }
      this.nutrients = nextFoods;
    }

    // Reconcile NPCs by ID with smooth dead-reckoning targets (cleanly replacing on Host switch or archetype mismatch)
    const existingNpcs = new Map<number, NpcMicrobe>();
    const mateCells: NpcMicrobe[] = [];
    for (const npc of this.npcs) {
      if (npc.archetype === 'mate_cell') {
        mateCells.push(npc);
      } else if (!hostChanged) {
        existingNpcs.set(npc.id, npc);
      }
    }

    const syncedNpcs: NpcMicrobe[] = [...mateCells];
    for (const item of snapshot.npcs) {
      const prev = existingNpcs.get(item.id);
      const canReuse =
        Boolean(prev) &&
        prev!.archetype === item.archetype &&
        (prev!.hunterVariant ?? undefined) === (item.hunterVariant ?? undefined) &&
        (prev!.bossTier ?? undefined) === (item.bossTier ?? undefined);
      if (canReuse && prev) {
        if (Math.hypot(item.x - prev.x, item.y - prev.y) > 480) {
          prev.x = item.x;
          prev.y = item.y;
          prev.angle = item.angle;
        }
        prev.netTargetX = item.x;
        prev.netTargetY = item.y;
        prev.netTargetAngle = item.angle;
        prev.netUpdatedAt = nowMs;
        prev.vx = item.vx;
        prev.vy = item.vy;
        prev.radius = item.radius;
        prev.hp = item.hp;
        prev.maxHp = item.maxHp;
        syncedNpcs.push(prev);
      } else {
        const archetype = (item.archetype as NpcArchetype) || 'grazer';
        let morph = createNpcMorphology(archetype);
        if (
          item.hunterVariant &&
          (archetype === 'night_stalker' || archetype === 'abyssal_hunter')
        ) {
          const loadout = this.buildHunterVariantLoadout(
            item.hunterVariant as 'fast' | 'spitter' | 'shocker' | 'venom' | 'bruiser',
            archetype === 'night_stalker'
          );
          morph = {
            ...morph,
            speciesName: loadout.speciesName,
            primaryColor: loadout.primaryColor,
            secondaryColor: loadout.secondaryColor,
            accentColor: loadout.accentColor,
            organs: loadout.organs,
          };
        }
        if (item.color) morph.primaryColor = item.color;
        const stats = computeCellStats(morph, { sizeTier: this.progress.sizeTier });
        syncedNpcs.push({
          id: item.id,
          archetype,
          morphology: morph,
          stats,
          x: item.x,
          y: item.y,
          vx: item.vx,
          vy: item.vy,
          angle: item.angle,
          angularVel: 0,
          radius: item.radius,
          hp: item.hp,
          maxHp: item.maxHp,
          flagellaPhase: Math.random() * Math.PI * 2,
          biteAnim: 0,
          hitFlash: 0,
          attackCooldown: 0,
          hurtCooldown: 0,
          shockChargeTimer: 0,
          shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
          shockChargeDamage: 0,
          stunTimer: 0,
          koTimer: 0,
          aiState: 'wander',
          aiTimer: 1.5,
          telegraphTimer: 0,
          telegraphMax: 0.6,
          lungeDirX: Math.cos(item.angle),
          lungeDirY: Math.sin(item.angle),
          abilityCooldown: 2,
          orbitDir: 1,
          aggroTimer: 0,
          provokedTimer: 0,
          disengageTimer: 0,
          wounds: [],
          hunterVariant: item.hunterVariant as NpcMicrobe['hunterVariant'],
          bossTier: item.bossTier,
          bossName: item.bossName,
          bossTitle: item.bossTitle,
          netTargetX: item.x,
          netTargetY: item.y,
          netTargetAngle: item.angle,
          netUpdatedAt: nowMs,
        });
      }
    }
    this.npcs = syncedNpcs;

    // Reconcile shared co-op shelter strips (preserving brand-new strips placed locally within 4.5s)
    if (Array.isArray(snapshot.shelters)) {
      const now = Date.now();
      const localById = new Map<string, ShelterStrip>();
      for (const s of this.shelterStrips) {
        localById.set(s.id, s);
      }
      const hostIds = new Set<string>();
      const mergedShelters: ShelterStrip[] = [];

      for (const remote of snapshot.shelters) {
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
          if (existing.hp > 0) mergedShelters.push(existing);
        } else {
          mergedShelters.push({
            id: remote.id,
            x: remote.x,
            y: remote.y,
            angle: remote.angle,
            length: remote.length,
            thickness: remote.thickness,
            hp: remote.hp,
            maxHp: remote.maxHp,
            hitFlash: 0,
            underAttackTimer: 0,
          });
        }
      }

      for (const local of this.shelterStrips) {
        if (local.hp <= 0 || hostIds.has(local.id)) continue;
        const placedTs = this.localPlacedStripAt.get(local.id);
        if (placedTs !== undefined && now - placedTs <= 4500) {
          mergedShelters.push(local);
        }
      }

      // Prune stale timestamps
      for (const [sid, ts] of this.localPlacedStripAt.entries()) {
        if (now - ts > 10000) this.localPlacedStripAt.delete(sid);
      }

      this.shelterStrips = mergedShelters.slice(-96);
    }
  }

  /** Applies a green plant-leaf shelter strip built by a co-op teammate so all players share the same base */
  public applyRemoteShelterPlace(remote: MqttWorldShelterStrip, fromName?: string): void {
    if (!remote || !remote.id || remote.hp <= 0) return;
    const existing = this.shelterStrips.find((s) => s.id === remote.id);
    if (existing) {
      existing.hp = Math.min(existing.hp, remote.hp);
      return;
    }
    const strip: ShelterStrip = {
      id: remote.id,
      x: remote.x,
      y: remote.y,
      angle: remote.angle,
      length: remote.length,
      thickness: remote.thickness,
      hp: remote.hp,
      maxHp: remote.maxHp,
      hitFlash: 0.35,
      underAttackTimer: 0,
    };
    this.shelterStrips.push(strip);
    if (this.shelterStrips.length > 96) {
      this.shelterStrips.shift();
    }
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnParticle(
        strip.x + Math.cos(strip.angle) * (Math.random() - 0.5) * strip.length * 0.65,
        strip.y + Math.sin(strip.angle) * (Math.random() - 0.5) * strip.length * 0.65,
        Math.cos(a) * 36,
        Math.sin(a) * 36,
        2.8,
        0.4,
        '#7ef5a8',
        'glow'
      );
    }
    if (fromName) {
      this.addPopup(strip.x, strip.y - 16, `+Полоска (${fromName})`, '#9effbe');
    }
    this.emitHudSnapshot();
  }

  /** Silently syncs damage/break state on a shared shelter strip across teammates */
  public applyRemoteShelterDamage(stripId: string, hp: number, broken: boolean): void {
    const idx = this.shelterStrips.findIndex((s) => s.id === stripId);
    if (idx === -1) return;
    const strip = this.shelterStrips[idx];
    const nextHp = broken ? 0 : Math.max(0, Math.min(strip.hp, hp));
    if (nextHp < strip.hp) {
      strip.hp = nextHp;
      strip.hitFlash = 1.0;
      strip.underAttackTimer = 1.4;
      for (let k = 0; k < (nextHp <= 0 ? 7 : 3); k++) {
        const a = Math.random() * Math.PI * 2;
        this.spawnParticle(
          strip.x,
          strip.y,
          Math.cos(a) * (nextHp <= 0 ? 64 : 38),
          Math.sin(a) * (nextHp <= 0 ? 64 : 38),
          2.6,
          0.38,
          '#7ef5a8',
          'glow'
        );
      }
    }
    if (strip.hp <= 0) {
      this.shelterStrips.splice(idx, 1);
    }
  }

  /** Host authoritatively confirms & removes eaten food so two players can never double-eat the same nutrient */
  public confirmHostFoodEat(
    foodId: number
  ): { ok: true; kind: 'plant' | 'meat'; dnaValue: number; biomassValue: number } | null {
    const idx = this.nutrients.findIndex((n) => n.id === foodId);
    if (idx === -1) return null;
    const [removed] = this.nutrients.splice(idx, 1);
    return {
      ok: true,
      kind: removed.kind,
      dnaValue: removed.dnaValue,
      biomassValue: removed.biomassValue,
    };
  }

  /** Idempotently removes a confirmed eaten nutrient on any peer */
  public applyConfirmedFoodRemoval(foodId: number): void {
    const idx = this.nutrients.findIndex((n) => n.id === foodId);
    if (idx !== -1) {
      this.nutrients.splice(idx, 1);
    }
  }

  /** Applies an ally's hit to a synced NPC (authoritative on Host, visual sync on Client) */
  public applyRemoteNpcHit(targetId: number, dmg: number, fromName?: string): { killed: boolean } {
    const npc = this.npcs.find((n) => n.id === targetId && n.koTimer <= 0);
    if (!npc) return { killed: false };
    const safeDmg = Math.max(1, Math.round(dmg));
    npc.hp -= safeDmg;
    npc.hitFlash = 1.0;
    npc.provokedTimer = 10;
    this.addPopup(
      npc.x,
      npc.y - npc.radius - 8,
      fromName ? `-${safeDmg} (${fromName})` : `-${safeDmg}`,
      '#98f5ff'
    );
    if (npc.hp <= 0) {
      if (this.coopRole === 'host') {
        this.killNpc(npc, false);
      } else {
        npc.koTimer = 0.05;
      }
      return { killed: true };
    }
    return { killed: false };
  }

  /** Respawns the fallen player right next to a live co-op ally with brief invulnerability */
  public respawnNearAlly(allyX: number, allyY: number, allyName: string): void {
    const offsetAngle = Math.random() * Math.PI * 2;
    const dist = Math.max(72, this.player.radius * 3.2);
    this.player.x = allyX + Math.cos(offsetAngle) * dist;
    this.player.y = allyY + Math.sin(offsetAngle) * dist;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.hp = this.player.maxHp;
    this.player.trailingHp = this.player.maxHp;
    this.player.energy = this.player.maxEnergy;
    this.player.oxygen = this.player.maxOxygen;
    this.player.wounds = [];
    this.player.fatigue = 0;
    this.player.isSleeping = false;
    this.player.isSurfaced = false;
    this.player.surfaceTransition = 0;
    this.player.dodgeTimer = 0;
    this.player.dodgeCooldown = 0;
    this.player.invulnTimer = 4.5;
    this.player.shockChargeTimer = 0;
    this.player.stunTimer = 0;
    this.player.defeatDelayTimer = -1;
    this.camera.x = this.player.x;
    this.camera.y = this.player.y;
    this.syncPlayerMetrics(true);
    this.showToast(`Возрождение рядом с союзником «${allyName}»!`, 3.2);
    this.callbacks.onProgressSync({ ...this.progress });
    this.emitHudSnapshot();
  }

  /** Deducts DNA when sharing with a co-op teammate */
  public spendDnaForShare(amount: number): boolean {
    const safeAmt = Math.max(1, Math.round(amount));
    if (this.progress.dna < safeAmt) {
      this.showToast(`Недостаточно ДНК для передачи (нужно ${safeAmt}).`, 2.4);
      return false;
    }
    this.progress.dna -= safeAmt;
    this.addPopup(this.player.x, this.player.y - this.player.radius - 14, `-${safeAmt} ДНК союзнику`, '#ffe38a');
    this.callbacks.onProgressSync({ ...this.progress });
    this.emitHudSnapshot();
    return true;
  }

  public handleRemoteAbility(ev: {
    playerId: string;
    ability: string;
    x: number;
    y: number;
    angle: number;
  }): void {
    if (ev.ability === 'electric') {
      this.shockWaves.push({
        x: ev.x,
        y: ev.y,
        radius: 20,
        maxRadius: 150,
        life: 0.42,
        maxLife: 0.42,
        fromPlayer: true,
        color: '#8cf5ff',
      });
    } else if (ev.ability === 'poison') {
      this.poisonClouds.push({
        x: ev.x,
        y: ev.y,
        vx: Math.cos(ev.angle + Math.PI) * 45,
        vy: Math.sin(ev.angle + Math.PI) * 45,
        radius: 22,
        maxRadius: 72,
        life: 4.2,
        maxLife: 4.2,
        fromPlayer: true,
        damagePerSec: 12,
      });
    } else if (ev.ability === 'spit') {
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        fromAlly: true,
        x: ev.x + Math.cos(ev.angle) * 20,
        y: ev.y + Math.sin(ev.angle) * 20,
        vx: Math.cos(ev.angle) * 460,
        vy: Math.sin(ev.angle) * 460,
        radius: 6,
        damage: 14,
        life: 0.9,
        maxLife: 0.9,
        color: '#a8ff8a',
      });
    } else if (ev.ability === 'dash') {
      for (let i = 0; i < 6; i++) {
        const a = ev.angle + Math.PI + (Math.random() - 0.5) * 0.7;
        this.spawnParticle(
          ev.x,
          ev.y,
          Math.cos(a) * 90,
          Math.sin(a) * 90,
          3,
          0.45,
          '#8ef5ff',
          'bubble'
        );
      }
    }
  }

  public handleRemotePing(ev: { fromName: string; x: number; y: number }): void {
    this.coopPings.push({
      fromName: ev.fromName,
      x: ev.x,
      y: ev.y,
      life: 6.0,
      maxLife: 6.0,
    });
    soundEngine.playUnlockChime();
    this.showToast(`Маяк кооператива от «${ev.fromName}»`, 3.0);
  }

  public grantCoopAssistDna(fromName: string, dnaBonus: number, biomassBonus: number): void {
    this.grantBiomassAndDna(
      biomassBonus,
      dnaBonus,
      this.player.x,
      this.player.y - this.player.radius - 16,
      '#84f5ff'
    );
    this.showToast(`Союзник «${fromName}» поделился добычей: +${dnaBonus} ДНК`, 3.0);
  }

  // ==================== METRICS & LIFECYCLE ====================

  private syncPlayerMetrics(resetHp = false): void {
    const tier = getSizeTierForBiomass(this.progress.biomass);
    this.progress.sizeTier = tier.tier;
    this.stats = computeCellStats(this.morphology, {
      sizeTier: this.progress.sizeTier,
      upgrades: this.progress.upgrades,
    });
    this.player.radius = computeRadiusFromBiomass(this.progress.biomass);
    this.player.maxHp = this.stats.maxHp;
    this.player.maxEnergy = this.stats.maxEnergy;
    this.player.maxOxygen = this.stats.maxOxygen;
    if (resetHp) {
      this.player.hp = this.player.maxHp;
      this.player.trailingHp = this.player.maxHp;
      this.player.energy = this.player.maxEnergy;
      this.player.oxygen = this.player.maxOxygen;
    } else {
      this.player.hp = Math.min(this.player.maxHp, Math.max(this.player.hp, this.player.maxHp * 0.65));
      this.player.trailingHp = Math.max(this.player.hp, this.player.trailingHp);
      this.player.energy = Math.min(this.player.maxEnergy, this.player.energy);
      this.player.oxygen = Math.min(this.player.maxOxygen, this.player.oxygen);
    }
    this.progress.evolutionProgress = computeEvolutionProgress(this.progress.biomass);
    if (this.progress.evolutionProgress >= 100) {
      this.progress.readyForLand = true;
    }
    if (tier.tier !== this.currentRenderedStratum) {
      this.currentRenderedStratum = tier.tier;
      this.rebuildWaterBitmapForTier(tier);
    }
  }

  public applyMorphologyAndProgress(morphology: CellMorphology, progress: CellStageProgress): void {
    const prevShelterMax = getShelterStripMaxHp(this.progress.upgrades?.shelterStrength ?? 0);
    const tier = progress.sizeTier ?? this.progress.sizeTier ?? 1;
    // Strictly guard fins/arms/legs so Strata 1–5 cells never carry fish/amphibian limbs!
    const sanitizedOrgans = morphology.organs.filter((o) => isOrganAllowedAtStratum(o.type, tier));
    this.morphology = {
      ...morphology,
      organs: sanitizedOrgans,
    };
    this.progress = {
      ...progress,
      plantFibers: progress.plantFibers ?? this.progress.plantFibers ?? 0,
      unlockedOrgans: [...progress.unlockedOrgans],
      upgrades: {
        speed: progress.upgrades?.speed ?? 0,
        attack: progress.upgrades?.attack ?? 0,
        vitality: progress.upgrades?.vitality ?? 0,
        metabolism: progress.upgrades?.metabolism ?? 0,
        shelterStrength: progress.upgrades?.shelterStrength ?? 0,
      },
    };
    const nextShelterMax = getShelterStripMaxHp(this.progress.upgrades.shelterStrength ?? 0);
    if (nextShelterMax > prevShelterMax) {
      const delta = nextShelterMax - prevShelterMax;
      for (const s of this.shelterStrips) {
        s.maxHp = nextShelterMax;
        s.hp = Math.min(nextShelterMax, s.hp + delta);
      }
    }
    this.syncPlayerMetrics(false);
    this.player.hp = this.player.maxHp;
    this.player.trailingHp = this.player.maxHp;
    this.player.energy = this.player.maxEnergy;
    this.player.oxygen = this.player.maxOxygen;
    this.player.wounds = [];
    this.player.isSleeping = false;
    this.player.dodgeTimer = 0;
    this.player.dodgeCooldown = 0;
    this.player.invulnTimer = 2.8;
    this.player.shockChargeTimer = 0;
    this.player.stunTimer = 0;
    this.npcs = this.npcs.filter((n) => n.archetype !== 'mate_cell');
    this.emitHudSnapshot();
  }

  public setMode(newMode: 'title' | 'playing' | 'paused' | 'gameover'): void {
    const prev = this.mode;
    this.mode = newMode;
    if (newMode === 'playing') {
      this.keys.clear();
      this.mouseDown = false;
      this.player.defeatDelayTimer = -1;
      if (prev === 'title') {
        this.player.invulnTimer = 4.2;
        this.camera.x = this.player.x;
        this.camera.y = this.player.y;
      }
    } else if (newMode === 'paused') {
      this.keys.clear();
      this.mouseDown = false;
    }
  }

  public respawnFromSpore(): void {
    this.player.x = 0;
    this.player.y = 0;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.angle = 0;
    this.player.hp = this.player.maxHp;
    this.player.trailingHp = this.player.maxHp;
    this.player.energy = this.player.maxEnergy;
    this.player.oxygen = this.player.maxOxygen;
    this.player.wounds = [];
    this.player.fatigue = 0;
    this.player.isSleeping = false;
    this.player.isSurfaced = false;
    this.player.surfaceTransition = 0;
    this.player.dodgeTimer = 0;
    this.player.dodgeCooldown = 0;
    this.player.severCooldown = 0;
    this.player.invulnTimer = 4.5;
    this.player.attackCooldown = 0;
    this.player.hurtCooldown = 0;
    this.player.shockChargeTimer = 0;
    this.player.stunTimer = 0;
    this.player.defeatDelayTimer = -1;
    // The 20% DNA + 20% evolution progress penalty was already applied on death!
    this.syncPlayerMetrics(true);
    this.seedWorldAroundPlayer();
    this.callbacks.onProgressSync({ ...this.progress });
    this.emitHudSnapshot();
  }

  private computePreviewStripTransform(): { x: number; y: number; angle: number } {
    const p = this.player;
    const minDist = Math.max(36, p.radius * 1.75);
    const maxDist = Math.max(95, p.radius * 4.5);
    let targetX = p.x + Math.cos(p.angle) * (p.radius * 2.45);
    let targetY = p.y + Math.sin(p.angle) * (p.radius * 2.45);
    if (this.mouseActive) {
      const worldMouse = this.screenToWorld(this.mouseScreenX, this.mouseScreenY);
      const dx = worldMouse.x - p.x;
      const dy = worldMouse.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const clampedDist = Math.max(minDist, Math.min(maxDist, dist));
        targetX = p.x + (dx / dist) * clampedDist;
        targetY = p.y + (dy / dist) * clampedDist;
      }
    }
    const radialAngle = Math.atan2(targetY - p.y, targetX - p.x);
    const tangentAngle = radialAngle + Math.PI * 0.5 + this.buildStripAngleOffset;
    return { x: targetX, y: targetY, angle: tangentAngle };
  }

  public toggleBuildMode(): void {
    if (this.mode !== 'playing') return;
    if (this.player.isSurfaced) {
      this.showToast('Нырните под воду [X], чтобы строить укрытие из зелёных полосок!', 2.6);
      return;
    }
    if (this.player.isSleeping) {
      this.player.isSleeping = false;
    }
    this.buildMode = !this.buildMode;
    if (this.buildMode) {
      this.buildStripAngleOffset = 0;
      if (this.progress.plantFibers < SHELTER_FIBER_COST) {
        this.showToast(
          'Режим стройки ВКЛ! Соберите зелёные водоросли (нужно 1 вол. на полоску). ПКМ / [B] — выход.',
          3.6
        );
      } else {
        this.showToast(
          `Режим стройки ВКЛ! ЛКМ — поставить зелёную полоску (1 вол., есть ${this.progress.plantFibers}). Колёсико — поворот.`,
          3.8
        );
      }
    } else {
      this.showToast('Режим стройки выключен.', 1.8);
    }
    this.emitHudSnapshot();
  }

  public buildOrRepairShelter(): void {
    this.toggleBuildMode();
  }

  private placeShelterStripAtCursor(): void {
    if (this.mode !== 'playing' || !this.buildMode) return;
    if (this.progress.plantFibers < SHELTER_FIBER_COST) {
      this.showToast('Нет волокон! Поешьте зелёные водоросли (1 волокно = 1 зелёная полоска).', 2.8);
      return;
    }
    const { x, y, angle } = this.computePreviewStripTransform();
    const shelterLvl = this.progress.upgrades?.shelterStrength ?? 0;
    const strip = createShelterStrip(
      `strip_${this.stripUidPrefix}_${this.nextId++}`,
      x,
      y,
      angle,
      this.player.radius,
      shelterLvl
    );
    this.progress.plantFibers -= SHELTER_FIBER_COST;
    this.shelterStrips.push(strip);
    this.localPlacedStripAt.set(strip.id, Date.now());
    const maxStrips = this.coopRole === 'solo' ? 48 : 96;
    if (this.shelterStrips.length > maxStrips) {
      this.shelterStrips.shift();
    }
    soundEngine.playUnlockChime();
    this.callbacks.onProgressSync({ ...this.progress });
    this.callbacks.onCoopShelterPlace?.({
      id: strip.id,
      x: Math.round(strip.x),
      y: Math.round(strip.y),
      angle: Number(strip.angle.toFixed(3)),
      length: Math.round(strip.length),
      thickness: Number(strip.thickness.toFixed(1)),
      hp: strip.hp,
      maxHp: strip.maxHp,
    });
    this.addPopup(x, y - 16, `ПОЛОСКА (${strip.maxHp} УД.)`, '#9effbe');

    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnParticle(
        x + Math.cos(angle) * (Math.random() - 0.5) * strip.length * 0.7,
        y + Math.sin(angle) * (Math.random() - 0.5) * strip.length * 0.7,
        Math.cos(a) * 42,
        Math.sin(a) * 42,
        3.0,
        0.45,
        '#7ef5a8',
        'glow'
      );
    }

    const status = evaluateStripShelterStatus(
      this.player.x,
      this.player.y,
      this.player.radius,
      this.shelterStrips
    );
    if (status.inShelter && status.nearbyStripCount === 3) {
      this.showToast(
        `Укрытие собрано! Нажмите [Z] для сна (×6). Полоска держит ${strip.maxHp} уд. (качается в Генах до 7).`,
        3.8
      );
    }
    this.emitHudSnapshot();
  }

  public toggleSleep(): void {
    if (this.mode !== 'playing') return;
    if (this.player.isSurfaced) {
      this.showToast('Нельзя спать на поверхности — нырните [X] в укрытие!', 2.6);
      return;
    }
    if (this.buildMode) {
      this.buildMode = false;
    }
    if (this.player.isSleeping) {
      this.player.isSleeping = false;
      this.showToast('Вы проснулись.', 1.8);
      this.emitHudSnapshot();
      return;
    }
    this.player.isSleeping = true;
    const status = evaluateStripShelterStatus(
      this.player.x,
      this.player.y,
      this.player.radius,
      this.shelterStrips
    );
    if (status.inShelter) {
      this.showToast(
        'Сон в укрытии (×6) — раны заживают. Вы НЕ проснётесь сами при атаке: нажмите [Z] или WASD, чтобы бежать!',
        3.8
      );
    } else {
      this.showToast(
        'Сон на открытой воде (×6) — опасно! При атаке сон не прервётся сам: жмите WASD или [Z]!',
        3.8
      );
    }
    this.emitHudSnapshot();
  }

  public toggleSurfaceDive(): void {
    if (this.mode !== 'playing') return;
    const p = this.player;
    p.isSleeping = false;
    const needsBreath = requiresSurfaceBreathing(this.progress.sizeTier);

    if (!needsBreath) {
      // Stages 1–6: [X] performs a 1.0-second vertical evade / dodge!
      if (p.dodgeCooldown > 0 || p.stunTimer > 0) return;
      if (p.energy < 14) {
        this.showToast('Недостаточно энергии для уворота [X]!', 1.8);
        return;
      }
      p.energy = Math.max(0, p.energy - 14);
      p.dodgeTimer = 1.0;
      p.dodgeCooldown = p.dodgeMaxCooldown;
      p.scaleX = 1.18;
      p.scaleY = 0.86;
      soundEngine.playDash();
      this.shockWaves.push({
        x: p.x,
        y: p.y,
        radius: p.radius * 0.55,
        maxRadius: p.radius * 2.8,
        life: 0.42,
        maxLife: 0.42,
        fromPlayer: true,
        color: '#8cf8ff',
      });
      this.addPopup(p.x, p.y - p.radius - 14, 'УВОРОТ 1с!', '#8cf8ff');
      this.emitHudSnapshot();
      return;
    }

    // Stages 7–8: [X] surfaces for air O₂ OR dives back down; breaching upward grants a 1.0s dodge window (NO permanent invulnerability!)
    p.isSurfaced = !p.isSurfaced;
    soundEngine.playDash();
    this.shockWaves.push({
      x: p.x,
      y: p.y,
      radius: p.radius * 0.6,
      maxRadius: p.radius * 3.1,
      life: 0.45,
      maxLife: 0.45,
      fromPlayer: true,
      color: p.isSurfaced ? '#fff3a8' : '#7ef2ff',
    });
    if (p.isSurfaced) {
      if (p.dodgeCooldown <= 0 && p.stunTimer <= 0) {
        p.dodgeTimer = 1.0;
        p.dodgeCooldown = p.dodgeMaxCooldown;
        this.addPopup(p.x, p.y - p.radius - 14, 'ВСПЛЫТИЕ · УВОРОТ 1с!', '#fff3a8');
      } else {
        this.addPopup(p.x, p.y - p.radius - 14, 'ГЛОТОК ВОЗДУХА!', '#fff3a8');
      }
      this.showToast('Вы на поверхности — набирайте воздух O₂! Враги могут атаковать после 1с уворота.', 3.2);
    } else {
      this.addPopup(p.x, p.y - p.radius - 14, 'ПОГРУЖЕНИЕ', '#84f2ff');
      this.showToast('Погружение в прибрежный водоём.', 2.2);
    }
    this.emitHudSnapshot();
  }

  // ==================== PLAYER ACTIVE ABILITIES ====================

  public triggerDash(): void {
    if (this.mode !== 'playing') return;
    this.player.isSleeping = false;
    this.dashBufferTimer = 0.14;
  }

  public triggerSpit(): void {
    if (this.mode !== 'playing' || !this.stats.hasSpitter) return;
    if (this.player.spitCooldown > 0 || this.player.energy < 8 || this.player.stunTimer > 0) return;

    this.player.spitCooldown = this.player.spitMaxCooldown;
    this.player.energy = Math.max(0, this.player.energy - 8);
    this.player.biteAnim = 0.85;

    const spitters = this.morphology.organs.filter((o) => o.type === 'spitter');
    if (spitters.length === 0) return;
    const cosA = Math.cos(this.player.angle);
    const sinA = Math.sin(this.player.angle);
    const speedScale = 1 + (this.progress.sizeTier - 1) * 0.14;
    const projSpeed = 470 * speedScale;
    const maxLife = Math.max(0.55, Math.min(1.5, this.stats.spitRange / 430));

    // Capped salvo: 2 pairs (4 spitters) = max 2× total damage; 5+ spitters distribute that 2× cap evenly across all shots!
    const tierSpec = getSizeTierForBiomass(this.progress.biomass);
    const attackGeneMult = 1 + (this.progress.upgrades?.attack ?? 0) * 0.1;
    const unitBaseDamage = (ORGAN_CATALOG.spitter.stats.spitDamage ?? 16) * tierSpec.powerMult * attackGeneMult;
    const salvo = computeCappedSpitterSalvo(
      spitters.map((sp) => sp.scale),
      unitBaseDamage
    );
    const perShotDamage = Math.max(2, Number(salvo.perShotDamage.toFixed(2)));

    for (const sp of spitters) {
      const lx = sp.localX * this.player.radius * this.morphology.lengthScale;
      const ly = sp.localY * this.player.radius * this.morphology.widthScale;
      const wx = this.player.x + lx * cosA - ly * sinA;
      const wy = this.player.y + lx * sinA + ly * cosA;
      const shotAngle = this.player.angle + sp.angle * 0.35;

      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        x: wx + Math.cos(shotAngle) * this.player.radius * 0.35,
        y: wy + Math.sin(shotAngle) * this.player.radius * 0.35,
        vx: Math.cos(shotAngle) * projSpeed + this.player.vx * 0.25,
        vy: Math.sin(shotAngle) * projSpeed + this.player.vy * 0.25,
        radius: Math.max(4.5, this.player.radius * 0.2 * sp.scale),
        damage: perShotDamage,
        life: maxLife,
        maxLife,
        color: '#d8ff78',
      });
    }

    // Slight hydrodynamic recoil from firing
    this.player.vx -= cosA * 38;
    this.player.vy -= sinA * 38;
    soundEngine.playSpit();
    this.callbacks.onCoopAbility?.('spit', this.player.x, this.player.y, this.player.angle);
  }

  public triggerPoison(): void {
    if (this.mode !== 'playing' || !this.stats.hasPoison || this.player.stunTimer > 0) return;
    if (this.player.poisonCooldown > 0 || this.player.energy < 14) return;

    this.player.poisonCooldown = this.player.poisonMaxCooldown;
    this.player.energy = Math.max(0, this.player.energy - 14);
    const backX = this.player.x - Math.cos(this.player.angle) * this.player.radius * 1.15;
    const backY = this.player.y - Math.sin(this.player.angle) * this.player.radius * 1.15;

    for (let i = 0; i < 3; i++) {
      const spread = (i - 1) * 0.45;
      const a = this.player.angle + Math.PI + spread;
      this.poisonClouds.push({
        x: backX + Math.cos(a) * 14,
        y: backY + Math.sin(a) * 14,
        vx: Math.cos(a) * (45 + i * 15),
        vy: Math.sin(a) * (45 + i * 15),
        radius: this.player.radius * 0.65,
        maxRadius: this.player.radius * 2.5,
        life: 5.2,
        maxLife: 5.2,
        fromPlayer: true,
        damagePerSec: this.stats.poisonPower,
      });
    }
    soundEngine.playPoison();
    this.callbacks.onCoopAbility?.('poison', backX, backY, this.player.angle);
    for (let i = 0; i < 12; i++) {
      const a = this.player.angle + Math.PI + (Math.random() - 0.5) * 1.2;
      this.spawnParticle(
        backX,
        backY,
        Math.cos(a) * (50 + Math.random() * 80),
        Math.sin(a) * (50 + Math.random() * 80),
        3 + Math.random() * 4,
        0.65,
        '#a8ff6b',
        'glow'
      );
    }
  }

  /**
   * Delayed-stun electric mechanic: tags nearby enemies with an unstable electrical charge
   * that crackles for ~0.85s before overloading for shock damage + 1.45s paralysis stun!
   */
  public triggerElectric(): void {
    if (this.mode !== 'playing' || !this.stats.hasElectric || this.player.stunTimer > 0) return;
    if (this.player.electricCooldown > 0 || this.player.energy < 22) return;

    this.player.electricCooldown = this.player.electricMaxCooldown;
    this.player.energy = Math.max(0, this.player.energy - 22);

    const shockRange = this.player.radius * 4.8;
    this.shockWaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: this.player.radius * 0.8,
      maxRadius: shockRange,
      life: 0.45,
      maxLife: 0.45,
      fromPlayer: true,
      color: '#7ef0ff',
    });
    soundEngine.playShockCharge();
    this.trauma = Math.min(1, this.trauma + 0.24);
    this.callbacks.onCoopAbility?.('electric', this.player.x, this.player.y, this.player.angle);

    let taggedCount = 0;
    for (const npc of this.npcs) {
      if (npc.koTimer > 0 || npc.archetype === 'mate_cell') continue;
      const d = Math.hypot(npc.x - this.player.x, npc.y - this.player.y);
      if (d <= shockRange + npc.radius) {
        npc.shockChargeTimer = ELECTRIC_STUN_DELAY_SEC;
        npc.shockChargeMax = ELECTRIC_STUN_DELAY_SEC;
        npc.shockChargeDamage = computeCombatDamage(
          this.stats.electricPower,
          this.player.radius,
          npc.radius,
          npc.stats.armor,
          170
        );
        taggedCount++;
        this.addPopup(npc.x, npc.y - npc.radius - 6, 'ЗАРЯД...', '#8ef6ff');
      }
    }

    if (taggedCount > 0) {
      this.showToast(`Электрический заряд наложен (${taggedCount}) — перегрузка через 0.8с!`, 2.0);
    }

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      this.spawnParticle(
        this.player.x + Math.cos(a) * this.player.radius,
        this.player.y + Math.sin(a) * this.player.radius,
        Math.cos(a) * 165,
        Math.sin(a) * 165,
        3,
        0.4,
        '#9cf2ff',
        'spark'
      );
    }
  }

  public summonMate(): void {
    if (this.mode !== 'playing') return;
    const existing = this.npcs.find((n) => n.archetype === 'mate_cell');
    if (existing) {
      this.showToast('Партнёр уже рядом — плывите к золотому маяку!', 2.6);
      return;
    }

    const dist = this.player.radius * 7.5;
    const angle = this.player.angle + (Math.random() - 0.5) * 1.1;
    const mateMorph: CellMorphology = {
      ...this.morphology,
      primaryColor: '#e6b84c',
      accentColor: '#fff2b0',
    };
    this.npcs.push({
      id: this.nextId++,
      archetype: 'mate_cell',
      morphology: mateMorph,
      stats: computeCellStats(mateMorph),
      x: this.player.x + Math.cos(angle) * dist,
      y: this.player.y + Math.sin(angle) * dist,
      vx: 0,
      vy: 0,
      angle: angle + Math.PI,
      angularVel: 0,
      radius: this.player.radius * 0.96,
      hp: 260,
      maxHp: 260,
      flagellaPhase: 0,
      biteAnim: 0,
      hitFlash: 0,
      attackCooldown: 0,
      hurtCooldown: 0,
      shockChargeTimer: 0,
      shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
      shockChargeDamage: 0,
      stunTimer: 0,
      koTimer: 0,
      aiState: 'wander',
      aiTimer: 2,
      telegraphTimer: 0,
      telegraphMax: 0.4,
      lungeDirX: 0,
      lungeDirY: 0,
      abilityCooldown: 0,
      orbitDir: 1,
      aggroTimer: 0,
      provokedTimer: 0,
      disengageTimer: 0,
      wounds: [],
    });
    soundEngine.playUnlockChime();
    this.showToast('Зов услышан! Подплывите к золотому партнёру для эволюции.', 3.4);
  }

  // ==================== WORLD GENERATION & DISCOVERY ====================

  private seedWorldAroundPlayer(): void {
    this.nutrients = [];
    this.organDrops = [];
    this.projectiles = [];
    this.npcs = [];
    this.fossils = [];
    this.caves = [];
    if (this.coopRole === 'solo') {
      this.shelterStrips = [];
    }
    this.buildMode = false;
    this.defeatedBossTiers.clear();
    this.severDebris = [];
    this.poisonClouds = [];
    this.shockWaves = [];
    this.leviathans = [];
    this.algae = [];

    const scaleSpan = Math.max(900, this.player.radius * 34);

    // Deep abyssal background leviathans
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random();
      this.leviathans.push({
        x: (Math.random() - 0.5) * 2600,
        y: (Math.random() - 0.5) * 1800,
        vx: Math.cos(a) * (12 + Math.random() * 14),
        vy: Math.sin(a) * (12 + Math.random() * 14),
        angle: a,
        scale: 130 + Math.random() * 160,
        phase: Math.random() * Math.PI * 2,
        depth: 0.25 + Math.random() * 0.25,
      });
    }

    // Mid-depth drifting algae strands
    for (let i = 0; i < 24; i++) {
      this.algae.push({
        x: (Math.random() - 0.5) * 2400,
        y: (Math.random() - 0.5) * 1800,
        length: 65 + Math.random() * 90,
        phase: Math.random() * Math.PI * 2,
        depth: 0.52 + Math.random() * 0.24,
        hue: i % 2 === 0 ? 'rgba(42, 138, 128, 0.24)' : 'rgba(62, 158, 118, 0.2)',
      });
    }

    // Rich starting nutrients right within sight
    for (let i = 0; i < 64; i++) {
      const dist = i < 12 ? 95 + Math.random() * 210 : 170 + Math.random() * scaleSpan;
      const angle = Math.random() * Math.PI * 2;
      this.spawnNutrient(
        this.player.x + Math.cos(angle) * dist,
        this.player.y + Math.sin(angle) * dist,
        i % 4 === 0 ? 'meat' : 'plant'
      );
    }

    // Seed diverse regular microbes safely outside immediate spawn radius
    for (let i = 0; i < 15; i++) {
      const minDist = Math.max(240, this.player.radius * 10);
      const dist = minDist + Math.random() * scaleSpan * 0.85;
      const angle = (i / 15) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      this.spawnScaledNpc(
        this.player.x + Math.cos(angle) * dist,
        this.player.y + Math.sin(angle) * dist,
        i
      );
    }

    // Exact giant gradation spawned FAR AWAY from the player:
    // 1 super-large Colossal Mega-Titan (~9-10x starter, super slow!)
    for (let t = 0; t < ECOSYSTEM_GIANT_QUOTAS.megaTitans; t++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.max(GIANT_SPAWN_MIN_DIST.megaTitan, this.player.radius * 34) + Math.random() * 420;
      this.spawnMegaTitan(
        this.player.x + Math.cos(angle) * dist,
        this.player.y + Math.sin(angle) * dist
      );
    }

    // 3 medium-giant x5 predators (~5x starter, slow & readable, spawned far out)
    for (let m = 0; m < ECOSYSTEM_GIANT_QUOTAS.midGiants; m++) {
      const angle = (m / ECOSYSTEM_GIANT_QUOTAS.midGiants) * Math.PI * 2 + 0.4 + Math.random() * 0.4;
      const dist = Math.max(GIANT_SPAWN_MIN_DIST.midGiant, this.player.radius * 24) + Math.random() * 440;
      this.spawnMidGiant(
        this.player.x + Math.cos(angle) * dist,
        this.player.y + Math.sin(angle) * dist
      );
    }

    // 2 large peaceful spiked herbivores (don't eat you; defensive spikes prick on careless bumps)
    for (let h = 0; h < ECOSYSTEM_GIANT_QUOTAS.spikedHerbivores; h++) {
      const angle = (h / ECOSYSTEM_GIANT_QUOTAS.spikedHerbivores) * Math.PI * 2 + 1.2 + Math.random() * 0.5;
      const dist = Math.max(GIANT_SPAWN_MIN_DIST.spikedHerbivore, this.player.radius * 22) + Math.random() * 380;
      this.spawnSpikedHerbivore(
        this.player.x + Math.cos(angle) * dist,
        this.player.y + Math.sin(angle) * dist
      );
    }

    // Seed 3 fossil meteorites containing locked organs appropriate to current stratum
    for (let i = 0; i < 3; i++) {
      const dist = Math.max(240, this.player.radius * (11 + i * 7));
      const angle = i * 2.1 + 0.5;
      this.spawnFossil(
        this.player.x + Math.cos(angle) * dist,
        this.player.y + Math.sin(angle) * dist
      );
    }

    // Seed Organic Branching Coral Reef Caves (NOT boring circles!) with hidden DNA chambers!
    const rawCaves = generateCoralCaves(
      5,
      Math.max(1500, this.player.radius * 42),
      42071 + this.progress.sizeTier * 97
    );
    this.caves = rawCaves.map((c) => ({
      ...c,
      centerX: c.centerX + this.player.x,
      centerY: c.centerY + this.player.y,
      chamberX: c.chamberX + this.player.x,
      chamberY: c.chamberY + this.player.y,
      branches: c.branches.map((b) => ({
        ...b,
        x1: b.x1 + this.player.x,
        y1: b.y1 + this.player.y,
        cx: b.cx + this.player.x,
        cy: b.cy + this.player.y,
        x2: b.x2 + this.player.x,
        y2: b.y2 + this.player.y,
        twigs: b.twigs.map((tw) => ({
          ...tw,
          x1: tw.x1 + this.player.x,
          y1: tw.y1 + this.player.y,
          x2: tw.x2 + this.player.x,
          y2: tw.y2 + this.player.y,
        })),
      })),
      rocks: [],
    }));

    // Seed Multi-Bite Edible Aquatic Plants (4..7 bites each!) for herbivores & omnivores
    const rawPlants = generateEdiblePlants(
      14,
      Math.max(1450, this.player.radius * 40),
      7331 + this.progress.sizeTier * 53
    );
    this.ediblePlants = rawPlants.map((pl) => ({
      ...pl,
      x: pl.x + this.player.x,
      y: pl.y + this.player.y,
    }));
    for (const cave of this.caves) {
      // Rich DNA nutrient cluster inside the labyrinth chamber
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        this.spawnNutrient(
          cave.chamberX + Math.cos(a) * 26,
          cave.chamberY + Math.sin(a) * 26,
          k % 2 === 0 ? 'plant' : 'meat',
          Math.max(7, this.player.radius * 0.42)
        );
      }
      // Hidden unlockable organ DNA shard inside cave chamber!
      const caveOrgan = this.pickLockedOrganForStratum([
        'regen_gland',
        'chloroplast',
        'tentacle_whip',
        'bio_heart',
        'air_sac',
      ]);
      if (caveOrgan && !this.organDrops.some((d) => d.organType === caveOrgan)) {
        this.organDrops.push({
          id: this.nextId++,
          organType: caveOrgan,
          x: cave.chamberX,
          y: cave.chamberY,
          vx: 0,
          vy: 0,
          radius: Math.max(12, this.player.radius * 0.54),
          life: 240,
          pulsePhase: Math.random() * Math.PI * 2,
        });
      }
    }
  }

  private spawnNutrient(x: number, y: number, kind: 'plant' | 'meat', scaleOverride?: number): void {
    const rScale = scaleOverride ?? this.player.radius * (0.28 + Math.random() * 0.16);
    const tierMult = 1 + (this.progress.sizeTier - 1) * 0.28;
    this.nutrients.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 14,
      radius: Math.max(4.5, Math.min(34, rScale)),
      dnaValue: Math.round((kind === 'meat' ? 5 : 3) * (1 + (this.progress.sizeTier - 1) * 0.12)),
      biomassValue: Math.round((kind === 'meat' ? 10 : 6) * tierMult),
      pulsePhase: Math.random() * Math.PI * 2,
    });
  }

  private pickLockedOrganForStratum(preferred?: OrganType[]): OrganType | undefined {
    const unlocked = new Set(this.progress.unlockedOrgans);
    const tier = this.progress.sizeTier;

    if (preferred && preferred.length > 0) {
      const match = preferred.find((o) => !unlocked.has(o));
      if (match) return match;
    }

    const stratumLocked = DISCOVERABLE_ORGANS.filter(
      (o) => !unlocked.has(o) && ORGAN_CATALOG[o].minStratum <= tier + 1
    );
    if (stratumLocked.length > 0) {
      return stratumLocked[Math.floor(Math.random() * stratumLocked.length)];
    }

    const anyLocked = DISCOVERABLE_ORGANS.filter((o) => !unlocked.has(o));
    if (anyLocked.length > 0) {
      return anyLocked[Math.floor(Math.random() * anyLocked.length)];
    }

    return undefined;
  }

  private spawnOrganDrop(x: number, y: number, organType: OrganType): void {
    if (this.progress.unlockedOrgans.includes(organType)) return;
    if (this.organDrops.some((d) => d.organType === organType)) return;
    this.organDrops.push({
      id: this.nextId++,
      organType,
      x,
      y,
      vx: (Math.random() - 0.5) * 35,
      vy: (Math.random() - 0.5) * 35,
      radius: Math.max(12, this.player.radius * 0.52),
      life: 45,
      pulsePhase: 0,
    });
    this.addPopup(x, y - 16, `Осколок: ${ORGAN_CATALOG[organType].name}`, '#ffe78a');
  }

  private spawnFossil(x: number, y: number): void {
    const r = Math.max(18, this.player.radius * 0.92);
    const organ = this.pickLockedOrganForStratum() ?? 'chitin_plate';
    this.fossils.push({
      id: this.nextId++,
      x,
      y,
      vx: (Math.random() - 0.5) * 10,
      vy: (Math.random() - 0.5) * 10,
      radius: r,
      hp: 34 + (this.progress.sizeTier - 1) * 14,
      maxHp: 34 + (this.progress.sizeTier - 1) * 14,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.6,
      unlockOrgan: organ,
      hitFlash: 0,
    });
  }

  private spawnMegaTitan(x: number, y: number): void {
    const morph = createNpcMorphology('mega_titan');
    const tier = this.progress.sizeTier;
    const stats = computeCellStats(morph, { sizeTier: Math.min(8, tier + 2) });
    // Early strata: ~148..176px (>13x bigger than Tier 1!). Upper strata introduce even bigger apex titans up to 245px!
    const upperTarget = tier >= 5 ? Math.min(245, this.player.radius * 1.9) : COLOSSAL_TITAN_BASE_RADIUS;
    const radius = Math.round(Math.max(COLOSSAL_TITAN_BASE_RADIUS, upperTarget) * (0.95 + Math.random() * 0.16));
    const maxHp = Math.round(stats.maxHp * (2.6 + tier * 0.28));
    const unlockDrop = this.pickLockedOrganForStratum([
      'jaws',
      'chitin_plate',
      'compound_eye',
      'ganglion',
    ]);

    this.npcs.push({
      id: this.nextId++,
      archetype: 'mega_titan',
      morphology: morph,
      stats,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      angularVel: 0,
      radius,
      hp: maxHp,
      maxHp,
      flagellaPhase: Math.random() * Math.PI * 2,
      biteAnim: 0,
      hitFlash: 0,
      attackCooldown: 0,
      hurtCooldown: 0,
      shockChargeTimer: 0,
      shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
      shockChargeDamage: 0,
      stunTimer: 0,
      koTimer: 0,
      aiState: 'wander',
      aiTimer: 2 + Math.random() * 2,
      telegraphTimer: 0,
      telegraphMax: 0.72,
      lungeDirX: 1,
      lungeDirY: 0,
      abilityCooldown: 3.5,
      orbitDir: 1,
      aggroTimer: 0,
      provokedTimer: 0,
      disengageTimer: 0,
      unlockDrop,
      wounds: [],
    });
  }

  private spawnMidGiant(x: number, y: number): void {
    const morph = createNpcMorphology('mid_giant');
    const tier = this.progress.sizeTier;
    const stats = computeCellStats(morph, { sizeTier: Math.min(8, tier + 1) });
    // ~5x starter radius early on, AND scales up in higher strata so upper layers always have bigger rivals!
    const stratumScaled = Math.min(290, Math.max(MID_GIANT_BASE_RADIUS, this.player.radius * (2.05 + Math.random() * 0.45)));
    const radius = Math.round(stratumScaled * (0.93 + Math.random() * 0.14));
    // Deep predators ("Глубинный хищник") tuned with leaner HP so hunting & defense feel rewarding
    const maxHp = Math.round(stats.maxHp * (1.12 + tier * 0.12));
    const unlockDrop = this.pickLockedOrganForStratum([
      'jaws',
      'spike',
      'chitin_plate',
      'compound_eye',
    ]);

    this.npcs.push({
      id: this.nextId++,
      archetype: 'mid_giant',
      morphology: morph,
      stats,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      angularVel: 0,
      radius,
      hp: maxHp,
      maxHp,
      flagellaPhase: Math.random() * Math.PI * 2,
      biteAnim: 0,
      hitFlash: 0,
      attackCooldown: 0,
      hurtCooldown: 0,
      shockChargeTimer: 0,
      shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
      shockChargeDamage: 0,
      stunTimer: 0,
      koTimer: 0,
      aiState: 'wander',
      aiTimer: 2 + Math.random() * 2,
      telegraphTimer: 0,
      telegraphMax: 0.6,
      lungeDirX: 1,
      lungeDirY: 0,
      abilityCooldown: 3.0,
      orbitDir: 1,
      aggroTimer: 0,
      provokedTimer: 0,
      disengageTimer: 0,
      unlockDrop,
      wounds: [],
    });
  }

  private spawnSpikedHerbivore(x: number, y: number): void {
    const morph = createNpcMorphology('spiked_herbivore');
    const tier = this.progress.sizeTier;
    const stats = computeCellStats(morph, { sizeTier: Math.min(8, tier + 1) });
    // Large peaceful grazing herbivore bristling with defensive spikes — scales with stratum, swallowable as you outgrow it!
    const stratumScaled = Math.min(220, Math.max(SPIKED_HERBIVORE_BASE_RADIUS, this.player.radius * (1.7 + Math.random() * 0.35)));
    const radius = Math.round(stratumScaled * (0.92 + Math.random() * 0.16));
    const maxHp = Math.round(stats.maxHp * (1.9 + tier * 0.2));
    const unlockDrop = this.pickLockedOrganForStratum([
      'spike',
      'chitin_plate',
      'proboscis',
      'chemoreceptor',
    ]);

    this.npcs.push({
      id: this.nextId++,
      archetype: 'spiked_herbivore',
      morphology: morph,
      stats,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      angularVel: 0,
      radius,
      hp: maxHp,
      maxHp,
      flagellaPhase: Math.random() * Math.PI * 2,
      biteAnim: 0,
      hitFlash: 0,
      attackCooldown: 0,
      hurtCooldown: 0,
      shockChargeTimer: 0,
      shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
      shockChargeDamage: 0,
      stunTimer: 0,
      koTimer: 0,
      aiState: 'wander',
      aiTimer: 2.5 + Math.random() * 2.5,
      telegraphTimer: 0,
      telegraphMax: 0.5,
      lungeDirX: 1,
      lungeDirY: 0,
      abilityCooldown: 4.0,
      orbitDir: 1,
      aggroTimer: 0,
      provokedTimer: 0,
      disengageTimer: 0,
      unlockDrop,
      wounds: [],
    });
  }

  private buildHunterVariantLoadout(
    variant: 'fast' | 'spitter' | 'shocker' | 'venom' | 'bruiser',
    isNight: boolean
  ): {
    speciesName: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    organs: AttachedOrgan[];
  } {
    const p = isNight ? 'nh' : 'ah';
    if (variant === 'spitter') {
      return {
        speciesName: isNight ? 'Ночной стрелок' : 'Глубинный стрелок',
        primaryColor: isNight ? '#7c28a8' : '#8538ad',
        secondaryColor: '#260a3b',
        accentColor: '#f294ff',
        organs: [
          { id: `${p}_j`, type: 'jaws', localX: 1.02, localY: 0, angle: 0, scale: 1.12 },
          { id: `${p}_sp1`, type: 'spitter', localX: 0.84, localY: -0.44, angle: -0.18, scale: 1.16 },
          { id: `${p}_sp2`, type: 'spitter', localX: 0.84, localY: 0.44, angle: 0.18, scale: 1.16 },
          { id: `${p}_e1`, type: 'predator_eye', localX: 0.5, localY: -0.36, angle: -0.22, scale: 1.05 },
          { id: `${p}_e2`, type: 'predator_eye', localX: 0.5, localY: 0.36, angle: 0.22, scale: 1.05 },
          { id: `${p}_f1`, type: 'flagellum', localX: -1.04, localY: 0, angle: Math.PI, scale: 1.2 },
        ],
      };
    }
    if (variant === 'shocker') {
      return {
        speciesName: isNight ? 'Электро-охотник' : 'Вольт-жнец',
        primaryColor: isNight ? '#2159a8' : '#2972bf',
        secondaryColor: '#0b1d42',
        accentColor: '#7cf6ff',
        organs: [
          { id: `${p}_j`, type: 'jaws', localX: 1.02, localY: 0, angle: 0, scale: 1.16 },
          { id: `${p}_el1`, type: 'electric_organ', localX: 0.05, localY: -0.96, angle: -Math.PI / 2, scale: 1.22 },
          { id: `${p}_el2`, type: 'electric_organ', localX: 0.05, localY: 0.96, angle: Math.PI / 2, scale: 1.22 },
          { id: `${p}_e1`, type: 'compound_eye', localX: 0.5, localY: -0.38, angle: -0.22, scale: 1.05 },
          { id: `${p}_e2`, type: 'compound_eye', localX: 0.5, localY: 0.38, angle: 0.22, scale: 1.05 },
          { id: `${p}_f1`, type: 'flagellum', localX: -1.04, localY: -0.18, angle: Math.PI + 0.1, scale: 1.15 },
          { id: `${p}_f2`, type: 'flagellum', localX: -1.04, localY: 0.18, angle: Math.PI - 0.1, scale: 1.15 },
        ],
      };
    }
    if (variant === 'venom') {
      return {
        speciesName: isNight ? 'Ядовитый охотник' : 'Токсичный жнец',
        primaryColor: isNight ? '#358c42' : '#4a9e3b',
        secondaryColor: '#123618',
        accentColor: '#caff70',
        organs: [
          { id: `${p}_j`, type: 'jaws', localX: 1.02, localY: 0, angle: 0, scale: 1.14 },
          { id: `${p}_pg1`, type: 'poison_gland', localX: -0.9, localY: -0.34, angle: Math.PI + 0.25, scale: 1.18 },
          { id: `${p}_pg2`, type: 'poison_gland', localX: -0.9, localY: 0.34, angle: Math.PI - 0.25, scale: 1.18 },
          { id: `${p}_s1`, type: 'spike', localX: 0.68, localY: -0.66, angle: -0.4, scale: 1.04 },
          { id: `${p}_s2`, type: 'spike', localX: 0.68, localY: 0.66, angle: 0.4, scale: 1.04 },
          { id: `${p}_e1`, type: 'predator_eye', localX: 0.5, localY: -0.36, angle: -0.22, scale: 1.0 },
          { id: `${p}_e2`, type: 'predator_eye', localX: 0.5, localY: 0.36, angle: 0.22, scale: 1.0 },
          { id: `${p}_f1`, type: 'flagellum', localX: -1.04, localY: 0, angle: Math.PI, scale: 1.18 },
        ],
      };
    }
    if (variant === 'bruiser') {
      return {
        speciesName: isNight ? 'Панцирный охотник' : 'Шипастый жнец',
        primaryColor: isNight ? '#a82d41' : '#b84b2e',
        secondaryColor: '#3d0c16',
        accentColor: '#ffbe7d',
        organs: [
          { id: `${p}_j`, type: 'jaws', localX: 1.06, localY: 0, angle: 0, scale: 1.28 },
          { id: `${p}_s1`, type: 'spike', localX: 0.72, localY: -0.66, angle: -0.4, scale: 1.2 },
          { id: `${p}_s2`, type: 'spike', localX: 0.72, localY: 0.66, angle: 0.4, scale: 1.2 },
          { id: `${p}_p1`, type: 'chitin_plate', localX: -0.05, localY: -0.96, angle: -Math.PI / 2, scale: 1.2 },
          { id: `${p}_p2`, type: 'chitin_plate', localX: -0.05, localY: 0.96, angle: Math.PI / 2, scale: 1.2 },
          { id: `${p}_e1`, type: 'predator_eye', localX: 0.5, localY: -0.38, angle: -0.22, scale: 1.05 },
          { id: `${p}_e2`, type: 'predator_eye', localX: 0.5, localY: 0.38, angle: 0.22, scale: 1.05 },
          { id: `${p}_f1`, type: 'flagellum', localX: -1.04, localY: 0, angle: Math.PI, scale: 1.2 },
        ],
      };
    }
    // 'fast' agile sprinter hunter
    return {
      speciesName: isNight ? 'Стремительный охотник' : 'Быстрый жнец',
      primaryColor: isNight ? '#5c1f99' : '#d6563c',
      secondaryColor: isNight ? '#1b0736' : '#571b14',
      accentColor: isNight ? '#e288ff' : '#ffd280',
      organs: [
        { id: `${p}_j`, type: 'jaws', localX: 1.05, localY: 0, angle: 0, scale: 1.18 },
        { id: `${p}_c1`, type: 'cilia', localX: 0.1, localY: -0.94, angle: -Math.PI / 2, scale: 1.08 },
        { id: `${p}_c2`, type: 'cilia', localX: 0.1, localY: 0.94, angle: Math.PI / 2, scale: 1.08 },
        { id: `${p}_e1`, type: 'predator_eye', localX: 0.5, localY: -0.36, angle: -0.22, scale: 1.05 },
        { id: `${p}_e2`, type: 'predator_eye', localX: 0.5, localY: 0.36, angle: 0.22, scale: 1.05 },
        { id: `${p}_f1`, type: 'flagellum', localX: -1.04, localY: -0.22, angle: Math.PI + 0.12, scale: 1.25 },
        { id: `${p}_f2`, type: 'flagellum', localX: -1.04, localY: 0.22, angle: Math.PI - 0.12, scale: 1.25 },
      ],
    };
  }

  private spawnScaledNpc(x: number, y: number, indexHint = 0): void {
    const tier = this.progress.sizeTier;
    const tierSpec = getSizeTierForBiomass(this.progress.biomass);
    const spitterParams = getSpitterParamsForStratum(tier);
    const activeSpitters = this.npcs.filter((n) => n.archetype === 'ranged_spitter');
    const canSpawnSpitterHere =
      activeSpitters.length < spitterParams.maxCount &&
      activeSpitters.every((s) => Math.hypot(s.x - x, s.y - y) >= 480);

    const roll = Math.random();
    let archetype: NpcArchetype = 'grazer';
    let sizeFactor = 0.68;

    // Rich biological diversity across EVERY stratum (always ~34%+ grazers so predators & player have prey!)
    if (roll < 0.36 || indexHint % 3 === 0) {
      archetype = 'grazer';
      sizeFactor = 0.56 + Math.random() * 0.34;
    } else if (tier === 1) {
      // Stratum 1: approachable mix — early sprinters, occasional slow toxic/spitter
      if (roll < 0.78 || !canSpawnSpitterHere) {
        archetype = roll < 0.66 ? 'swift_sprinter' : 'toxic_kiter';
        sizeFactor = 0.72 + Math.random() * 0.3;
      } else {
        archetype = 'ranged_spitter';
        sizeFactor = 0.8 + Math.random() * 0.24;
      }
    } else if (tier === 2) {
      // Stratum 2: sprinters, line chargers, toxic kiters, rare electric shockers & spitters!
      if (roll < 0.54) {
        archetype = 'swift_sprinter';
        sizeFactor = 0.76 + Math.random() * 0.34;
      } else if (roll < 0.7) {
        archetype = 'line_charger';
        sizeFactor = 0.94 + Math.random() * 0.36;
      } else if (roll < 0.82) {
        archetype = 'toxic_kiter';
        sizeFactor = 0.84 + Math.random() * 0.32;
      } else if (roll < 0.91) {
        archetype = 'electric_orbiter';
        sizeFactor = 0.86 + Math.random() * 0.32;
      } else if (canSpawnSpitterHere) {
        archetype = 'ranged_spitter';
        sizeFactor = 0.86 + Math.random() * 0.28;
      } else {
        archetype = 'line_charger';
        sizeFactor = 0.92 + Math.random() * 0.34;
      }
    } else if (tier === 3) {
      // Stratum 3: balanced spread of sprinters, chargers, poisoners, shockers, spitters
      if (roll < 0.48) {
        archetype = 'swift_sprinter';
        sizeFactor = 0.78 + Math.random() * 0.36;
      } else if (roll < 0.64) {
        archetype = 'line_charger';
        sizeFactor = 0.98 + Math.random() * 0.38;
      } else if (roll < 0.77) {
        archetype = 'toxic_kiter';
        sizeFactor = 0.86 + Math.random() * 0.36;
      } else if (roll < 0.9 || !canSpawnSpitterHere) {
        archetype = 'electric_orbiter';
        sizeFactor = 0.92 + Math.random() * 0.36;
      } else {
        archetype = 'ranged_spitter';
        sizeFactor = 0.88 + Math.random() * 0.3;
      }
    } else if (tier <= 5) {
      // Strata 4-5: full mix including armored rammers, shockers, toxic kiters, chargers & spitters!
      if (roll < 0.52) {
        archetype = tier === 5 ? 'armored_rammer' : 'line_charger';
        sizeFactor = 1.0 + Math.random() * 0.38;
      } else if (roll < 0.66) {
        archetype = 'electric_orbiter';
        sizeFactor = 0.94 + Math.random() * 0.38;
      } else if (roll < 0.8) {
        archetype = 'toxic_kiter';
        sizeFactor = 0.88 + Math.random() * 0.36;
      } else if (roll < 0.9 || !canSpawnSpitterHere) {
        archetype = 'swift_sprinter';
        sizeFactor = 0.86 + Math.random() * 0.34;
      } else {
        archetype = 'ranged_spitter';
        sizeFactor = 0.9 + Math.random() * 0.32;
      }
    } else {
      // Strata 6-8: balanced variety (NOT flooded with hunters — only ~26% abyssal_hunter alongside rammers/shockers/poison/spitters!)
      if (roll < 0.54) {
        archetype = 'abyssal_hunter';
        sizeFactor = 0.98 + Math.random() * 0.36;
      } else if (roll < 0.68) {
        archetype = 'armored_rammer';
        sizeFactor = 1.02 + Math.random() * 0.38;
      } else if (roll < 0.8) {
        archetype = 'electric_orbiter';
        sizeFactor = 0.94 + Math.random() * 0.36;
      } else if (roll < 0.9 || !canSpawnSpitterHere) {
        archetype = 'toxic_kiter';
        sizeFactor = 0.9 + Math.random() * 0.34;
      } else {
        archetype = 'ranged_spitter';
        sizeFactor = 0.92 + Math.random() * 0.32;
      }
    }

    let morph = createNpcMorphology(archetype);
    let hunterVariant: NpcMicrobe['hunterVariant'] | undefined;
    if (archetype === 'abyssal_hunter') {
      const variants: Array<'fast' | 'spitter' | 'shocker' | 'venom' | 'bruiser'> = [
        'fast',
        'spitter',
        'shocker',
        'venom',
        'bruiser',
      ];
      hunterVariant = variants[Math.floor(Math.random() * variants.length)];
      const loadout = this.buildHunterVariantLoadout(hunterVariant, false);
      morph = {
        ...morph,
        speciesName: loadout.speciesName,
        primaryColor: loadout.primaryColor,
        secondaryColor: loadout.secondaryColor,
        accentColor: loadout.accentColor,
        organs: loadout.organs,
      };
    }

    const stats = computeCellStats(morph, { sizeTier: tier });
    const enemyProfile = getStratumEnemyProfile(tier);
    const radius = Math.max(8, Math.min(250, this.player.radius * sizeFactor));
    const deepHpMult = archetype === 'abyssal_hunter' ? 0.72 : 1.0;
    const maxHp = Math.round(
      stats.maxHp *
        (0.74 + sizeFactor * 0.36) *
        (0.84 + (tierSpec.difficultyMult - 1) * 0.14) *
        deepHpMult
    );

    let preferredDrops: OrganType[] = [];
    if (archetype === 'swift_sprinter') preferredDrops = ['cilia', 'jaws', 'stalk_eye', 'tentacle_whip'];
    else if (archetype === 'line_charger') preferredDrops = ['spike', 'jet', 'chitin_plate', 'pectoral_fin'];
    else if (archetype === 'armored_rammer') preferredDrops = ['chitin_plate', 'bio_heart', 'claw_arm', 'spike'];
    else if (archetype === 'abyssal_hunter') preferredDrops = ['electric_organ', 'predator_eye', 'abyssal_eye', 'webbed_leg', 'amphib_leg'];
    else if (archetype === 'ranged_spitter') preferredDrops = ['spitter', 'chemoreceptor', 'stalk_eye', 'tentacle_whip'];
    else if (archetype === 'toxic_kiter') preferredDrops = ['poison_gland', 'proboscis', 'regen_gland', 'grab_hand'];
    else if (archetype === 'electric_orbiter') preferredDrops = ['electric_organ', 'bio_heart', 'predator_eye', 'ganglion'];
    else if (archetype === 'grazer') preferredDrops = ['chloroplast', 'regen_gland', 'stalk_eye', 'pectoral_fin'];

    const unlockDrop = this.pickLockedOrganForStratum(preferredDrops);

    this.npcs.push({
      id: this.nextId++,
      archetype,
      hunterVariant,
      morphology: morph,
      stats,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      angularVel: 0,
      radius,
      hp: maxHp,
      maxHp,
      flagellaPhase: Math.random() * Math.PI * 2,
      biteAnim: 0,
      hitFlash: 0,
      attackCooldown: 0,
      hurtCooldown: 0,
      shockChargeTimer: 0,
      shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
      shockChargeDamage: 0,
      stunTimer: 0,
      koTimer: 0,
      aiState: 'wander',
      aiTimer: 1 + Math.random() * 2,
      telegraphTimer: 0,
      telegraphMax: archetype === 'line_charger' || archetype === 'armored_rammer' ? Math.max(0.5, 0.72 - tier * 0.025) : 0.55,
      lungeDirX: 1,
      lungeDirY: 0,
      abilityCooldown:
        archetype === 'ranged_spitter'
          ? spitterParams.fireCooldown
          : Math.max(1.8, (2.6 + Math.random() * 2.2) / Math.max(0.85, enemyProfile.predatorSpeedMult * 0.85)),
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      aggroTimer: 0,
      provokedTimer: 0,
      disengageTimer: 0,
      unlockDrop,
      wounds: [],
      morphStage: tier >= 6 && archetype !== 'grazer' ? getMorphStageForTier(tier) : 'cell',
    });
  }

  private spawnNightStalker(x: number, y: number): void {
    const tier = this.progress.sizeTier;
    const nightProfile = getNightThreatProfile(tier);
    const variants: Array<'fast' | 'spitter' | 'shocker' | 'venom' | 'bruiser'> =
      tier <= 2
        ? ['fast', 'spitter', 'venom']
        : ['fast', 'spitter', 'shocker', 'venom', 'bruiser'];
    const hunterVariant = variants[Math.floor(Math.random() * variants.length)];
    const baseMorph = createNpcMorphology('night_stalker');
    const loadout = this.buildHunterVariantLoadout(hunterVariant, true);
    const morph: CellMorphology = {
      ...baseMorph,
      speciesName: loadout.speciesName,
      primaryColor: loadout.primaryColor,
      secondaryColor: loadout.secondaryColor,
      accentColor: loadout.accentColor,
      organs: loadout.organs,
    };
    const stats = computeCellStats(morph, { sizeTier: tier });
    const sizeFactor = 0.88 + Math.random() * 0.26 + Math.max(0, tier - 5) * 0.03;
    const radius = Math.max(11, Math.min(230, this.player.radius * sizeFactor));
    const maxHp = Math.round(stats.maxHp * (0.86 + (tier - 1) * 0.08) * nightProfile.stalkerDamageMult);
    const unlockDrop = this.pickLockedOrganForStratum([
      'predator_eye',
      'abyssal_eye',
      'electric_organ',
      'poison_gland',
      'spitter',
      'claw_arm',
      'tentacle_whip',
    ]);

    this.npcs.push({
      id: this.nextId++,
      archetype: 'night_stalker',
      hunterVariant,
      morphology: morph,
      stats,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.atan2(this.player.y - y, this.player.x - x),
      angularVel: 0,
      radius,
      hp: maxHp,
      maxHp,
      flagellaPhase: Math.random() * Math.PI * 2,
      biteAnim: 0,
      hitFlash: 0,
      attackCooldown: 0.45,
      hurtCooldown: 0,
      shockChargeTimer: 0,
      shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
      shockChargeDamage: 0,
      stunTimer: 0,
      koTimer: 0,
      aiState: 'stalk',
      aiTimer: 1.0,
      telegraphTimer: 0,
      telegraphMax: 0.5,
      lungeDirX: 1,
      lungeDirY: 0,
      abilityCooldown: 2.4 + Math.random() * 1.2,
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      aggroTimer: 0,
      provokedTimer: 99,
      disengageTimer: 0,
      unlockDrop,
      wounds: [],
      morphStage: tier >= 6 ? getMorphStageForTier(tier) : 'cell',
    });
  }

  private spawnStratumBoss(tier: number, x: number, y: number): void {
    const spec = getStratumBossSpec(tier);
    if (!spec) return;
    const baseMorph = createNpcMorphology('stratum_boss');
    const bossOrgans: AttachedOrgan[] = [
      { id: `b_j_${tier}`, type: 'jaws', localX: 1.06, localY: 0, angle: 0, scale: 1.44 },
      { id: `b_s1_${tier}`, type: 'spike', localX: 0.72, localY: -0.74, angle: -0.45, scale: 1.32 },
      { id: `b_s2_${tier}`, type: 'spike', localX: 0.72, localY: 0.74, angle: 0.45, scale: 1.32 },
      { id: `b_p1_${tier}`, type: 'chitin_plate', localX: -0.05, localY: -0.96, angle: -Math.PI / 2, scale: 1.35 },
      { id: `b_p2_${tier}`, type: 'chitin_plate', localX: -0.05, localY: 0.96, angle: Math.PI / 2, scale: 1.35 },
      { id: `b_e1_${tier}`, type: tier >= 6 ? 'abyssal_eye' : 'predator_eye', localX: 0.5, localY: -0.4, angle: -0.22, scale: 1.2 },
      { id: `b_e2_${tier}`, type: tier >= 6 ? 'abyssal_eye' : 'predator_eye', localX: 0.5, localY: 0.4, angle: 0.22, scale: 1.2 },
      { id: `b_f1_${tier}`, type: 'flagellum', localX: -1.04, localY: -0.24, angle: Math.PI + 0.12, scale: 1.32 },
      { id: `b_f2_${tier}`, type: 'flagellum', localX: -1.04, localY: 0.24, angle: Math.PI - 0.12, scale: 1.32 },
    ];
    if (spec.specialStyle === 'electric') {
      bossOrgans.push(
        { id: `b_el1_${tier}`, type: 'electric_organ', localX: 0.25, localY: -0.92, angle: -Math.PI / 2, scale: 1.25 },
        { id: `b_el2_${tier}`, type: 'electric_organ', localX: 0.25, localY: 0.92, angle: Math.PI / 2, scale: 1.25 }
      );
    } else if (spec.specialStyle === 'toxic') {
      bossOrgans.push(
        { id: `b_pg_${tier}`, type: 'poison_gland', localX: -0.98, localY: 0, angle: Math.PI, scale: 1.3 }
      );
    } else if (tier >= 7 && (spec.specialStyle === 'spiked_fish' || spec.specialStyle === 'apex_amphibian')) {
      bossOrgans.push(
        { id: `b_arm1_${tier}`, type: 'claw_arm', localX: 0.44, localY: -0.84, angle: -0.85, scale: 1.3 },
        { id: `b_arm2_${tier}`, type: 'claw_arm', localX: 0.44, localY: 0.84, angle: 0.85, scale: 1.3 }
      );
    }

    const morph: CellMorphology = {
      ...baseMorph,
      speciesName: spec.name,
      primaryColor: spec.primaryColor,
      secondaryColor: spec.secondaryColor,
      accentColor: spec.accentColor,
      organs: bossOrgans,
    };
    const stats = computeCellStats(morph, { sizeTier: tier });
    const radius = Math.max(48, Math.min(285, this.player.radius * spec.radiusMult));
    const maxHp = Math.round(stats.maxHp * spec.hpMult);
    const unlockDrop = this.pickLockedOrganForStratum(spec.guaranteedDrops);

    this.npcs.push({
      id: this.nextId++,
      archetype: 'stratum_boss',
      morphology: morph,
      stats,
      x,
      y,
      homeX: x,
      homeY: y,
      bossChaseTimer: 0,
      vx: 0,
      vy: 0,
      angle: Math.atan2(this.player.y - y, this.player.x - x),
      angularVel: 0,
      radius,
      hp: maxHp,
      maxHp,
      flagellaPhase: 0,
      biteAnim: 0,
      hitFlash: 0,
      attackCooldown: 0.5,
      hurtCooldown: 0,
      shockChargeTimer: 0,
      shockChargeMax: ELECTRIC_STUN_DELAY_SEC,
      shockChargeDamage: 0,
      stunTimer: 0,
      koTimer: 0,
      aiState: 'wander',
      aiTimer: 1.5,
      telegraphTimer: 0,
      telegraphMax: 0.65,
      lungeDirX: 1,
      lungeDirY: 0,
      abilityCooldown: 2.6,
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      aggroTimer: 0,
      provokedTimer: 0,
      disengageTimer: 0,
      unlockDrop,
      wounds: [],
      bossTier: tier,
      bossName: spec.name,
      bossTitle: spec.title,
      bossStyle: spec.specialStyle,
      morphStage: getMorphStageForTier(tier),
    });

    soundEngine.playTelegraph();
    this.showToast(`ПОЯВИЛСЯ БОСС СЛОЯ ${tier}: ${spec.name} (${spec.title})!`, 5.2);
  }

  // ==================== LOOP & INPUTS ====================

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.max(0, (now - this.lastTimestamp) / 1000);
      this.lastTimestamp = now;
      const dt = Math.min(rawDt, 0.05);

      if (this.mode !== 'paused') {
        this.lastRenderPaused = false;
        this.update(dt);
        this.render();
      } else if (!this.lastRenderPaused) {
        this.lastRenderPaused = true;
        this.render();
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.mode !== 'playing') return;
    const code = e.code;
    this.keys.add(code);

    // Any movement or dash input immediately wakes the sleeping cell!
    if (
      this.player.isSleeping &&
      (code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space')
    ) {
      this.player.isSleeping = false;
      this.showToast('Пробуждение!', 1.5);
    }

    if (code === 'Space') {
      e.preventDefault();
      this.dashBufferTimer = 0.14;
    } else if (code === 'KeyR') {
      this.triggerSpit();
    } else if (code === 'KeyQ') {
      this.triggerPoison();
    } else if (code === 'KeyF') {
      this.triggerElectric();
    } else if (code === 'KeyC') {
      this.summonMate();
    } else if (code === 'KeyB') {
      this.toggleBuildMode();
    } else if (code === 'Escape' && this.buildMode) {
      this.buildMode = false;
      this.emitHudSnapshot();
    } else if (code === 'KeyZ') {
      this.toggleSleep();
    } else if (code === 'KeyX') {
      this.toggleSurfaceDive();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onPointerMove = (e: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
    this.mouseActive = true;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode !== 'playing') return;
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
    this.mouseActive = true;
    if (this.buildMode) {
      if (e.button === 2) {
        e.preventDefault();
        this.buildMode = false;
        this.emitHudSnapshot();
        return;
      }
      if (e.button === 0) {
        e.preventDefault();
        this.placeShelterStripAtCursor();
        return;
      }
    }
    if (e.button === 2) {
      e.preventDefault();
      this.triggerSpit();
      return;
    }
    if (e.button === 0) {
      if (this.player.isSleeping) {
        this.player.isSleeping = false;
        this.showToast('Пробуждение!', 1.5);
      }
      this.mouseDown = true;
      this.dashBufferTimer = 0.14;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'playing' || !this.buildMode) return;
    e.preventDefault();
    this.buildStripAngleOffset += (e.deltaY > 0 ? 1 : -1) * 0.22;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.mode === 'playing') {
      e.preventDefault();
    }
  };

  private onPointerUp = () => {
    this.mouseDown = false;
  };

  private onWindowBlur = () => {
    this.keys.clear();
    this.mouseDown = false;
  };

  private rebuildWaterBitmapForTier(tier: SizeTierSpec): void {
    const w = this.viewportWidth;
    const h = this.viewportHeight;
    if (w <= 0 || h <= 0) return;

    const off = document.createElement('canvas');
    off.width = Math.round(w);
    off.height = Math.round(h);
    const octx = off.getContext('2d');
    if (octx) {
      const bgGrad = octx.createRadialGradient(
        w * 0.3,
        h * 0.2,
        40,
        w * 0.5,
        h * 0.55,
        Math.max(w, h) * 0.9
      );
      bgGrad.addColorStop(0, tier.waterTopHex);
      bgGrad.addColorStop(0.46, tier.waterMidHex);
      bgGrad.addColorStop(1, tier.waterDeepHex);
      octx.fillStyle = bgGrad;
      octx.fillRect(0, 0, w, h);

      const vig = octx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.38,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.78
      );
      vig.addColorStop(0, 'rgba(4, 15, 22, 0)');
      vig.addColorStop(1, 'rgba(2, 10, 16, 0.44)');
      octx.fillStyle = vig;
      octx.fillRect(0, 0, w, h);
    }
    this.bgBitmap = off;
  }

  private handleResize = () => {
    const rect = this.canvas.getBoundingClientRect();
    this.viewportWidth = Math.max(320, rect.width || window.innerWidth);
    this.viewportHeight = Math.max(240, rect.height || window.innerHeight);
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.viewportWidth * this.dpr);
    this.canvas.height = Math.round(this.viewportHeight * this.dpr);

    this.rebuildWaterBitmapForTier(getSizeTierForBiomass(this.progress.biomass));
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onWindowBlur);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointerup', this.onPointerUp);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.canvas);
    } else {
      window.addEventListener('resize', this.handleResize);
    }
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onWindowBlur);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: this.camera.x + (sx - this.viewportWidth * 0.5) / this.camera.zoom,
      y: this.camera.y + (sy - this.viewportHeight * 0.5) / this.camera.zoom,
    };
  }

  // ==================== UPDATE PIPELINE ====================

  private update(dt: number): void {
    if (this.mode === 'paused') return;

    this.simTime += dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.1);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastText = null;
    }

    this.updateParticles(dt);
    this.updatePopups(dt);

    for (let i = this.coopPings.length - 1; i >= 0; i--) {
      this.coopPings[i].life -= dt;
      if (this.coopPings[i].life <= 0) this.coopPings.splice(i, 1);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.player.defeatDelayTimer > 0) {
      this.player.defeatDelayTimer -= dt;
      if (this.player.defeatDelayTimer <= 0) {
        this.mode = 'gameover';
        this.callbacks.onPlayerDefeated({
          dna: this.progress.dna,
          biomass: Math.round(this.progress.biomass),
          sizeTier: this.progress.sizeTier,
          cellsConsumed: this.progress.cellsConsumed,
          predatorsDefeated: this.progress.predatorsDefeated,
          timeSurvivedSec: Math.round(this.progress.timeSurvivedSec),
          ...this.player.lastDeathPenalty,
        });
      }
      return;
    }

    const targetZoom =
      computeCameraZoom(this.progress.biomass, this.stats.visionZoomBonus) *
      (this.player.isSurfaced ? 0.92 : 1.0);
    this.camera.zoom += (targetZoom - this.camera.zoom) * Math.min(1, dt * 2.6);

    const isAcceleratedSleep = this.player.isSleeping && this.mode === 'playing';
    const substeps = isAcceleratedSleep ? 3 : 1;
    const stepDt = isAcceleratedSleep ? (dt * SLEEP_TIME_ACCELERATION) / substeps : dt;

    for (let s = 0; s < substeps; s++) {
      this.stepWorld(stepDt);
      if (this.player.defeatDelayTimer > 0) break;
    }

    if (this.mode === 'title') {
      const orbitX = Math.cos(this.simTime * 0.25) * 140;
      const orbitY = Math.sin(this.simTime * 0.21) * 90;
      this.camera.x += (this.player.x + orbitX - this.camera.x) * Math.min(1, dt * 1.8);
      this.camera.y += (this.player.y + orbitY - this.camera.y) * Math.min(1, dt * 1.8);
    } else {
      const leadX = this.player.vx * 0.14;
      const leadY = this.player.vy * 0.14;
      this.camera.x += (this.player.x + leadX - this.camera.x) * Math.min(1, dt * 5.2);
      this.camera.y += (this.player.y + leadY - this.camera.y) * Math.min(1, dt * 5.2);
    }

    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.15) {
      this.hudSyncAccum = 0;
      this.emitHudSnapshot();
    }

    if (this.mode === 'playing') {
      this.progress.timeSurvivedSec += isAcceleratedSleep ? dt * SLEEP_TIME_ACCELERATION : dt;
      this.progressSyncAccum += dt;
      if (this.progressSyncAccum >= 2.0) {
        this.progressSyncAccum = 0;
        this.callbacks.onProgressSync({ ...this.progress });
      }
    }
  }

  private stepWorld(dt: number): void {
    this.dayTime = (this.dayTime + dt / FULL_DAY_CYCLE_SEC) % 1;
    const cycleInfo = getDayCycleInfo(this.dayTime);
    if (cycleInfo.phase === 'dawn' || cycleInfo.phase === 'day') {
      this.nightWarningShownToday = false;
    } else if (
      this.mode === 'playing' &&
      !this.nightWarningShownToday &&
      cycleInfo.isPreNightWarningWindow
    ) {
      this.nightWarningShownToday = true;
      this.callbacks.onEventMiniPause?.({
        kind: 'night_warning',
        badge: '1 ЧАС ДО НОЧИ',
        title: 'Готовься к ночи!',
        subtitle:
          'Через час наступит темнота и выйдут ночные охотники. Собери волокна водорослей и построй укрытие [B]!',
      });
    }

    for (const lev of this.leviathans) {
      lev.x += lev.vx * dt;
      lev.y += lev.vy * dt;
      lev.phase += dt * 1.4;
      if (lev.x > 1600) lev.x = -1600;
      if (lev.x < -1600) lev.x = 1600;
      if (lev.y > 1200) lev.y = -1200;
      if (lev.y < -1200) lev.y = 1200;
    }

    for (let i = this.severDebris.length - 1; i >= 0; i--) {
      const d = this.severDebris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.severDebris.splice(i, 1);
        continue;
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= Math.exp(-1.8 * dt);
      d.vy *= Math.exp(-1.8 * dt);
      d.angle += d.vAngle * dt;
    }

    for (let i = this.shelterStrips.length - 1; i >= 0; i--) {
      const s = this.shelterStrips[i];
      s.underAttackTimer = Math.max(0, s.underAttackTimer - dt);
      s.hitFlash = Math.max(0, s.hitFlash - dt * 4.5);
      if (s.hp <= 0) {
        this.shelterStrips.splice(i, 1);
      }
    }

    // Smoothly dead-reckon & interpolate remote MQTT co-op peers every frame so movement feels crisp
    if (this.coopPeerRenderMap.size > 0) {
      const nowMs = Date.now();
      const peerBlend = 1 - Math.exp(-16 * dt);
      for (const entry of this.coopPeerRenderMap.values()) {
        const canExtrapolate = entry.peer.alive && !entry.peer.inEditor;
        const leadSec = canExtrapolate
          ? Math.max(0, Math.min(0.16, (nowMs - entry.lastNetAt) * 0.001))
          : 0;
        const targetX = entry.peer.x + entry.peer.vx * leadSec;
        const targetY = entry.peer.y + entry.peer.vy * leadSec;
        const distJump = Math.hypot(targetX - entry.renderX, targetY - entry.renderY);
        if (distJump > 420) {
          entry.renderX = targetX;
          entry.renderY = targetY;
          entry.renderAngle = entry.peer.angle;
        } else {
          entry.renderX += (targetX - entry.renderX) * peerBlend;
          entry.renderY += (targetY - entry.renderY) * peerBlend;
          const aDiff = Math.atan2(
            Math.sin(entry.peer.angle - entry.renderAngle),
            Math.cos(entry.peer.angle - entry.renderAngle)
          );
          entry.renderAngle += aDiff * peerBlend;
        }
      }
    }

    this.updatePlayer(dt);
    this.updateNutrients(dt);
    this.updateEdiblePlants(dt);
    this.updateOrganDrops(dt);
    this.updateProjectiles(dt);
    this.updateFossils(dt);
    this.updateNpcs(dt);
    this.updateHazards(dt);
    this.maintainEcosystem();
  }

  private updateEdiblePlants(dt: number): void {
    const p = this.player;
    const tierMult = 1 + (this.progress.sizeTier - 1) * 0.45;
    for (const plant of this.ediblePlants) {
      tickEdiblePlant(plant, dt);
      if (this.mode !== 'playing' || p.isSurfaced || plant.bitesRemaining <= 0) continue;

      const distP = Math.hypot(p.x - plant.x, p.y - plant.y);
      if (distP < p.radius + plant.radius * 0.92 && plant.biteCooldown <= 0) {
        if (this.stats.canEatPlant) {
          const res = biteEdiblePlant(plant, true);
          if (res.ate) {
            p.biteAnim = 0.85;
            const dnaGain = Math.round(5 * tierMult);
            const bioGain = Math.round(28 * tierMult);
            this.progress.nutrientsConsumed += 1;
            this.progress.plantFibers = Math.min(99, (this.progress.plantFibers ?? 0) + 1);
            p.hp = Math.min(p.maxHp, p.hp + Math.round(5 + p.maxHp * 0.04));
            p.energy = Math.min(p.maxEnergy, p.energy + 4);
            if (p.wounds.length > 0) {
              p.wounds = healBiteWounds(p.wounds, 0.14);
            }
            soundEngine.playEatNutrient(false);
            this.grantBiomassAndDna(bioGain, dnaGain, plant.x, plant.y - plant.radius - 18, '#8affb4');
            this.addPopup(
              plant.x,
              plant.y - plant.radius - 4,
              `Куст (${res.remainingBites}/${plant.maxBites})`,
              '#8affb4'
            );
            for (let k = 0; k < 7; k++) {
              const a = Math.random() * Math.PI * 2;
              this.spawnParticle(
                plant.x,
                plant.y,
                Math.cos(a) * 65,
                Math.sin(a) * 65,
                3.2,
                0.45,
                '#7ef5a8',
                'glow'
              );
            }
            this.callbacks.onProgressSync({ ...this.progress });
          }
        }
      }
    }
  }

  private resolveCoralCaveCollisions(
    entity: { x: number; y: number; vx: number; vy: number; radius: number },
    isPlayer: boolean
  ): void {
    if (isPlayer && this.player.isSurfaced) return;
    for (const cave of this.caves) {
      const distCave = Math.hypot(entity.x - cave.centerX, entity.y - cave.centerY);
      if (distCave > cave.outerRadius + entity.radius + 95) continue;
      for (const b of cave.branches) {
        const halfThick = b.thickness * 0.55;
        // Collide smoothly against both halves of the curved coral branch!
        const hit1 = intersectCircleWithSegment(
          entity.x,
          entity.y,
          entity.radius,
          b.x1,
          b.y1,
          b.cx,
          b.cy,
          halfThick
        );
        if (hit1.hit) {
          entity.x += hit1.nx * hit1.overlap;
          entity.y += hit1.ny * hit1.overlap;
          const vn = entity.vx * hit1.nx + entity.vy * hit1.ny;
          if (vn < 0) {
            entity.vx -= hit1.nx * vn * 1.3;
            entity.vy -= hit1.ny * vn * 1.3;
          }
        }
        const hit2 = intersectCircleWithSegment(
          entity.x,
          entity.y,
          entity.radius,
          b.cx,
          b.cy,
          b.x2,
          b.y2,
          halfThick
        );
        if (hit2.hit) {
          entity.x += hit2.nx * hit2.overlap;
          entity.y += hit2.ny * hit2.overlap;
          const vn = entity.vx * hit2.nx + entity.vy * hit2.ny;
          if (vn < 0) {
            entity.vx -= hit2.nx * vn * 1.3;
            entity.vy -= hit2.ny * vn * 1.3;
          }
        }
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    p.hurtCooldown = Math.max(0, p.hurtCooldown - dt);
    p.severCooldown = Math.max(0, p.severCooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5.2);
    p.biteAnim = Math.max(0, p.biteAnim - dt * 4.5);
    p.stunTimer = Math.max(0, p.stunTimer - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.dashActiveTimer = Math.max(0, p.dashActiveTimer - dt);
    p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
    p.dodgeCooldown = Math.max(0, p.dodgeCooldown - dt);
    p.spitCooldown = Math.max(0, p.spitCooldown - dt);
    p.poisonCooldown = Math.max(0, p.poisonCooldown - dt);
    p.electricCooldown = Math.max(0, p.electricCooldown - dt);
    this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);
    this.breathWarningCooldown = Math.max(0, this.breathWarningCooldown - dt);

    const dayInfo = getDayCycleInfo(this.dayTime);
    const shelterStatus = evaluateStripShelterStatus(p.x, p.y, p.radius, this.shelterStrips);
    const insideShelter = shelterStatus.inShelter;

    // Delayed electric shock countdown on player!
    if (p.shockChargeTimer > 0) {
      p.shockChargeTimer -= dt;
      if (p.shockChargeTimer <= 0) {
        p.shockChargeTimer = 0;
        p.stunTimer = ELECTRIC_STUN_DURATION_SEC;
        soundEngine.playElectric();
        this.shockWaves.push({
          x: p.x,
          y: p.y,
          radius: p.radius * 0.6,
          maxRadius: p.radius * 2.4,
          life: 0.34,
          maxLife: 0.34,
          fromPlayer: false,
          color: '#8cf4ff',
        });
        this.damagePlayer(p.shockChargeDamage || 14, 0, 0, true);
        this.addPopup(p.x, p.y - p.radius - 16, 'ОГЛУШЕНИЕ!', '#96f4ff');
      }
    }

    p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 10);
    p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 10);

    if (p.trailingHp > p.hp) {
      p.trailingHp = Math.max(p.hp, p.trailingHp - dt * 38);
    } else {
      p.trailingHp = p.hp;
    }

    // Internal Vital Organs: Regen Gland & Chloroplast photosynthesis!
    if (this.mode === 'playing' && p.hp > 0) {
      if (this.stats.hpRegenPerSec > 0) {
        p.hp = Math.min(p.maxHp, p.hp + this.stats.hpRegenPerSec * dt);
        if (p.wounds.length > 0) {
          p.wounds = healBiteWounds(p.wounds, 0.04 * dt * (this.stats.hpRegenPerSec / 2.2));
        }
      }
      if (this.stats.solarRegen > 0 && dayInfo.sunlight > 0.15) {
        const solar = this.stats.solarRegen * dayInfo.sunlight;
        p.energy = Math.min(p.maxEnergy, p.energy + solar * 3.4 * dt);
        p.hp = Math.min(p.maxHp, p.hp + solar * 0.65 * dt);
        if (p.wounds.length > 0) {
          p.wounds = healBiteWounds(p.wounds, 0.025 * solar * dt);
        }
      }
    }

    // Late-stage Surface Breathing (Strata 7-8 right before land evolution!)
    const needsBreath = requiresSurfaceBreathing(this.progress.sizeTier);
    if (!needsBreath) {
      p.isSurfaced = false;
      p.oxygen = p.maxOxygen;
    }
    p.surfaceTransition += ((p.isSurfaced ? 1 : 0) - p.surfaceTransition) * Math.min(1, dt * 6);
    if (needsBreath && this.mode === 'playing' && p.hp > 0) {
      if (p.isSurfaced) {
        p.oxygen = Math.min(p.maxOxygen, p.oxygen + 34 * dt);
        if (Math.random() < 0.25) {
          const a = Math.random() * Math.PI * 2;
          this.spawnParticle(
            p.x + Math.cos(a) * p.radius * 0.85,
            p.y + Math.sin(a) * p.radius * 0.85,
            Math.cos(a) * 28,
            Math.sin(a) * 28,
            2.6,
            0.55,
            '#fff8c4',
            'bubble'
          );
        }
      } else {
        const drainRate = p.dashActiveTimer > 0 ? 3.5 : p.isSleeping ? 0.65 : 2.35;
        p.oxygen = Math.max(0, p.oxygen - drainRate * dt);
        if (p.oxygen < p.maxOxygen * 0.25 && this.breathWarningCooldown <= 0) {
          this.breathWarningCooldown = 4.6;
          this.showToast('Мало воздуха O₂! Нажмите [X], чтобы всплыть на поверхность!', 3.2);
        }
        if (p.oxygen <= 0) {
          p.hp = Math.max(0, p.hp - 5.5 * dt);
          if (p.hp <= 0) {
            this.damagePlayer(10, 0, 0, true);
          }
        }
      }
    }

    // Sleep mode: recovers fatigue, HP, energy, and erased bite chunks. NEVER auto-wakes — player must react manually!
    if (p.isSleeping && this.mode === 'playing') {
      const restMult = insideShelter ? 1.55 : 0.92;
      p.fatigue = Math.max(0, p.fatigue - 2.45 * restMult * dt);
      p.hp = Math.min(p.maxHp, p.hp + 3.8 * restMult * dt);
      p.energy = Math.min(p.maxEnergy, p.energy + 11 * dt);
      if (p.wounds.length > 0) {
        p.wounds = healBiteWounds(p.wounds, 0.14 * restMult * dt);
      }
      const damp = Math.exp(-5.0 * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.flagellaPhase += dt * 2.2;
      this.resolveCoralCaveCollisions(p, true);
      return;
    }

    const energyRegen = p.dashActiveTimer > 0 ? -18 : 9.8 - this.stats.metabolismDrain * 1.05;
    p.energy = Math.max(0, Math.min(p.maxEnergy, p.energy + energyRegen * dt));

    if (this.mode === 'playing' && p.hp > 0 && p.hp < p.maxHp && p.energy > 42) {
      p.hp = Math.min(p.maxHp, p.hp + dt * 1.4);
    }

    let desiredX = 0;
    let desiredY = 0;
    let desiredMag = 0;

    if (this.mode === 'title') {
      const targetAngle = Math.sin(this.simTime * 0.45) * 1.3 + this.simTime * 0.25;
      desiredX = Math.cos(targetAngle);
      desiredY = Math.sin(targetAngle);
      desiredMag = 0.58;
    } else if (this.mode === 'playing' && p.stunTimer <= 0) {
      const kbX =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const kbY =
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);

      if (kbX !== 0 || kbY !== 0) {
        const len = Math.hypot(kbX, kbY);
        desiredX = kbX / len;
        desiredY = kbY / len;
        desiredMag = 1;
      } else if (this.mouseActive) {
        const worldMouse = this.screenToWorld(this.mouseScreenX, this.mouseScreenY);
        const dx = worldMouse.x - p.x;
        const dy = worldMouse.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > p.radius * 0.55) {
          desiredX = dx / dist;
          desiredY = dy / dist;
          desiredMag = Math.min(1, (dist - p.radius * 0.55) / (p.radius * 2.8));
        }
      }

      if (this.dashBufferTimer > 0 && p.dashCooldown <= 0 && p.energy >= 14 && this.stats.hasDash) {
        this.dashBufferTimer = 0;
        p.dashCooldown = p.dashMaxCooldown;
        p.dashActiveTimer = 0.48;
        p.energy = Math.max(0, p.energy - 14);
        const dirX = desiredMag > 0.1 ? desiredX : Math.cos(p.angle);
        const dirY = desiredMag > 0.1 ? desiredY : Math.sin(p.angle);
        const tierBoost = 1 + (this.progress.sizeTier - 1) * 0.13;
        p.vx += dirX * this.stats.dashPower * tierBoost * 1.28;
        p.vy += dirY * this.stats.dashPower * tierBoost * 1.28;
        p.scaleX = 1.26;
        p.scaleY = 0.8;
        soundEngine.playDash();
        this.callbacks.onCoopAbility?.('dash', p.x, p.y, p.angle);

        for (let i = 0; i < 10; i++) {
          const spread = (Math.random() - 0.5) * 0.7;
          const a = p.angle + Math.PI + spread;
          this.spawnParticle(
            p.x + Math.cos(a) * p.radius,
            p.y + Math.sin(a) * p.radius,
            Math.cos(a) * (80 + Math.random() * 90),
            Math.sin(a) * (80 + Math.random() * 90),
            2.5 + Math.random() * 3.5,
            0.55,
            '#a2f7ff',
            'bubble'
          );
        }
      }
    }

    const isBoosting =
      p.dashActiveTimer > 0 || (this.mouseDown && p.energy > 12 && this.mode === 'playing' && p.stunTimer <= 0);
    if (this.mouseDown && this.mode === 'playing' && desiredMag > 0.2 && p.energy > 8 && p.stunTimer <= 0) {
      p.energy = Math.max(0, p.energy - dt * 14);
    }

    // Awake fatigue buildup (higher while dashing or swimming at night)
    if (this.mode === 'playing') {
      const nightExtra = dayInfo.phase === 'night' ? 0.24 : 0;
      const moveExtra = desiredMag > 0.15 ? 0.32 : 0.08;
      const boostExtra = isBoosting ? 0.44 : 0;
      const fatigueRate = (moveExtra + boostExtra + nightExtra) * (1 - this.stats.fatigueResistance);
      p.fatigue = Math.min(100, p.fatigue + fatigueRate * dt);
    }

    const propulsion = computeOrganPropulsion({
      organs: this.morphology.organs,
      cellAngle: p.angle,
      desiredDirX: desiredX,
      desiredDirY: desiredY,
      desiredMagnitude: desiredMag,
      isBoosting,
      baseThrust: this.stats.forwardThrust,
      strafePower: this.stats.strafePower,
      turnRate: this.stats.turnRate,
    });

    // True stratum-calibrated swimming velocity (with fatigue slowness when exhausted!)
    const fatigueSlow = p.fatigue > 75 ? 1 - ((p.fatigue - 75) / 25) * 0.28 : 1.0;
    p.vx += propulsion.fx * dt * 1.35 * fatigueSlow;
    p.vy += propulsion.fy * dt * 1.35 * fatigueSlow;

    const drag = Math.exp(-(2.15 + this.stats.controlDamping * 0.42) * dt);
    p.vx *= drag;
    p.vy *= drag;

    const dashSpeedMult = p.dashActiveTimer > 0 ? 1.88 : isBoosting ? 1.36 : 1.0;
    const maxSpd = this.stats.maxSpeed * dashSpeedMult * fatigueSlow;
    const curSpd = Math.hypot(p.vx, p.vy);
    if (curSpd > maxSpd) {
      p.vx = (p.vx / curSpd) * maxSpd;
      p.vy = (p.vy / curSpd) * maxSpd;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    this.resolveCoralCaveCollisions(p, true);

    // Gentle flexible collision with own green plant strips (dashing lets you squeeze past leaves)
    if (!p.isSurfaced && p.dashActiveTimer <= 0) {
      for (const s of this.shelterStrips) {
        if (s.hp <= 0) continue;
        const hit = intersectCircleWithStrip(p.x, p.y, p.radius * 0.85, s);
        if (hit.hit) {
          p.x += hit.nx * hit.overlap * 0.65;
          p.y += hit.ny * hit.overlap * 0.65;
        }
      }
    }

    const targetAngVel = Math.max(-7.5, Math.min(7.5, propulsion.torque));
    p.angularVel += (targetAngVel - p.angularVel) * Math.min(1, dt * (8 + this.stats.controlDamping * 2));
    p.angle += p.angularVel * dt;

    const speedRatio = Math.min(1.6, curSpd / Math.max(120, this.stats.maxSpeed));
    p.flagellaPhase += dt * (6.2 + speedRatio * 14.5 + (isBoosting ? 8 : 0));

    if (curSpd > 65 && Math.random() < (isBoosting ? 0.55 : 0.2)) {
      const flag = this.morphology.organs.find((o) => o.type === 'flagellum' || o.type === 'jet');
      if (flag) {
        const chain = computeFlagellumChain({
          organ: flag,
          cellX: p.x,
          cellY: p.y,
          cellAngle: p.angle,
          cellRadius: p.radius,
          lengthScale: this.morphology.lengthScale,
          widthScale: this.morphology.widthScale,
          phase: p.flagellaPhase,
          speedRatio,
          angularVelocity: p.angularVel,
          segments: 5,
        });
        this.spawnParticle(
          chain.tipWorldX,
          chain.tipWorldY,
          -p.vx * 0.15 + (Math.random() - 0.5) * 20,
          -p.vy * 0.15 + (Math.random() - 0.5) * 20,
          1.8 + Math.random() * 2.4,
          0.55,
          'rgba(182, 248, 250, 0.72)',
          'bubble'
        );
      }
    }
  }

  private getPlayerMouthWorldPos(): { x: number; y: number } {
    const mouth = this.morphology.organs.find(
      (o) => o.type === 'jaws' || o.type === 'proboscis' || o.type === 'filter_mouth'
    );
    const lx = mouth ? mouth.localX * this.player.radius * this.morphology.lengthScale : this.player.radius;
    const ly = mouth ? mouth.localY * this.player.radius * this.morphology.widthScale : 0;
    const cosA = Math.cos(this.player.angle);
    const sinA = Math.sin(this.player.angle);
    return {
      x: this.player.x + lx * cosA - ly * sinA,
      y: this.player.y + lx * sinA + ly * cosA,
    };
  }

  private grantBiomassAndDna(
    biomassGain: number,
    dnaGain: number,
    popupX: number,
    popupY: number,
    color: string
  ): void {
    const prevTier = this.progress.sizeTier;
    const prevReady = this.progress.readyForLand;

    this.progress.dna += dnaGain;
    this.progress.totalDnaEarned += dnaGain;
    this.progress.biomass = Math.min(MAX_CELL_BIOMASS, this.progress.biomass + biomassGain);

    this.syncPlayerMetrics(false);
    this.addPopup(popupX, popupY, `+${dnaGain} ДНК`, color);

    if (this.progress.sizeTier > prevTier) {
      const spec = getSizeTierForBiomass(this.progress.biomass);
      soundEngine.playStratumAscent();

      // Auto-unlock signature limb variants as organism morphs on Stages 6 -> 7 -> 8 so player can swap/customize freely!
      const morphAutoUnlocks: Partial<Record<number, OrganType[]>> = {
        6: ['pectoral_fin'],
        7: ['claw_arm', 'grab_hand', 'webbed_leg'],
        8: ['amphib_leg', 'webbed_leg', 'grab_hand'],
      };
      const autoOrgans = morphAutoUnlocks[spec.tier] ?? [];
      for (const autoOrgan of autoOrgans) {
        if (!this.progress.unlockedOrgans.includes(autoOrgan)) {
          this.progress.unlockedOrgans.push(autoOrgan);
          this.callbacks.onOrganUnlocked(autoOrgan, ORGAN_CATALOG[autoOrgan].name);
        }
      }

      // Materialize evolutionary limbs/snout/tail into real editable & deletable morphology parts!
      if (spec.tier >= 6) {
        const evolved = materializeStageEvolutionLimbs(this.morphology, spec.tier);
        this.morphology = evolved;
        this.syncPlayerMetrics(false);
        this.callbacks.onMorphologyMutated?.(evolved);
      }

      if (spec.tier === 6) {
        this.showToast(
          `Слой 6 — МОРФОГЕНЕЗ: вы стали ${getMorphStageLabel('fish')}! Появился рыбий хвост, чешуя и плавники [E].`,
          5.6
        );
      } else if (spec.tier === 7) {
        this.showToast(
          `Слой 7 — МОРФОГЕНЕЗ: ${getMorphStageLabel('fish_arms')}! Отросли передние лапы и прото-лёгкие [X]!`,
          5.6
        );
      } else if (spec.tier === 8) {
        this.showToast(
          `Слой 8 — МОРФОГЕНЕЗ: ${getMorphStageLabel('amphibian_snout')}! Появились мордочка и задние лапы для выхода на сушу!`,
          5.8
        );
      } else if (spec.tier >= 4) {
        const bossSpec = getStratumBossSpec(spec.tier);
        this.showToast(
          `Слой ${spec.tier}: ${spec.stratumName} · Внимание! В этих водах охотится босс ${bossSpec?.name ?? ''}!`,
          5.2
        );
      } else {
        this.showToast(
          `Всплытие! Слой ${spec.tier}: ${spec.stratumName} · ${spec.label} (${spec.micronsLabel})`,
          4.6
        );
      }
      let stageSubtitle = `Открыт слой ${spec.tier}/8: «${spec.stratumName}» (${spec.label}, ${spec.micronsLabel}).`;
      if (spec.tier === 6) {
        stageSubtitle = `Морфогенез: вы стали ${getMorphStageLabel('fish')}! В редакторе [E] открылись плавники и новые части тела.`;
      } else if (spec.tier === 7) {
        stageSubtitle = `Морфогенез: ${getMorphStageLabel('fish_arms')}! Открылись передние лапы и дыхание на поверхности [X].`;
      } else if (spec.tier === 8) {
        stageSubtitle = `Морфогенез: ${getMorphStageLabel('amphibian_snout')}! Остался последний рывок до выхода на сушу.`;
      } else if (spec.tier >= 4) {
        const bossSpec = getStratumBossSpec(spec.tier);
        stageSubtitle = `Открыт слой ${spec.tier}/8: «${spec.stratumName}». Осторожно: в этих водах охотится босс ${bossSpec?.name ?? ''}!`;
      }
      this.callbacks.onEventMiniPause?.({
        kind: 'stratum_cleared',
        badge: 'ЭТАП ПРОЙДЕН',
        title: `Слой ${prevTier} пройден!`,
        subtitle: stageSubtitle,
      });

      this.trauma = Math.min(1, this.trauma + 0.28);
      this.shockWaves.push({
        x: this.player.x,
        y: this.player.y,
        radius: this.player.radius,
        maxRadius: this.player.radius * 4.2,
        life: 0.65,
        maxLife: 0.65,
        fromPlayer: true,
        color: '#8cffea',
      });
    }

    if (!prevReady && this.progress.readyForLand) {
      soundEngine.playStratumAscent();
      this.showToast('Эволюция клетки завершена! Можно выходить на сушу (Этап 2).', 5.5);
    }
  }

  private updateNutrients(dt: number): void {
    const mouthPos = this.getPlayerMouthWorldPos();
    const suctionRange = this.player.radius * 1.85;
    const eatRange = this.player.radius * 0.96;

    for (let i = this.nutrients.length - 1; i >= 0; i--) {
      const n = this.nutrients[i];
      n.pulsePhase += dt * 3.2;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      n.vx *= Math.exp(-0.7 * dt);
      n.vy *= Math.exp(-0.7 * dt);

      if (this.mode !== 'playing' || this.player.isSurfaced || this.player.isSleeping) continue;

      const edible =
        (n.kind === 'plant' && this.stats.canEatPlant) ||
        (n.kind === 'meat' && this.stats.canEatMeat);

      if (edible) {
        const dx = mouthPos.x - n.x;
        const dy = mouthPos.y - n.y;
        const dist = Math.hypot(dx, dy);

        if (dist < suctionRange + n.radius && dist > 1) {
          const pull = (1 - dist / (suctionRange + n.radius)) * 420;
          n.vx += (dx / dist) * pull * dt * 8;
          n.vy += (dy / dist) * pull * dt * 8;
        }

        if (dist < eatRange + n.radius) {
          this.nutrients.splice(i, 1);
          if (this.coopRole !== 'solo') {
            this.callbacks.onCoopEatFood?.(n.id, n.kind, n.dnaValue, n.biomassValue);
          }
          this.player.biteAnim = 1.0;
          this.player.scaleX = 1.12;
          this.player.scaleY = 0.9;
          this.player.energy = Math.min(this.player.maxEnergy, this.player.energy + 5);
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 7);
          this.progress.nutrientsConsumed += 1;

          // Eating gradually regenerates visual bite wounds; eating plants harvests shelter fibers!
          if (n.kind === 'plant') {
            this.progress.plantFibers += 1;
            this.player.wounds = healBiteWounds(this.player.wounds, 0.13);
          } else {
            this.player.wounds = healBiteWounds(this.player.wounds, 0.17);
          }

          soundEngine.playEatNutrient(n.kind === 'meat');

          this.grantBiomassAndDna(
            n.biomassValue,
            n.dnaValue,
            n.x,
            n.y - 12,
            n.kind === 'meat' ? '#ffb27d' : '#94ffbe'
          );

          for (let k = 0; k < 6; k++) {
            const a = Math.random() * Math.PI * 2;
            this.spawnParticle(
              n.x,
              n.y,
              Math.cos(a) * (35 + Math.random() * 50),
              Math.sin(a) * (35 + Math.random() * 50),
              2.5 + Math.random() * 2.5,
              0.42,
              n.kind === 'meat' ? '#ff8b6b' : '#7ef7a8',
              'glow'
            );
          }
        }
      }
    }
  }

  private updateOrganDrops(dt: number): void {
    const p = this.player;
    for (let i = this.organDrops.length - 1; i >= 0; i--) {
      const drop = this.organDrops[i];
      drop.life -= dt;
      drop.pulsePhase += dt * 4.5;
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      drop.vx *= Math.exp(-1.5 * dt);
      drop.vy *= Math.exp(-1.5 * dt);

      if (drop.life <= 0) {
        this.organDrops.splice(i, 1);
        continue;
      }

      if (this.mode !== 'playing') continue;

      const dx = p.x - drop.x;
      const dy = p.y - drop.y;
      const dist = Math.hypot(dx, dy);

      if (dist < p.radius * 3.5 && dist > 1) {
        drop.vx += (dx / dist) * 280 * dt;
        drop.vy += (dy / dist) * 280 * dt;
      }

      if (dist < p.radius + drop.radius * 1.15) {
        this.organDrops.splice(i, 1);
        const def = ORGAN_CATALOG[drop.organType];
        if (!this.progress.unlockedOrgans.includes(drop.organType)) {
          this.progress.unlockedOrgans.push(drop.organType);
          soundEngine.playUnlockChime();
          this.callbacks.onOrganUnlocked(drop.organType, def.name);
          this.callbacks.onProgressSync({ ...this.progress });
          this.showToast(`Открыт новый орган: «${def.name}»! Откройте редактор [E].`, 4.5);
          this.addPopup(drop.x, drop.y - 16, `ОТКРЫТО: ${def.name}`, '#ffe78a');
        }
        this.grantBiomassAndDna(16, 12, drop.x, drop.y + 8, '#ffe078');
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          this.spawnParticle(
            drop.x,
            drop.y,
            Math.cos(a) * 120,
            Math.sin(a) * 120,
            3.2,
            0.55,
            '#ffe885',
            'spark'
          );
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      if (Math.random() < 0.45) {
        this.spawnParticle(
          proj.x,
          proj.y,
          -proj.vx * 0.08,
          -proj.vy * 0.08,
          Math.max(1.8, proj.radius * 0.45),
          0.28,
          proj.color,
          'glow'
        );
      }

      if (proj.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (this.mode !== 'playing') continue;

      if (proj.fromPlayer) {
        let hit = false;
        // Check fossils first
        for (let fi = this.fossils.length - 1; fi >= 0; fi--) {
          const f = this.fossils[fi];
          if (Math.hypot(proj.x - f.x, proj.y - f.y) < proj.radius + f.radius) {
            f.hp -= proj.damage;
            f.hitFlash = 1.0;
            soundEngine.playHit(false);
            this.addPopup(f.x, f.y - f.radius, `-${proj.damage}`, '#d9ff82');
            if (f.hp <= 0) {
              this.crackFossil(f, fi);
            }
            hit = true;
            break;
          }
        }
        if (hit) {
          this.projectiles.splice(i, 1);
          continue;
        }
        // Check NPCs
        for (const npc of this.npcs) {
          if (npc.koTimer > 0 || npc.archetype === 'mate_cell') continue;
          const dist = Math.hypot(proj.x - npc.x, proj.y - npc.y);
          if (dist < proj.radius + npc.radius) {
            const dmg = computeCombatDamage(
              proj.damage,
              p.radius,
              npc.radius,
              npc.stats.armor,
              210
            );
            npc.hp -= dmg;
            npc.hitFlash = 1.0;
            npc.provokedTimer = 10;
            npc.disengageTimer = 0;
            if (this.coopRole !== 'solo' && !proj.fromAlly) {
              this.callbacks.onCoopHitNpc?.(npc.id, dmg);
            }
            const inv = 1 / Math.max(1, Math.hypot(proj.vx, proj.vy));
            npc.vx += proj.vx * inv * 65;
            npc.vy += proj.vy * inv * 65;
            soundEngine.playHit(false);
            this.addPopup(npc.x, npc.y - npc.radius, `-${dmg}`, '#d8ff78');
            if (npc.hp <= 0) {
              this.killNpc(npc, false);
            }
            hit = true;
            break;
          }
        }
        if (hit) {
          this.projectiles.splice(i, 1);
        }
      } else {
        // Enemy projectile vs player's green plant-leaf shelter strips (blocks ranged attacks silently!)
        let blockedByShelter = false;
        for (let sIdx = this.shelterStrips.length - 1; sIdx >= 0; sIdx--) {
          const strip = this.shelterStrips[sIdx];
          if (strip.hp <= 0) continue;
          const sHit = intersectCircleWithStrip(proj.x, proj.y, proj.radius, strip);
          if (sHit.hit) {
            const res = hitShelterStrip(strip);
            this.callbacks.onCoopShelterDamage?.(strip.id, res.remainingHp, res.broken);
            for (let k = 0; k < (res.broken ? 8 : 4); k++) {
              const a = Math.random() * Math.PI * 2;
              this.spawnParticle(
                sHit.closestX,
                sHit.closestY,
                Math.cos(a) * (res.broken ? 70 : 42),
                Math.sin(a) * (res.broken ? 70 : 42),
                2.8,
                0.4,
                '#7ef5a8',
                'glow'
              );
            }
            blockedByShelter = true;
            break;
          }
        }
        if (blockedByShelter) {
          this.projectiles.splice(i, 1);
          continue;
        }

        // Enemy projectile vs player (1s dodge window evades shots cleanly!)
        const dist = Math.hypot(proj.x - p.x, proj.y - p.y);
        if (dist < proj.radius + p.radius * 0.92 && p.dodgeTimer <= 0) {
          const inv = 1 / Math.max(1, Math.hypot(proj.vx, proj.vy));
          this.damagePlayer(proj.damage, proj.vx * inv, proj.vy * inv, false);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private crackFossil(f: FossilMeteor, index: number): void {
    this.fossils.splice(index, 1);
    soundEngine.playHit(true);
    this.trauma = Math.min(1, this.trauma + 0.22);

    // Spawn collectible floating DNA shard if organ is still locked!
    if (!this.progress.unlockedOrgans.includes(f.unlockOrgan)) {
      this.spawnOrganDrop(f.x, f.y, f.unlockOrgan);
    } else {
      this.grantBiomassAndDna(20, 14, f.x, f.y - 10, '#ffe385');
    }

    for (let k = 0; k < 3; k++) {
      this.spawnNutrient(
        f.x + (Math.random() - 0.5) * 32,
        f.y + (Math.random() - 0.5) * 32,
        'plant'
      );
    }
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnParticle(
        f.x,
        f.y,
        Math.cos(a) * (65 + Math.random() * 100),
        Math.sin(a) * (65 + Math.random() * 100),
        3 + Math.random() * 3.5,
        0.65,
        '#f2d38a',
        'spark'
      );
    }
  }

  private updateFossils(dt: number): void {
    const p = this.player;
    for (let i = this.fossils.length - 1; i >= 0; i--) {
      const f = this.fossils[i];
      // Heavy DNA boulders experience strong underwater drag so they NEVER fly away across the ocean!
      const drag = Math.exp(-5.8 * dt);
      f.vx *= drag;
      f.vy *= drag;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.rotSpeed * dt;
      f.hitFlash = Math.max(0, f.hitFlash - dt * 6);

      if (this.mode !== 'playing') continue;

      const dx = f.x - p.x;
      const dy = f.y - p.y;
      const dist = Math.hypot(dx, dy);
      const minDist = f.radius + p.radius;

      if (dist < minDist && dist > 0.01) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        // Player yields almost all overlap while heavy boulder stays firmly anchored in place!
        p.x -= nx * overlap * 0.94;
        p.y -= ny * overlap * 0.94;
        f.x += nx * overlap * 0.06;
        f.y += ny * overlap * 0.06;

        const recoil = computeElasticRecoil({
          nx,
          ny,
          massA: p.radius * p.radius * this.stats.totalMass,
          massB: f.radius * f.radius * 26.0,
          vxA: p.vx,
          vyA: p.vy,
          vxB: f.vx,
          vyB: f.vy,
          minBounceSpeed: 105,
        });
        p.vx += recoil.dvxA * 0.8;
        p.vy += recoil.dvyA * 0.8;
        // Tiny heavy tremor nudge capped at 18 px/s so you can stay right next to the rock and crack it!
        f.vx += recoil.dvxB * 0.14;
        f.vy += recoil.dvyB * 0.14;
        const fSpd = Math.hypot(f.vx, f.vy);
        if (fSpd > 18) {
          f.vx = (f.vx / fSpd) * 18;
          f.vy = (f.vy / fSpd) * 18;
        }

        if (p.attackCooldown <= 0) {
          p.attackCooldown = 0.34;
          const impact = Math.max(12, this.stats.biteDamage + this.stats.spikeDamage);
          f.hp -= impact;
          f.hitFlash = 1.0;
          p.biteAnim = 0.8;
          soundEngine.playHit(false);
          this.addPopup(f.x, f.y - f.radius, `-${impact}`, '#ffd782');

          if (f.hp <= 0) {
            this.crackFossil(f, i);
          }
        }
      }
    }
  }

  private damagePlayer(
    amount: number,
    knockX: number,
    knockY: number,
    ignoreHurtCooldown = false,
    impactWorldAngle?: number
  ): void {
    const p = this.player;
    if (p.invulnTimer > 0 || p.dodgeTimer > 0 || p.defeatDelayTimer > 0) return;
    if (!ignoreHurtCooldown && p.hurtCooldown > 0) return;

    const mitigated = Math.max(3, Math.round(amount - this.stats.armor * 0.55));
    p.hp = Math.max(0, p.hp - mitigated);
    p.hitFlash = 1.0;
    p.hurtCooldown = 0.42;
    p.vx += knockX * 150;
    p.vy += knockY * 150;
    p.scaleX = 0.84;
    p.scaleY = 1.2;
    this.trauma = Math.min(1, this.trauma + 0.36);
    this.hitstopTimer = 0.036;
    soundEngine.playHit(true);
    this.addPopup(p.x, p.y - p.radius - 10, `-${mitigated}`, '#ff786b');

    // Visual bite chunk carved out of player's membrane at impact site + organ severing risk!
    if (impactWorldAngle !== undefined) {
      const localAngle = impactWorldAngle - p.angle;
      const woundDepth = Math.min(0.55, (mitigated / Math.max(20, p.maxHp)) * 1.55);
      p.wounds = addBiteWound(p.wounds, localAngle, woundDepth);

      if (p.hp > 0 && p.severCooldown <= 0 && mitigated >= p.maxHp * 0.12) {
        const severChance = Math.max(0.14, 0.34 - this.stats.armor * 0.015);
        if (Math.random() < severChance) {
          const severed = selectSeverableOrgan(this.morphology.organs, localAngle);
          if (severed) {
            p.severCooldown = 6.5;
            const remaining = this.morphology.organs
              .filter((o) => o.id !== severed.id)
              .map((o) => (o.mirrorId === severed.id ? { ...o, mirrorId: undefined } : o));
            this.morphology = { ...this.morphology, organs: remaining };
            this.syncPlayerMetrics(false);

            const cosA = Math.cos(p.angle);
            const sinA = Math.sin(p.angle);
            const ox = severed.localX * p.radius * this.morphology.lengthScale;
            const oy = severed.localY * p.radius * this.morphology.widthScale;
            const wx = p.x + ox * cosA - oy * sinA;
            const wy = p.y + ox * sinA + oy * cosA;
            this.severDebris.push({
              x: wx,
              y: wy,
              vx: Math.cos(impactWorldAngle) * 115 + (Math.random() - 0.5) * 45,
              vy: Math.sin(impactWorldAngle) * 115 + (Math.random() - 0.5) * 45,
              angle: p.angle + severed.angle,
              vAngle: (Math.random() - 0.5) * 8,
              organ: severed,
              radius: p.radius,
              color: this.morphology.primaryColor,
              accentColor: this.morphology.accentColor,
              life: 4.5,
              maxLife: 4.5,
            });
            const organName = ORGAN_CATALOG[severed.type].name;
            this.addPopup(wx, wy - 14, `ОТКУШЕНО: ${organName}!`, '#ff6b70');
            this.showToast(
              `Орган «${organName}» откушен в бою! Восстановите его за ДНК в редакторе [E].`,
              4.6
            );
            this.callbacks.onMorphologyMutated?.(this.morphology);
            this.emitHudSnapshot();
          }
        }
      }
    }

    if (p.hp <= 0) {
      // Exact 20% penalty on BOTH current DNA and evolution progress (biomass)!
      const penalty = applyDeathPenalty(this.progress.dna, this.progress.biomass);
      this.progress.dna = penalty.nextDna;
      this.progress.biomass = penalty.nextBiomass;
      const tier = getSizeTierForBiomass(this.progress.biomass);
      this.progress.sizeTier = tier.tier;
      this.progress.evolutionProgress = computeEvolutionProgress(this.progress.biomass);
      p.lastDeathPenalty = {
        dnaLost: penalty.dnaLost,
        biomassLost: penalty.biomassLost,
        evolutionLostPct: 20,
      };
      this.callbacks.onProgressSync({ ...this.progress });

      p.defeatDelayTimer = 0.72;
      this.trauma = 0.95;
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2;
        this.spawnParticle(
          p.x,
          p.y,
          Math.cos(a) * (60 + Math.random() * 140),
          Math.sin(a) * (60 + Math.random() * 140),
          3 + Math.random() * 4.5,
          0.85,
          this.morphology.accentColor,
          'glow'
        );
      }
    }
  }

  private killNpc(npc: NpcMicrobe, swallowedWhole: boolean): void {
    if (npc.koTimer > 0) return;
    npc.koTimer = 0.01;
    this.progress.cellsConsumed += 1;
    if (
      npc.archetype !== 'grazer' &&
      npc.archetype !== 'spiked_herbivore' &&
      npc.archetype !== 'mate_cell'
    ) {
      this.progress.predatorsDefeated += 1;
    }

    const tierScale = Math.max(1, npc.radius / Math.max(11, this.player.radius));
    const isBoss = npc.archetype === 'stratum_boss';
    const isNightStalker = npc.archetype === 'night_stalker';
    const isTitan = npc.archetype === 'mega_titan';
    const isMidGiant = npc.archetype === 'mid_giant';
    const isSpikedHerb = npc.archetype === 'spiked_herbivore';
    const isElite = npc.archetype === 'abyssal_hunter' || npc.archetype === 'armored_rammer';
    const baseBio = isBoss
      ? 680
      : isTitan
        ? 520
        : isMidGiant
          ? 240
          : isSpikedHerb
            ? 250
            : isNightStalker
              ? 88
              : isElite
                ? 64
                : 28;
    const baseDna = isBoss
      ? 140
      : isTitan
        ? 85
        : isMidGiant
          ? 44
          : isSpikedHerb
            ? 46
            : isNightStalker
              ? 28
              : isElite
                ? 24
                : 12;
    const biomassGain = Math.round(
      baseBio * Math.min(2.4, Math.max(0.75, tierScale)) * (1 + (this.progress.sizeTier - 1) * 0.28)
    );
    const dnaGain = Math.round(baseDna + Math.min(36, npc.radius * 0.22));

    if (isBoss && npc.bossTier) {
      this.defeatedBossTiers.add(npc.bossTier);
      this.showToast(`БОСС ПОВЕРЖЕН: ${npc.bossName ?? 'Гигант'}! Получено +${dnaGain} ДНК и редкий ген!`, 5.2);
      soundEngine.playStratumAscent();
    }

    if (swallowedWhole) {
      this.player.biteAnim = 1.0;
      this.player.scaleX = 1.2;
      this.player.scaleY = 0.84;
      this.player.energy = Math.min(this.player.maxEnergy, this.player.energy + 10);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 18);
      soundEngine.playSwallowCell();
      this.hitstopTimer = 0.04;
      this.grantBiomassAndDna(biomassGain, dnaGain, npc.x, npc.y - 12, '#ffe078');
      this.addPopup(
        npc.x,
        npc.y - 32,
        isBoss
          ? 'БОСС ПОГЛОЩЁН!'
          : isTitan
            ? 'ТИТАН ПОГЛОЩЁН!'
            : isSpikedHerb
              ? 'ШИПОПАНЦИРНИК ПОГЛОЩЁН!'
              : isMidGiant
                ? 'ГИГАНТ ПОГЛОЩЁН!'
                : 'ПОГЛОЩЕНО!',
        '#9effd8'
      );
    } else {
      soundEngine.playHit(true);
      this.grantBiomassAndDna(Math.round(biomassGain * 0.65), Math.round(dnaGain * 0.8), npc.x, npc.y - 10, '#ffb982');
      const meatChunks = isBoss
        ? 9
        : isTitan
          ? 7
          : isMidGiant || isSpikedHerb
            ? 5
            : Math.max(2, Math.min(5, Math.round(npc.radius / 14)));
      for (let m = 0; m < meatChunks; m++) {
        const a = (m / meatChunks) * Math.PI * 2 + Math.random() * 0.4;
        this.spawnNutrient(
          npc.x + Math.cos(a) * npc.radius * 0.6,
          npc.y + Math.sin(a) * npc.radius * 0.6,
          isSpikedHerb ? 'plant' : 'meat',
          Math.max(8, Math.min(28, npc.radius * 0.28))
        );
      }
    }

    // Co-op shared kill assist reward!
    if (this.coopPeers.length > 0 && npc.archetype !== 'grazer') {
      this.callbacks.onCoopKillAssist?.(isBoss ? 40 : isTitan ? 24 : isMidGiant || isSpikedHerb ? 14 : 8);
    }

    // Drop a collectible Organ DNA Shard if this species carried an undiscovered organ!
    if (npc.unlockDrop && !this.progress.unlockedOrgans.includes(npc.unlockDrop)) {
      this.spawnOrganDrop(npc.x, npc.y, npc.unlockDrop);
    }

    for (let k = 0; k < (isBoss || isTitan ? 28 : 12); k++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnParticle(
        npc.x,
        npc.y,
        Math.cos(a) * (50 + Math.random() * (isBoss || isTitan ? 210 : 110)),
        Math.sin(a) * (50 + Math.random() * (isBoss || isTitan ? 210 : 110)),
        3 + Math.random() * (isBoss || isTitan ? 5.5 : 3.5),
        0.65,
        npc.morphology.accentColor,
        'glow'
      );
    }
  }

  private updateNpcs(dt: number): void {
    const p = this.player;
    const tierSpec = getSizeTierForBiomass(this.progress.biomass);

    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const npc = this.npcs[i];
      if (npc.koTimer > 0) {
        this.npcs.splice(i, 1);
        continue;
      }

      npc.hitFlash = Math.max(0, npc.hitFlash - dt * 5.2);
      npc.biteAnim = Math.max(0, npc.biteAnim - dt * 4.5);
      npc.attackCooldown = Math.max(0, npc.attackCooldown - dt);
      npc.hurtCooldown = Math.max(0, npc.hurtCooldown - dt);
      npc.stunTimer = Math.max(0, npc.stunTimer - dt);
      npc.abilityCooldown = Math.max(0, npc.abilityCooldown - dt);
      npc.provokedTimer = Math.max(0, npc.provokedTimer - dt);
      npc.disengageTimer = Math.max(0, npc.disengageTimer - dt);
      npc.aiTimer -= dt;

      // Enemies gradually heal erased bite wounds & small HP over time when out of immediate hitstun!
      if (npc.hurtCooldown <= 0 && npc.wounds.length > 0) {
        npc.wounds = healBiteWounds(npc.wounds, 0.016 * dt);
        if (npc.hp < npc.maxHp) {
          npc.hp = Math.min(npc.maxHp, npc.hp + npc.maxHp * 0.008 * dt);
        }
      }

      // Delayed electric shock countdown on NPC!
      if (npc.shockChargeTimer > 0) {
        npc.shockChargeTimer -= dt;
        if (npc.shockChargeTimer <= 0) {
          npc.shockChargeTimer = 0;
          npc.stunTimer = ELECTRIC_STUN_DURATION_SEC;
          npc.hitFlash = 1.0;
          npc.provokedTimer = 10;
          npc.disengageTimer = 0;
          const dmg = npc.shockChargeDamage || 16;
          npc.hp -= dmg;
          soundEngine.playElectric();
          this.shockWaves.push({
            x: npc.x,
            y: npc.y,
            radius: npc.radius * 0.5,
            maxRadius: npc.radius * 2.2,
            life: 0.34,
            maxLife: 0.34,
            fromPlayer: true,
            color: '#9cf6ff',
          });
          this.addPopup(npc.x, npc.y - npc.radius - 10, `-${dmg} ШОК!`, '#8ef5ff');
          if (npc.hp <= 0) {
            this.killNpc(npc, false);
            continue;
          }
        }
      }

      // On MQTT Co-op clients, advance dead-reckoning targets & blend smoothly with zero rubber-banding!
      if (
        this.coopRole === 'client' &&
        npc.archetype !== 'mate_cell' &&
        npc.netTargetX !== undefined &&
        npc.netTargetY !== undefined
      ) {
        const ageSec = npc.netUpdatedAt ? Math.max(0, (Date.now() - npc.netUpdatedAt) * 0.001) : 0;
        const drFactor = ageSec < 0.45 ? 1 : Math.max(0, 1 - (ageSec - 0.45) / 0.35);
        npc.netTargetX += npc.vx * dt * drFactor;
        npc.netTargetY += npc.vy * dt * drFactor;
        const distGap = Math.hypot(npc.netTargetX - npc.x, npc.netTargetY - npc.y);
        if (distGap > 420) {
          npc.x = npc.netTargetX;
          npc.y = npc.netTargetY;
          if (npc.netTargetAngle !== undefined) {
            npc.angle = npc.netTargetAngle;
          }
        } else {
          const blend = 1 - Math.exp(-12 * dt);
          npc.x += (npc.netTargetX - npc.x) * blend;
          npc.y += (npc.netTargetY - npc.y) * blend;
          if (npc.netTargetAngle !== undefined) {
            const ad = Math.atan2(
              Math.sin(npc.netTargetAngle - npc.angle),
              Math.cos(npc.netTargetAngle - npc.angle)
            );
            npc.angle += ad * blend;
          }
        }
        npc.flagellaPhase += dt * (4.5 + (Math.hypot(npc.vx, npc.vy) / 160) * 10);
        this.resolvePlayerNpcInteraction(npc);
        continue;
      }

      // Mate cell logic (always seeks local player)
      if (npc.archetype === 'mate_cell') {
        const mateDx = p.x - npc.x;
        const mateDy = p.y - npc.y;
        const mateDist = Math.hypot(mateDx, mateDy);
        const desiredDist = p.radius * 2.2;
        const moveX = mateDx / Math.max(1, mateDist);
        const moveY = mateDy / Math.max(1, mateDist);
        const mag = mateDist > desiredDist ? 0.72 : 0.2;
        if (mateDist < p.radius + npc.radius * 1.15 && this.mode === 'playing') {
          this.npcs.splice(i, 1);
          soundEngine.playUnlockChime();
          this.callbacks.onMateReached();
          continue;
        }
        this.applyNpcSteering(npc, moveX, moveY, mag, dt, 1.0);
        continue;
      }

      // Skip AI steering if paralyzed by stun
      if (npc.stunTimer > 0) {
        npc.vx *= Math.exp(-3.4 * dt);
        npc.vy *= Math.exp(-3.4 * dt);
        npc.x += npc.vx * dt;
        npc.y += npc.vy * dt;
        continue;
      }

      // On Host, target the nearest alive co-op player so enemies genuinely pursue whichever friend is closer
      let targetX = p.x;
      let targetY = p.y;
      let targetRadius = p.radius;
      let targetBestSq = (p.x - npc.x) ** 2 + (p.y - npc.y) ** 2;
      if (this.coopRole === 'host' && this.coopPeers.length > 0) {
        for (const peer of this.coopPeers) {
          if (!peer.alive || peer.inEditor) continue;
          const sq = (peer.x - npc.x) ** 2 + (peer.y - npc.y) ** 2;
          if (sq < targetBestSq) {
            targetBestSq = sq;
            targetX = peer.x;
            targetY = peer.y;
            targetRadius = Math.max(10, peer.size || 18);
          }
        }
      }
      const dxToP = targetX - npc.x;
      const dyToP = targetY - npc.y;
      const distToP = Math.hypot(dxToP, dyToP);
      const dirToPX = dxToP / Math.max(1, distToP);
      const dirToPY = dyToP / Math.max(1, distToP);

      const isSmallerPrey = canSwallowMicrobeWhole(targetRadius, npc.radius, this.stats.diet);
      const spitterParams = getSpitterParamsForStratum(this.progress.sizeTier);
      const enemyProfile = getStratumEnemyProfile(this.progress.sizeTier);
      const nightProfile = getNightThreatProfile(this.progress.sizeTier);
      const isBoss = npc.archetype === 'stratum_boss';
      const isNightStalker = npc.archetype === 'night_stalker';
      const isAbyssalHunter = npc.archetype === 'abyssal_hunter';
      const isTitan = npc.archetype === 'mega_titan';
      const isMidGiant = npc.archetype === 'mid_giant';
      const isSpikedHerb = npc.archetype === 'spiked_herbivore';
      const isChargerLike = npc.archetype === 'line_charger' || npc.archetype === 'armored_rammer';
      const bossLeash = isBoss ? getBossLeashRadii(npc.radius) : null;
      const bossHomeX = npc.homeX ?? npc.x;
      const bossHomeY = npc.homeY ?? npc.y;
      const distBossHome = isBoss ? Math.hypot(npc.x - bossHomeX, npc.y - bossHomeY) : 0;

      const sightRange = isBoss
        ? bossLeash!.aggroRadius
        : isNightStalker
          ? Math.max(520, npc.radius * 13.5 * nightProfile.shelterAggroRadiusMult)
          : npc.archetype === 'ranged_spitter'
            ? Math.max(250, npc.radius * spitterParams.leashMultiplier)
            : Math.max(300, npc.radius * 9.8);

      // Boss short chase leash: chases briefly, then breaks off and patrols back to its home territory!
      if (isBoss && bossLeash) {
        const bossChasingPlayer =
          this.mode === 'playing' &&
          npc.disengageTimer <= 0 &&
          distToP < bossLeash.breakOffPlayerDist &&
          distBossHome < bossLeash.maxHomeDist;
        if (bossChasingPlayer) {
          npc.bossChaseTimer = (npc.bossChaseTimer ?? 0) + dt;
          if (npc.bossChaseTimer >= BOSS_MAX_CHASE_SEC || distBossHome >= bossLeash.maxHomeDist * 0.96) {
            npc.bossChaseTimer = 0;
            npc.disengageTimer = 6.5;
            npc.aiState = 'wander';
            const hx = bossHomeX - npc.x;
            const hy = bossHomeY - npc.y;
            const hl = Math.max(1, Math.hypot(hx, hy));
            npc.lungeDirX = hx / hl;
            npc.lungeDirY = hy / hl;
          }
        } else {
          npc.bossChaseTimer = Math.max(0, (npc.bossChaseTimer ?? 0) - dt * 1.8);
        }
      }

      // Unprovoked pursuit leash: regular pursuers lose interest; night stalkers also disengage if player swims far
      const isActivelyEngaging =
        npc.aiState === 'stalk' ||
        npc.aiState === 'kite' ||
        npc.aiState === 'orbit';
      if (
        this.mode === 'playing' &&
        isActivelyEngaging &&
        npc.provokedTimer <= 0 &&
        !isTitan &&
        !isMidGiant &&
        !isSpikedHerb &&
        !isBoss
      ) {
        npc.aggroTimer += dt;
        const maxChase = isNightStalker
          ? 7.5
          : npc.archetype === 'ranged_spitter'
            ? spitterParams.maxUnprovokedChaseSec
            : 5.8;
        if (npc.aggroTimer >= maxChase || distToP > sightRange * 1.08) {
          npc.aggroTimer = 0;
          npc.disengageTimer = isNightStalker ? 3.8 : 5.5;
          npc.aiState = 'wander';
          npc.lungeDirX = -dirToPX;
          npc.lungeDirY = -dirToPY;
        }
      } else if (distToP > sightRange) {
        npc.aggroTimer = Math.max(0, npc.aggroTimer - dt * 1.5);
      }

      let moveX = Math.cos(npc.angle);
      let moveY = Math.sin(npc.angle);
      let moveMag = 0.52;
      let speedMult = enemyProfile.predatorSpeedMult;

      const playerShelterStatus = evaluateStripShelterStatus(targetX, targetY, targetRadius, this.shelterStrips);
      const playerShelter = playerShelterStatus.inShelter;

      // Local Predator-Prey Ecosystem (strictly scoped to an active bubble around the player for smooth FPS!)
      const ecoBubble = Math.max(920, 620 / Math.max(0.32, this.camera.zoom));
      const inLocalEco = distToP < ecoBubble;
      const isPredatorNpc =
        !isSpikedHerb &&
        npc.archetype !== 'grazer' &&
        !isBoss &&
        !isTitan;

      let preyTarget: NpcMicrobe | null = null;
      let preyDist = Math.min(440, npc.radius * 12.5);
      if (
        inLocalEco &&
        isPredatorNpc &&
        npc.aiState !== 'windup' &&
        npc.aiState !== 'line_charge'
      ) {
        // Hunt nearby herbivores if they are closer than the player (or player is hidden in shelter)
        const preferHerbivoreCutoff =
          playerShelter || distToP > sightRange * 0.92
            ? preyDist
            : Math.min(preyDist, distToP * 0.85);
        for (let j = 0; j < this.npcs.length; j++) {
          const cand = this.npcs[j];
          if (cand.id === npc.id || cand.koTimer > 0) continue;
          const isHerbPrey =
            cand.archetype === 'grazer' ||
            (cand.archetype === 'spiked_herbivore' && npc.radius >= cand.radius * 0.88);
          if (!isHerbPrey) continue;
          const dCand = Math.hypot(cand.x - npc.x, cand.y - npc.y);
          if (dCand < preferHerbivoreCutoff && dCand < preyDist) {
            preyDist = dCand;
            preyTarget = cand;
          }
        }
      }

      if (preyTarget && this.mode === 'playing') {
        const pdx = preyTarget.x - npc.x;
        const pdy = preyTarget.y - npc.y;
        const plen = Math.max(1, Math.hypot(pdx, pdy));
        const pnx = pdx / plen;
        const pny = pdy / plen;
        npc.aiState = 'stalk';
        moveX = pnx;
        moveY = pny;
        moveMag = 0.86;
        speedMult = Math.max(0.74, enemyProfile.predatorSpeedMult * 0.94);

        // Predator physically bites and carves eraser wounds out of nearby herbivores!
        if (plen < npc.radius + preyTarget.radius * 1.06 && npc.attackCooldown <= 0) {
          npc.attackCooldown = 0.78;
          npc.biteAnim = 0.95;
          const biteDmg = Math.max(10, Math.round(npc.stats.biteDamage * 0.85));
          preyTarget.hp -= biteDmg;
          preyTarget.hitFlash = 0.95;
          preyTarget.hurtCooldown = 0.4;
          const hitAngleOnPrey = Math.atan2(npc.y - preyTarget.y, npc.x - preyTarget.x);
          preyTarget.wounds = addBiteWound(preyTarget.wounds, preyTarget.angle, hitAngleOnPrey);
          preyTarget.vx += pnx * 85;
          preyTarget.vy += pny * 85;
          npc.vx -= pnx * 35;
          npc.vy -= pny * 35;
          for (let k = 0; k < 4; k++) {
            const a = Math.random() * Math.PI * 2;
            this.spawnParticle(
              preyTarget.x - pnx * preyTarget.radius * 0.5,
              preyTarget.y - pny * preyTarget.radius * 0.5,
              Math.cos(a) * 58,
              Math.sin(a) * 58,
              2.6,
              0.42,
              preyTarget.morphology.primaryColor,
              'glow'
            );
          }
          if (preyTarget.hp <= 0) {
            preyTarget.koTimer = 0.1;
            npc.hp = Math.min(npc.maxHp, npc.hp + npc.maxHp * 0.14);
            const dropCount = Math.min(3, Math.max(2, Math.round(preyTarget.radius / 18)));
            for (let m = 0; m < dropCount; m++) {
              const a = (m / dropCount) * Math.PI * 2 + Math.random() * 0.5;
              this.spawnNutrient(
                preyTarget.x + Math.cos(a) * preyTarget.radius * 0.45,
                preyTarget.y + Math.sin(a) * preyTarget.radius * 0.45,
                'meat'
              );
            }
          }
        }
      } else if (this.mode === 'playing' && distToP < sightRange && npc.disengageTimer <= 0) {
        if (isSpikedHerb) {
          if (isSmallerPrey) {
            npc.aiState = 'flee';
            moveX = -dirToPX;
            moveY = -dirToPY;
            moveMag = 0.75;
            speedMult = 0.52;
          } else {
            npc.aiState = 'wander';
            if (npc.aiTimer <= 0) {
              npc.aiTimer = 3.2 + Math.random() * 3.0;
              const a = npc.angle + (Math.random() - 0.5) * 1.1;
              npc.lungeDirX = Math.cos(a);
              npc.lungeDirY = Math.sin(a);
            }
            moveX = npc.lungeDirX;
            moveY = npc.lungeDirY;
            moveMag = 0.45;
            speedMult = 0.42;
          }
        } else if (
          npc.archetype === 'grazer' ||
          (isSmallerPrey && !isChargerLike && !isTitan && !isMidGiant && !isBoss)
        ) {
          npc.aiState = 'flee';
          moveX = -dirToPX;
          moveY = -dirToPY;
          moveMag = 0.85;
          speedMult = 0.78;
        } else if (npc.archetype === 'swift_sprinter') {
          if (npc.abilityCooldown <= 0 && distToP < npc.radius * 8.5) {
            npc.abilityCooldown = 3.8;
            const burst = 110 + this.progress.sizeTier * 18;
            npc.vx += dirToPX * burst;
            npc.vy += dirToPY * burst;
            npc.biteAnim = 0.6;
          }
          npc.aiState = 'stalk';
          const weave = Math.sin(this.simTime * 4.5 + npc.id) * 0.35;
          moveX = dirToPX - dirToPY * weave;
          moveY = dirToPY + dirToPX * weave;
          moveMag = 0.9;
          speedMult = 0.88;
        } else if (isChargerLike) {
          // WIND-UP & RECOIL, then HIGH-SPEED STRAIGHT LINE CHARGE!
          if (npc.aiState === 'windup') {
            npc.telegraphTimer -= dt;
            if (npc.telegraphTimer > npc.telegraphMax * 0.4) {
              npc.lungeDirX = dirToPX;
              npc.lungeDirY = dirToPY;
            }
            const targetAngle = Math.atan2(npc.lungeDirY, npc.lungeDirX);
            const diff = Math.atan2(Math.sin(targetAngle - npc.angle), Math.cos(targetAngle - npc.angle));
            npc.angle += diff * Math.min(1, dt * 14);
            npc.vx = -npc.lungeDirX * 58;
            npc.vy = -npc.lungeDirY * 58;
            npc.x += npc.vx * dt;
            npc.y += npc.vy * dt;
            npc.flagellaPhase += dt * 16;
            this.resolveCoralCaveCollisions(npc, false);
            if (npc.telegraphTimer <= 0) {
              npc.aiState = 'line_charge';
              npc.aiTimer = 0.56;
              const chargeSpeed = Math.max(225, (195 + this.progress.sizeTier * 30) * (npc.archetype === 'armored_rammer' ? 1.1 : 1.0));
              npc.vx = npc.lungeDirX * chargeSpeed;
              npc.vy = npc.lungeDirY * chargeSpeed;
              npc.biteAnim = 1.0;
              soundEngine.playDash();
            }
            this.resolvePlayerNpcInteraction(npc);
            continue;
          } else if (npc.aiState === 'line_charge') {
            npc.x += npc.vx * dt;
            npc.y += npc.vy * dt;
            npc.vx *= Math.exp(-1.25 * dt);
            npc.vy *= Math.exp(-1.25 * dt);
            npc.flagellaPhase += dt * 22;
            this.resolveCoralCaveCollisions(npc, false);
            if (Math.random() < 0.6) {
              this.spawnParticle(
                npc.x - npc.lungeDirX * npc.radius,
                npc.y - npc.lungeDirY * npc.radius,
                -npc.lungeDirX * 70,
                -npc.lungeDirY * 70,
                3,
                0.35,
                '#ffaa70',
                'spark'
              );
            }
            if (npc.aiTimer <= 0) {
              npc.aiState = 'stalk';
              npc.abilityCooldown = 3.5;
            }
            this.resolvePlayerNpcInteraction(npc);
            continue;
          } else if (distToP < npc.radius * 8.5 && distToP > npc.radius * 2.2 && npc.abilityCooldown <= 0) {
            npc.aiState = 'windup';
            npc.telegraphMax = 0.72;
            npc.telegraphTimer = 0.72;
            npc.lungeDirX = dirToPX;
            npc.lungeDirY = dirToPY;
            soundEngine.playTelegraph();
            continue;
          } else {
            npc.aiState = 'stalk';
            moveX = dirToPX;
            moveY = dirToPY;
            moveMag = 0.78;
            speedMult = 0.78;
          }
        } else if (npc.archetype === 'ranged_spitter') {
          const idealDist = Math.max(150, npc.radius * 5.2);
          npc.aiState = 'kite';
          if (distToP < idealDist * 0.72) {
            moveX = -dirToPX;
            moveY = -dirToPY;
            moveMag = 0.78;
          } else if (distToP > idealDist * 1.18) {
            moveX = dirToPX;
            moveY = dirToPY;
            moveMag = 0.62;
          } else {
            moveX = -dirToPY * npc.orbitDir;
            moveY = dirToPX * npc.orbitDir;
            moveMag = 0.58;
          }
          if (npc.abilityCooldown <= 0.58 && npc.abilityCooldown > 0) {
            npc.telegraphTimer = npc.abilityCooldown;
            npc.telegraphMax = 0.58;
          }
          if (npc.abilityCooldown <= 0 && distToP < sightRange * 0.96) {
            npc.abilityCooldown = spitterParams.fireCooldown;
            npc.telegraphTimer = 0;
            npc.biteAnim = 0.85;
            const shotSpd = spitterParams.projectileSpeed;
            const aimX = p.x + p.vx * 0.12 - npc.x;
            const aimY = p.y + p.vy * 0.12 - npc.y;
            const aimLen = Math.max(1, Math.hypot(aimX, aimY));
            this.projectiles.push({
              id: this.nextId++,
              fromPlayer: false,
              x: npc.x + (aimX / aimLen) * npc.radius * 1.05,
              y: npc.y + (aimY / aimLen) * npc.radius * 1.05,
              vx: (aimX / aimLen) * shotSpd,
              vy: (aimY / aimLen) * shotSpd,
              radius: Math.max(4.5, Math.min(15, npc.radius * 0.24)),
              damage: Math.round(7 * tierSpec.difficultyMult),
              life: 1.75,
              maxLife: 1.75,
              color: '#e57dff',
            });
            soundEngine.playSpit();
          }
        } else if (npc.archetype === 'toxic_kiter') {
          const idealDist = npc.radius * 4.4;
          npc.aiState = 'kite';
          if (distToP < idealDist) {
            moveX = -dirToPX;
            moveY = -dirToPY;
            moveMag = 0.85;
            if (npc.abilityCooldown <= 0) {
              npc.abilityCooldown = 4.8;
              this.poisonClouds.push({
                x: npc.x - Math.cos(npc.angle) * npc.radius,
                y: npc.y - Math.sin(npc.angle) * npc.radius,
                vx: -dirToPX * 20,
                vy: -dirToPY * 20,
                radius: npc.radius * 0.72,
                maxRadius: npc.radius * 2.25,
                life: 4.5,
                maxLife: 4.5,
                fromPlayer: false,
                damagePerSec: Math.round(8.5 * tierSpec.difficultyMult),
              });
            }
          } else {
            moveX = -dirToPY * npc.orbitDir;
            moveY = dirToPX * npc.orbitDir;
            moveMag = 0.65;
          }
        } else if (npc.archetype === 'electric_orbiter') {
          npc.aiState = 'orbit';
          const tangentX = -dirToPY * npc.orbitDir;
          const tangentY = dirToPX * npc.orbitDir;
          const pull = distToP > npc.radius * 3.8 ? 0.55 : -0.25;
          moveX = tangentX + dirToPX * pull;
          moveY = tangentY + dirToPY * pull;
          const l = Math.hypot(moveX, moveY) || 1;
          moveX /= l;
          moveY /= l;
          moveMag = 0.82;

          if (distToP < npc.radius * 4.2 && npc.abilityCooldown <= 0) {
            npc.abilityCooldown = 5.6;
            this.shockWaves.push({
              x: npc.x,
              y: npc.y,
              radius: npc.radius * 0.6,
              maxRadius: npc.radius * 4.0,
              life: 0.42,
              maxLife: 0.42,
              fromPlayer: false,
              color: '#7ef0ff',
            });
            soundEngine.playShockCharge();
            if (
              distToP < npc.radius * 4.0 + p.radius &&
              p.invulnTimer <= 0 &&
              p.dodgeTimer <= 0 &&
              p.shockChargeTimer <= 0 &&
              !playerShelter
            ) {
              p.shockChargeTimer = ELECTRIC_STUN_DELAY_SEC;
              p.shockChargeMax = ELECTRIC_STUN_DELAY_SEC;
              p.shockChargeDamage = Math.round(10 * tierSpec.difficultyMult);
              this.addPopup(p.x, p.y - p.radius - 12, 'ТОК! 0.8с...', '#8cf6ff');
            }
          }
        } else if (isAbyssalHunter || isNightStalker) {
          // Diverse Hunter AI: fast sprinters, ranged spitters, electric shockers, toxic venom hunters, & armored bruisers!
          const hv = npc.hunterVariant ?? (isAbyssalHunter ? 'spitter' : 'fast');
          const baseMult = isNightStalker ? nightProfile.stalkerSpeedMult : 0.84;
          const dmgMult = isNightStalker ? nightProfile.stalkerDamageMult : 1.0;

          if (hv === 'spitter') {
            const idealDist = Math.max(165, npc.radius * 5.0);
            npc.aiState = 'kite';
            if (distToP < idealDist * 0.72) {
              moveX = -dirToPX;
              moveY = -dirToPY;
              moveMag = 0.74;
            } else if (distToP > idealDist * 1.15) {
              moveX = dirToPX;
              moveY = dirToPY;
              moveMag = 0.72;
            } else {
              moveX = -dirToPY * npc.orbitDir;
              moveY = dirToPX * npc.orbitDir;
              moveMag = 0.66;
            }
            speedMult = baseMult * 0.92;
            if (npc.abilityCooldown <= 0 && distToP < Math.max(320, npc.radius * 8.5)) {
              npc.abilityCooldown = 3.2;
              npc.biteAnim = 0.8;
              const shotSpd = spitterParams.projectileSpeed * 1.04;
              this.projectiles.push({
                id: this.nextId++,
                fromPlayer: false,
                x: npc.x + dirToPX * npc.radius,
                y: npc.y + dirToPY * npc.radius,
                vx: dirToPX * shotSpd,
                vy: dirToPY * shotSpd,
                radius: Math.max(6, Math.min(16, npc.radius * 0.19)),
                damage: Math.round(8.5 * tierSpec.difficultyMult * dmgMult),
                life: 1.7,
                maxLife: 1.7,
                color: '#8cf8ff',
              });
              soundEngine.playSpit();
            }
          } else if (hv === 'shocker') {
            npc.aiState = 'orbit';
            const tangentX = -dirToPY * npc.orbitDir;
            const tangentY = dirToPX * npc.orbitDir;
            const pull = distToP > npc.radius * 3.5 ? 0.65 : -0.15;
            moveX = tangentX + dirToPX * pull;
            moveY = tangentY + dirToPY * pull;
            const l = Math.hypot(moveX, moveY) || 1;
            moveX /= l;
            moveY /= l;
            moveMag = 0.82;
            speedMult = baseMult * 0.94;
            if (distToP < npc.radius * 4.1 && npc.abilityCooldown <= 0) {
              npc.abilityCooldown = 5.4;
              this.shockWaves.push({
                x: npc.x,
                y: npc.y,
                radius: npc.radius * 0.6,
                maxRadius: npc.radius * 3.8,
                life: 0.4,
                maxLife: 0.4,
                fromPlayer: false,
                color: '#7ef0ff',
              });
              soundEngine.playShockCharge();
              if (
                distToP < npc.radius * 3.8 + p.radius &&
                p.invulnTimer <= 0 &&
                p.dodgeTimer <= 0 &&
                p.shockChargeTimer <= 0 &&
                !playerShelter
              ) {
                p.shockChargeTimer = ELECTRIC_STUN_DELAY_SEC;
                p.shockChargeMax = ELECTRIC_STUN_DELAY_SEC;
                p.shockChargeDamage = Math.round(9.5 * tierSpec.difficultyMult * dmgMult);
                this.addPopup(p.x, p.y - p.radius - 12, 'ТОК ОХОТНИКА!', '#8cf6ff');
              }
            }
          } else if (hv === 'venom') {
            npc.aiState = 'stalk';
            const weave = Math.sin(this.simTime * 4.4 + npc.id) * 0.34;
            moveX = dirToPX - dirToPY * weave;
            moveY = dirToPY + dirToPX * weave;
            moveMag = 0.84;
            speedMult = baseMult * 0.94;
            if (npc.abilityCooldown <= 0 && distToP < npc.radius * 5.2) {
              npc.abilityCooldown = 4.6;
              this.poisonClouds.push({
                x: npc.x - Math.cos(npc.angle) * npc.radius * 0.8,
                y: npc.y - Math.sin(npc.angle) * npc.radius * 0.8,
                vx: dirToPX * 45,
                vy: dirToPY * 45,
                radius: npc.radius * 0.68,
                maxRadius: npc.radius * 2.15,
                life: 4.2,
                maxLife: 4.2,
                fromPlayer: false,
                damagePerSec: Math.round(8 * tierSpec.difficultyMult * dmgMult),
              });
              soundEngine.playSpit();
            }
          } else if (hv === 'bruiser') {
            npc.aiState = 'stalk';
            moveX = dirToPX;
            moveY = dirToPY;
            moveMag = 0.82;
            speedMult = baseMult * 0.84;
            if (npc.abilityCooldown <= 0 && distToP < Math.max(200, npc.radius * 6.0)) {
              npc.abilityCooldown = 3.8;
              const ram = (115 + this.progress.sizeTier * 16) * baseMult;
              npc.vx += dirToPX * ram;
              npc.vy += dirToPY * ram;
              npc.biteAnim = 0.9;
            }
          } else {
            // 'fast' nimble hunter (toned down so upper stages remain dodgeable!)
            npc.aiState = 'stalk';
            const weave = Math.sin(this.simTime * 4.8 + npc.id) * 0.26;
            moveX = dirToPX - dirToPY * weave;
            moveY = dirToPY + dirToPX * weave;
            moveMag = 0.9;
            speedMult = baseMult;
            if (npc.abilityCooldown <= 0 && distToP < Math.max(210, npc.radius * 6.5)) {
              npc.abilityCooldown = 3.4;
              const leap = (105 + this.progress.sizeTier * 16) * baseMult;
              npc.vx += dirToPX * leap;
              npc.vy += dirToPY * leap;
              npc.biteAnim = 0.8;
            }
          }
        } else if (isMidGiant) {
          if (isSmallerPrey) {
            npc.aiState = 'flee';
            moveX = -dirToPX;
            moveY = -dirToPY;
            moveMag = 0.72;
            speedMult = 0.5;
          } else if (distToP < npc.radius * 3.8) {
            npc.aiState = 'stalk';
            moveX = dirToPX;
            moveY = dirToPY;
            moveMag = 0.65;
            speedMult = 0.48;
          } else {
            npc.aiState = 'wander';
            if (npc.aiTimer <= 0) {
              npc.aiTimer = 2.8 + Math.random() * 2.5;
              const a = npc.angle + (Math.random() - 0.5) * 1.2;
              npc.lungeDirX = Math.cos(a);
              npc.lungeDirY = Math.sin(a);
            }
            moveX = npc.lungeDirX;
            moveY = npc.lungeDirY;
            moveMag = 0.45;
            speedMult = 0.36;
          }
        } else if (isBoss) {
          const enraged = npc.hp < npc.maxHp * 0.5;
          npc.aiState = 'stalk';
          moveX = dirToPX;
          moveY = dirToPY;
          moveMag = enraged ? 0.94 : 0.84;
          speedMult = (0.98 + (this.progress.sizeTier - 4) * 0.05) * (enraged ? 1.16 : 1.0);

          if (npc.abilityCooldown <= 0 && distToP < Math.max(300, npc.radius * 6.0)) {
            npc.abilityCooldown = enraged ? 2.6 : 3.7;
            const style = npc.bossStyle ?? 'berserker';
            if (style === 'electric') {
              this.shockWaves.push({
                x: npc.x,
                y: npc.y,
                radius: npc.radius * 0.7,
                maxRadius: npc.radius * 3.6,
                life: 0.45,
                maxLife: 0.45,
                fromPlayer: false,
                color: '#7ef0ff',
              });
              soundEngine.playShockCharge();
              if (
                distToP < npc.radius * 3.6 + p.radius &&
                p.invulnTimer <= 0 &&
                p.dodgeTimer <= 0 &&
                p.shockChargeTimer <= 0 &&
                !playerShelter
              ) {
                p.shockChargeTimer = ELECTRIC_STUN_DELAY_SEC;
                p.shockChargeMax = ELECTRIC_STUN_DELAY_SEC;
                p.shockChargeDamage = Math.round(14 * tierSpec.difficultyMult);
                this.addPopup(p.x, p.y - p.radius - 12, 'РАЗРЯД БОССА!', '#8cf6ff');
              }
            } else if (style === 'toxic') {
              for (let c = -1; c <= 1; c++) {
                const a = Math.atan2(dirToPY, dirToPX) + c * 0.48;
                this.poisonClouds.push({
                  x: npc.x + Math.cos(a) * npc.radius * 0.8,
                  y: npc.y + Math.sin(a) * npc.radius * 0.8,
                  vx: Math.cos(a) * 85,
                  vy: Math.sin(a) * 85,
                  radius: npc.radius * 0.45,
                  maxRadius: npc.radius * 1.45,
                  life: 4.5,
                  maxLife: 4.5,
                  fromPlayer: false,
                  damagePerSec: Math.round(10 * tierSpec.difficultyMult),
                });
              }
              soundEngine.playSpit();
            } else if (style === 'spiked_fish' || style === 'apex_amphibian') {
              const burst = (155 + this.progress.sizeTier * 24) * (enraged ? 1.15 : 1.0);
              npc.vx += dirToPX * burst;
              npc.vy += dirToPY * burst;
              npc.biteAnim = 1.0;
              const baseAngle = Math.atan2(dirToPY, dirToPX);
              const shotSpd = spitterParams.projectileSpeed * 1.12;
              for (let s = -1; s <= 1; s++) {
                const a = baseAngle + s * 0.28;
                this.projectiles.push({
                  id: this.nextId++,
                  fromPlayer: false,
                  x: npc.x + Math.cos(a) * npc.radius,
                  y: npc.y + Math.sin(a) * npc.radius,
                  vx: Math.cos(a) * shotSpd,
                  vy: Math.sin(a) * shotSpd,
                  radius: Math.max(8, Math.min(20, npc.radius * 0.14)),
                  damage: Math.round(11 * tierSpec.difficultyMult),
                  life: 1.85,
                  maxLife: 1.85,
                  color: npc.morphology.accentColor,
                });
              }
              soundEngine.playDash();
            } else {
              const burst = (175 + this.progress.sizeTier * 24) * (enraged ? 1.18 : 1.0);
              npc.vx += dirToPX * burst;
              npc.vy += dirToPY * burst;
              npc.biteAnim = 1.0;
              soundEngine.playDash();
            }
          }
        } else if (isTitan) {
          if (isSmallerPrey) {
            npc.aiState = 'flee';
            moveX = -dirToPX;
            moveY = -dirToPY;
            moveMag = 0.65;
            speedMult = 0.42;
          } else if (distToP < npc.radius * 3.4) {
            npc.aiState = 'stalk';
            moveX = dirToPX;
            moveY = dirToPY;
            moveMag = 0.6;
            speedMult = 0.38;
          } else {
            npc.aiState = 'wander';
            if (npc.aiTimer <= 0) {
              npc.aiTimer = 3.4 + Math.random() * 3.0;
              const a = npc.angle + (Math.random() - 0.5) * 0.9;
              npc.lungeDirX = Math.cos(a);
              npc.lungeDirY = Math.sin(a);
            }
            moveX = npc.lungeDirX;
            moveY = npc.lungeDirY;
            moveMag = 0.4;
            speedMult = 0.28;
          }
        }
      } else {
        // Wander / Return-Home / Herbivore local ecosystem behavior (flee predators & graze edible plants!)
        let handledLocalGrazer = false;
        if (npc.archetype === 'grazer' && inLocalEco) {
          // Flee nearest chasing predator in the local bubble!
          let nearestPred: NpcMicrobe | null = null;
          let nearestPredDist = 230;
          for (let j = 0; j < this.npcs.length; j++) {
            const other = this.npcs[j];
            if (
              other.id === npc.id ||
              other.koTimer > 0 ||
              other.archetype === 'grazer' ||
              other.archetype === 'spiked_herbivore' ||
              other.archetype === 'mate_cell'
            ) {
              continue;
            }
            const dOther = Math.hypot(other.x - npc.x, other.y - npc.y);
            if (dOther < nearestPredDist) {
              nearestPredDist = dOther;
              nearestPred = other;
            }
          }
          if (nearestPred) {
            const fx = npc.x - nearestPred.x;
            const fy = npc.y - nearestPred.y;
            const fl = Math.max(1, Math.hypot(fx, fy));
            moveX = fx / fl;
            moveY = fy / fl;
            moveMag = 0.85;
            speedMult = 0.78;
            npc.aiState = 'flee';
            handledLocalGrazer = true;
          } else {
            // Swim to and graze nearby multi-bite aquatic bushes!
            let bestPlant: EdiblePlant | null = null;
            let bestPlantDist = 290;
            for (const plant of this.ediblePlants) {
              if (plant.bitesRemaining <= 0) continue;
              const dp = Math.hypot(plant.x - npc.x, plant.y - npc.y);
              if (dp < bestPlantDist) {
                bestPlantDist = dp;
                bestPlant = plant;
              }
            }
            if (bestPlant) {
              const px = bestPlant.x - npc.x;
              const py = bestPlant.y - npc.y;
              const pl = Math.max(1, Math.hypot(px, py));
              moveX = px / pl;
              moveY = py / pl;
              moveMag = pl > npc.radius + bestPlant.radius * 0.7 ? 0.56 : 0.15;
              speedMult = 0.52;
              npc.aiState = 'wander';
              handledLocalGrazer = true;
              if (pl < npc.radius + bestPlant.radius * 0.92 && bestPlant.biteCooldown <= 0 && npc.attackCooldown <= 0) {
                const grazed = biteEdiblePlant(bestPlant, true);
                if (grazed.ate) {
                  npc.biteAnim = 0.75;
                  npc.attackCooldown = 1.4;
                  npc.hp = Math.min(npc.maxHp, npc.hp + 8);
                }
              }
            }
          }
        }

        if (!handledLocalGrazer) {
          if (isBoss && distBossHome > npc.radius * 2.6) {
            const hx = bossHomeX - npc.x;
            const hy = bossHomeY - npc.y;
            const hl = Math.max(1, Math.hypot(hx, hy));
            moveX = hx / hl;
            moveY = hy / hl;
            moveMag = 0.56;
            speedMult = 0.66;
          } else if (npc.disengageTimer > 0) {
            moveX = npc.lungeDirX;
            moveY = npc.lungeDirY;
            moveMag = 0.42;
          } else {
            if (npc.aiTimer <= 0) {
              npc.aiTimer = 1.8 + Math.random() * 2.6;
              const randAngle = npc.angle + (Math.random() - 0.5) * (isTitan || isSpikedHerb ? 1.0 : 1.8);
              npc.lungeDirX = Math.cos(randAngle);
              npc.lungeDirY = Math.sin(randAngle);
            }
            moveX = npc.lungeDirX;
            moveY = npc.lungeDirY;
            moveMag = isTitan || isSpikedHerb ? 0.4 : 0.46;
          }
          npc.aiState = 'wander';
        }
      }

      this.applyNpcSteering(npc, moveX, moveY, moveMag, dt, speedMult);
      this.resolveCoralCaveCollisions(npc, false);

      // Physical collision with player's green plant-leaf shelter strips (3..7 upgradeable hits, SILENT — no alarms/sounds/popups!)
      const canAttackStrip =
        npc.archetype !== 'grazer' &&
        npc.archetype !== 'spiked_herbivore';
      for (let sIdx = this.shelterStrips.length - 1; sIdx >= 0; sIdx--) {
        const strip = this.shelterStrips[sIdx];
        if (strip.hp <= 0) continue;
        const hit = intersectCircleWithStrip(npc.x, npc.y, npc.radius, strip);
        if (hit.hit) {
          npc.x += hit.nx * hit.overlap;
          npc.y += hit.ny * hit.overlap;
          const vn = npc.vx * hit.nx + npc.vy * hit.ny;
          if (vn < 0) {
            npc.vx -= hit.nx * vn * 1.25;
            npc.vy -= hit.ny * vn * 1.25;
          }
          if (canAttackStrip && this.mode === 'playing' && npc.attackCooldown <= 0) {
            npc.attackCooldown = isBoss || isNightStalker ? 0.92 : 1.05;
            npc.biteAnim = 0.9;
            const res = hitShelterStrip(strip);
            this.callbacks.onCoopShelterDamage?.(strip.id, res.remainingHp, res.broken);
            // Quiet leaf chip particles only — zero audio alarms, zero popups, zero toasts!
            for (let k = 0; k < (res.broken ? 9 : 4); k++) {
              const a = Math.random() * Math.PI * 2;
              this.spawnParticle(
                hit.closestX,
                hit.closestY,
                Math.cos(a) * (res.broken ? 78 : 44),
                Math.sin(a) * (res.broken ? 78 : 44),
                3.0,
                0.45,
                '#7ef5a8',
                'glow'
              );
            }
          }
        }
      }

      this.resolvePlayerNpcInteraction(npc);
    }
  }

  private applyNpcSteering(
    npc: NpcMicrobe,
    dirX: number,
    dirY: number,
    mag: number,
    dt: number,
    speedMult: number
  ): void {
    const enemyProfile = getStratumEnemyProfile(this.progress.sizeTier);
    const nightProfile = getNightThreatProfile(this.progress.sizeTier);
    const desiredAngle = Math.atan2(dirY, dirX);
    const angleDiff = Math.atan2(Math.sin(desiredAngle - npc.angle), Math.cos(desiredAngle - npc.angle));
    const maxTurn =
      npc.archetype === 'mega_titan'
        ? 0.72 + Math.max(0, this.progress.sizeTier - 2) * 0.14
        : npc.archetype === 'spiked_herbivore'
          ? 0.9
          : npc.archetype === 'mid_giant'
            ? 1.15 + Math.max(0, this.progress.sizeTier - 2) * 0.16
            : npc.archetype === 'ranged_spitter'
              ? 2.2
              : npc.archetype === 'night_stalker' || npc.archetype === 'abyssal_hunter'
                ? 3.4
                : npc.archetype === 'stratum_boss'
                  ? 2.4
                  : npc.stats.turnRate * 0.9;
    npc.angularVel = Math.max(-maxTurn, Math.min(maxTurn, angleDiff * 3.9));
    npc.angle += npc.angularVel * dt;

    let cap: number;
    if (npc.archetype === 'mega_titan') {
      cap =
        (npc.aiState === 'stalk' ? GIANT_MAX_SPEED.megaTitanChase : GIANT_MAX_SPEED.megaTitanPatrol) *
        enemyProfile.giantSpeedMult;
    } else if (npc.archetype === 'mid_giant') {
      cap =
        (npc.aiState === 'stalk' ? GIANT_MAX_SPEED.midGiantChase : GIANT_MAX_SPEED.midGiantPatrol) *
        enemyProfile.giantSpeedMult;
    } else if (npc.archetype === 'spiked_herbivore') {
      cap = GIANT_MAX_SPEED.spikedHerbivore * Math.max(1, enemyProfile.giantSpeedMult * 0.78);
    } else if (npc.archetype === 'ranged_spitter') {
      cap = getSpitterParamsForStratum(this.progress.sizeTier).maxSpeed;
    } else if (npc.archetype === 'night_stalker' || npc.archetype === 'abyssal_hunter') {
      const variantSpeedScale =
        npc.hunterVariant === 'fast'
          ? 1.0
          : npc.hunterVariant === 'bruiser'
            ? 0.84
            : 0.92;
      cap = Math.min(
        this.stats.stratumSpeedCap * (0.83 + Math.max(0, this.progress.sizeTier - 4) * 0.025) * variantSpeedScale,
        npc.stats.maxSpeed * Math.min(1.16, nightProfile.stalkerSpeedMult) * variantSpeedScale
      );
    } else if (npc.archetype === 'stratum_boss') {
      const bossEnrage = npc.hp < npc.maxHp * 0.5 ? 1.14 : 1.0;
      cap = this.stats.stratumSpeedCap * (0.78 + Math.max(0, this.progress.sizeTier - 4) * 0.03) * bossEnrage;
    } else {
      cap = Math.min(
        this.stats.stratumSpeedCap * (0.82 + Math.max(0, this.progress.sizeTier - 2) * 0.025),
        npc.stats.maxSpeed * speedMult
      );
    }

    // Fleeing prey & organ-carriers are strictly capped slower than the player so you can catch them!
    if (npc.aiState === 'flee') {
      const hasLockedOrgan = Boolean(
        npc.unlockDrop && !this.progress.unlockedOrgans.includes(npc.unlockDrop)
      );
      cap = Math.min(cap, this.stats.maxSpeed * (hasLockedOrgan ? 0.72 : 0.8));
    }

    const thrust = cap * mag;
    npc.vx += Math.cos(npc.angle) * thrust * 2.5 * dt;
    npc.vy += Math.sin(npc.angle) * thrust * 2.5 * dt;

    const drag = Math.exp(-2.35 * dt);
    npc.vx *= drag;
    npc.vy *= drag;

    const curSpd = Math.hypot(npc.vx, npc.vy);
    if (curSpd > cap) {
      npc.vx = (npc.vx / curSpd) * cap;
      npc.vy = (npc.vy / curSpd) * cap;
    }

    npc.x += npc.vx * dt;
    npc.y += npc.vy * dt;
    npc.flagellaPhase += dt * (4.2 + (curSpd / 160) * 11);
  }

  private resolvePlayerNpcInteraction(npc: NpcMicrobe): void {
    if (this.mode !== 'playing' || npc.koTimer > 0) return;
    const p = this.player;
    if (p.dodgeTimer > 0) return;

    const dx = npc.x - p.x;
    const dy = npc.y - p.y;
    const dist = Math.hypot(dx, dy);
    const minDist = p.radius + npc.radius;
    if (dist >= minDist || dist < 0.001) return;

    const nx = dx / dist;
    const ny = dy / dist;

    // 1. Check if player swallows a smaller microbe whole (including Titans once you outgrow them!)
    const mouthDot = Math.cos(p.angle) * nx + Math.sin(p.angle) * ny;
    if (mouthDot > 0.05 && canSwallowMicrobeWhole(p.radius, npc.radius, this.stats.diet)) {
      this.killNpc(npc, true);
      return;
    }

    // 2. Check if a colossal predator deals massive chomp when much larger
    const npcForwardDot = Math.cos(npc.angle) * -nx + Math.sin(npc.angle) * -ny;

    // 3. Separate overlapping bodies cleanly based on mass ratio
    const massP = p.radius * p.radius * this.stats.totalMass;
    const massN = npc.radius * npc.radius * npc.stats.totalMass;
    const totalMass = massP + massN;
    const overlap = minDist - dist;
    p.x -= nx * overlap * (massN / totalMass);
    p.y -= ny * overlap * (massN / totalMass);
    npc.x += nx * overlap * (massP / totalMass);
    npc.y += ny * overlap * (massP / totalMass);

    // 4. Mass-weighted elastic bounce impulse — prevents sticky machine-gun contact!
    const isAnyGiant =
      npc.archetype === 'mega_titan' ||
      npc.archetype === 'mid_giant' ||
      npc.archetype === 'spiked_herbivore';
    const recoil = computeElasticRecoil({
      nx,
      ny,
      massA: massP,
      massB: massN,
      vxA: p.vx,
      vyA: p.vy,
      vxB: npc.vx,
      vyB: npc.vy,
      restitution: isAnyGiant ? 0.85 : 0.78,
      minBounceSpeed: isAnyGiant ? 260 : 195,
    });
    p.vx += recoil.dvxA;
    p.vy += recoil.dvyA;
    npc.vx += recoil.dvxB;
    npc.vy += recoil.dvyB;

    // 5. Player melee / spike / tentacle / limb hit (cooldown-gated + deep eraser bite chunk!)
    const playerHasOffensiveFront =
      mouthDot > -0.15 ||
      this.stats.spikeDamage > 0 ||
      this.stats.tentacleDamage > 0 ||
      this.stats.limbDamage > 0;
    if (playerHasOffensiveFront && p.attackCooldown <= 0 && npc.hurtCooldown <= 0) {
      p.attackCooldown = CONTACT_ATTACK_COOLDOWN_SEC;
      npc.hurtCooldown = 0.34;
      const baseAtk =
        Math.max(this.stats.biteDamage, this.stats.spikeDamage + this.stats.biteDamage * 0.52) +
        this.stats.tentacleDamage * 0.65 +
        this.stats.limbDamage * 0.85;
      const lungeBonus = p.dashActiveTimer > 0 ? 1.38 : 1.0;
      const dmg = computeCombatDamage(
        baseAtk * lungeBonus,
        p.radius,
        npc.radius,
        npc.stats.armor,
        recoil.closingSpeed
      );
      npc.hp -= dmg;
      npc.hitFlash = 1.0;
      npc.provokedTimer = 10;
      npc.disengageTimer = 0;
      if (this.coopRole !== 'solo') {
        this.callbacks.onCoopHitNpc?.(npc.id, dmg);
      }

      // Carve a deep eraser-style missing chunk right at the point of impact on the enemy!
      const npcImpactLocal = Math.atan2(-ny, -nx) - npc.angle;
      npc.wounds = addBiteWound(
        npc.wounds,
        npcImpactLocal,
        Math.min(0.85, (dmg / Math.max(16, npc.maxHp)) * 1.9 + 0.14)
      );

      // Grappling tentacle snares & slows fleeing prey!
      if (this.stats.tentacleDamage > 0) {
        npc.vx *= 0.55;
        npc.vy *= 0.55;
      }

      p.biteAnim = 0.95;
      this.hitstopTimer = p.dashActiveTimer > 0 ? 0.038 : 0.02;
      soundEngine.playHit(p.dashActiveTimer > 0);
      this.addPopup(npc.x, npc.y - npc.radius, `-${dmg}`, '#ffe68c');

      if (npc.hp <= 0) {
        this.killNpc(npc, false);
        return;
      }
    }

    // 6. Peaceful Spiked Herbivore defensive spike prick
    if (
      npc.archetype === 'spiked_herbivore' &&
      npc.attackCooldown <= 0 &&
      p.hurtCooldown <= 0 &&
      p.invulnTimer <= 0
    ) {
      npc.attackCooldown = 0.85;
      const rawSpike = computeCombatDamage(
        Math.max(12, npc.stats.spikeDamage * 0.55),
        npc.radius,
        p.radius,
        this.stats.armor,
        recoil.closingSpeed
      );
      const cappedSpike = capGiantContactDamage(rawSpike, p.maxHp, 'spiked_herbivore');
      this.damagePlayer(cappedSpike, -nx * 1.25, -ny * 1.25, false, Math.atan2(ny, nx));
      p.hurtCooldown = 0.72;
      this.addPopup(p.x, p.y - p.radius - 26, 'ШИПЫ!', '#d9ff9e');
      return;
    }

    // 7. Enemy counter-attack / ram
    const isHostile = npc.archetype !== 'grazer' && npc.archetype !== 'spiked_herbivore';
    if (isHostile && npc.attackCooldown <= 0 && p.hurtCooldown <= 0 && p.invulnTimer <= 0) {
      const chargingBonus = npc.aiState === 'line_charge' ? 1.55 : 1.0;
      const canHitFromAngle =
        npcForwardDot > -0.25 ||
        npc.stats.spikeDamage > 0 ||
        npc.archetype === 'mega_titan' ||
        npc.archetype === 'mid_giant';
      if (canHitFromAngle) {
        npc.attackCooldown =
          npc.archetype === 'mega_titan'
            ? 1.05
            : npc.archetype === 'mid_giant'
              ? 0.9
              : 0.68;
        const rawAtk = Math.max(npc.stats.biteDamage, npc.stats.spikeDamage) * chargingBonus;
        const rawDmg = computeCombatDamage(
          rawAtk * (npc.archetype === 'mega_titan' ? 1.08 : 0.88),
          npc.radius,
          p.radius,
          this.stats.armor,
          recoil.closingSpeed
        );
        const dmg =
          npc.archetype === 'mega_titan' || npc.archetype === 'mid_giant'
            ? capGiantContactDamage(rawDmg, p.maxHp, npc.archetype)
            : rawDmg;
        npc.biteAnim = 0.9;
        this.damagePlayer(
          dmg,
          -nx * (isAnyGiant ? 1.35 : 1),
          -ny * (isAnyGiant ? 1.35 : 1),
          false,
          Math.atan2(ny, nx)
        );
        if (isAnyGiant) {
          p.hurtCooldown = 0.82;
        }
      }
    }
  }

  private updateHazards(dt: number): void {
    const p = this.player;

    for (let i = this.poisonClouds.length - 1; i >= 0; i--) {
      const c = this.poisonClouds[i];
      c.life -= dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= Math.exp(-1.8 * dt);
      c.vy *= Math.exp(-1.8 * dt);
      const t = 1 - c.life / c.maxLife;
      c.radius = c.maxRadius * (0.35 + t * 0.65);

      if (c.life <= 0) {
        this.poisonClouds.splice(i, 1);
        continue;
      }

      if (this.mode !== 'playing') continue;

      if (c.fromPlayer) {
        for (const npc of this.npcs) {
          if (npc.koTimer > 0 || npc.archetype === 'mate_cell') continue;
          const d = Math.hypot(npc.x - c.x, npc.y - c.y);
          if (d < c.radius + npc.radius) {
            npc.hp -= c.damagePerSec * dt;
            npc.provokedTimer = 10;
            npc.disengageTimer = 0;
            npc.vx *= Math.exp(-2.8 * dt);
            npc.vy *= Math.exp(-2.8 * dt);
            if (Math.random() < 0.08) {
              npc.hitFlash = 0.5;
            }
            if (npc.hp <= 0) {
              this.killNpc(npc, false);
            }
          }
        }
      } else {
        const d = Math.hypot(p.x - c.x, p.y - c.y);
        const playerInShelter = evaluateStripShelterStatus(p.x, p.y, p.radius, this.shelterStrips).inShelter;
        if (d < c.radius + p.radius && p.invulnTimer <= 0 && p.dodgeTimer <= 0 && !playerInShelter) {
          p.hp = Math.max(1, p.hp - c.damagePerSec * dt);
          p.vx *= Math.exp(-1.9 * dt);
          p.vy *= Math.exp(-1.9 * dt);
        }
      }
    }

    for (let i = this.shockWaves.length - 1; i >= 0; i--) {
      const s = this.shockWaves[i];
      s.life -= dt;
      const t = 1 - s.life / s.maxLife;
      s.radius = s.maxRadius * t;
      if (s.life <= 0) {
        this.shockWaves.splice(i, 1);
      }
    }
  }

  private maintainEcosystem(): void {
    // On MQTT Co-op clients, Host authoritatively spawns/syncs foods & NPCs via world/snapshot
    if (this.coopRole === 'client') return;
    const p = this.player;
    const despawnDist = Math.max(1350, p.radius * 46);
    const spawnMin = Math.max(420, p.radius * 14);
    const spawnMax = Math.max(1100, p.radius * 36);

    for (let i = this.nutrients.length - 1; i >= 0; i--) {
      if (Math.sqrt(this.minSqDistToCoopPlayers(this.nutrients[i].x, this.nutrients[i].y)) > despawnDist) {
        this.nutrients.splice(i, 1);
      }
    }
    while (this.nutrients.length < 66) {
      const anchor = this.pickCoopSpawnAnchor();
      const a = Math.random() * Math.PI * 2;
      const d = spawnMin * 0.72 + Math.random() * (spawnMax - spawnMin * 0.72);
      this.spawnNutrient(
        anchor.x + Math.cos(a) * d,
        anchor.y + Math.sin(a) * d,
        Math.random() < 0.28 ? 'meat' : 'plant'
      );
    }

    const giantDespawnDist = Math.max(2700, despawnDist * 1.95);
    const tier = this.progress.sizeTier;
    const enemyProfile = getStratumEnemyProfile(tier);
    const nightProfile = getNightThreatProfile(tier);
    const dayInfo = getDayCycleInfo(this.dayTime);
    const isNightHunt = dayInfo.phase === 'night';

    if (this.mode === 'playing' && dayInfo.phase !== this.lastDayPhase) {
      if (dayInfo.phase === 'night') {
        this.showToast(
          tier >= 4
            ? `НОЧЬ НА СЛОЕ ${tier}! Вышли ${nightProfile.stalkerQuota} быстрых ночных охотника — стройте укрытие [B]!`
            : 'Наступила ночь — в водах рыщут ночные хищники! Постройте укрытие из полосок [B].',
          4.4
        );
      } else if (dayInfo.phase === 'dawn' && this.lastDayPhase === 'night') {
        this.showToast('Рассвет! Ночные охотники отступают в глубину.', 3.0);
      }
      this.lastDayPhase = dayInfo.phase;
    }

    let titanCount = 0;
    let midGiantCount = 0;
    let spikedHerbCount = 0;
    let nightStalkerCount = 0;
    let hasActiveBoss = false;

    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.archetype === 'mate_cell') continue;
      if (n.archetype === 'night_stalker' && !isNightHunt && dayInfo.phase !== 'dusk') {
        // Despawn night stalkers when morning arrives
        this.npcs.splice(i, 1);
        continue;
      }
      const isGiant =
        n.archetype === 'mega_titan' ||
        n.archetype === 'mid_giant' ||
        n.archetype === 'spiked_herbivore' ||
        n.archetype === 'stratum_boss';
      const limitDist = isGiant ? giantDespawnDist : despawnDist * 1.25;
      if (Math.sqrt(this.minSqDistToCoopPlayers(n.x, n.y)) > limitDist) {
        this.npcs.splice(i, 1);
        continue;
      }
      if (n.archetype === 'mega_titan') titanCount++;
      else if (n.archetype === 'mid_giant') midGiantCount++;
      else if (n.archetype === 'spiked_herbivore') spikedHerbCount++;
      else if (n.archetype === 'night_stalker') nightStalkerCount++;
      else if (n.archetype === 'stratum_boss') hasActiveBoss = true;
    }

    // Exact giant ecosystem gradation — all respawn FAR AWAY from players!
    while (titanCount < ECOSYSTEM_GIANT_QUOTAS.megaTitans) {
      const anchor = this.pickCoopSpawnAnchor();
      const a = Math.random() * Math.PI * 2;
      const d = Math.max(GIANT_SPAWN_MIN_DIST.megaTitan, spawnMin * 2.2) + Math.random() * 520;
      this.spawnMegaTitan(anchor.x + Math.cos(a) * d, anchor.y + Math.sin(a) * d);
      titanCount++;
    }

    while (midGiantCount < ECOSYSTEM_GIANT_QUOTAS.midGiants) {
      const anchor = this.pickCoopSpawnAnchor();
      const a = Math.random() * Math.PI * 2;
      const d = Math.max(GIANT_SPAWN_MIN_DIST.midGiant, spawnMin * 1.65) + Math.random() * 480;
      this.spawnMidGiant(anchor.x + Math.cos(a) * d, anchor.y + Math.sin(a) * d);
      midGiantCount++;
    }

    while (spikedHerbCount < ECOSYSTEM_GIANT_QUOTAS.spikedHerbivores) {
      const anchor = this.pickCoopSpawnAnchor();
      const a = Math.random() * Math.PI * 2;
      const d = Math.max(GIANT_SPAWN_MIN_DIST.spikedHerbivore, spawnMin * 1.55) + Math.random() * 440;
      this.spawnSpikedHerbivore(anchor.x + Math.cos(a) * d, anchor.y + Math.sin(a) * d);
      spikedHerbCount++;
    }

    // Stratum Bosses spawn after Stage 3 (Strata 4, 5, 6, 7, 8)!
    if (
      this.mode === 'playing' &&
      tier >= 4 &&
      !hasActiveBoss &&
      !this.defeatedBossTiers.has(tier) &&
      getStratumBossSpec(tier)
    ) {
      const anchor = this.pickCoopSpawnAnchor();
      const a = Math.random() * Math.PI * 2;
      const d = Math.max(760, spawnMin * 1.55) + Math.random() * 340;
      this.spawnStratumBoss(tier, anchor.x + Math.cos(a) * d, anchor.y + Math.sin(a) * d);
    }

    // Fierce Night Stalker swarm — especially intense from Stage 4+!
    if (this.mode === 'playing' && isNightHunt) {
      while (nightStalkerCount < nightProfile.stalkerQuota) {
        const anchor = this.pickCoopSpawnAnchor();
        const a = Math.random() * Math.PI * 2;
        const d = Math.max(460, spawnMin * 0.95) + Math.random() * 360;
        this.spawnNightStalker(anchor.x + Math.cos(a) * d, anchor.y + Math.sin(a) * d);
        nightStalkerCount++;
      }
    }

    const coopSpreadBonus =
      this.coopRole === 'host' &&
      this.coopPeers.some((peer) => Math.hypot(peer.x - p.x, peer.y - p.y) > 800)
        ? 6
        : 0;
    const effectiveTargetNpcCount = Math.min(46, enemyProfile.targetNpcCount + coopSpreadBonus);
    while (this.npcs.length < effectiveTargetNpcCount) {
      const anchor = this.pickCoopSpawnAnchor();
      const a = Math.random() * Math.PI * 2;
      const d = spawnMin + Math.random() * (spawnMax - spawnMin);
      this.spawnScaledNpc(anchor.x + Math.cos(a) * d, anchor.y + Math.sin(a) * d);
    }

    for (let i = this.fossils.length - 1; i >= 0; i--) {
      if (Math.hypot(this.fossils[i].x - p.x, this.fossils[i].y - p.y) > despawnDist * 1.15) {
        this.fossils.splice(i, 1);
      }
    }
    while (this.fossils.length < 3) {
      const a = Math.random() * Math.PI * 2;
      const d = spawnMin + Math.random() * (spawnMax - spawnMin);
      this.spawnFossil(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
    }

    // Keep multi-bite aquatic plants stocked around the player
    for (let i = this.ediblePlants.length - 1; i >= 0; i--) {
      if (Math.hypot(this.ediblePlants[i].x - p.x, this.ediblePlants[i].y - p.y) > despawnDist * 1.45) {
        this.ediblePlants.splice(i, 1);
      }
    }
    if (this.ediblePlants.length < 12) {
      const needed = 14 - this.ediblePlants.length;
      const fresh = generateEdiblePlants(needed, spawnMax, Math.floor(this.simTime * 100) + this.nextId++);
      for (const pl of fresh) {
        const a = Math.random() * Math.PI * 2;
        const d = spawnMin * 0.8 + Math.random() * (spawnMax - spawnMin * 0.6);
        pl.x = p.x + Math.cos(a) * d;
        pl.y = p.y + Math.sin(a) * d;
        this.ediblePlants.push(pl);
      }
    }
  }

  private updateParticles(dt: number): void {
    for (const part of this.particles) {
      if (!part.active) continue;
      part.life -= dt;
      if (part.life <= 0) {
        part.active = false;
        continue;
      }
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vx *= Math.exp(-2.2 * dt);
      part.vy *= Math.exp(-2.2 * dt);
    }
  }

  private updatePopups(dt: number): void {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y += pop.vy * dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
      }
    }
  }

  // ==================== HUD TELEMETRY ====================

  private emitHudSnapshot(): void {
    const p = this.player;
    if (typeof document !== 'undefined' && document.body) {
      const activeNpcs = this.npcs
        .filter((n) => n.koTimer <= 0 && n.archetype !== 'mate_cell')
        .sort((a, b) => a.id - b.id);
      document.body.dataset.coopRole = this.coopRole;
      document.body.dataset.npcIds = activeNpcs.map((n) => n.id).join(',');
      document.body.dataset.npcSig = activeNpcs
        .slice(0, 6)
        .map((n) => `${n.id}:${n.archetype}:${Math.round(n.x / 40)}:${Math.round(n.y / 40)}`)
        .join('|');
    }
    const tierSpec = getSizeTierForBiomass(this.progress.biomass);
    const radarRange = Math.max(this.stats.radarRange, p.radius * 18);
    const radarBlips: HudTelemetrySnapshot['radarBlips'] = [];
    let threatWarning = false;
    let mateNearby = false;

    for (const npc of this.npcs) {
      const dx = npc.x - p.x;
      const dy = npc.y - p.y;
      const d = Math.hypot(dx, dy);
      if (npc.archetype === 'mate_cell') {
        mateNearby = true;
      }
      if (
        (npc.aiState === 'windup' ||
          npc.aiState === 'line_charge' ||
          npc.archetype === 'mega_titan' ||
          npc.archetype === 'mid_giant') &&
        d < Math.max(340, p.radius * 8 + npc.radius * 1.8)
      ) {
        threatWarning = true;
      }
      if (d <= radarRange) {
        const isPredator =
          npc.archetype !== 'grazer' &&
          npc.archetype !== 'spiked_herbivore' &&
          npc.archetype !== 'mate_cell';
        const kind =
          npc.archetype === 'mate_cell'
            ? 'mate'
            : npc.archetype === 'stratum_boss'
              ? 'boss'
              : npc.archetype === 'night_stalker'
                ? 'night_stalker'
                : npc.archetype === 'mega_titan'
                  ? 'titan'
                  : npc.archetype === 'mid_giant'
                    ? 'mid_giant'
                    : npc.archetype === 'spiked_herbivore'
                      ? 'spiked_herbivore'
                      : isPredator && npc.radius >= p.radius * 0.82
                        ? 'predator'
                        : 'prey';
        radarBlips.push({
          dx: dx / radarRange,
          dy: dy / radarRange,
          kind,
        });
      }
    }

    // Remote Co-op teammates on Bio-Radar!
    for (const peer of this.coopPeers) {
      const dx = peer.x - p.x;
      const dy = peer.y - p.y;
      const d = Math.hypot(dx, dy);
      const clampedScale = d > radarRange ? radarRange / d : 1;
      radarBlips.push({
        dx: (dx * clampedScale) / radarRange,
        dy: (dy * clampedScale) / radarRange,
        kind: 'ally',
      });
    }

    // Collectible floating Organ DNA Shards on Bio-Radar!
    for (const drop of this.organDrops) {
      const dx = drop.x - p.x;
      const dy = drop.y - p.y;
      if (Math.hypot(dx, dy) <= radarRange) {
        radarBlips.push({
          dx: dx / radarRange,
          dy: dy / radarRange,
          kind: 'organ_shard',
        });
      }
    }

    for (const f of this.fossils) {
      const dx = f.x - p.x;
      const dy = f.y - p.y;
      if (Math.hypot(dx, dy) <= radarRange) {
        radarBlips.push({
          dx: dx / radarRange,
          dy: dy / radarRange,
          kind: 'fossil',
        });
      }
    }

    // Coral Caves & Plant Shelter Strips on Bio-Radar!
    for (const cave of this.caves) {
      const dx = cave.centerX - p.x;
      const dy = cave.centerY - p.y;
      if (Math.hypot(dx, dy) <= radarRange * 1.15) {
        const clamped = Math.min(1, radarRange / Math.max(1, Math.hypot(dx, dy)));
        radarBlips.push({
          dx: (dx * clamped) / radarRange,
          dy: (dy * clamped) / radarRange,
          kind: 'cave',
        });
      }
    }

    for (const s of this.shelterStrips) {
      const dx = s.x - p.x;
      const dy = s.y - p.y;
      if (Math.hypot(dx, dy) <= radarRange * 1.15) {
        const clamped = Math.min(1, radarRange / Math.max(1, Math.hypot(dx, dy)));
        radarBlips.push({
          dx: (dx * clamped) / radarRange,
          dy: (dy * clamped) / radarRange,
          kind: 'shelter',
        });
      }
    }

    let foodCount = 0;
    for (const n of this.nutrients) {
      if (foodCount >= 22) break;
      const dx = n.x - p.x;
      const dy = n.y - p.y;
      if (Math.hypot(dx, dy) <= radarRange) {
        radarBlips.push({
          dx: dx / radarRange,
          dy: dy / radarRange,
          kind: n.kind,
        });
        foodCount++;
      }
    }

    const dayInfo = getDayCycleInfo(this.dayTime);
    const shelterStatus = evaluateStripShelterStatus(p.x, p.y, p.radius, this.shelterStrips);
    // Silent shelter policy: never raise alarm banners or audio notifications on shelter hits
    const anyShelterUnderAttack = false;
    const bossNpc = this.npcs.find((n) => n.archetype === 'stratum_boss' && n.koTimer <= 0);
    const nightStalkerCount = this.npcs.filter(
      (n) => n.archetype === 'night_stalker' && n.koTimer <= 0
    ).length;

    this.callbacks.onHudUpdate({
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      trailingHp: Math.round(p.trailingHp),
      energy: Math.round(p.energy),
      maxEnergy: p.maxEnergy,
      dna: this.progress.dna,
      biomass: Math.round(this.progress.biomass),
      sizeTier: tierSpec.tier,
      tierLabel: tierSpec.label,
      stratumName: tierSpec.stratumName,
      micronsLabel: tierSpec.micronsLabel,
      evolutionProgress: this.progress.evolutionProgress,
      readyForLand: this.progress.readyForLand,
      diet: this.stats.diet,
      controlTier: this.stats.controlTier,
      speedDisplay: Math.round(Math.hypot(p.vx, p.vy)),
      speedPenaltyPct: this.stats.speedPenaltyPct,
      dashCooldownRatio: p.dashCooldown / p.dashMaxCooldown,
      dodgeCooldownRatio: p.dodgeCooldown / p.dodgeMaxCooldown,
      isDodging: p.dodgeTimer > 0,
      spitCooldownRatio: p.spitCooldown / p.spitMaxCooldown,
      poisonCooldownRatio: p.poisonCooldown / p.poisonMaxCooldown,
      electricCooldownRatio: p.electricCooldown / p.electricMaxCooldown,
      hasSpitter: this.stats.hasSpitter,
      hasPoison: this.stats.hasPoison,
      hasElectric: this.stats.hasElectric,
      hasReflexWarning: this.stats.hasReflexWarning,
      threatWarning,
      playerShockCharging: p.shockChargeTimer > 0,
      playerStunned: p.stunTimer > 0,
      mateNearby,
      unlockedOrganCount: this.progress.unlockedOrgans.length,
      totalOrganCount: TOTAL_ORGAN_COUNT,
      plantFibers: this.progress.plantFibers,
      fatigue: Math.round(p.fatigue),
      isSleeping: p.isSleeping,
      inShelter: shelterStatus.inShelter,
      buildMode: this.buildMode,
      nearbyStripCount: shelterStatus.nearbyStripCount,
      shelterHp: shelterStatus.avgIntegrityPct,
      shelterMaxHp: SHELTER_MAX_HP,
      shelterUnderAttack: anyShelterUnderAttack,
      dayPhase: dayInfo.phase,
      dayPhaseLabel: dayInfo.phaseLabel,
      clockText: dayInfo.clockText,
      needsBreathing: requiresSurfaceBreathing(this.progress.sizeTier),
      oxygen: Math.round(p.oxygen),
      maxOxygen: p.maxOxygen,
      isSurfaced: p.isSurfaced,
      woundCount: p.wounds.length,
      visionClarityPct: Math.round(this.stats.visionClarity * 100),
      morphStage: getMorphStageForTier(this.progress.sizeTier),
      activeBoss: bossNpc
        ? {
            name: bossNpc.bossName ?? 'Босс слоя',
            title: bossNpc.bossTitle ?? '',
            hp: Math.max(0, Math.round(bossNpc.hp)),
            maxHp: Math.round(bossNpc.maxHp),
          }
        : null,
      nightStalkerCount,
      toastText: this.toastText,
      radarBlips,
      cellsConsumed: this.progress.cellsConsumed,
      nutrientsConsumed: this.progress.nutrientsConsumed,
      predatorsDefeated: this.progress.predatorsDefeated,
    });
  }

  // ==================== RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Pre-rasterized Stratum-aware water gradient + vignette bitmap
    if (this.bgBitmap) {
      ctx.drawImage(this.bgBitmap, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#072434';
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Soft underwater sunbeam caustics (modulated by Day/Night sunlight!)
    const dayInfo = getDayCycleInfo(this.dayTime);
    if (dayInfo.sunlight > 0.08) {
      ctx.save();
      const causticAlpha = (0.032 + (this.progress.sizeTier - 1) * 0.008) * dayInfo.sunlight;
      ctx.fillStyle = `rgba(110, 232, 230, ${causticAlpha.toFixed(3)})`;
      for (let i = 0; i < 4; i++) {
        const sway = Math.sin(this.simTime * 0.35 + i * 1.7) * 85;
        const bx = w * (0.14 + i * 0.25) + sway;
        ctx.beginPath();
        ctx.moveTo(bx - 42, 0);
        ctx.lineTo(bx + 54, 0);
        ctx.lineTo(bx + 175, h);
        ctx.lineTo(bx + 25, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Deep abyssal parallax leviathan silhouettes
    this.renderParallaxBackground(ctx, w, h);

    // Camera transform with subtle trauma shake
    const shakeMag = this.trauma * this.trauma * 10;
    const shakeX = (Math.random() - 0.5) * 2 * shakeMag;
    const shakeY = (Math.random() - 0.5) * 2 * shakeMag;

    ctx.save();
    ctx.translate(w * 0.5 + shakeX, h * 0.5 + shakeY);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // 4. Subtle microscope scale grid
    this.renderMicroscopeGrid(ctx, w, h);

    // 5. Branching Coral Reef Caves, Edible Aquatic Plants & Plant-Fiber Shelters
    this.renderCoralCaves(ctx);
    this.renderEdiblePlants(ctx);
    this.renderPlantShelters(ctx);

    // 6. Poison clouds & shock waves
    this.renderHazards(ctx);

    // 7. Chemoreceptor food & organ shard trails
    if (this.stats.chemoRange > 0 && this.mode === 'playing') {
      this.renderChemoSenseLines(ctx);
    }

    // 8. Nutrients, Fossils, Collectible Organ DNA Shards & Severed Debris
    this.renderNutrients(ctx);
    this.renderFossils(ctx);
    this.renderOrganDrops(ctx);
    this.renderSeverDebris(ctx);

    // 9. NPC Microbes
    this.renderNpcs(ctx);

    // 10. Remote Co-op Teammates & Ping Beacons
    this.renderCoopPeers(ctx);
    this.renderCoopPings(ctx);

    // 11. Bio-Projectiles
    this.renderProjectiles(ctx);

    // 12. Player Cell (with bite wounds, sleep Zzz, and surface breach ripples!)
    if (this.player.defeatDelayTimer <= 0) {
      const p = this.player;
      const curSpd = Math.hypot(p.vx, p.vy);
      const speedRatio = Math.min(1.6, curSpd / Math.max(120, this.stats.maxSpeed));
      const worldMouse = this.mouseActive
        ? this.screenToWorld(this.mouseScreenX, this.mouseScreenY)
        : null;
      const lookAngle = worldMouse ? Math.atan2(worldMouse.y - p.y, worldMouse.x - p.x) : p.angle;

      // Sunlit surface water ripples when surfaced for air!
      if (p.surfaceTransition > 0.05) {
        ctx.save();
        for (let ring = 0; ring < 2; ring++) {
          const phase = (this.simTime * 1.1 + ring * 0.5) % 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * (1.2 + phase * 1.35), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 250, 200, ${(1 - phase) * 0.55 * p.surfaceTransition})`;
          ctx.lineWidth = 2.6 / this.camera.zoom;
          ctx.stroke();
        }
        ctx.restore();
      }

      if (p.dodgeTimer > 0 && this.mode === 'playing') {
        ctx.save();
        const dodgePulse = p.dodgeTimer;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (1.35 + (1 - dodgePulse) * 0.45), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(140, 248, 255, ${(0.45 + dodgePulse * 0.45).toFixed(3)})`;
        ctx.lineWidth = 3.0 / this.camera.zoom;
        ctx.stroke();
        ctx.restore();
      }

      if (p.invulnTimer > 0 && this.mode === 'playing') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 1.46, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(130, 245, 255, ${0.26 + Math.sin(this.simTime * 10) * 0.16})`;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.restore();
      }

      const dodgeLiftScale = p.dodgeTimer > 0 ? 1 + Math.sin(p.dodgeTimer * Math.PI) * 0.16 : 1;
      const surfScale = (1 + p.surfaceTransition * 0.14) * dodgeLiftScale;
      renderOrganicCell(ctx, {
        x: p.x,
        y: p.y,
        angle: p.angle,
        radius: p.radius * surfScale,
        morphology: this.morphology,
        time: this.simTime,
        flagellaPhase: p.flagellaPhase,
        speedRatio,
        angularVelocity: p.angularVel,
        biteAnim: p.biteAnim,
        hitFlash: p.hitFlash,
        shockCharge: p.shockChargeTimer > 0 ? 1 - p.shockChargeTimer / p.shockChargeMax : 0,
        stunned: p.stunTimer > 0 ? 1 : 0,
        lookTargetAngle: lookAngle,
        isPlayer: true,
        scaleX: p.scaleX,
        scaleY: p.scaleY,
        wounds: p.wounds,
        isSleeping: p.isSleeping,
        morphStage: getMorphStageForTier(this.progress.sizeTier),
      });
    }

    // 13. Pooled particles & popups
    this.renderParticles(ctx);
    this.renderPopups(ctx);

    ctx.restore();

    // 13.5 Progressive Eye Vision Blur-to-Full-Screen Optics (small clear circle -> 100% sharp as eyes evolve!)
    this.renderVisionClarityOverlay(ctx, w, h, dayInfo);

    // 14. Day/Night atmospheric lighting, surface sheen, and shelter-breach / low-oxygen vignette
    this.renderAtmosphereAndSurfaceOverlay(ctx, w, h, dayInfo);

    // 15. Off-screen directional markers for Co-op teammates & Mate cell
    this.renderOffscreenPointers(ctx, w, h);

    ctx.restore();
  }

  private renderParallaxBackground(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    for (const lev of this.leviathans) {
      const sx = ((lev.x - this.camera.x * lev.depth) % (w + 600) + (w + 600)) % (w + 600) - 300;
      const sy = ((lev.y - this.camera.y * lev.depth) % (h + 500) + (h + 500)) % (h + 500) - 250;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(lev.angle);
      ctx.fillStyle = 'rgba(3, 18, 28, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 0, lev.scale * 0.65, lev.scale * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(4, 24, 36, 0.32)';
      ctx.lineWidth = lev.scale * 0.12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-lev.scale * 0.55, 0);
      ctx.quadraticCurveTo(
        -lev.scale * 0.95,
        Math.sin(lev.phase) * lev.scale * 0.28,
        -lev.scale * 1.45,
        Math.sin(lev.phase - 1.2) * lev.scale * 0.36
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.lineCap = 'round';
    for (const strand of this.algae) {
      const sx = ((strand.x - this.camera.x * strand.depth) % (w + 300) + (w + 300)) % (w + 300) - 150;
      const sy = ((strand.y - this.camera.y * strand.depth) % (h + 300) + (h + 300)) % (h + 300) - 150;
      const sway = Math.sin(this.simTime * 1.2 + strand.phase) * 18;
      ctx.strokeStyle = strand.hue;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + sway, sy - strand.length * 0.5, sx - sway * 0.6, sy - strand.length);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderMicroscopeGrid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const step = Math.max(120, Math.round(this.player.radius * 5.2 / 40) * 40);
    const halfW = (w * 0.55) / this.camera.zoom;
    const halfH = (h * 0.55) / this.camera.zoom;
    const startX = Math.floor((this.camera.x - halfW) / step) * step;
    const endX = this.camera.x + halfW;
    const startY = Math.floor((this.camera.y - halfH) / step) * step;
    const endY = this.camera.y + halfH;

    ctx.strokeStyle = 'rgba(128, 224, 226, 0.05)';
    ctx.lineWidth = 1 / this.camera.zoom;
    ctx.beginPath();
    for (let gx = startX; gx <= endX; gx += step) {
      ctx.moveTo(gx, startY);
      ctx.lineTo(gx, endY);
    }
    for (let gy = startY; gy <= endY; gy += step) {
      ctx.moveTo(startX, gy);
      ctx.lineTo(endX, gy);
    }
    ctx.stroke();
  }

  private renderChemoSenseLines(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    ctx.save();
    ctx.setLineDash([5, 7]);
    ctx.lineWidth = 1.6 / this.camera.zoom;

    // Prioritize showing golden scent line to nearest collectible Organ DNA Shard!
    for (const drop of this.organDrops) {
      const d = Math.hypot(drop.x - p.x, drop.y - p.y);
      if (d <= this.stats.chemoRange * 1.5 && d > p.radius * 1.6) {
        ctx.strokeStyle = 'rgba(255, 228, 120, 0.5)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(drop.x, drop.y);
        ctx.stroke();
      }
    }

    let drawn = 0;
    for (const n of this.nutrients) {
      if (drawn >= 4) break;
      const edible =
        (n.kind === 'plant' && this.stats.canEatPlant) ||
        (n.kind === 'meat' && this.stats.canEatMeat);
      if (!edible) continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d <= this.stats.chemoRange && d > p.radius * 2) {
        ctx.strokeStyle =
          n.kind === 'meat' ? 'rgba(255, 162, 118, 0.25)' : 'rgba(130, 250, 178, 0.25)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(n.x, n.y);
        ctx.stroke();
        drawn++;
      }
    }
    ctx.restore();
  }

  private isInView(x: number, y: number, margin: number): boolean {
    const halfW = (this.viewportWidth * 0.5) / this.camera.zoom + margin;
    const halfH = (this.viewportHeight * 0.5) / this.camera.zoom + margin;
    return Math.abs(x - this.camera.x) <= halfW && Math.abs(y - this.camera.y) <= halfH;
  }

  private renderNutrients(ctx: CanvasRenderingContext2D): void {
    for (const n of this.nutrients) {
      if (!this.isInView(n.x, n.y, n.radius * 2.5)) continue;
      const pulse = 1 + Math.sin(n.pulsePhase) * 0.11;
      const r = n.radius * pulse;
      ctx.save();
      ctx.translate(n.x, n.y);

      if (n.kind === 'plant') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(110, 250, 160, 0.16)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = '#4ad67c';
        ctx.fill();
        ctx.strokeStyle = '#c4ffd8';
        ctx.lineWidth = Math.max(1.2, r * 0.18);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(-r * 0.25, -r * 0.25, r * 0.32, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(235, 255, 240, 0.65)';
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.48, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 128, 92, 0.18)';
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(r * 1.1, 0);
        ctx.quadraticCurveTo(r * 0.5, -r * 0.95, -r * 0.85, -r * 0.55);
        ctx.quadraticCurveTo(-r * 1.1, 0, -r * 0.75, r * 0.72);
        ctx.quadraticCurveTo(r * 0.45, r * 0.92, r * 1.1, 0);
        ctx.closePath();
        ctx.fillStyle = '#e85d4a';
        ctx.fill();
        ctx.strokeStyle = '#ffd1b8';
        ctx.lineWidth = Math.max(1.2, r * 0.16);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private renderOrganDrops(ctx: CanvasRenderingContext2D): void {
    for (const drop of this.organDrops) {
      const def = ORGAN_CATALOG[drop.organType];
      const pulse = 1 + Math.sin(drop.pulsePhase) * 0.14;
      ctx.save();
      ctx.translate(drop.x, drop.y);

      // Rotating golden DNA beacon ring
      ctx.beginPath();
      ctx.arc(0, 0, drop.radius * 1.65 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 224, 118, 0.65)';
      ctx.lineWidth = 2.2 / this.camera.zoom;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner glowing amber crystal core
      ctx.beginPath();
      ctx.arc(0, 0, drop.radius * 0.92, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 206, 78, 0.28)';
      ctx.fill();

      ctx.rotate(this.simTime * 1.4);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const rad = i % 2 === 0 ? drop.radius * 0.85 : drop.radius * 0.46;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffd666';
      ctx.fill();
      ctx.strokeStyle = '#fff9d6';
      ctx.lineWidth = 2 / this.camera.zoom;
      ctx.stroke();

      ctx.rotate(-this.simTime * 1.4);
      ctx.font = `700 ${Math.round(12 / Math.max(0.42, this.camera.zoom))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff1a8';
      ctx.fillText(`ДНК: ${def.name}`, 0, -drop.radius * 1.85);
      ctx.restore();
    }
  }

  private renderProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const proj of this.projectiles) {
      const ang = Math.atan2(proj.vy, proj.vx);
      ctx.save();
      ctx.translate(proj.x, proj.y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(-proj.radius * 0.6, 0, proj.radius * 1.6, proj.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.fillStyle = proj.color;
      ctx.globalAlpha = 0.35;
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, proj.radius * 1.2, proj.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = proj.color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderFossils(ctx: CanvasRenderingContext2D): void {
    for (const f of this.fossils) {
      if (!this.isInView(f.x, f.y, f.radius * 2)) continue;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);

      ctx.beginPath();
      const sides = 7;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const rad = f.radius * (i % 2 === 0 ? 1.04 : 0.84);
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = f.hitFlash > 0.2 ? '#fff0d6' : '#574a42';
      ctx.fill();
      ctx.strokeStyle = '#a89684';
      ctx.lineWidth = Math.max(2, f.radius * 0.1);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, f.radius * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 212, 92, 0.88)';
      ctx.fill();
      ctx.restore();

      if (f.hp < f.maxHp) {
        const bw = f.radius * 1.8;
        ctx.fillStyle = 'rgba(4, 15, 22, 0.7)';
        ctx.fillRect(f.x - bw * 0.5, f.y - f.radius - 12, bw, 5);
        ctx.fillStyle = '#f5cb5c';
        ctx.fillRect(f.x - bw * 0.5, f.y - f.radius - 12, bw * Math.max(0, f.hp / f.maxHp), 5);
      }
    }
  }

  private renderHazards(ctx: CanvasRenderingContext2D): void {
    for (const c of this.poisonClouds) {
      const alpha = Math.max(0, Math.min(1, c.life / c.maxLife));
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
      ctx.fillStyle = c.fromPlayer
        ? `rgba(116, 232, 94, ${alpha * 0.24})`
        : `rgba(190, 235, 72, ${alpha * 0.22})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(195, 255, 130, ${alpha * 0.45})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const s of this.shockWaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.strokeStyle = s.color ? s.color : `rgba(130, 240, 255, ${alpha * 0.85})`;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private renderNpcs(ctx: CanvasRenderingContext2D): void {
    for (const npc of this.npcs) {
      if (!this.isInView(npc.x, npc.y, npc.radius * 3.2)) continue;
      const spd = Math.hypot(npc.vx, npc.vy);
      const speedRatio = Math.min(1.5, spd / 160);
      const telegraph =
        (npc.aiState === 'windup' || npc.telegraphTimer > 0)
          ? Math.max(0, Math.min(1, 1 - npc.telegraphTimer / Math.max(0.05, npc.telegraphMax)))
          : 0;

      // Line Charger & Armored Rammer locked laser sight trajectory during windup!
      if ((npc.archetype === 'line_charger' || npc.archetype === 'armored_rammer') && npc.aiState === 'windup') {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 92, 74, ${0.35 + telegraph * 0.55})`;
        ctx.lineWidth = Math.max(2.5, npc.radius * 0.14);
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.moveTo(npc.x, npc.y);
        ctx.lineTo(
          npc.x + npc.lungeDirX * (npc.radius * 11),
          npc.y + npc.lungeDirY * (npc.radius * 11)
        );
        ctx.stroke();
        ctx.restore();
      }

      // Mate beacon ring
      if (npc.archetype === 'mate_cell') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(npc.x, npc.y, npc.radius * (1.7 + Math.sin(this.simTime * 5) * 0.2), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 224, 108, 0.78)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      // Reflex warning ring on big predators / Mega-Titans (peaceful spiked herbivores excluded from predator ring)
      const isDangerous =
        npc.archetype !== 'grazer' &&
        npc.archetype !== 'spiked_herbivore' &&
        npc.archetype !== 'mate_cell' &&
        npc.radius > this.player.radius * 1.25;
      if (
        (this.stats.hasReflexWarning || npc.archetype === 'mega_titan' || npc.archetype === 'mid_giant') &&
        isDangerous &&
        this.mode === 'playing'
      ) {
        const d = Math.hypot(npc.x - this.player.x, npc.y - this.player.y);
        if (d < Math.max(420, npc.radius * 5.2)) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(npc.x, npc.y, npc.radius * 1.18, 0, Math.PI * 2);
          ctx.strokeStyle =
            npc.archetype === 'mega_titan'
              ? 'rgba(255, 76, 66, 0.45)'
              : 'rgba(255, 132, 82, 0.36)';
          ctx.lineWidth = 2.4 / this.camera.zoom;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.restore();
        }
      }

      const hasUndiscoveredGene = Boolean(
        npc.unlockDrop && !this.progress.unlockedOrgans.includes(npc.unlockDrop)
      );

      renderOrganicCell(ctx, {
        x: npc.x,
        y: npc.y,
        angle: npc.angle,
        radius: npc.radius,
        morphology: npc.morphology,
        time: this.simTime + npc.id * 0.3,
        flagellaPhase: npc.flagellaPhase,
        speedRatio,
        angularVelocity: npc.angularVel,
        biteAnim: npc.biteAnim,
        hitFlash: npc.hitFlash,
        telegraph,
        shockCharge: npc.shockChargeTimer > 0 ? 1 - npc.shockChargeTimer / npc.shockChargeMax : 0,
        stunned: npc.stunTimer > 0 ? 1 : 0,
        lookTargetAngle: Math.atan2(this.player.y - npc.y, this.player.x - npc.x),
        wounds: npc.wounds,
        hasUndiscoveredGene,
        morphStage: npc.morphStage ?? 'cell',
        isBoss: npc.archetype === 'stratum_boss',
        isNightStalker: npc.archetype === 'night_stalker',
      });

      // Subtle readable labels for Bosses, Night Stalkers, and Giant archetypes
      if (
        npc.archetype === 'stratum_boss' ||
        npc.archetype === 'night_stalker' ||
        npc.archetype === 'mega_titan' ||
        npc.archetype === 'mid_giant' ||
        npc.archetype === 'spiked_herbivore'
      ) {
        const swallowable = canSwallowMicrobeWhole(this.player.radius, npc.radius, this.stats.diet);
        ctx.save();
        ctx.font = `700 ${Math.round(12.5 / Math.max(0.38, this.camera.zoom))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        if (npc.archetype === 'stratum_boss') {
          ctx.fillStyle = '#ff9885';
          ctx.fillText(
            `БОСС · ${npc.bossName ?? 'Гигант'}`,
            npc.x,
            npc.y - npc.radius - 20 / Math.max(0.4, this.camera.zoom)
          );
        } else if (npc.archetype === 'night_stalker') {
          ctx.fillStyle = '#e5a3ff';
          ctx.fillText(
            'НОЧНОЙ ОХОТНИК',
            npc.x,
            npc.y - npc.radius - 15 / Math.max(0.4, this.camera.zoom)
          );
        } else if (npc.archetype === 'mega_titan') {
          ctx.fillStyle = swallowable ? '#8cffc8' : '#ffb0a3';
          ctx.fillText(
            swallowable ? 'ЛЕВИАФАН · МОЖНО ПОГЛОТИТЬ!' : 'ЛЕВИАФАН-ГИГАНТ',
            npc.x,
            npc.y - npc.radius - 18 / Math.max(0.4, this.camera.zoom)
          );
        } else if (npc.archetype === 'mid_giant') {
          ctx.fillStyle = swallowable ? '#8cffc8' : '#ffc899';
          ctx.fillText(
            swallowable ? 'ГИГАНТ · МОЖНО ПОГЛОТИТЬ!' : 'ГЛУБИННЫЙ ХИЩНИК',
            npc.x,
            npc.y - npc.radius - 16 / Math.max(0.4, this.camera.zoom)
          );
        } else {
          ctx.fillStyle = swallowable ? '#9effc8' : '#c6f59e';
          ctx.fillText(
            swallowable ? 'ШИПОПАНЦИРНИК · МОЖНО СЪЕСТЬ!' : 'ШИПОПАНЦИРНИК · МИРНЫЙ (ШИПЫ)',
            npc.x,
            npc.y - npc.radius - 16 / Math.max(0.4, this.camera.zoom)
          );
        }
        ctx.restore();
      }

      // Clean HP bar when damaged
      if (npc.hp < npc.maxHp && npc.archetype !== 'mate_cell') {
        const bw = Math.max(36, npc.radius * 1.55);
        const bh = Math.max(4, 5 / Math.max(0.45, this.camera.zoom));
        const by = npc.y - npc.radius - 10 / Math.max(0.45, this.camera.zoom);
        ctx.fillStyle = 'rgba(4, 15, 22, 0.72)';
        ctx.fillRect(npc.x - bw * 0.5, by, bw, bh);
        ctx.fillStyle = '#ff6d63';
        ctx.fillRect(npc.x - bw * 0.5, by, bw * Math.max(0, npc.hp / npc.maxHp), bh);
      }
    }
  }

  private renderCoopPeers(ctx: CanvasRenderingContext2D): void {
    const zoomSafe = Math.max(0.4, this.camera.zoom);
    for (const entry of this.coopPeerRenderMap.values()) {
      const peer = entry.peer;
      const rx = entry.renderX;
      const ry = entry.renderY;
      const rad = Math.max(10, peer.size || 18);
      if (!this.isInView(rx, ry, rad * 3.5)) continue;

      // Ally halo ring (amber dashed shield when in Editor, soft cyan/player-color ring when active)
      ctx.save();
      if (!peer.alive) {
        ctx.globalAlpha = 0.42;
      }
      ctx.beginPath();
      ctx.arc(rx, ry, rad * (peer.inEditor ? 1.48 : 1.32), 0, Math.PI * 2);
      ctx.strokeStyle = peer.inEditor
        ? 'rgba(255, 227, 138, 0.85)'
        : peer.color
          ? `${peer.color}99`
          : 'rgba(110, 245, 255, 0.55)';
      ctx.lineWidth = (peer.inEditor ? 2.6 : 2.1) / this.camera.zoom;
      if (peer.inEditor) {
        ctx.setLineDash([7 / this.camera.zoom, 5 / this.camera.zoom]);
      }
      ctx.stroke();

      renderOrganicCell(ctx, {
        x: rx,
        y: ry,
        angle: entry.renderAngle,
        radius: rad,
        morphology: entry.morphology,
        time: this.simTime,
        flagellaPhase: this.simTime * (peer.inEditor ? 4 : 11),
        speedRatio: peer.inEditor ? 0.1 : Math.min(1.5, Math.hypot(peer.vx, peer.vy) / 160),
        angularVelocity: 0,
        biteAnim: peer.biteAnim,
        morphStage: getMorphStageForTier(peer.sizeTier || 1),
      });
      ctx.restore();

      // Nameplate, HP bar, and Editor / Stage 2 / Fallen status badge
      const fontSize = Math.round(12 / zoomSafe);
      const smallFont = Math.round(10 / zoomSafe);
      const topY = ry - rad - 14 / zoomSafe;
      ctx.save();
      ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = peer.color || '#9ef7ff';
      const displayName = peer.name || 'Союзник';
      ctx.fillText(displayName, rx, topY - 5 / zoomSafe);

      // Mini HP bar under ally name
      const bw = Math.max(42, rad * 1.45);
      const bh = Math.max(4, 4.5 / Math.max(0.45, this.camera.zoom));
      ctx.fillStyle = 'rgba(4, 16, 24, 0.78)';
      ctx.fillRect(rx - bw * 0.5, topY, bw, bh);
      const hpRatio = peer.alive ? Math.max(0, Math.min(1, peer.hp / Math.max(1, peer.maxHp))) : 0;
      ctx.fillStyle = hpRatio > 0.45 ? '#4ef2b8' : hpRatio > 0.2 ? '#ffd26b' : '#ff6f69';
      ctx.fillRect(rx - bw * 0.5, topY, bw * hpRatio, bh);

      // Status pill above nameplate: "В редакторе", "Погиб", or "Готов к Этапу 2"
      let badgeText: string | null = null;
      let badgeBg = 'rgba(20, 42, 54, 0.92)';
      let badgeFg = '#ffe38a';
      if (peer.inEditor) {
        badgeText = '✎ В редакторе';
        badgeBg = 'rgba(48, 36, 12, 0.94)';
        badgeFg = '#ffe38a';
      } else if (!peer.alive) {
        badgeText = 'Погиб · возрождение...';
        badgeBg = 'rgba(64, 18, 22, 0.92)';
        badgeFg = '#ffb0a8';
      } else if (peer.stage2Ready) {
        badgeText = '★ Готов к Этапу 2';
        badgeBg = 'rgba(18, 54, 42, 0.92)';
        badgeFg = '#9effc8';
      }

      if (badgeText) {
        ctx.font = `700 ${smallFont}px system-ui, sans-serif`;
        const tw = ctx.measureText(badgeText).width;
        const padX = 7 / zoomSafe;
        const boxH = 16 / zoomSafe;
        const boxY = topY - 22 / zoomSafe - boxH;
        ctx.fillStyle = badgeBg;
        ctx.fillRect(rx - tw * 0.5 - padX, boxY, tw + padX * 2, boxH);
        ctx.fillStyle = badgeFg;
        ctx.fillText(badgeText, rx, boxY + boxH * 0.76);
      }
      ctx.restore();
    }
  }

  private renderCoopPings(ctx: CanvasRenderingContext2D): void {
    for (const ping of this.coopPings) {
      const pulse = (this.simTime * 1.8) % 1;
      const r = (24 + pulse * 80) / Math.max(0.45, this.camera.zoom);
      ctx.save();
      ctx.beginPath();
      ctx.arc(ping.x, ping.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(110, 248, 255, ${(1 - pulse) * 0.85})`;
      ctx.lineWidth = 2.8 / this.camera.zoom;
      ctx.stroke();

      ctx.font = `700 ${Math.round(12 / Math.max(0.45, this.camera.zoom))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#b4fbff';
      ctx.fillText(`МАЯК · ${ping.fromName}`, ping.x, ping.y - 16 / Math.max(0.45, this.camera.zoom));
      ctx.restore();
    }
  }

  private renderOffscreenPointers(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    if (this.mode !== 'playing') return;
    const targets: Array<{ x: number; y: number; label: string; color: string }> = [];

    for (const entry of this.coopPeerRenderMap.values()) {
      targets.push({
        x: entry.renderX,
        y: entry.renderY,
        label: entry.peer.name,
        color: entry.peer.color || '#78f5ff',
      });
    }
    const mate = this.npcs.find((n) => n.archetype === 'mate_cell');
    if (mate) {
      targets.push({ x: mate.x, y: mate.y, label: 'Партнёр', color: '#ffe078' });
    }

    const pad = 42;
    for (const t of targets) {
      const sx = (t.x - this.camera.x) * this.camera.zoom + w * 0.5;
      const sy = (t.y - this.camera.y) * this.camera.zoom + h * 0.5;
      if (sx > pad && sx < w - pad && sy > pad && sy < h - pad) continue;

      const ang = Math.atan2(sy - h * 0.5, sx - w * 0.5);
      const ex = Math.max(pad, Math.min(w - pad, w * 0.5 + Math.cos(ang) * (w * 0.44)));
      const ey = Math.max(pad, Math.min(h - pad, h * 0.5 + Math.sin(ang) * (h * 0.44)));

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fillStyle = t.color;
      ctx.fill();
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (const part of this.particles) {
      if (!part.active) continue;
      const alpha = Math.max(0, part.life / part.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = part.color;
      ctx.beginPath();
      ctx.arc(part.x, part.y, part.radius * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private renderCoralCaves(ctx: CanvasRenderingContext2D): void {
    for (const cave of this.caves) {
      if (!this.isInView(cave.centerX, cave.centerY, cave.outerRadius * 1.55)) continue;

      ctx.save();
      // Shaded sandy-basalt reef bed underneath the branching coral labyrinth
      const floorGrad = ctx.createRadialGradient(
        cave.centerX,
        cave.centerY,
        cave.outerRadius * 0.12,
        cave.centerX,
        cave.centerY,
        cave.outerRadius * 1.12
      );
      floorGrad.addColorStop(0, 'rgba(4, 14, 24, 0.58)');
      floorGrad.addColorStop(0.68, 'rgba(11, 28, 42, 0.30)');
      floorGrad.addColorStop(1, 'rgba(11, 28, 42, 0)');
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.arc(cave.centerX, cave.centerY, cave.outerRadius * 1.12, 0, Math.PI * 2);
      ctx.fill();

      // Inner treasure chamber soft amber shimmer
      const chamberGrad = ctx.createRadialGradient(
        cave.chamberX,
        cave.chamberY,
        4,
        cave.chamberX,
        cave.chamberY,
        cave.outerRadius * 0.36
      );
      chamberGrad.addColorStop(0, 'rgba(255, 224, 118, 0.25)');
      chamberGrad.addColorStop(1, 'rgba(255, 224, 118, 0)');
      ctx.fillStyle = chamberGrad;
      ctx.beginPath();
      ctx.arc(cave.chamberX, cave.chamberY, cave.outerRadius * 0.36, 0, Math.PI * 2);
      ctx.fill();

      // Organic curving staghorn & sea-fan coral reef branches (zero circles!)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const b of cave.branches) {
        const palette =
          b.hue === 'staghorn_rose'
            ? { dark: '#4e1926', main: '#c9505e', hi: '#ffaba0', polyp: '#ffd9c7' }
            : b.hue === 'amber_fan'
              ? { dark: '#472512', main: '#cc7f3b', hi: '#ffc97d', polyp: '#ffe9b8' }
              : b.hue === 'reef_magenta'
                ? { dark: '#461a36', main: '#b84b86', hi: '#f59ed0', polyp: '#ffd9f0' }
                : { dark: '#14383b', main: '#2c8284', hi: '#7be3d9', polyp: '#c2fff8' };

        // Drop shadow under main coral ridge
        ctx.beginPath();
        ctx.moveTo(b.x1 + 3, b.y1 + 5);
        ctx.quadraticCurveTo(b.cx + 3, b.cy + 5, b.x2 + 3, b.y2 + 5);
        ctx.strokeStyle = 'rgba(2, 9, 16, 0.44)';
        ctx.lineWidth = b.thickness * 1.14;
        ctx.stroke();

        // Dark structural base
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.quadraticCurveTo(b.cx, b.cy, b.x2, b.y2);
        ctx.strokeStyle = palette.dark;
        ctx.lineWidth = b.thickness * 1.06;
        ctx.stroke();

        // Main living coral branch body
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.quadraticCurveTo(b.cx, b.cy, b.x2, b.y2);
        ctx.strokeStyle = palette.main;
        ctx.lineWidth = b.thickness * 0.78;
        ctx.stroke();

        // Sunlit dorsal ridge highlight
        ctx.beginPath();
        ctx.moveTo(b.x1 - 1.5, b.y1 - 1.5);
        ctx.quadraticCurveTo(b.cx - 1.5, b.cy - 1.5, b.x2 - 1.5, b.y2 - 1.5);
        ctx.strokeStyle = palette.hi;
        ctx.lineWidth = Math.max(2, b.thickness * 0.28);
        ctx.stroke();

        // Forked staghorn coral twigs growing off the ridge
        for (const tw of b.twigs) {
          ctx.beginPath();
          ctx.moveTo(tw.x1, tw.y1);
          ctx.lineTo(tw.x2, tw.y2);
          ctx.strokeStyle = palette.dark;
          ctx.lineWidth = tw.thickness * 1.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(tw.x1, tw.y1);
          ctx.lineTo(tw.x2, tw.y2);
          ctx.strokeStyle = palette.main;
          ctx.lineWidth = tw.thickness * 0.82;
          ctx.stroke();

          // Glowing coral tip bud
          ctx.beginPath();
          ctx.arc(tw.x2, tw.y2, Math.max(2.2, tw.thickness * 0.36), 0, Math.PI * 2);
          ctx.fillStyle = palette.polyp;
          ctx.fill();
        }

        // Tiny polyp buds along the coral curve
        for (let pIdx = 1; pIdx <= 3; pIdx++) {
          const t = pIdx / 4;
          const inv = 1 - t;
          const px = inv * inv * b.x1 + 2 * inv * t * b.cx + t * t * b.x2;
          const py = inv * inv * b.y1 + 2 * inv * t * b.cy + t * t * b.y2;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1.8, b.thickness * 0.13), 0, Math.PI * 2);
          ctx.fillStyle = palette.polyp;
          ctx.fill();
        }
      }

      // Entrance marker label
      const ex = cave.centerX + Math.cos(cave.entranceAngle) * (cave.outerRadius + 26);
      const ey = cave.centerY + Math.sin(cave.entranceAngle) * (cave.outerRadius + 26);
      ctx.font = `700 ${Math.round(11 / Math.max(0.45, this.camera.zoom))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 212, 160, 0.76)';
      ctx.fillText('КОРАЛЛОВАЯ ПЕЩЕРА', ex, ey);
      ctx.restore();
    }
  }

  private renderEdiblePlants(ctx: CanvasRenderingContext2D): void {
    for (const plant of this.ediblePlants) {
      if (!this.isInView(plant.x, plant.y, plant.radius * 2.2)) continue;
      ctx.save();
      ctx.translate(plant.x, plant.y);

      const sway = Math.sin(this.simTime * 1.9 + plant.swayPhase) * 0.16;
      const stemColor = plant.hue === 'emerald' ? '#1f7a52' : plant.hue === 'jade' ? '#2c8a5e' : '#257d6c';
      const leafColor = plant.hue === 'emerald' ? '#4de08c' : plant.hue === 'jade' ? '#58f0c8' : '#7cf296';
      const berryColor = plant.hue === 'emerald' ? '#a6ffb8' : plant.hue === 'jade' ? '#8affeb' : '#d8ff8a';

      // Soft root holdfast shadow
      ctx.beginPath();
      ctx.arc(0, 0, plant.radius * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(6, 28, 22, 0.45)';
      ctx.fill();

      // Draw each frond/stem around the bush; remaining bites have plump glowing berry tips!
      for (let i = 0; i < plant.maxBites; i++) {
        const baseAngle = (i / plant.maxBites) * Math.PI * 2 + plant.swayPhase * 0.35;
        const angle = baseAngle + sway * (i % 2 === 0 ? 1 : -0.8);
        const hasFrond = i < plant.bitesRemaining;
        const len = hasFrond ? plant.radius * (0.95 + (i % 3) * 0.12) : plant.radius * 0.38;
        const tipX = Math.cos(angle) * len;
        const tipY = Math.sin(angle) * len;
        const ctrlX = Math.cos(angle + 0.35) * len * 0.55;
        const ctrlY = Math.sin(angle + 0.35) * len * 0.55;

        // Curved aquatic stem
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
        ctx.strokeStyle = hasFrond ? stemColor : 'rgba(34, 88, 64, 0.55)';
        ctx.lineWidth = hasFrond ? Math.max(2.6, plant.radius * 0.13) : Math.max(1.6, plant.radius * 0.08);
        ctx.lineCap = 'round';
        ctx.stroke();

        if (hasFrond) {
          // Lush leaf blade + glowing edible pod
          ctx.save();
          ctx.translate(tipX, tipY);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.ellipse(0, 0, plant.radius * 0.28, plant.radius * 0.15, 0, 0, Math.PI * 2);
          ctx.fillStyle = leafColor;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(plant.radius * 0.08, 0, plant.radius * 0.11, 0, Math.PI * 2);
          ctx.fillStyle = berryColor;
          ctx.fill();
          ctx.restore();
        }
      }

      // Central rosette core
      ctx.beginPath();
      ctx.arc(0, 0, plant.radius * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = plant.bitesRemaining > 0 ? '#2fa86f' : '#1b543b';
      ctx.fill();

      // Subtle regrowth ring if fully grazed
      if (plant.bitesRemaining === 0 && plant.regrowTimer > 0) {
        const prog = Math.max(0, Math.min(1, 1 - plant.regrowTimer / 26));
        ctx.beginPath();
        ctx.arc(0, 0, plant.radius * 0.32, -Math.PI * 0.5, -Math.PI * 0.5 + prog * Math.PI * 2);
        ctx.strokeStyle = 'rgba(138, 255, 184, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawLeafStrip(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    length: number,
    thickness: number,
    hp: number,
    maxHp: number,
    underAttack: boolean,
    hitFlash: number,
    isGhost: boolean
  ): void {
    const halfLen = length * 0.5;
    const damageRatio = isGhost ? 0 : Math.max(0, Math.min(1, 1 - hp / Math.max(1, maxHp)));
    const damaged = !isGhost && hp < maxHp;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (isGhost) {
      ctx.globalAlpha = 0.62;
    }

    // Soft underwater shadow under placed strip
    if (!isGhost) {
      ctx.beginPath();
      ctx.roundRect(-halfLen, -thickness + 3, length, thickness * 2, thickness);
      ctx.fillStyle = 'rgba(2, 14, 10, 0.36)';
      ctx.fill();
    }

    // Woven green leaf plank body (natural organic wear when damaged — zero red alarm flash!)
    const leafGrad = ctx.createLinearGradient(0, -thickness, 0, thickness);
    if (isGhost && underAttack) {
      leafGrad.addColorStop(0, '#d6998c');
      leafGrad.addColorStop(0.5, '#8c4c46');
      leafGrad.addColorStop(1, '#4a2024');
    } else if (damageRatio >= 0.6) {
      leafGrad.addColorStop(0, '#c8d674');
      leafGrad.addColorStop(0.5, '#738f3d');
      leafGrad.addColorStop(1, '#374d1e');
    } else if (damaged) {
      leafGrad.addColorStop(0, '#a2e685');
      leafGrad.addColorStop(0.5, '#51ab50');
      leafGrad.addColorStop(1, '#26612b');
    } else {
      leafGrad.addColorStop(0, '#85ffad');
      leafGrad.addColorStop(0.48, '#3cc974');
      leafGrad.addColorStop(1, '#1a6e3d');
    }

    ctx.beginPath();
    ctx.roundRect(-halfLen, -thickness, length, thickness * 2, thickness);
    ctx.fillStyle = leafGrad;
    ctx.fill();
    ctx.strokeStyle = isGhost
      ? '#c8ffe0'
      : hitFlash > 0.15
        ? '#e2ffcf'
        : damaged
          ? '#d8f09c'
          : '#b4ffd0';
    ctx.lineWidth = Math.max(1.6, thickness * 0.22);
    if (isGhost) ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Central kelp vein & diagonal fibers
    ctx.beginPath();
    ctx.moveTo(-halfLen * 0.85, 0);
    ctx.lineTo(halfLen * 0.85, 0);
    ctx.strokeStyle = 'rgba(218, 255, 224, 0.55)';
    ctx.lineWidth = Math.max(1.2, thickness * 0.16);
    ctx.stroke();

    const veinCount = 5;
    for (let v = 0; v < veinCount; v++) {
      const vx = -halfLen * 0.65 + (v / (veinCount - 1)) * length * 0.65;
      ctx.beginPath();
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + thickness * 0.75, -thickness * 0.68);
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + thickness * 0.75, thickness * 0.68);
      ctx.strokeStyle = 'rgba(210, 255, 220, 0.35)';
      ctx.lineWidth = Math.max(1, thickness * 0.12);
      ctx.stroke();
    }

    // Proportional crack lines across 3..7 durability hits
    if (damaged) {
      const crackCount = Math.max(1, Math.min(3, Math.ceil(damageRatio * 3)));
      ctx.strokeStyle = '#1b2616';
      ctx.lineWidth = Math.max(1.8, thickness * 0.24);
      for (let c = 0; c < crackCount; c++) {
        const cxOffset = (c - (crackCount - 1) * 0.5) * halfLen * 0.55;
        ctx.beginPath();
        ctx.moveTo(cxOffset - thickness * 0.35, -thickness);
        ctx.lineTo(cxOffset + thickness * 0.18, -thickness * 0.1);
        ctx.lineTo(cxOffset - thickness * 0.22, thickness * 0.28);
        ctx.lineTo(cxOffset + thickness * 0.32, thickness);
        ctx.stroke();
      }
    }

    ctx.restore();

    if (damaged) {
      ctx.save();
      ctx.font = `700 ${Math.round(10 / Math.max(0.45, this.camera.zoom))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#dff5b8';
      ctx.fillText(
        `${hp}/${maxHp}`,
        x,
        y - thickness - 7 / Math.max(0.45, this.camera.zoom)
      );
      ctx.restore();
    }
  }

  private renderPlantShelters(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shelterStrips) {
      if (!this.isInView(s.x, s.y, s.length)) continue;
      this.drawLeafStrip(
        ctx,
        s.x,
        s.y,
        s.angle,
        s.length,
        s.thickness,
        s.hp,
        s.maxHp,
        false,
        s.hitFlash,
        false
      );
    }

    // Ghost preview green leaf strip when Build Mode [B] is active!
    if (this.buildMode && this.mode === 'playing' && !this.player.isSurfaced) {
      const preview = this.computePreviewStripTransform();
      const previewLen = Math.max(46, Math.min(260, this.player.radius * 3.1));
      const previewThick = Math.max(7, Math.min(34, this.player.radius * 0.42));
      const canAfford = this.progress.plantFibers >= SHELTER_FIBER_COST;
      const stripMaxHp = getShelterStripMaxHp(this.progress.upgrades.shelterStrength ?? 0);
      this.drawLeafStrip(
        ctx,
        preview.x,
        preview.y,
        preview.angle,
        previewLen,
        previewThick,
        stripMaxHp,
        stripMaxHp,
        !canAfford,
        0,
        true
      );
      ctx.save();
      ctx.font = `700 ${Math.round(11 / Math.max(0.45, this.camera.zoom))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = canAfford ? '#b4ffd0' : '#ff9f8f';
      ctx.fillText(
        canAfford
          ? `ЛКМ — поставить полоску (${stripMaxHp} уд., 1 вол.)`
          : 'Нужно 1 волокно (зелёные водоросли)',
        preview.x,
        preview.y - previewThick - 10 / Math.max(0.45, this.camera.zoom)
      );
      ctx.restore();
    }
  }

  /**
   * True Progressive Optical Eye Blur (Double-Pass Opaque Bokeh):
   * Starter eyes only render a tight crystal-clear focus circle around the cell while the outer screen
   * is 100% replaced by a heavily downscaled double-pass optical blur (zero sharp pixels leaking through!).
   * Upgrading eyes steadily expands the sharp focus circle until visionClarity >= 0.98 unlocks full-screen sharp sight.
   */
  private renderVisionClarityOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dayInfo: ReturnType<typeof getDayCycleInfo>
  ): void {
    if (this.mode !== 'playing') return;
    const clarity = this.stats.visionClarity;
    if (clarity >= 0.98) return;

    // Pass 1 canvas (~1/6 scale) and Pass 2 canvas (~1/12 scale) + 4-tap silky Kawase bokeh (zero square pixels!)
    const pass1W = Math.max(160, Math.round(w * 0.17));
    const pass1H = Math.max(100, Math.round(h * 0.17));
    const blurScale = 0.068 + Math.max(0, clarity - 0.14) * 0.055;
    const blurW = Math.max(76, Math.min(pass1W, Math.round(w * blurScale)));
    const blurH = Math.max(48, Math.min(pass1H, Math.round(h * blurScale)));

    if (
      !this.visionBlurCanvas ||
      this.visionBlurCanvas.width !== pass1W ||
      this.visionBlurCanvas.height !== pass1H
    ) {
      this.visionBlurCanvas = document.createElement('canvas');
      this.visionBlurCanvas.width = pass1W;
      this.visionBlurCanvas.height = pass1H;
    }
    if (
      !this.visionBlurCanvas2 ||
      this.visionBlurCanvas2.width !== blurW ||
      this.visionBlurCanvas2.height !== blurH
    ) {
      this.visionBlurCanvas2 = document.createElement('canvas');
      this.visionBlurCanvas2.width = blurW;
      this.visionBlurCanvas2.height = blurH;
    }

    const p1ctx = this.visionBlurCanvas.getContext('2d');
    const bctx = this.visionBlurCanvas2.getContext('2d');
    if (!p1ctx || !bctx) return;

    // 1. Two-step mipmap downscale + 4-tap diagonal Kawase bokeh -> silky Gaussian optical blur at 60fps
    p1ctx.save();
    p1ctx.globalCompositeOperation = 'source-over';
    p1ctx.clearRect(0, 0, pass1W, pass1H);
    p1ctx.imageSmoothingEnabled = true;
    p1ctx.imageSmoothingQuality = 'high';
    p1ctx.drawImage(this.canvas, 0, 0, this.canvas.width, this.canvas.height, 0, 0, pass1W, pass1H);
    p1ctx.restore();

    bctx.save();
    bctx.globalCompositeOperation = 'source-over';
    bctx.clearRect(0, 0, blurW, blurH);
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(this.visionBlurCanvas, 0, 0, pass1W, pass1H, 0, 0, blurW, blurH);
    bctx.restore();

    // 4-tap offset upscale into pass1 produces smooth lens blur with zero square blockiness
    p1ctx.save();
    p1ctx.globalCompositeOperation = 'source-over';
    p1ctx.clearRect(0, 0, pass1W, pass1H);
    p1ctx.imageSmoothingEnabled = true;
    p1ctx.imageSmoothingQuality = 'high';
    const spread = 1.65;
    p1ctx.globalAlpha = 1;
    p1ctx.drawImage(this.visionBlurCanvas2, 0, 0, blurW, blurH, -spread, -spread, pass1W + spread * 2, pass1H + spread * 2);
    p1ctx.globalAlpha = 0.5;
    p1ctx.drawImage(this.visionBlurCanvas2, 0, 0, blurW, blurH, spread, -spread, pass1W, pass1H);
    p1ctx.globalAlpha = 0.34;
    p1ctx.drawImage(this.visionBlurCanvas2, 0, 0, blurW, blurH, -spread, spread, pass1W, pass1H);
    p1ctx.globalAlpha = 0.25;
    p1ctx.drawImage(this.visionBlurCanvas2, 0, 0, blurW, blurH, spread, spread, pass1W, pass1H);
    p1ctx.globalAlpha = 1;

    // 2. Compute sharp focus circle centered on player's screen position
    const playerSx = (this.player.x - this.camera.x) * this.camera.zoom + w * 0.5;
    const playerSy = (this.player.y - this.camera.y) * this.camera.zoom + h * 0.5;
    const bx = (playerSx / w) * pass1W;
    const by = (playerSy / h) * pass1H;

    // Map clarity [0.14..0.98] -> tight starter circle (~14-18% of minDim) smoothly expanding to full screen!
    const t = Math.max(0, Math.min(1, (clarity - 0.14) / 0.84));
    const nightPenalty = dayInfo.phase === 'night' ? Math.max(0, 0.2 - this.stats.nightVision * 0.24) : 0;
    const minDim = Math.min(pass1W, pass1H);
    const maxDiag = Math.hypot(pass1W, pass1H) * 0.72;
    const innerR = Math.max(minDim * 0.085, minDim * (0.095 + t * 0.68) * (1 - nightPenalty));
    const feather = minDim * (0.11 + t * 0.16);
    const outerR = Math.min(maxDiag * 1.15, innerR + feather);

    // Cut out the sharp center circle so inside innerR is 100% razor sharp, outside outerR is 100% opaque bokeh blur!
    p1ctx.globalCompositeOperation = 'destination-out';
    const hole = p1ctx.createRadialGradient(bx, by, innerR, bx, by, outerR);
    hole.addColorStop(0, 'rgba(0, 0, 0, 1)');
    hole.addColorStop(0.58, 'rgba(0, 0, 0, 0.72)');
    hole.addColorStop(1, 'rgba(0, 0, 0, 0)');
    p1ctx.fillStyle = hole;
    p1ctx.fillRect(0, 0, pass1W, pass1H);
    p1ctx.restore();

    // 3. Composite opaque blurred periphery onto the live canvas (globalAlpha = 1.0 -> zero sharp bleed-through!)
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 1.0;
    ctx.drawImage(this.visionBlurCanvas, 0, 0, pass1W, pass1H, 0, 0, w, h);

    // Subtle murky lens vignette emphasizing the out-of-focus periphery
    const screenInnerR = (innerR / pass1H) * h;
    const screenOuterR = (outerR / pass1H) * h;
    const hazeAlpha = Math.max(0.08, (1 - clarity) * (dayInfo.phase === 'night' ? 0.54 : 0.34));
    const haze = ctx.createRadialGradient(
      playerSx,
      playerSy,
      screenInnerR,
      playerSx,
      playerSy,
      screenOuterR * 1.3
    );
    haze.addColorStop(0, 'rgba(2, 13, 22, 0)');
    haze.addColorStop(1, `rgba(2, 11, 20, ${hazeAlpha.toFixed(3)})`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  private renderSeverDebris(ctx: CanvasRenderingContext2D): void {
    for (const d of this.severDebris) {
      const alpha = Math.max(0, Math.min(1, d.life / d.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      const sz = Math.max(6, d.radius * 0.36 * d.organ.scale);
      ctx.fillStyle = d.color;
      ctx.strokeStyle = d.accentColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 1.15, sz * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  private renderAtmosphereAndSurfaceOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dayInfo: ReturnType<typeof getDayCycleInfo>
  ): void {
    // 1. Day/Night ambient water tint (softened by Night Vision eyes!)
    const effectiveDarkness = dayInfo.darknessAlpha * Math.max(0.28, 1 - this.stats.nightVision * 0.62);
    if (effectiveDarkness > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(3, 10, 26, ${effectiveDarkness.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    if (dayInfo.phase === 'dawn' || dayInfo.phase === 'dusk') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 148, 86, 0.06)';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 2. Bright sunlit air-surface sheen when surfaced (Strata 7-8)
    if (this.player.surfaceTransition > 0.04) {
      ctx.save();
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.18, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      grad.addColorStop(0, `rgba(255, 250, 210, ${(0.24 * this.player.surfaceTransition).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(145, 240, 255, ${(0.08 * this.player.surfaceTransition).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(145, 240, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 3. Crimson edge alert ONLY when O2 is critically low (shelter hits stay completely silent!)
    const lowOxygen =
      requiresSurfaceBreathing(this.progress.sizeTier) &&
      this.player.oxygen < this.player.maxOxygen * 0.25 &&
      !this.player.isSurfaced;

    if (lowOxygen && this.mode === 'playing') {
      const pulse = 0.22 + 0.16 * Math.sin(this.simTime * 11);
      ctx.save();
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.34,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.68
      );
      vig.addColorStop(0, 'rgba(255, 50, 50, 0)');
      vig.addColorStop(1, `rgba(255, 58, 52, ${pulse.toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  private renderPopups(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    const fontSize = Math.round(14 / Math.max(0.45, this.camera.zoom));
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    for (const pop of this.popups) {
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(2, 12, 18, 0.8)';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }
}
