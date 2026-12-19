import type { AttachedOrgan } from '../core/types';

export interface FlagellumNode {
  x: number;
  y: number;
}

export interface FlagellumChainResult {
  organId: string;
  baseWorldX: number;
  baseWorldY: number;
  tipWorldX: number;
  tipWorldY: number;
  nodes: FlagellumNode[];
  waveIntensity: number;
}

export interface HydroPropulsionForce {
  fx: number;
  fy: number;
  torque: number;
  wakeIntensity: number;
}

/**
 * Computes an 8-segment articulated flagellum tail using a traveling sinusoidal wave
 * blended with hydrodynamic velocity drag and rotational whip inertia.
 */
export function computeFlagellumChain(params: {
  organ: AttachedOrgan;
  cellX: number;
  cellY: number;
  cellAngle: number;
  cellRadius: number;
  lengthScale: number;
  widthScale: number;
  phase: number;
  speedRatio: number; // 0..1.6 (boost > 1)
  angularVelocity: number;
  segments?: number;
}): FlagellumChainResult {
  const {
    organ,
    cellX,
    cellY,
    cellAngle,
    cellRadius,
    lengthScale,
    widthScale,
    phase,
    speedRatio,
    angularVelocity,
    segments = 8,
  } = params;

  const cosA = Math.cos(cellAngle);
  const sinA = Math.sin(cellAngle);

  const localPx = organ.localX * cellRadius * lengthScale * 0.92;
  const localPy = organ.localY * cellRadius * widthScale * 0.92;

  const baseWorldX = cellX + localPx * cosA - localPy * sinA;
  const baseWorldY = cellY + localPx * sinA + localPy * cosA;

  const worldBaseAngle = cellAngle + organ.angle;
  const totalLen = cellRadius * 1.18 * organ.scale;
  const segLen = totalLen / segments;

  // Wave amplitude grows along the tail like a real prokaryotic/eukaryotic flagellum
  const waveIntensity = Math.min(1.6, 0.35 + speedRatio * 0.85);
  const frequencyFactor = 2.6;
  const whipLag = Math.max(-0.85, Math.min(0.85, -angularVelocity * 0.14));

  const nodes: FlagellumNode[] = [{ x: baseWorldX, y: baseWorldY }];
  let cx = baseWorldX;
  let cy = baseWorldY;
  let runningAngle = worldBaseAngle;

  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    // Traveling wave from base (t=0) to tip (t=1)
    const travelingWave = Math.sin(phase - t * Math.PI * frequencyFactor);
    const envelope = 0.22 + t * 0.78;
    const localBend = travelingWave * 0.48 * waveIntensity * envelope + whipLag * t * 0.42;

    runningAngle = worldBaseAngle + localBend;
    cx += Math.cos(runningAngle) * segLen;
    cy += Math.sin(runningAngle) * segLen;
    nodes.push({ x: cx, y: cy });
  }

  const tip = nodes[nodes.length - 1];
  return {
    organId: organ.id,
    baseWorldX,
    baseWorldY,
    tipWorldX: tip.x,
    tipWorldY: tip.y,
    nodes,
    waveIntensity,
  };
}

/**
 * Computes net hydrodynamic propulsion force & steering torque from all attached
 * flagella, cilia, and jets based on their orientation and player movement intent.
 */
export function computeOrganPropulsion(params: {
  organs: AttachedOrgan[];
  cellAngle: number;
  desiredDirX: number;
  desiredDirY: number;
  desiredMagnitude: number; // 0..1
  isBoosting: boolean;
  baseThrust: number;
  strafePower: number;
  turnRate: number;
}): HydroPropulsionForce {
  const {
    organs,
    cellAngle,
    desiredDirX,
    desiredDirY,
    desiredMagnitude,
    isBoosting,
    baseThrust,
    strafePower,
    turnRate,
  } = params;

  if (desiredMagnitude <= 0.01) {
    return { fx: 0, fy: 0, torque: 0, wakeIntensity: 0.15 };
  }

  const fwdX = Math.cos(cellAngle);
  const fwdY = Math.sin(cellAngle);
  const rightX = -fwdY;
  const rightY = fwdX;

  // Project desired vector onto cell forward and lateral axes
  const forwardIntent = desiredDirX * fwdX + desiredDirY * fwdY;
  const lateralIntent = desiredDirX * rightX + desiredDirY * rightY;

  // Calculate directional thrust bonus from flagella & jets pointing opposite to travel
  let flagellaThrust = 0;
  let ciliaAgility = 0;
  let jetBonus = 0;

  for (const organ of organs) {
    const sc = Math.max(0.75, Math.min(1.35, organ.scale));
    if (organ.type === 'flagellum') {
      // Flagellum pushes opposite to its pointing angle
      const pushAlign = Math.max(0.35, -Math.cos(organ.angle));
      flagellaThrust += 135 * sc * pushAlign;
    } else if (organ.type === 'cilia') {
      ciliaAgility += 110 * sc;
    } else if (organ.type === 'jet') {
      const pushAlign = Math.max(0.4, -Math.cos(organ.angle));
      jetBonus += (isBoosting ? 240 : 75) * sc * pushAlign;
    }
  }

  const boostMult = isBoosting ? 1.58 : 1.0;
  const totalForwardPower = (baseThrust * 0.55 + flagellaThrust + jetBonus) * boostMult;
  const totalLateralPower = (strafePower + ciliaAgility * 0.72) * (isBoosting ? 1.25 : 1.0);

  // Even when turning around, forward propulsion applies smoothly once aligned
  const clampedForward = Math.max(-0.45, forwardIntent);
  const fx =
    (fwdX * clampedForward * totalForwardPower + rightX * lateralIntent * totalLateralPower) *
    desiredMagnitude;
  const fy =
    (fwdY * clampedForward * totalForwardPower + rightY * lateralIntent * totalLateralPower) *
    desiredMagnitude;

  // Shortest angular error toward desired heading
  const desiredAngle = Math.atan2(desiredDirY, desiredDirX);
  let angleDiff = desiredAngle - cellAngle;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  const torque = angleDiff * turnRate * (1 + ciliaAgility / 650);
  const wakeIntensity = Math.min(1.6, desiredMagnitude * (isBoosting ? 1.45 : 0.95));

  return { fx, fy, torque, wakeIntensity };
}
