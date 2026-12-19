import type { AttachedOrgan, OrganType } from '../core/types';

/** Visual bite chunk carved into a cell's membrane contour at a local angle */
export interface BiteWound {
  /** Local angle (radians) on the victim's membrane where the bite landed */
  angle: number;
  /** Depth of missing flesh chunk (0..0.46 of radius) */
  depth: number;
  /** Angular half-width of the bite notch in radians (0.28..0.62) */
  width: number;
  /** Brief bleeding/oozing freshness timer (seconds) */
  freshness: number;
}

export interface CoralRockNode {
  x: number;
  y: number;
  radius: number;
  hue: 'coral' | 'basalt' | 'amber_reef';
}

export interface CoralSubBranch {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
}

/** Organic curving branching coral reef wall segment (replaces boring circles!) */
export interface CoralBranchSegment {
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
  thickness: number;
  hue: 'staghorn_rose' | 'reef_magenta' | 'amber_fan' | 'deep_teal';
  twigs: CoralSubBranch[];
}

export interface CoralCave {
  id: string;
  centerX: number;
  centerY: number;
  outerRadius: number;
  entranceAngle: number;
  /** Organic branching coral segments forming reef walls & internal maze baffles */
  branches: CoralBranchSegment[];
  /** Legacy node list kept empty/minimal for any compatibility checks */
  rocks: CoralRockNode[];
  chamberX: number;
  chamberY: number;
  lootClaimed: boolean;
}

/**
 * Multi-bite aquatic plant bush that herbivores & omnivores can swim up to and graze 4–7 times!
 */
export interface EdiblePlant {
  id: string;
  x: number;
  y: number;
  radius: number;
  bitesRemaining: number;
  maxBites: number; // 4..7 bites per bush
  regrowTimer: number;
  biteCooldown: number;
  hitFlash: number;
  swayPhase: number;
  hue: 'emerald' | 'jade' | 'mint_gold';
  frondAngles: number[];
}

export interface PlantShelter {
  id: string;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  underAttackTimer: number;
}

/**
 * Individual green plant-leaf strip placed by the player to construct custom shelter walls!
 * Every strip takes exactly 2 predator hits to shatter (hp: 2 -> 1 cracked -> 0 broken).
 */
export interface ShelterStrip {
  id: string;
  x: number;
  y: number;
  /** Orientation angle in radians along the strip's long axis */
  angle: number;
  /** World-space length of the woven green leaf strip */
  length: number;
  /** World-space half-thickness of the leaf strip */
  thickness: number;
  /** Exact hit points (2 hits to break!) */
  hp: number;
  maxHp: number;
  hitFlash: number;
  underAttackTimer: number;
}

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export const SHELTER_FIBER_COST = 1; // 1 plant fiber per green leaf strip!
export const SHELTER_STRIP_BASE_HP = 3; // Base 3 predator hits to break a leaf strip!
export const SHELTER_STRIP_MAX_HP = 3; // Alias for base durability; upgradeable up to 7 via shelterStrength gene!
export const SHELTER_MAX_HP = 100;
export const SLEEP_TIME_ACCELERATION = 6.0;
export const FULL_DAY_CYCLE_SEC = 210; // Crisp 3.5-min full day/night cycle so nights arrive reliably
export const DEATH_PENALTY_RATIO = 0.2; // Lose 20% DNA and 20% evolution progress on death

/** Computes shelter leaf strip hit durability: base 3 hits, upgradeable +1 per level up to 7 hits! */
export function getShelterStripMaxHp(shelterStrengthLevel = 0): number {
  const lvl = Math.max(0, Math.min(4, Math.floor(shelterStrengthLevel)));
  return SHELTER_STRIP_BASE_HP + lvl; // 3 -> 4 -> 5 -> 6 -> 7 hits
}

const MOUTH_TYPES: ReadonlySet<OrganType> = new Set(['filter_mouth', 'jaws', 'proboscis']);

/** Peripheral protruding appendages that can be bitten off in combat */
const SEVERABLE_PRIORITY: ReadonlySet<OrganType> = new Set([
  'tentacle_whip',
  'flagellum',
  'spike',
  'cilia',
  'spitter',
  'poison_gland',
  'jet',
  'electric_organ',
  'chemoreceptor',
  'chitin_plate',
  'pectoral_fin',
  'claw_arm',
  'grab_hand',
  'webbed_leg',
  'amphib_leg',
]);

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/** Creates a single green woven plant-leaf wall strip oriented tangent to the player's shelter perimeter */
export function createShelterStrip(
  id: string,
  x: number,
  y: number,
  angle: number,
  playerRadius: number,
  shelterStrengthLevel = 0
): ShelterStrip {
  const length = Math.max(46, Math.min(260, playerRadius * 3.1));
  const thickness = Math.max(7, Math.min(34, playerRadius * 0.42));
  const maxHp = getShelterStripMaxHp(shelterStrengthLevel);
  return {
    id,
    x,
    y,
    angle,
    length,
    thickness,
    hp: maxHp,
    maxHp,
    hitFlash: 0,
    underAttackTimer: 0,
  };
}

/** Applies 1 predator hit to a plant strip (base 3 hits, upgradeable to 4/5/6/7 hits!) */
export function hitShelterStrip(strip: ShelterStrip): { broken: boolean; remainingHp: number } {
  strip.hp = Math.max(0, strip.hp - 1);
  strip.hitFlash = 1.0;
  strip.underAttackTimer = 1.6;
  return {
    broken: strip.hp <= 0,
    remainingHp: strip.hp,
  };
}

/** Computes closest point and penetration distance between a circle (cell/predator) and a ShelterStrip capsule */
export function intersectCircleWithStrip(
  cx: number,
  cy: number,
  radius: number,
  strip: ShelterStrip
): {
  hit: boolean;
  nx: number;
  ny: number;
  overlap: number;
  closestX: number;
  closestY: number;
} {
  const halfLen = strip.length * 0.5;
  const cosA = Math.cos(strip.angle);
  const sinA = Math.sin(strip.angle);
  const ax = strip.x - cosA * halfLen;
  const ay = strip.y - sinA * halfLen;
  const bx = strip.x + cosA * halfLen;
  const by = strip.y + sinA * halfLen;

  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = Math.max(0.0001, abx * abx + aby * aby);
  const t = Math.max(0, Math.min(1, ((cx - ax) * abx + (cy - ay) * aby) / abLenSq));
  const closestX = ax + abx * t;
  const closestY = ay + aby * t;

  const dx = cx - closestX;
  const dy = cy - closestY;
  const dist = Math.hypot(dx, dy);
  const minDist = radius + strip.thickness;
  if (dist < minDist) {
    const nx = dist > 0.001 ? dx / dist : -sinA;
    const ny = dist > 0.001 ? dy / dist : cosA;
    return {
      hit: true,
      nx,
      ny,
      overlap: minDist - dist,
      closestX,
      closestY,
    };
  }
  return { hit: false, nx: 0, ny: 0, overlap: 0, closestX, closestY };
}

/**
 * Checks whether a point (the player) is sheltered inside/behind at least 3 nearby intact plant strips
 * covering multiple directions around them!
 */
export function evaluateStripShelterStatus(
  px: number,
  py: number,
  playerRadius: number,
  strips: ShelterStrip[]
): {
  inShelter: boolean;
  nearbyStripCount: number;
  avgIntegrityPct: number;
  underAttack: boolean;
} {
  const checkRange = Math.max(165, playerRadius * 6.2);
  let nearbyCount = 0;
  let totalHp = 0;
  let totalMaxHp = 0;
  let underAttack = false;
  const octants = new Set<number>();

  for (const s of strips) {
    if (s.hp <= 0) continue;
    const d = Math.hypot(s.x - px, s.y - py);
    if (d <= checkRange) {
      nearbyCount++;
      totalHp += s.hp;
      totalMaxHp += s.maxHp;
      if (s.underAttackTimer > 0) underAttack = true;
      const a = Math.atan2(s.y - py, s.x - px);
      const oct = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 8) % 8;
      octants.add(oct);
    }
  }

  return {
    inShelter: nearbyCount >= 3 && octants.size >= 2,
    nearbyStripCount: nearbyCount,
    avgIntegrityPct: totalMaxHp > 0 ? Math.round((totalHp / totalMaxHp) * 100) : 0,
    underAttack,
  };
}

/**
 * Carves or deepens a visual ERASER-STYLE bite chunk right at the local impact angle on a cell's body.
 */
export function addBiteWound(
  wounds: BiteWound[],
  localImpactAngle: number,
  damageRatio: number
): BiteWound[] {
  const angle = normalizeAngle(localImpactAngle);
  const clampedRatio = Math.max(0.08, Math.min(1, damageRatio));
  // Generous chunk depth so bites are unmistakably visible like a real piece erased out of the body!
  const addedDepth = 0.24 + clampedRatio * 0.34;
  const width = 0.4 + clampedRatio * 0.26;

  // Merge into an existing nearby bite wound if within 0.44 rad
  const next = wounds.map((w) => ({ ...w }));
  for (const w of next) {
    if (Math.abs(normalizeAngle(w.angle - angle)) < 0.44) {
      w.depth = Math.min(0.58, w.depth + addedDepth * 0.6);
      w.width = Math.min(0.72, Math.max(w.width, width));
      w.freshness = 2.8;
      return next;
    }
  }

  next.push({
    angle,
    depth: Math.min(0.58, addedDepth),
    width,
    freshness: 3.0,
  });

  // Keep up to 6 distinct bite chunks around the body
  if (next.length > 6) {
    next.sort((a, b) => b.depth - a.depth);
    return next.slice(0, 6);
  }
  return next;
}

/**
 * Gradually heals visual bite chunks over time, via food, and rapidly during sleep.
 */
export function healBiteWounds(wounds: BiteWound[], healAmount: number, dt = 0): BiteWound[] {
  if (wounds.length === 0) return wounds;
  const out: BiteWound[] = [];
  for (const w of wounds) {
    const nextDepth = w.depth - healAmount;
    if (nextDepth > 0.03) {
      out.push({
        ...w,
        depth: nextDepth,
        freshness: Math.max(0, w.freshness - dt),
      });
    }
  }
  return out;
}

/**
 * Computes radial membrane indentation multiplier (0.54..1.0) at contour angle `theta`
 * so bitten chunks visibly carve concave bites right out of the organism silhouette.
 */
export function computeWoundIndentAtAngle(wounds: BiteWound[] | undefined, theta: number): number {
  if (!wounds || wounds.length === 0) return 1;
  let totalIndent = 0;
  for (const w of wounds) {
    const diff = Math.abs(normalizeAngle(theta - w.angle));
    if (diff < w.width) {
      const t = 1 - diff / w.width;
      // Smooth jagged bite arch
      const biteShape = t * t * (0.86 + 0.14 * Math.cos(diff * 14));
      totalIndent += w.depth * biteShape;
    }
  }
  return Math.max(0.54, 1 - totalIndent);
}

/**
 * Selects a protruding organ near the bite angle to be permanently severed by heavy damage.
 * Guarantees we NEVER sever the cell's last remaining mouth or last organ (prevents soft-lock).
 */
export function selectSeverableOrgan(
  organs: AttachedOrgan[],
  localImpactAngle: number
): AttachedOrgan | null {
  if (organs.length <= 2) return null;
  const mouthCount = organs.filter((o) => MOUTH_TYPES.has(o.type)).length;
  const candidates = organs.filter((o) => {
    if (!SEVERABLE_PRIORITY.has(o.type)) return false;
    if (MOUTH_TYPES.has(o.type) && mouthCount <= 1) return false;
    return true;
  });
  if (candidates.length === 0) return null;

  const impact = normalizeAngle(localImpactAngle);
  let best = candidates[0];
  let bestScore = Infinity;

  for (const org of candidates) {
    const orgAngle = Math.atan2(org.localY, org.localX);
    const angularDist = Math.abs(normalizeAngle(orgAngle - impact));
    // Tentacles & long appendages are slightly easier to snag and tear off
    const bias = org.type === 'tentacle_whip' ? -0.45 : org.type === 'flagellum' ? -0.2 : 0;
    const score = angularDist + bias;
    if (score < bestScore) {
      bestScore = score;
      best = org;
    }
  }

  return best;
}

/**
 * Applies the 20% death penalty to both current DNA and Evolution Progress (biomass).
 */
export function applyDeathPenalty(
  dna: number,
  biomass: number
): {
  nextDna: number;
  dnaLost: number;
  nextBiomass: number;
  biomassLost: number;
} {
  const safeDna = Math.max(0, Math.round(dna));
  const safeBio = Math.max(0, Math.round(biomass));
  const dnaLost = Math.floor(safeDna * DEATH_PENALTY_RATIO);
  const biomassLost = Math.floor(safeBio * DEATH_PENALTY_RATIO);
  return {
    nextDna: Math.max(0, safeDna - dnaLost),
    dnaLost,
    nextBiomass: Math.max(0, safeBio - biomassLost),
    biomassLost,
  };
}

/**
 * Computes day/night phase, sunlight intensity (0..1), and formatted clock (HH:MM) from normalized dayTime (0..1).
 * 0.00 = 06:00 Dawn, 0.25 = 12:00 Noon, 0.55 = 19:12 Dusk, 0.75 = 00:00 Midnight.
 */
export function getDayCycleInfo(dayTime: number): {
  phase: DayPhase;
  phaseLabel: string;
  sunlight: number;
  darknessAlpha: number;
  clockText: string;
  totalHours: number;
  hoursUntilNight: number;
  isPreNightWarningWindow: boolean;
} {
  const t = ((dayTime % 1) + 1) % 1;
  // Map t=0 to 06:00 so player starts in bright morning light
  const totalHours = (t * 24 + 6) % 24;
  const hh = Math.floor(totalHours);
  const mm = Math.floor((totalHours - hh) * 60);
  const clockText = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

  // Smooth sinusoid peaking at noon (t=0.25) and lowest at midnight (t=0.75)
  const rawSun = Math.sin(t * Math.PI * 2);
  const sunlight = Math.max(0, Math.min(1, (rawSun + 0.35) / 1.35));
  const darknessAlpha = Number(((1 - sunlight) * 0.48).toFixed(3));

  let phase: DayPhase = 'day';
  let phaseLabel = 'День';
  if (totalHours >= 5.5 && totalHours < 8.5) {
    phase = 'dawn';
    phaseLabel = 'Рассвет';
  } else if (totalHours >= 8.5 && totalHours < 18.0) {
    phase = 'day';
    phaseLabel = 'День';
  } else if (totalHours >= 18.0 && totalHours < 20.8) {
    phase = 'dusk';
    phaseLabel = 'Закат';
  } else {
    phase = 'night';
    phaseLabel = 'Ночь';
  }

  const hoursUntilNight =
    totalHours >= 5.5 && totalHours < 20.8 ? Number((20.8 - totalHours).toFixed(2)) : 0;
  // Trigger pre-night warning exactly 1 in-game hour before night falls (19:48..20:48)
  const isPreNightWarningWindow = totalHours >= 19.8 && totalHours < 20.8;

  return {
    phase,
    phaseLabel,
    sunlight,
    darknessAlpha,
    clockText,
    totalHours,
    hoursUntilNight,
    isPreNightWarningWindow,
  };
}

/** Circle vs line-segment capsule intersection for organic branching coral reef walls */
export function intersectCircleWithSegment(
  cx: number,
  cy: number,
  radius: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  halfThickness: number
): { hit: boolean; nx: number; ny: number; overlap: number } {
  const abx = x2 - x1;
  const aby = y2 - y1;
  const lenSq = Math.max(0.0001, abx * abx + aby * aby);
  const t = Math.max(0, Math.min(1, ((cx - x1) * abx + (cy - y1) * aby) / lenSq));
  const px = x1 + abx * t;
  const py = y1 + aby * t;
  const dx = cx - px;
  const dy = cy - py;
  const dist = Math.hypot(dx, dy);
  const minDist = radius + halfThickness;
  if (dist < minDist) {
    const nx = dist > 0.001 ? dx / dist : 1;
    const ny = dist > 0.001 ? dy / dist : 0;
    return { hit: true, nx, ny, overlap: minDist - dist };
  }
  return { hit: false, nx: 0, ny: 0, overlap: 0 };
}

/**
 * Generates deterministic organic branching coral reef caves around the tidepool (NO boring circles!).
 * Each cave is woven from curving staghorn & reef-fan coral branches forming a natural archway entrance,
 * winding internal coral baffles, and a glowing treasure alcove.
 */
export function generateCoralCaves(
  count: number,
  worldRadius: number,
  seed = 1337
): CoralCave[] {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const palettes: CoralBranchSegment['hue'][] = [
    'staghorn_rose',
    'reef_magenta',
    'amber_fan',
    'deep_teal',
  ];

  const makeBranch = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    hue: CoralBranchSegment['hue'],
    outwardDirX: number,
    outwardDirY: number
  ): CoralBranchSegment => {
    const mx = (x1 + x2) * 0.5 + outwardDirX * (10 + rand() * 18);
    const my = (y1 + y2) * 0.5 + outwardDirY * (10 + rand() * 18);
    const twigs: CoralSubBranch[] = [];
    const twigCount = 2 + Math.floor(rand() * 3);
    for (let t = 0; t < twigCount; t++) {
      const frac = 0.2 + (t / Math.max(1, twigCount - 1)) * 0.6 + (rand() - 0.5) * 0.08;
      const bx = (1 - frac) * (1 - frac) * x1 + 2 * (1 - frac) * frac * mx + frac * frac * x2;
      const by = (1 - frac) * (1 - frac) * y1 + 2 * (1 - frac) * frac * my + frac * frac * y2;
      const baseAngle = Math.atan2(outwardDirY, outwardDirX) + (rand() - 0.5) * 1.15;
      const twigLen = 22 + rand() * 26;
      const tx = bx + Math.cos(baseAngle) * twigLen;
      const ty = by + Math.sin(baseAngle) * twigLen;
      twigs.push({ x1: bx, y1: by, x2: tx, y2: ty, thickness: thickness * (0.45 + rand() * 0.2) });
      // Fork tip for realistic staghorn coral silhouette!
      const forkAngle = baseAngle + (rand() < 0.5 ? 0.52 : -0.52);
      const forkLen = twigLen * 0.52;
      twigs.push({
        x1: (bx + tx) * 0.55,
        y1: (by + ty) * 0.55,
        x2: (bx + tx) * 0.55 + Math.cos(forkAngle) * forkLen,
        y2: (by + ty) * 0.55 + Math.sin(forkAngle) * forkLen,
        thickness: thickness * 0.34,
      });
    }
    return { x1, y1, cx: mx, cy: my, x2, y2, thickness, hue, twigs };
  };

  const caves: CoralCave[] = [];
  for (let i = 0; i < count; i++) {
    const sectorAngle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const dist = 560 + rand() * Math.max(400, worldRadius - 1150);
    const cx = Math.cos(sectorAngle) * dist;
    const cy = Math.sin(sectorAngle) * dist;
    const outerRadius = 185 + rand() * 52;
    const entranceAngle = sectorAngle + Math.PI + (rand() - 0.5) * 0.65;

    const branches: CoralBranchSegment[] = [];
    // Build jagged organic coral perimeter as connected branching segments leaving a clear ~1.12 rad entrance!
    const arcSegments = 10;
    const startAngle = entranceAngle + 0.58;
    const totalArc = Math.PI * 2 - 1.16;
    const pts: Array<{ x: number; y: number; a: number }> = [];
    for (let k = 0; k <= arcSegments; k++) {
      const a = startAngle + (k / arcSegments) * totalArc;
      // Asymmetric reef lobes (never a geometric circle!)
      const lobe = 1 + Math.sin(a * 3 + i * 1.7) * 0.14 + (rand() - 0.5) * 0.16;
      const r = outerRadius * lobe;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a });
    }
    for (let k = 0; k < pts.length - 1; k++) {
      const p1 = pts[k];
      const p2 = pts[k + 1];
      const midA = (p1.a + p2.a) * 0.5;
      const hue = palettes[(i + k) % palettes.length];
      branches.push(
        makeBranch(
          p1.x,
          p1.y,
          p2.x,
          p2.y,
          17 + rand() * 7,
          hue,
          Math.cos(midA),
          Math.sin(midA)
        )
      );
    }

    // Internal twisting coral reef ribs (mini-labyrinth baffles!)
    const fwdX = Math.cos(entranceAngle);
    const fwdY = Math.sin(entranceAngle);
    const sideX = -fwdY;
    const sideY = fwdX;

    // First branching coral baffle protruding from right wall
    branches.push(
      makeBranch(
        cx + fwdX * (outerRadius * 0.34) + sideX * (outerRadius * 0.72),
        cy + fwdY * (outerRadius * 0.34) + sideY * (outerRadius * 0.72),
        cx + fwdX * (outerRadius * 0.16) + sideX * (outerRadius * 0.08),
        cy + fwdY * (outerRadius * 0.16) + sideY * (outerRadius * 0.08),
        15,
        'staghorn_rose',
        fwdX,
        fwdY
      )
    );
    // Second branching coral baffle protruding from left wall deeper inside
    branches.push(
      makeBranch(
        cx - fwdX * (outerRadius * 0.18) - sideX * (outerRadius * 0.72),
        cy - fwdY * (outerRadius * 0.18) - sideY * (outerRadius * 0.72),
        cx - fwdX * (outerRadius * 0.28) - sideX * (outerRadius * 0.06),
        cy - fwdY * (outerRadius * 0.28) - sideY * (outerRadius * 0.06),
        15,
        'amber_fan',
        -fwdX,
        -fwdY
      )
    );

    const chamberX = cx - fwdX * (outerRadius * 0.48);
    const chamberY = cy - fwdY * (outerRadius * 0.48);

    caves.push({
      id: `cave_${i + 1}`,
      centerX: cx,
      centerY: cy,
      outerRadius,
      entranceAngle,
      branches,
      rocks: [],
      chamberX,
      chamberY,
      lootClaimed: false,
    });
  }

  return caves;
}

/**
 * Generates multi-bite edible aquatic plants (4..7 bites each!) for herbivores & omnivores.
 */
export function generateEdiblePlants(
  count: number,
  worldRadius: number,
  seed = 7331
): EdiblePlant[] {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const hues: EdiblePlant['hue'][] = ['emerald', 'jade', 'mint_gold'];
  const plants: EdiblePlant[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const dist = i < 3 ? 210 + rand() * 240 : 380 + rand() * Math.max(420, worldRadius - 750);
    const maxBites = 4 + Math.floor(rand() * 4); // Exact 4..7 bites!
    const frondAngles: number[] = [];
    for (let f = 0; f < maxBites; f++) {
      frondAngles.push((f / maxBites) * Math.PI * 2 + (rand() - 0.5) * 0.3);
    }
    plants.push({
      id: `plant_${i + 1}`,
      x: Math.cos(a) * dist,
      y: Math.sin(a) * dist,
      radius: 26 + rand() * 10,
      bitesRemaining: maxBites,
      maxBites,
      regrowTimer: 0,
      biteCooldown: 0,
      hitFlash: 0,
      swayPhase: rand() * Math.PI * 2,
      hue: hues[i % hues.length],
      frondAngles,
    });
  }
  return plants;
}

/**
 * Attempts 1 graze bite on an edible aquatic plant.
 * Only herbivores & omnivores (`canEatPlant === true`) can graze it, up to `maxBites` (4..7) times!
 */
export function biteEdiblePlant(
  plant: EdiblePlant,
  canEatPlant: boolean
): {
  ate: boolean;
  depleted: boolean;
  remainingBites: number;
} {
  if (!canEatPlant || plant.bitesRemaining <= 0 || plant.biteCooldown > 0) {
    return { ate: false, depleted: plant.bitesRemaining <= 0, remainingBites: plant.bitesRemaining };
  }
  plant.bitesRemaining = Math.max(0, plant.bitesRemaining - 1);
  plant.biteCooldown = 0.42;
  plant.hitFlash = 1.0;
  if (plant.bitesRemaining === 0) {
    plant.regrowTimer = 26;
  }
  return {
    ate: true,
    depleted: plant.bitesRemaining === 0,
    remainingBites: plant.bitesRemaining,
  };
}

/** Advances edible plant cooldowns and regrows depleted bushes back to 4..7 full bites */
export function tickEdiblePlant(plant: EdiblePlant, dt: number): void {
  plant.biteCooldown = Math.max(0, plant.biteCooldown - dt);
  plant.hitFlash = Math.max(0, plant.hitFlash - dt * 5);
  if (plant.bitesRemaining <= 0) {
    plant.regrowTimer -= dt;
    if (plant.regrowTimer <= 0) {
      plant.bitesRemaining = plant.maxBites;
      plant.regrowTimer = 0;
    }
  }
}

/**
 * Returns whether the player is in the late pre-land evolutionary phase (Strata 7-8)
 * where proto-lungs require periodically surfacing to gulp atmospheric air.
 */
export function requiresSurfaceBreathing(sizeTier: number): boolean {
  return sizeTier >= 7;
}
