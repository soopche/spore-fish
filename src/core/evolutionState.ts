import { computeCellStats, createStarterMorphology, DEFAULT_UNLOCKED_ORGANS } from './organCatalog';
import type {
  CellGeneUpgrades,
  CreatureStageProgress,
  EvolutionSaveState,
  OnlineEntitySnapshot,
  OnlineTransport,
  TechNodeState,
} from './types';

export const SAVE_STORAGE_KEY = 'biogenesis_evolution_save_v2';

export const DEFAULT_CELL_UPGRADES: CellGeneUpgrades = {
  speed: 0,
  attack: 0,
  vitality: 0,
  metabolism: 0,
  shelterStrength: 0,
};

export function createInitialTechTree(): TechNodeState[] {
  return [
    {
      id: 'flint_fire',
      name: 'Огонь и обработка камня',
      era: 'Эпоха выживания',
      hoursEstimate: '0–1.5 ч',
      description: 'Костры, копья и базовые инструменты для охоты от первого/третьего лица.',
      progress: 12,
      unlocked: true,
      requiredXpLevel: 1,
    },
    {
      id: 'primitive_craft',
      name: 'Ремесло и костяная броня',
      era: 'Раннее ремесло',
      hoursEstimate: '1.5–4 ч',
      description: 'Создание снаряжения для себя и снаряжение нанятых спутников-болванчиков.',
      progress: 0,
      unlocked: false,
      prereqId: 'flint_fire',
      requiredXpLevel: 3,
    },
    {
      id: 'metallurgy',
      name: 'Выплавка бронзы и кузница',
      era: 'Эпоха металла',
      hoursEstimate: '4–8 ч',
      description: 'Тяжёлое оружие, щиты и первые укреплённые стоянки отряда.',
      progress: 0,
      unlocked: false,
      prereqId: 'primitive_craft',
      requiredXpLevel: 6,
    },
    {
      id: 'mechanics',
      name: 'Механика и паровые узлы',
      era: 'Инженерный прорыв',
      hoursEstimate: '8–14 ч',
      description: 'Механические арбалеты, транспорт и автоматические мастерские.',
      progress: 0,
      unlocked: false,
      prereqId: 'metallurgy',
      requiredXpLevel: 10,
    },
    {
      id: 'orbital_launch',
      name: 'Энергетика и орбитальный выход',
      era: 'Порог космоса',
      hoursEstimate: '14–22 ч',
      description: 'Реакторы и первый звездолёт для перехода в процедурную галактику.',
      progress: 0,
      unlocked: false,
      prereqId: 'mechanics',
      requiredXpLevel: 15,
    },
  ];
}

export function createInitialSaveState(seed = 42071): EvolutionSaveState {
  const starterMorph = createStarterMorphology();
  return {
    version: 1,
    saveId: `evo_${seed}_${Date.now().toString(36)}`,
    updatedAt: Date.now(),
    activeStage: 'cell',
    morphology: starterMorph,
    cellProgress: {
      dna: 35,
      totalDnaEarned: 35,
      biomass: 0,
      sizeTier: 1,
      evolutionProgress: 0,
      unlockedOrgans: [...DEFAULT_UNLOCKED_ORGANS],
      upgrades: { ...DEFAULT_CELL_UPGRADES },
      plantFibers: 0,
      cellsConsumed: 0,
      nutrientsConsumed: 0,
      predatorsDefeated: 0,
      timeSurvivedSec: 0,
      readyForLand: false,
    },
    creatureProgress: {
      entered: false,
      inheritedDiet: 'herbivore',
      inheritedTraits: [],
      stats: {
        dnaEvolutionPercent: 45,
        xpUnlocked: false,
        level: 1,
        xp: 0,
        xpToNext: 100,
        unspentStatPoints: 2,
        hunger: 100,
        maxHunger: 100,
        stamina: 100,
        maxStamina: 100,
        physique: 10,
        jumpAgility: 10,
        vitality: 10,
        cunning: 8,
        command: 2,
      },
      companions: [
        {
          id: 'comp_1',
          name: 'Верный разведчик',
          role: 'scout',
          color: starterMorph.accentColor,
          hp: 65,
          maxHp: 65,
          x: -75,
          y: 40,
        },
      ],
      techTree: createInitialTechTree(),
      activeTechId: 'flint_fire',
      materials: 20,
    },
    galaxy: {
      seed,
      homeSystemId: 'sys_home_0',
      discoveredSystemIds: ['sys_home_0'],
      selectedSystemId: 'sys_home_0',
    },
    settings: {
      muted: false,
      showControlHints: true,
    },
  };
}

/**
 * Seamlessly transitions accumulated Cell Stage progress into Stage 2 (Creature + Action-RPG Tech),
 * preserving species identity, diet, unlocked organ genes, and bonus starting DNA/attributes.
 */
export function migrateCellToCreatureProgress(save: EvolutionSaveState): EvolutionSaveState {
  const computed = computeCellStats(save.morphology, {
    sizeTier: save.cellProgress.sizeTier,
    upgrades: save.cellProgress.upgrades,
  });
  const traits: string[] = [];

  if (computed.diet === 'carnivore') traits.push('Инстинкт хищника (+2 к телосложению)');
  else if (computed.diet === 'omnivore') traits.push('Всеядный метаболизм (-15% расход голода)');
  else traits.push('Эффективный фото-обмен (+15 к выносливости)');

  if (computed.armCount > 0) {
    traits.push(`Передние руки ×${computed.armCount} (+${Math.min(6, computed.armCount * 2)} к силе и ремеслу)`);
  }
  if (computed.legCount > 0) {
    traits.push(`Опорные ноги ×${computed.legCount} (+${Math.min(8, computed.landAgilityBonus)} к бегу и прыжку на суше)`);
  } else if (computed.flagellaCount >= 2 || computed.jetCount > 0 || computed.finCount > 0) {
    traits.push('Сильные плавники и конечности (+3 к ловкости прыжков)');
  }
  if (computed.visionClarity >= 0.85) {
    traits.push('Острое зрение амфибии (+2 к смекалке и разведке)');
  }
  if (computed.controlTier >= 3) {
    traits.push('Развитый нейроузел (+3 к технологическому интеллекту)');
  }
  if (computed.armor >= 5 || computed.spikeDamage >= 15) {
    traits.push('Хитиновый покров (+2 к живучести)');
  }

  const inheritedDnaPct = Math.min(
    100,
    Math.max(save.creatureProgress.stats.dnaEvolutionPercent, Math.round(35 + save.cellProgress.evolutionProgress * 0.65))
  );
  const xpUnlocked = inheritedDnaPct >= 100 || save.creatureProgress.stats.xpUnlocked;

  const bonusPhysique = (computed.diet === 'carnivore' ? 2 : 0) + Math.min(6, computed.armCount * 2);
  const bonusAgility =
    (computed.flagellaCount >= 2 || computed.jetCount > 0 || computed.finCount > 0 ? 3 : 0) +
    Math.min(8, computed.landAgilityBonus);
  const bonusCunning =
    (computed.controlTier >= 3 ? 3 : 0) + (computed.visionClarity >= 0.85 ? 2 : 0);
  const bonusVitality =
    (computed.armor >= 5 || computed.spikeDamage >= 15 ? 2 : 0) + (computed.legCount >= 2 ? 2 : 0);
  const bonusPoints = Math.min(6, Math.floor(save.cellProgress.totalDnaEarned / 90));

  const updatedCreature: CreatureStageProgress = {
    ...save.creatureProgress,
    entered: true,
    inheritedDiet: computed.diet,
    inheritedTraits: traits,
    stats: {
      ...save.creatureProgress.stats,
      dnaEvolutionPercent: inheritedDnaPct,
      xpUnlocked,
      physique: save.creatureProgress.entered
        ? save.creatureProgress.stats.physique
        : 10 + bonusPhysique,
      jumpAgility: save.creatureProgress.entered
        ? save.creatureProgress.stats.jumpAgility
        : 10 + bonusAgility,
      vitality: save.creatureProgress.entered
        ? save.creatureProgress.stats.vitality
        : 10 + bonusVitality,
      cunning: save.creatureProgress.entered
        ? save.creatureProgress.stats.cunning
        : 8 + bonusCunning,
      unspentStatPoints: save.creatureProgress.entered
        ? save.creatureProgress.stats.unspentStatPoints
        : 2 + bonusPoints,
    },
    companions: save.creatureProgress.companions.map((c) => ({
      ...c,
      color: save.morphology.accentColor,
    })),
  };

  return {
    ...save,
    activeStage: 'creature_tech',
    updatedAt: Date.now(),
    creatureProgress: updatedCreature,
  };
}

/**
 * Pure progression rule for Stage 2:
 * First develops DNA up to 100%, then switches seamlessly into XP + deep attribute leveling!
 */
export function applyCreatureProgressGain(
  creature: CreatureStageProgress,
  dnaGain: number,
  xpGain: number,
  techGain: number
): CreatureStageProgress {
  const stats = { ...creature.stats };

  if (!stats.xpUnlocked) {
    stats.dnaEvolutionPercent = Math.min(100, Number((stats.dnaEvolutionPercent + dnaGain).toFixed(1)));
    if (stats.dnaEvolutionPercent >= 100) {
      stats.xpUnlocked = true;
      stats.unspentStatPoints += 3;
    }
  } else {
    stats.xp += Math.round(xpGain);
    while (stats.xp >= stats.xpToNext) {
      stats.xp -= stats.xpToNext;
      stats.level += 1;
      stats.unspentStatPoints += 2;
      stats.xpToNext = Math.round(stats.xpToNext * 1.32);
    }
  }

  const techTree = creature.techTree.map((node) => ({ ...node }));
  const activeIdx = techTree.findIndex((t) => t.id === creature.activeTechId);
  if (activeIdx >= 0 && techTree[activeIdx].unlocked) {
    const intellectBoost = 1 + (stats.cunning - 8) * 0.06;
    techTree[activeIdx].progress = Math.min(
      100,
      Number((techTree[activeIdx].progress + techGain * intellectBoost).toFixed(1))
    );
    if (techTree[activeIdx].progress >= 100) {
      const nextNode = techTree.find((n) => n.prereqId === techTree[activeIdx].id);
      if (nextNode) {
        nextNode.unlocked = true;
      }
    }
  }

  return {
    ...creature,
    stats,
    techTree,
  };
}

export function loadSaveState(): EvolutionSaveState {
  if (typeof window === 'undefined') return createInitialSaveState();
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createInitialSaveState();
    const parsed = JSON.parse(raw) as Partial<EvolutionSaveState>;
    const base = createInitialSaveState();
    if (!parsed || parsed.version !== 1 || !parsed.morphology || !parsed.cellProgress) {
      return base;
    }
    return {
      ...base,
      ...parsed,
      morphology: { ...base.morphology, ...parsed.morphology },
      cellProgress: {
        ...base.cellProgress,
        ...parsed.cellProgress,
        upgrades: {
          ...DEFAULT_CELL_UPGRADES,
          ...(parsed.cellProgress?.upgrades ?? {}),
        },
      },
      creatureProgress: {
        ...base.creatureProgress,
        ...parsed.creatureProgress,
        stats: {
          ...base.creatureProgress.stats,
          ...(parsed.creatureProgress?.stats ?? {}),
        },
      },
      galaxy: { ...base.galaxy, ...(parsed.galaxy ?? {}) },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return createInitialSaveState();
  }
}

export function persistSaveState(state: EvolutionSaveState): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: EvolutionSaveState = {
      ...state,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage quota or restricted context
  }
}

export interface PortableSaveCapsule {
  format: 'biogenesis_transfer_v1';
  exportedAt: number;
  sourceStage: 'cell';
  speciesSummary: {
    name: string;
    diet: 'herbivore' | 'omnivore' | 'carnivore';
    sizeTier: number;
    evolutionProgress: number;
    unlockedOrgansCount: number;
    totalDnaEarned: number;
  };
  save: EvolutionSaveState;
  inheritedCreaturePreview: CreatureStageProgress;
}

/**
 * Packages the complete evolved species, DNA upgrades, unlocked genes, galaxy seed,
 * and pre-computed Stage 2 creature inheritance into a portable JSON capsule so the player
 * can seamlessly continue in a separate Creature or Space application later.
 */
export function createPortableSaveCapsule(save: EvolutionSaveState): PortableSaveCapsule {
  const stats = computeCellStats(save.morphology, {
    sizeTier: save.cellProgress.sizeTier,
    upgrades: save.cellProgress.upgrades,
  });
  const migratedPreview = migrateCellToCreatureProgress(save);
  const normalizedSave: EvolutionSaveState = {
    ...save,
    updatedAt: Date.now(),
    cellProgress: {
      ...save.cellProgress,
      unlockedOrgans: [...save.cellProgress.unlockedOrgans],
      upgrades: {
        ...DEFAULT_CELL_UPGRADES,
        ...(save.cellProgress.upgrades ?? {}),
      },
    },
  };

  return {
    format: 'biogenesis_transfer_v1',
    exportedAt: Date.now(),
    sourceStage: 'cell',
    speciesSummary: {
      name: save.morphology.speciesName,
      diet: stats.diet,
      sizeTier: save.cellProgress.sizeTier,
      evolutionProgress: Math.round(save.cellProgress.evolutionProgress),
      unlockedOrgansCount: save.cellProgress.unlockedOrgans.length,
      totalDnaEarned: Math.round(save.cellProgress.totalDnaEarned),
    },
    save: normalizedSave,
    inheritedCreaturePreview: migratedPreview.creatureProgress,
  };
}

/**
 * Safely validates and imports either a `biogenesis_transfer_v1` capsule or raw `EvolutionSaveState` JSON.
 */
export function parsePortableSaveCapsule(rawJson: string): {
  save?: EvolutionSaveState;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as
      | Partial<PortableSaveCapsule>
      | Partial<EvolutionSaveState>
      | null;
    if (!parsed || typeof parsed !== 'object') {
      return { error: 'Файл сохранения пустой или повреждён.' };
    }

    const candidate: Partial<EvolutionSaveState> | undefined =
      'format' in parsed && parsed.format === 'biogenesis_transfer_v1' && parsed.save
        ? parsed.save
        : (parsed as Partial<EvolutionSaveState>);

    if (
      !candidate ||
      candidate.version !== 1 ||
      !candidate.morphology ||
      !Array.isArray(candidate.morphology.organs) ||
      !candidate.cellProgress
    ) {
      return { error: 'Неподдерживаемый формат файла переноса сохранения.' };
    }

    const base = createInitialSaveState(candidate.galaxy?.seed ?? 42071);
    const merged: EvolutionSaveState = {
      ...base,
      ...candidate,
      updatedAt: Date.now(),
      morphology: {
        ...base.morphology,
        ...candidate.morphology,
        organs: candidate.morphology.organs.map((o) => ({ ...o })),
      },
      cellProgress: {
        ...base.cellProgress,
        ...candidate.cellProgress,
        unlockedOrgans: Array.isArray(candidate.cellProgress.unlockedOrgans)
          ? [...candidate.cellProgress.unlockedOrgans]
          : [...base.cellProgress.unlockedOrgans],
        upgrades: {
          ...DEFAULT_CELL_UPGRADES,
          ...(candidate.cellProgress.upgrades ?? {}),
        },
      },
      creatureProgress: {
        ...base.creatureProgress,
        ...(candidate.creatureProgress ?? {}),
        stats: {
          ...base.creatureProgress.stats,
          ...(candidate.creatureProgress?.stats ?? {}),
        },
      },
      galaxy: {
        ...base.galaxy,
        ...(candidate.galaxy ?? {}),
      },
      settings: {
        ...base.settings,
        ...(candidate.settings ?? {}),
      },
    };

    return { save: merged };
  } catch {
    return { error: 'Не удалось прочитать JSON-файл сохранения.' };
  }
}

/**
 * Local loopback transport implementing OnlineTransport.
 * Future WebSocket / WebRTC / Firebase Realtime adapters drop right in with the same contract.
 */
export class LocalOnlineTransport implements OnlineTransport {
  mode: 'offline' | 'connecting' | 'connected' = 'offline';
  private listeners = new Set<(snapshots: OnlineEntitySnapshot[]) => void>();

  async connect(_roomCode: string, _playerId: string): Promise<void> {
    this.mode = 'offline';
  }

  disconnect(): void {
    this.mode = 'offline';
  }

  sendSnapshot(_snapshot: OnlineEntitySnapshot): void {
    // Future: transmit compressed binary delta packet over WebSocket/WebRTC
  }

  onRemoteSnapshots(handler: (snapshots: OnlineEntitySnapshot[]) => void): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }
}

/**
 * Extensible feature/mod hook registry so custom organs, stages, or biomes can be registered cleanly.
 */
export interface FeatureModuleHook {
  id: string;
  name: string;
  stage: 'cell' | 'creature_tech' | 'space_galaxy' | 'global';
  onInit?: (save: EvolutionSaveState) => void;
}

class FeatureRegistry {
  private hooks = new Map<string, FeatureModuleHook>();

  register(hook: FeatureModuleHook): void {
    this.hooks.set(hook.id, hook);
  }

  list(): FeatureModuleHook[] {
    return Array.from(this.hooks.values());
  }
}

export const featureRegistry = new FeatureRegistry();
