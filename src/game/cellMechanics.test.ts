import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addOrganWithSymmetry,
  computeCappedSpitterSalvo,
  computeCellStats,
  createStarterMorphology,
  DEFAULT_UNLOCKED_ORGANS,
  DISCOVERABLE_ORGANS,
  getScaledOrganDnaCost,
  isOrganAllowedAtStratum,
  ORGAN_CATALOG,
  ORGAN_LIST,
  removeOrganWithRefund,
  resizeOrganWithDnaDelta,
} from '../core/organCatalog';
import {
  applyCreatureProgressGain,
  createInitialSaveState,
  createPortableSaveCapsule,
  migrateCellToCreatureProgress,
  parsePortableSaveCapsule,
} from '../core/evolutionState';
import { generateProceduralGalaxy } from '../core/galaxyGenerator';
import { computeFlagellumChain, computeOrganPropulsion } from './flagellaPhysics';
import {
  BOSS_MAX_CHASE_SEC,
  canSwallowMicrobeWhole,
  capGiantContactDamage,
  COLOSSAL_TITAN_BASE_RADIUS,
  computeCameraZoom,
  computeCombatDamage,
  computeElasticRecoil,
  computeRadiusFromBiomass,
  CONTACT_ATTACK_COOLDOWN_SEC,
  ECOSYSTEM_GIANT_QUOTAS,
  ELECTRIC_STUN_DELAY_SEC,
  ELECTRIC_STUN_DURATION_SEC,
  getBossLeashRadii,
  getGeneUpgradeCost,
  getGeneUpgradeRequiredStratum,
  getMorphStageForTier,
  getNightThreatProfile,
  getShelterUpgradeCost,
  getShelterUpgradeRequiredStratum,
  getSizeTierForBiomass,
  getSpitterParamsForStratum,
  getStratumBossSpec,
  getStratumEnemyProfile,
  GIANT_MAX_SPEED,
  GIANT_SPAWN_MIN_DIST,
  MAX_CELL_BIOMASS,
  MAX_SHELTER_UPGRADE_LEVEL,
  MID_GIANT_BASE_RADIUS,
  SIZE_TIERS,
  SPIKED_HERBIVORE_BASE_RADIUS,
} from './scaleSystem';
import {
  addBiteWound,
  applyDeathPenalty,
  biteEdiblePlant,
  computeWoundIndentAtAngle,
  createShelterStrip,
  evaluateStripShelterStatus,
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
  SHELTER_STRIP_BASE_HP,
  SHELTER_STRIP_MAX_HP,
  tickEdiblePlant,
} from './survivalMechanics';

test('flagellum chain generates articulated 8-segment wave that responds to phase and speed', () => {
  const starter = createStarterMorphology();
  const flag = starter.organs.find((o) => o.type === 'flagellum')!;
  assert.ok(flag, 'starter cell should have a flagellum');

  const c1 = computeFlagellumChain({
    organ: flag,
    cellX: 0,
    cellY: 0,
    cellAngle: 0,
    cellRadius: 28,
    lengthScale: 1.1,
    widthScale: 1.0,
    phase: 0,
    speedRatio: 0.5,
    angularVelocity: 0,
  });

  const c2 = computeFlagellumChain({
    organ: flag,
    cellX: 0,
    cellY: 0,
    cellAngle: 0,
    cellRadius: 28,
    lengthScale: 1.1,
    widthScale: 1.0,
    phase: Math.PI * 0.65,
    speedRatio: 1.4,
    angularVelocity: 1.2,
  });

  assert.equal(c1.nodes.length, 9);
  assert.ok(c1.tipWorldX < c1.baseWorldX, 'rear flagellum extends backward behind cell');
  assert.notEqual(c1.tipWorldY, c2.tipWorldY, 'traveling sine wave bends tip over time');
  assert.ok(c2.waveIntensity > c1.waveIntensity, 'higher speed increases wave amplitude');
});

test('organ propulsion increases forward thrust with extra flagella and turning with cilia', () => {
  const base = createStarterMorphology();
  const baseStats = computeCellStats(base);

  const boosted = addOrganWithSymmetry(base.organs, 'flagellum', -0.95, 0.35, true, 200, 'f');
  assert.equal(boosted.dnaSpent, getScaledOrganDnaCost('flagellum', 1.0) * 2);
  const fasterStats = computeCellStats({ ...base, organs: boosted.organs });

  assert.ok(fasterStats.maxSpeed > baseStats.maxSpeed);

  const fBase = computeOrganPropulsion({
    organs: base.organs,
    cellAngle: 0,
    desiredDirX: 1,
    desiredDirY: 0,
    desiredMagnitude: 1,
    isBoosting: false,
    baseThrust: baseStats.forwardThrust,
    strafePower: baseStats.strafePower,
    turnRate: baseStats.turnRate,
  });

  const fFast = computeOrganPropulsion({
    organs: boosted.organs,
    cellAngle: 0,
    desiredDirX: 1,
    desiredDirY: 0,
    desiredMagnitude: 1,
    isBoosting: false,
    baseThrust: fasterStats.forwardThrust,
    strafePower: fasterStats.strafePower,
    turnRate: fasterStats.turnRate,
  });

  assert.ok(fFast.fx > fBase.fx, 'adding mirrored flagella increases net forward force');
});

test('organic discovery progression starts only with bare essentials while jaws/spikes/spitter are discoverable', () => {
  assert.deepEqual([...DEFAULT_UNLOCKED_ORGANS].sort(), ['eyespot', 'filter_mouth', 'flagellum']);
  assert.ok(DISCOVERABLE_ORGANS.includes('jaws'));
  assert.ok(DISCOVERABLE_ORGANS.includes('spike'));
  assert.ok(DISCOVERABLE_ORGANS.includes('spitter'));
  assert.ok(DISCOVERABLE_ORGANS.includes('cilia'));
  assert.ok(DISCOVERABLE_ORGANS.includes('electric_organ'));
});

test('8-stratum scale starts tiny vs 10x Colossal Mega-Titan and grows until Titan can be swallowed whole', () => {
  assert.equal(SIZE_TIERS.length, 8);
  const r1 = computeRadiusFromBiomass(0);
  const r4 = computeRadiusFromBiomass(800);
  const r8 = computeRadiusFromBiomass(MAX_CELL_BIOMASS);

  assert.ok(r1 < r4 && r4 < r8, 'cell radius grows continuously across 8 strata');
  assert.equal(getSizeTierForBiomass(0).tier, 1);
  assert.equal(getSizeTierForBiomass(MAX_CELL_BIOMASS).tier, 8);

  // At Tier 1, Mega-Titan (~148px) is >8x larger than player (18px) and impossible to swallow
  assert.ok(COLOSSAL_TITAN_BASE_RADIUS / r1 >= 8);
  assert.equal(canSwallowMicrobeWhole(r1, COLOSSAL_TITAN_BASE_RADIUS, 'carnivore'), false);

  // At Tier 8 (radius ~219px), player outgrows Mega-Titan and can swallow it whole!
  assert.ok(r8 > COLOSSAL_TITAN_BASE_RADIUS * 1.35);
  assert.equal(canSwallowMicrobeWhole(r8, COLOSSAL_TITAN_BASE_RADIUS, 'carnivore'), true);

  const z1 = computeCameraZoom(0, 0);
  const z8 = computeCameraZoom(MAX_CELL_BIOMASS, 0.2);
  assert.ok(z8 < z1 * 0.35, 'camera zooms dramatically out across 8 strata');
});

test('organ scaling increases DNA cost, boosts spike damage, and slows cell speed via mass tradeoff', () => {
  const base = createStarterMorphology();
  const added = addOrganWithSymmetry(base.organs, 'spike', 0.72, 0.62, true, 300, 'sp', 1.0);
  const unitBaseCost = getScaledOrganDnaCost('spike', 1.0);
  assert.equal(added.dnaSpent, unitBaseCost * 2);

  const statsNormal = computeCellStats({ ...base, organs: added.organs });
  const spikeId = added.organs[added.organs.length - 1].id;

  // Scale spikes up to 1.55x -> costs extra DNA, deals more damage, adds heavy mass, lowers speed!
  const enlarged = resizeOrganWithDnaDelta(added.organs, spikeId, 1.55, true, 300);
  assert.ok(enlarged.dnaDelta > 0, 'enlarging organ costs additional DNA');
  const statsBig = computeCellStats({ ...base, organs: enlarged.organs });

  assert.ok(statsBig.spikeDamage > statsNormal.spikeDamage, 'larger spike deals higher damage');
  assert.ok(statsBig.totalMass > statsNormal.totalMass, 'larger spike adds physical mass');
  assert.ok(statsBig.maxSpeed < statsNormal.maxSpeed, 'heavy oversized spikes reduce swimming speed');

  // Shrinking back to 1.0 refunds the exact DNA delta
  const shrunk = resizeOrganWithDnaDelta(enlarged.organs, spikeId, 1.0, true, 300);
  assert.equal(shrunk.dnaDelta, -enlarged.dnaDelta);

  // Removing refunds 100% of current scaled DNA cost
  const removed = removeOrganWithRefund(shrunk.organs, spikeId, true);
  assert.equal(removed.dnaRefunded, added.dnaSpent);
  assert.equal(removed.organs.length, base.organs.length);
});

test('elastic collision recoil separates cells by mass ratio and momentum gates combat damage', () => {
  assert.ok(CONTACT_ATTACK_COOLDOWN_SEC >= 0.45);
  assert.ok(ELECTRIC_STUN_DELAY_SEC >= 0.6 && ELECTRIC_STUN_DURATION_SEC >= 1.0);

  const recoil = computeElasticRecoil({
    nx: 1,
    ny: 0,
    massA: 100,
    massB: 400,
    vxA: 180,
    vyA: 0,
    vxB: -60,
    vyB: 0,
  });

  assert.ok(recoil.dvxA < 0, 'cell A bounces backward along collision normal');
  assert.ok(recoil.dvxB > 0, 'cell B bounces forward along collision normal');
  assert.ok(Math.abs(recoil.dvxA) > Math.abs(recoil.dvxB) * 3, 'lighter cell recoils more than heavier cell');
  assert.equal(recoil.closingSpeed, 240);

  const slowHit = computeCombatDamage(22, 30, 30, 2, 40);
  const fastRam = computeCombatDamage(22, 30, 30, 2, 260);
  assert.ok(fastRam > slowHit, 'high-speed impact deals more damage than a gentle graze');
});

test('control organ evolution increases control tier, radar range, and unlocks reflex warning', () => {
  const base = createStarterMorphology();
  const baseStats = computeCellStats(base);
  assert.equal(baseStats.hasReflexWarning, false);

  const withGanglion = addOrganWithSymmetry(base.organs, 'ganglion', 0.2, 0, true, 300, 'g');
  const evolvedStats = computeCellStats({ ...base, organs: withGanglion.organs });

  assert.equal(evolvedStats.hasReflexWarning, true);
  assert.ok(evolvedStats.controlDamping > baseStats.controlDamping);
  assert.ok(evolvedStats.controlTier >= baseStats.controlTier);
});

test('procedural spiral galaxy generation is deterministic per seed', () => {
  const g1 = generateProceduralGalaxy(42071, 120, 5);
  const g2 = generateProceduralGalaxy(42071, 120, 5);
  const g3 = generateProceduralGalaxy(99999, 120, 5);

  assert.equal(g1.length, 120);
  assert.equal(g1[0].isHome, true);
  assert.deepEqual(g1, g2);
  assert.notEqual(g1[10].name, g3[10].name);
});

test('Cell to Creature migration preserves progress and transitions DNA evolution into XP leveling', () => {
  const save = createInitialSaveState(12345);
  save.morphology.speciesName = 'Хищноспора';
  save.cellProgress.evolutionProgress = 100;
  save.cellProgress.totalDnaEarned = 320;
  const withJaws = addOrganWithSymmetry(save.morphology.organs, 'jaws', 1.0, 0, true, 100, 'j');
  save.morphology.organs = withJaws.organs;

  const migrated = migrateCellToCreatureProgress(save);
  assert.equal(migrated.activeStage, 'creature_tech');
  assert.equal(migrated.creatureProgress.entered, true);
  assert.equal(migrated.creatureProgress.inheritedDiet, 'omnivore');
  assert.ok(migrated.creatureProgress.stats.unspentStatPoints >= 5);

  const unlocked = applyCreatureProgressGain(migrated.creatureProgress, 20, 0, 10);
  assert.equal(unlocked.stats.xpUnlocked, true);
  const leveled = applyCreatureProgressGain(unlocked, 0, 140, 20);
  assert.ok(leveled.stats.level >= 2, 'XP progression levels up once DNA hits 100%');
});

test('giant ecosystem gradation enforces 1 rare slow mega-titan, 3 x5 giants, 2 peaceful spiked herbivores, far spawns, and non-one-shot damage caps', () => {
  assert.equal(ECOSYSTEM_GIANT_QUOTAS.megaTitans, 1);
  assert.equal(ECOSYSTEM_GIANT_QUOTAS.midGiants, 3);
  assert.equal(ECOSYSTEM_GIANT_QUOTAS.spikedHerbivores, 2);

  // Starter cell radius is super tiny (11px); mid-giants & spiked herbivores are ~5.6-6x size and swallowable later
  const r1 = computeRadiusFromBiomass(0);
  const r6 = computeRadiusFromBiomass(18500);
  assert.ok(MID_GIANT_BASE_RADIUS / r1 >= 4.5 && MID_GIANT_BASE_RADIUS / r1 <= 6.2);
  assert.ok(SPIKED_HERBIVORE_BASE_RADIUS / r1 >= 5.0 && SPIKED_HERBIVORE_BASE_RADIUS / r1 <= 6.5);
  assert.equal(canSwallowMicrobeWhole(r1, SPIKED_HERBIVORE_BASE_RADIUS, 'carnivore'), false);
  assert.equal(canSwallowMicrobeWhole(r6, SPIKED_HERBIVORE_BASE_RADIUS, 'carnivore'), true);

  // Far-away spawn distances so big creatures never pop in right next to the player
  assert.ok(GIANT_SPAWN_MIN_DIST.megaTitan >= 1200);
  assert.ok(GIANT_SPAWN_MIN_DIST.midGiant >= 800);
  assert.ok(GIANT_SPAWN_MIN_DIST.spikedHerbivore >= 800);

  // Super-slow speed caps: even slow Tier 1 starter player easily outswims every giant!
  const starterTier1Stats = computeCellStats(createStarterMorphology(), { sizeTier: 1 });
  assert.ok(GIANT_MAX_SPEED.megaTitanChase < starterTier1Stats.maxSpeed * 0.65);
  assert.ok(GIANT_MAX_SPEED.midGiantChase < starterTier1Stats.maxSpeed * 0.8);
  assert.ok(GIANT_MAX_SPEED.spikedHerbivore < starterTier1Stats.maxSpeed * 0.55);

  // Single accidental graze never one-shots a full-HP player
  const maxHp = starterTier1Stats.maxHp;
  const titanHit = capGiantContactDamage(140, maxHp, 'mega_titan');
  const midHit = capGiantContactDamage(120, maxHp, 'mid_giant');
  const spikePrick = capGiantContactDamage(90, maxHp, 'spiked_herbivore');

  assert.ok(titanHit < maxHp * 0.5, 'even mega-titan graze cannot one-shot full-HP player');
  assert.ok(midHit < titanHit, 'x5 giant hits softer than colossal mega-titan');
  assert.ok(spikePrick < midHit, 'peaceful spiked herbivore prick is gentler warning damage');
});

test('25% faster progression starts tiny, slow, and weak; extra flagella at Tier 1 hit stratum speed cap while ascending strata + gene upgrades scale gradually', () => {
  assert.equal(MAX_CELL_BIOMASS, 27000);
  assert.equal(computeRadiusFromBiomass(0), 11);

  const starter = createStarterMorphology();
  const t1Base = computeCellStats(starter, { sizeTier: 1 });
  assert.ok(t1Base.maxSpeed < 145, 'Tier 1 starter swims modestly before ascending strata');
  assert.ok(t1Base.biteDamage < 10, 'Tier 1 starter hits weakly');
  assert.ok(t1Base.maxHp < 70, 'Tier 1 starter has modest membrane HP');

  // Slapping 4 extra flagella on at Tier 1 cannot jump straight to max endgame speed!
  const with2 = addOrganWithSymmetry(starter.organs, 'flagellum', -0.95, 0.32, true, 500, 'f1');
  const with4 = addOrganWithSymmetry(with2.organs, 'flagellum', -0.92, 0.56, true, 500, 'f2');
  const t1Stacked = computeCellStats({ ...starter, organs: with4.organs }, { sizeTier: 1 });
  assert.ok(
    t1Stacked.maxSpeed <= t1Stacked.stratumSpeedCap && t1Stacked.maxSpeed <= 165,
    'Tier 1 speed ceiling prevents instant max speed from stacking flagella'
  );

  // Ascending to Stratum 6 and upgrading cell genes raises speed, damage, HP, and energy substantially
  const t6Upgraded = computeCellStats(
    { ...starter, organs: with4.organs },
    {
      sizeTier: 6,
      upgrades: { speed: 6, attack: 6, vitality: 6, metabolism: 5 },
    }
  );
  assert.ok(t6Upgraded.maxSpeed > t1Stacked.maxSpeed * 1.9);
  assert.ok(t6Upgraded.biteDamage > t1Base.biteDamage * 2.5);
  assert.ok(t6Upgraded.maxHp > t1Base.maxHp * 2.4);
  assert.ok(t6Upgraded.maxEnergy > t1Base.maxEnergy);
  assert.ok(getGeneUpgradeCost(5) > getGeneUpgradeCost(0));
  assert.ok(getGeneUpgradeRequiredStratum(8) > getGeneUpgradeRequiredStratum(1));
});

test('ranged spitters are strictly solo, slower than Tier 1 player, shoot slow dodgeable projectiles, and have short unprovoked chase leash', () => {
  const starterTier1 = computeCellStats(createStarterMorphology(), { sizeTier: 1 });
  const spitterT1 = getSpitterParamsForStratum(1);
  const spitterT7 = getSpitterParamsForStratum(7);

  assert.equal(spitterT1.maxCount, 1, 'no spitter packs in Stratum 1');
  assert.ok(spitterT1.maxSpeed < starterTier1.maxSpeed * 0.72, 'Tier 1 player can easily outswim a Tier 1 spitter');
  assert.ok(spitterT1.projectileSpeed <= 160, 'Tier 1 spitter projectiles are slow and dodgeable');
  assert.ok(spitterT1.fireCooldown >= 3.5, 'Tier 1 spitter fires infrequently');
  assert.ok(spitterT1.maxUnprovokedChaseSec <= 4.5, 'spitter gives up quickly if not provoked');
  assert.ok(spitterT7.maxSpeed > spitterT1.maxSpeed && spitterT7.projectileSpeed > spitterT1.projectileSpeed);
});

test('portable cross-app save capsule losslessly transfers species, gene upgrades, unlocked organs, galaxy seed, and creature inheritance', () => {
  const save = createInitialSaveState(77331);
  save.morphology.speciesName = 'Квантоспора';
  save.cellProgress.sizeTier = 5;
  save.cellProgress.biomass = 11200;
  save.cellProgress.evolutionProgress = 42;
  save.cellProgress.dna = 240;
  save.cellProgress.upgrades = { speed: 4, attack: 3, vitality: 2, metabolism: 5, shelterStrength: 2 };
  save.cellProgress.unlockedOrgans.push('jaws', 'spike');

  const capsule = createPortableSaveCapsule(save);
  assert.equal(capsule.format, 'biogenesis_transfer_v1');
  assert.equal(capsule.speciesSummary.name, 'Квантоспора');
  assert.equal(capsule.speciesSummary.sizeTier, 5);
  assert.equal(capsule.inheritedCreaturePreview.entered, true);

  const raw = JSON.stringify(capsule);
  const imported = parsePortableSaveCapsule(raw);
  assert.ok(imported.save && !imported.error);
  assert.equal(imported.save.morphology.speciesName, 'Квантоспора');
  assert.deepEqual(imported.save.cellProgress.upgrades, {
    speed: 4,
    attack: 3,
    vitality: 2,
    metabolism: 5,
    shelterStrength: 2,
  });
  assert.equal(imported.save.galaxy.seed, 77331);
  assert.ok(imported.save.cellProgress.unlockedOrgans.includes('jaws'));

  const bad = parsePortableSaveCapsule('{not valid json');
  assert.ok(bad.error && !bad.save);
});

test('expanded organ catalog raises prices and wires internal healing, chloroplast, heart, air sac, and tentacle stats', () => {
  assert.equal(ORGAN_LIST.length, 28);
  assert.ok(ORGAN_CATALOG.flagellum.dnaCost >= 30);
  assert.ok(ORGAN_CATALOG.jaws.dnaCost >= 50);
  assert.ok(ORGAN_CATALOG.electric_organ.dnaCost >= 100);

  const starter = createStarterMorphology();
  const baseStats = computeCellStats(starter, { sizeTier: 4 });
  const r1 = addOrganWithSymmetry(starter.organs, 'regen_gland', -0.2, 0.2, false, 500, 'rg');
  const r2 = addOrganWithSymmetry(r1.organs, 'chloroplast', 0.1, -0.3, false, 500, 'ch');
  const r3 = addOrganWithSymmetry(r2.organs, 'bio_heart', 0.0, 0.0, false, 500, 'bh');
  const r4 = addOrganWithSymmetry(r3.organs, 'air_sac', 0.3, 0.3, false, 500, 'as');
  const r5 = addOrganWithSymmetry(r4.organs, 'tentacle_whip', 0.7, 0.7, false, 500, 'tw');
  const enhanced = computeCellStats({ ...starter, organs: r5.organs }, { sizeTier: 4 });

  assert.ok(enhanced.hpRegenPerSec > 0, 'regen gland grants passive healing');
  assert.ok(enhanced.solarRegen > 0, 'chloroplast grants daytime photosynthesis');
  assert.ok(enhanced.maxHp > baseStats.maxHp + 20, 'bio heart boosts HP');
  assert.ok(enhanced.fatigueResistance > 0, 'bio heart lowers fatigue rate');
  assert.ok(enhanced.maxOxygen > 100, 'air sac extends surface breathing oxygen');
  assert.ok(enhanced.tentacleDamage > 0, 'tentacle whip provides grappling damage');
});

test('visual bite wounds indent membrane at impact angle, heal with nutrition, and organ severing spares last mouth', () => {
  const wounds = addBiteWound([], 0.4, 0.45);
  assert.equal(wounds.length, 1);
  const indentAtHit = computeWoundIndentAtAngle(wounds, 0.4);
  const indentOpposite = computeWoundIndentAtAngle(wounds, 0.4 + Math.PI);
  assert.ok(indentAtHit < 0.78, 'membrane is deeply indented right at the bite site');
  assert.equal(indentOpposite, 1, 'opposite side of cell membrane stays intact');

  const healed = healBiteWounds(wounds, 0.5);
  assert.equal(healed.length, 0, 'sufficient healing removes bite wounds completely');

  // Organ severing prefers nearby peripheral appendages and NEVER severs the last mouth!
  const starter = createStarterMorphology();
  const withWhip = addOrganWithSymmetry(starter.organs, 'tentacle_whip', 0.7, 0.7, false, 300, 'tw').organs;
  const severedNearWhip = selectSeverableOrgan(withWhip, Math.atan2(0.7, 0.7));
  assert.ok(severedNearWhip);
  assert.equal(severedNearWhip.type, 'tentacle_whip');

  const onlyMouthAndFlagellum = starter.organs.filter((o) => o.type === 'filter_mouth' || o.type === 'flagellum');
  const spared = selectSeverableOrgan(onlyMouthAndFlagellum, 0);
  assert.equal(spared, null, 'never strips organism below 2 essential organs or removes last mouth');
});

test('death penalty deducts exact 20% DNA and 20% biomass; branching coral caves, day/night clock, and late surface breathing work', () => {
  const penalty = applyDeathPenalty(250, 10000);
  assert.equal(penalty.dnaLost, 50);
  assert.equal(penalty.nextDna, 200);
  assert.equal(penalty.biomassLost, 2000);
  assert.equal(penalty.nextBiomass, 8000);

  const caves = generateCoralCaves(4, 1800, 42071);
  assert.equal(caves.length, 4);
  for (const c of caves) {
    assert.ok(c.branches.length >= 9, 'each coral cave is built from curving organic coral branches (not circles)');
    assert.ok(c.branches.some((b) => b.twigs.length > 0), 'coral branches sprout staghorn twigs');
    assert.ok(Math.hypot(c.chamberX - c.centerX, c.chamberY - c.centerY) < c.outerRadius);
  }
  const segHit = intersectCircleWithSegment(10, 5, 12, 0, 0, 40, 0, 6);
  assert.equal(segHit.hit, true);
  assert.ok(segHit.overlap > 0);

  assert.equal(getDayCycleInfo(0.04).phase, 'dawn');
  assert.equal(getDayCycleInfo(0.3).phase, 'day');
  assert.equal(getDayCycleInfo(0.6).phase, 'dusk');
  assert.equal(getDayCycleInfo(0.85).phase, 'night');
  assert.ok(getDayCycleInfo(0.85).darknessAlpha > getDayCycleInfo(0.3).darknessAlpha);

  assert.equal(requiresSurfaceBreathing(6), false);
  assert.equal(requiresSurfaceBreathing(7), true);
  assert.equal(requiresSurfaceBreathing(8), true);
});

test('modular green plant strips start at 3 hits and upgrade 3->4->5->6->7 hits, collide cleanly, and enclose shelter', () => {
  assert.equal(SHELTER_FIBER_COST, 1);
  assert.equal(SHELTER_STRIP_BASE_HP, 3);
  assert.equal(SHELTER_STRIP_MAX_HP, 3);
  assert.equal(MAX_SHELTER_UPGRADE_LEVEL, 4);
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((lvl) => getShelterStripMaxHp(lvl)),
    [3, 4, 5, 6, 7]
  );
  assert.ok(getShelterUpgradeCost(3) > getShelterUpgradeCost(0));
  assert.ok(getShelterUpgradeRequiredStratum(4) >= getShelterUpgradeRequiredStratum(1));

  const strip = createShelterStrip('s1', 0, -60, 0, 20, 0);
  assert.equal(strip.hp, 3);
  assert.equal(strip.maxHp, 3);

  const upgradedStrip = createShelterStrip('s2', 0, -60, 0, 20, 4);
  assert.equal(upgradedStrip.hp, 7);
  assert.equal(upgradedStrip.maxHp, 7);

  // Capsule collision catches predator hitting the strip
  const hitCheck = intersectCircleWithStrip(0, -45, 20, strip);
  assert.equal(hitCheck.hit, true);
  assert.ok(hitCheck.overlap > 0);

  // Base strip takes exact 3 hits to break
  assert.deepEqual(hitShelterStrip(strip), { broken: false, remainingHp: 2 });
  assert.deepEqual(hitShelterStrip(strip), { broken: false, remainingHp: 1 });
  assert.deepEqual(hitShelterStrip(strip), { broken: true, remainingHp: 0 });

  // 3 intact strips covering multiple octants form a valid shelter
  const sA = createShelterStrip('a', 0, -55, 0, 20, 1);
  const sB = createShelterStrip('b', 55, 25, Math.PI * 0.6, 20, 1);
  const sC = createShelterStrip('c', -55, 25, -Math.PI * 0.6, 20, 1);
  const enclosed = evaluateStripShelterStatus(0, 0, 20, [sA, sB, sC]);
  assert.equal(enclosed.inShelter, true);
  assert.equal(enclosed.nearbyStripCount, 3);
  assert.equal(enclosed.avgIntegrityPct, 100);
});

test('progressive eye vision clarity starts genuinely tight & blurry and widens step-by-step to 100% sharp sight', () => {
  const starter = createStarterMorphology();
  const blindMorph = {
    ...starter,
    organs: starter.organs.filter((o) => o.type !== 'eyespot'),
  };
  const blindStats = computeCellStats(blindMorph, { sizeTier: 1 });
  const starterStats = computeCellStats(starter, { sizeTier: 1 });

  const withStalk = addOrganWithSymmetry(blindMorph.organs, 'stalk_eye', 0.5, 0.4, true, 500, 'se');
  const stalkStats = computeCellStats({ ...blindMorph, organs: withStalk.organs }, { sizeTier: 2 });

  const withCompound = addOrganWithSymmetry(blindMorph.organs, 'compound_eye', 0.5, 0.4, true, 500, 'ce');
  const compStats = computeCellStats({ ...blindMorph, organs: withCompound.organs }, { sizeTier: 3 });

  const withPredator = addOrganWithSymmetry(blindMorph.organs, 'predator_eye', 0.5, 0.4, true, 500, 'pe');
  const predStats = computeCellStats({ ...blindMorph, organs: withPredator.organs }, { sizeTier: 4 });

  const withAbyssal = addOrganWithSymmetry(blindMorph.organs, 'abyssal_eye', 0.5, 0.4, true, 500, 'ae');
  const abyssStats = computeCellStats({ ...blindMorph, organs: withAbyssal.organs }, { sizeTier: 6 });

  assert.ok(blindStats.visionClarity < starterStats.visionClarity);
  assert.ok(starterStats.visionClarity <= 0.32, 'starter eye has tight sharp focus and heavy outer blur');
  assert.ok(stalkStats.visionClarity > starterStats.visionClarity + 0.15);
  assert.ok(compStats.visionClarity > stalkStats.visionClarity + 0.15);
  assert.ok(predStats.visionClarity >= 0.9, 'predator eyes clear almost the entire viewport');
  assert.equal(abyssStats.visionClarity, 1, 'abyssal eyes grant 100% full-screen clarity');
  assert.ok(abyssStats.nightVision > predStats.nightVision && predStats.nightVision > 0);
});

test('Stage 6+ strict limb gating, multi-bite aquatic plants (4-7 bites), short boss chase leash, and balanced hunters', () => {
  // Fins & arms are strictly forbidden during cell Stages 1..5 and unlock only at Stage 6+!
  for (let tier = 1; tier <= 5; tier++) {
    assert.equal(isOrganAllowedAtStratum('pectoral_fin', tier), false);
    assert.equal(isOrganAllowedAtStratum('claw_arm', tier), false);
    assert.equal(isOrganAllowedAtStratum('grab_hand', tier), false);
    assert.equal(isOrganAllowedAtStratum('webbed_leg', tier), false);
    assert.equal(isOrganAllowedAtStratum('amphib_leg', tier), false);
  }
  assert.equal(isOrganAllowedAtStratum('pectoral_fin', 6), true);
  assert.equal(isOrganAllowedAtStratum('claw_arm', 7), true);
  assert.equal(isOrganAllowedAtStratum('amphib_leg', 8), true);

  // Multi-bite edible aquatic plants support 4..7 bites for herbivores/omnivores and regrow after depletion
  const plants = generateEdiblePlants(10, 900, 1337);
  assert.equal(plants.length, 10);
  for (const pl of plants) {
    assert.ok(pl.maxBites >= 4 && pl.maxBites <= 7, 'each bush has 4 to 7 bites');
    assert.equal(pl.bitesRemaining, pl.maxBites);
  }
  const bush = plants[0];
  assert.equal(biteEdiblePlant(bush, false).ate, false, 'pure carnivores cannot graze aquatic plants');
  const totalBites = bush.maxBites;
  for (let b = 0; b < totalBites; b++) {
    bush.biteCooldown = 0;
    const r = biteEdiblePlant(bush, true);
    assert.equal(r.ate, true);
    assert.equal(r.depleted, b === totalBites - 1);
  }
  assert.equal(bush.bitesRemaining, 0);
  tickEdiblePlant(bush, 27);
  assert.equal(bush.bitesRemaining, totalBites, 'depleted aquatic plant regrows after cooldown');

  // Boss short chase leash keeps bosses territorial instead of chasing forever
  assert.ok(BOSS_MAX_CHASE_SEC <= 8.0);
  const leash = getBossLeashRadii(120);
  assert.ok(
    leash.aggroRadius < leash.breakOffPlayerDist &&
      leash.breakOffPlayerDist < leash.maxHomeDist &&
      leash.maxHomeDist <= 120 * 12
  );

  // Stage 6-8 morphogenesis & bosses
  assert.equal(getMorphStageForTier(1), 'cell');
  assert.equal(getMorphStageForTier(5), 'cell');
  assert.equal(getMorphStageForTier(6), 'fish');
  assert.equal(getMorphStageForTier(7), 'fish_arms');
  assert.equal(getMorphStageForTier(8), 'amphibian_snout');

  assert.equal(getStratumBossSpec(1), null);
  assert.equal(getStratumBossSpec(3), null);
  for (let tier = 4; tier <= 8; tier++) {
    const boss = getStratumBossSpec(tier);
    assert.ok(boss && boss.name.length > 0 && boss.guaranteedDrops.length >= 2);
  }

  // Balanced hunter counts & speed across stages (toned down from unfair late-stage swarms)
  const e1 = getStratumEnemyProfile(1);
  const e4 = getStratumEnemyProfile(4);
  const e8 = getStratumEnemyProfile(8);
  assert.ok(e1.targetNpcCount < e4.targetNpcCount && e4.targetNpcCount < e8.targetNpcCount);
  assert.ok(e1.giantSpeedMult < e4.giantSpeedMult && e4.giantSpeedMult < e8.giantSpeedMult);

  const n1 = getNightThreatProfile(1);
  const n4 = getNightThreatProfile(4);
  const n8 = getNightThreatProfile(8);
  assert.ok(n4.stalkerQuota >= 2 && n8.stalkerQuota <= 4, 'upper-stage hunter count stays fair');
  assert.ok(n8.stalkerSpeedMult <= 1.25 && n8.stalkerSpeedMult > n1.stalkerSpeedMult);

  // Customizable arms/legs add limbDamage, landAgilityBonus, and inherit into Creature Stage!
  const save = createInitialSaveState(9001);
  const withClaw = addOrganWithSymmetry(save.morphology.organs, 'claw_arm', 0.45, 0.85, true, 600, 'ca');
  const withLeg = addOrganWithSymmetry(withClaw.organs, 'amphib_leg', -0.35, 0.88, true, 600, 'al');
  save.morphology.organs = withLeg.organs;
  const stats = computeCellStats(save.morphology, { sizeTier: 8 });
  assert.equal(stats.morphStage, 'amphibian_snout');
  assert.equal(stats.armCount, 2);
  assert.equal(stats.legCount, 2);
  assert.ok(stats.limbDamage > 20);
  assert.ok(stats.landAgilityBonus > 0);

  const migrated = migrateCellToCreatureProgress(save);
  assert.ok(migrated.creatureProgress.stats.jumpAgility >= 14);
  assert.ok(migrated.creatureProgress.inheritedTraits.some((t) => t.includes('Опорные ноги')));
  assert.ok(migrated.creatureProgress.inheritedTraits.some((t) => t.includes('Передние руки')));
});

test('multi-spitter salvo caps total damage at 2x (at 2 pairs / 4 spitters) and distributes evenly across all fired shots', () => {
  const s1 = computeCappedSpitterSalvo([1.0], 20);
  const s2 = computeCappedSpitterSalvo([1.0, 1.0], 20);
  const s4 = computeCappedSpitterSalvo([1.0, 1.0, 1.0, 1.0], 20);
  const s6 = computeCappedSpitterSalvo([1.0, 1.0, 1.0, 1.0, 1.0, 1.0], 20);
  const s8 = computeCappedSpitterSalvo([1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0], 20);

  assert.equal(s1.totalSalvoDamage, 20);
  assert.equal(s1.perShotDamage, 20);
  assert.equal(s2.totalSalvoDamage, 30);
  assert.equal(s2.perShotDamage, 15);
  assert.equal(s4.totalSalvoDamage, 40, '2 pairs (4 spitters) reach exact 2x single-spitter damage');
  assert.equal(s4.perShotDamage, 10);
  assert.equal(s6.totalSalvoDamage, 40, '6 spitters remain strictly capped at 2x total damage');
  assert.ok(Math.abs(s6.perShotDamage * 6 - 40) < 0.001, '6 shots sum to exact 2x cap');
  assert.equal(s8.totalSalvoDamage, 40, '8 spitters remain strictly capped at 2x total damage');
  assert.equal(s8.perShotDamage, 5, '8 shots each deal 1/8 of the 2x capped salvo');

  // Verify computeCellStats reflects the exact 2x cap regardless of stacking 2, 3, or 4 pairs
  const base = createStarterMorphology();
  const oneSpitter = addOrganWithSymmetry(base.organs, 'spitter', 0.8, 0, false, 999, 'sp0');
  const twoPairs1 = addOrganWithSymmetry(base.organs, 'spitter', 0.8, 0.35, true, 999, 'sp1');
  const twoPairs2 = addOrganWithSymmetry(twoPairs1.organs, 'spitter', 0.6, 0.55, true, 999, 'sp2');
  const threePairs = addOrganWithSymmetry(twoPairs2.organs, 'spitter', 0.4, 0.72, true, 999, 'sp3');

  const stats1 = computeCellStats({ ...base, organs: oneSpitter.organs }, { sizeTier: 4 });
  const stats4 = computeCellStats({ ...base, organs: twoPairs2.organs }, { sizeTier: 4 });
  const stats6 = computeCellStats({ ...base, organs: threePairs.organs }, { sizeTier: 4 });

  assert.equal(stats4.spitDamage, stats1.spitDamage * 2, '2 pairs equal exact 2x spitDamage in computed stats');
  assert.equal(stats6.spitDamage, stats4.spitDamage, '3+ pairs stay capped at 2x spitDamage');
});

test('day/night cycle triggers exact 1-hour pre-night warning window and shelter strips intercept ranged projectiles', () => {
  // 19:48..20:48 -> dayTime around (14.1 / 24) = 0.5875 is 20:06 (within 1 hour before night at 20:48!)
  const preNight = getDayCycleInfo(14.1 / 24);
  assert.equal(preNight.isPreNightWarningWindow, true, '1 hour before night activates warning window');
  assert.ok(preNight.hoursUntilNight > 0 && preNight.hoursUntilNight <= 1.0);

  const noon = getDayCycleInfo(0.25);
  const midnight = getDayCycleInfo(0.75);
  assert.equal(noon.isPreNightWarningWindow, false);
  assert.equal(midnight.isPreNightWarningWindow, false);

  // Enemy ranged projectile hitting a shelter strip is intercepted and reduces strip HP by 1
  const wall = createShelterStrip('wall_ranged', 100, 0, Math.PI * 0.5, 22, 0);
  const projHit = intersectCircleWithStrip(94, 0, 7, wall);
  assert.equal(projHit.hit, true, 'shelter strip intercepts incoming ranged projectile');
  const afterHit = hitShelterStrip(wall);
  assert.equal(afterHit.remainingHp, 2);
  assert.equal(afterHit.broken, false);
});




