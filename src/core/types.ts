export type GameStageId = 'cell' | 'creature_tech' | 'space_galaxy';

export type AppScreen =
  | 'title'
  | 'playing'
  | 'editor'
  | 'galaxy'
  | 'creature_proto'
  | 'paused'
  | 'gameover';

export type DietType = 'herbivore' | 'omnivore' | 'carnivore';

export type OrganCategory = 'mouth' | 'locomotion' | 'control' | 'defense' | 'vital' | 'limbs';

export type MorphStage = 'cell' | 'fish' | 'fish_arms' | 'amphibian_snout';

export type OrganType =
  | 'filter_mouth'
  | 'jaws'
  | 'proboscis'
  | 'flagellum'
  | 'cilia'
  | 'jet'
  | 'eyespot'
  | 'stalk_eye'
  | 'compound_eye'
  | 'predator_eye'
  | 'abyssal_eye'
  | 'chemoreceptor'
  | 'ganglion'
  | 'spike'
  | 'tentacle_whip'
  | 'spitter'
  | 'poison_gland'
  | 'electric_organ'
  | 'chitin_plate'
  | 'regen_gland'
  | 'chloroplast'
  | 'air_sac'
  | 'bio_heart'
  | 'pectoral_fin'
  | 'claw_arm'
  | 'grab_hand'
  | 'webbed_leg'
  | 'amphib_leg';

export type AppearancePattern = 'solid' | 'spots' | 'stripes' | 'gradient' | 'biolum';
export type BodyPattern = AppearancePattern | 'marble';

export interface CellAppearance {
  /** Main body color */
  primaryColor: string;
  /** Belly / fins / limbs / tail color */
  secondaryColor: string;
  /** Spots / stripes / bioluminescent glow color */
  patternColor: string;
  /** Visual body pattern */
  pattern: BodyPattern;
}

export interface OrganDefinition {
  type: OrganType;
  name: string;
  category: OrganCategory;
  dnaCost: number;
  unlockedByDefault: boolean;
  /** Earliest stratum tier where this organ naturally appears on enemies/fossils */
  minStratum: number;
  shortRole: string;
  description: string;
  keybind?: string;
  stats: {
    thrust?: number;
    turnTorque?: number;
    strafe?: number;
    dashPower?: number;
    biteDamage?: number;
    spikeDamage?: number;
    tentacleDamage?: number;
    spitDamage?: number;
    spitRange?: number;
    maxHpBonus?: number;
    armor?: number;
    hpRegenPerSec?: number;
    solarRegen?: number;
    oxygenBonus?: number;
    fatigueResistance?: number;
    visionZoomBonus?: number;
    visionClarityBonus?: number;
    nightVisionBonus?: number;
    radarRangeBonus?: number;
    chemoSense?: number;
    controlDamping?: number;
    reflexWarning?: boolean;
    poisonPower?: number;
    electricPower?: number;
    limbDamage?: number;
    landAgilityBonus?: number;
    massCost?: number;
    metabolismCost?: number;
    canEatPlant?: boolean;
    canEatMeat?: boolean;
  };
}

export interface AttachedOrgan {
  id: string;
  type: OrganType;
  /** Local normalized position relative to cell radius (-1.1..1.1 X forward/back, -1.0..1.0 Y side) */
  localX: number;
  localY: number;
  /** Angle in radians in cell local space (0 = forward along +X) */
  angle: number;
  /** Organ scale multiplier (0.7..1.6) — larger organs deal more damage/effect but cost more DNA & add mass! */
  scale: number;
  /** Optional pair ID for mirror symmetry */
  mirrorId?: string;
}

export type SnoutStyle = 'none' | 'amphibian' | 'predator' | 'beak' | 'broad';
export type TailFinStyle = 'none' | 'fish' | 'shark' | 'amphibian';

export interface MorphCustomStyle {
  /** Custom snout/muzzle silhouette for Stage 6–8 ('none' removes snout completely) */
  snoutStyle?: SnoutStyle;
  /** Snout protrusion scale multiplier (0.7..1.45) */
  snoutScale?: number;
  /** Custom caudal tail fin for Stage 6–8 ('none' removes caudal fin completely) */
  tailFinStyle?: TailFinStyle;
  /** When false, disables hardcoded fallback evolutionary limbs so deleted limbs stay deleted */
  autoLimbs?: boolean;
  /** Show/hide dorsal spine, scales & gill slits on Stage 6–8 */
  showScales?: boolean;
}

export interface CellMorphology {
  speciesName: string;
  /** Number of soft spine nodes (3..6) */
  spineNodes: number;
  /** Body elongation (0.85..1.55) */
  lengthScale: number;
  /** Body width fullness (0.75..1.35) */
  widthScale: number;
  /** Primary membrane hue hex */
  primaryColor: string;
  /** Secondary nucleus/detail hex */
  secondaryColor: string;
  /** Accent organ/pattern/glow hex (kept synced with appearance.patternColor) */
  accentColor: string;
  pattern: BodyPattern;
  /** Structured 3-color + pattern appearance synced across editor, renderer, MQTT, and Stage 2 */
  appearance?: CellAppearance;
  organs: AttachedOrgan[];
  /** Stage 6–8 customizable snout, tail fin, scales, and evolutionary limbs settings */
  morphStyle?: MorphCustomStyle;
}

export interface ComputedCellStats {
  diet: DietType;
  canEatPlant: boolean;
  canEatMeat: boolean;
  maxHp: number;
  armor: number;
  maxSpeed: number;
  forwardThrust: number;
  turnRate: number;
  strafePower: number;
  dashPower: number;
  hasDash: boolean;
  biteDamage: number;
  spikeDamage: number;
  limbDamage: number;
  hasSpitter: boolean;
  spitDamage: number;
  spitRange: number;
  hasPoison: boolean;
  poisonPower: number;
  hasElectric: boolean;
  electricPower: number;
  visionZoomBonus: number;
  /** 0.22..1.0: 0.40 = narrow clear circle w/ blurred periphery, 1.0 = full-screen crystal-clear sight */
  visionClarity: number;
  /** 0..1: reduces darkness & reveals nocturnal hunters at night */
  nightVision: number;
  radarRange: number;
  chemoRange: number;
  controlTier: number; // 1..5 evolution of control organs
  controlDamping: number;
  hasReflexWarning: boolean;
  totalMass: number;
  speedPenaltyPct: number;
  metabolismDrain: number;
  totalDnaValue: number;
  flagellaCount: number;
  ciliaCount: number;
  jetCount: number;
  finCount: number;
  armCount: number;
  legCount: number;
  landAgilityBonus: number;
  morphStage: MorphStage;
  stratumSpeedCap: number;
  maxEnergy: number;
  hpRegenPerSec: number;
  solarRegen: number;
  maxOxygen: number;
  fatigueResistance: number;
  tentacleDamage: number;
}

export interface CellGeneUpgrades {
  /** 0..10: gradually raises swimming speed & stratum speed ceiling */
  speed: number;
  /** 0..10: gradually raises bite, spike & projectile attack power */
  attack: number;
  /** 0..10: gradually raises max HP & membrane resilience */
  vitality: number;
  /** 0..10: gradually raises energy pool & regeneration efficiency */
  metabolism: number;
  /** 0..4: reinforces green leaf shelter strips from 3 base hits -> 4, 5, 6, 7 hits */
  shelterStrength?: number;
}

export interface CellStageProgress {
  dna: number;
  totalDnaEarned: number;
  biomass: number;
  sizeTier: number; // 1..8
  evolutionProgress: number; // 0..100
  unlockedOrgans: OrganType[];
  upgrades: CellGeneUpgrades;
  plantFibers: number;
  cellsConsumed: number;
  nutrientsConsumed: number;
  predatorsDefeated: number;
  timeSurvivedSec: number;
  readyForLand: boolean;
}

export interface CreatureRpgStats {
  /** Phase 1: DNA evolution up to 100%, Phase 2: XP progression unlocks */
  dnaEvolutionPercent: number;
  xpUnlocked: boolean;
  level: number;
  xp: number;
  xpToNext: number;
  unspentStatPoints: number;
  /** Deep physical & survival attributes */
  hunger: number; // 0..100
  maxHunger: number;
  stamina: number; // 0..100
  maxStamina: number;
  physique: number; // body build / strength / muscle mass
  jumpAgility: number; // leap height, air control, dodge
  vitality: number; // max HP & recovery
  cunning: number; // crafting & tech research speed
  command: number; // max follower count (Mount & Blade style)
}

export interface TechNodeState {
  id: string;
  name: string;
  era: string;
  hoursEstimate: string;
  description: string;
  progress: number; // 0..100
  unlocked: boolean;
  prereqId?: string;
  requiredXpLevel: number;
}

export interface CreatureCompanion {
  id: string;
  name: string;
  role: 'scout' | 'bruiser' | 'gatherer';
  color: string;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
}

export interface CreatureStageProgress {
  entered: boolean;
  inheritedDiet: DietType;
  inheritedTraits: string[];
  stats: CreatureRpgStats;
  companions: CreatureCompanion[];
  techTree: TechNodeState[];
  activeTechId: string;
  materials: number;
}

export interface GalaxyState {
  seed: number;
  homeSystemId: string;
  discoveredSystemIds: string[];
  selectedSystemId: string | null;
}

export interface EvolutionSaveState {
  version: number;
  saveId: string;
  updatedAt: number;
  activeStage: GameStageId;
  morphology: CellMorphology;
  cellProgress: CellStageProgress;
  creatureProgress: CreatureStageProgress;
  galaxy: GalaxyState;
  settings: {
    muted: boolean;
    showControlHints: boolean;
  };
}

/** Online multiplayer / cloud sync protocol hook for future expansion */
export interface OnlineEntitySnapshot {
  entityId: string;
  ownerId: string;
  stage: GameStageId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  morphologyHash: string;
  timestamp: number;
}

export interface OnlineTransport {
  readonly mode: 'offline' | 'connecting' | 'connected';
  connect(roomCode: string, playerId: string): Promise<void>;
  disconnect(): void;
  sendSnapshot(snapshot: OnlineEntitySnapshot): void;
  onRemoteSnapshots(handler: (snapshots: OnlineEntitySnapshot[]) => void): () => void;
}
