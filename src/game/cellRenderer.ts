import { resolveCellAppearance } from '../core/appearance';
import type { AttachedOrgan, CellMorphology, MorphStage } from '../core/types';
import { computeFlagellumChain } from './flagellaPhysics';
import type { BiteWound } from './survivalMechanics';

export interface CellRenderOptions {
  x: number;
  y: number;
  angle: number;
  radius: number;
  morphology: CellMorphology;
  time: number;
  flagellaPhase: number;
  speedRatio: number;
  angularVelocity: number;
  biteAnim?: number; // 0..1
  hitFlash?: number; // 0..1
  telegraph?: number; // 0..1 predator windup glow
  shockCharge?: number; // 0..1 delayed electric charge buildup before stun triggers
  stunned?: number; // 0..1 electric paralysis stun
  wounds?: BiteWound[]; // True eraser-style bite chunks carved out of body
  hasUndiscoveredGene?: boolean; // Golden subtle bio-halo on NPCs carrying locked organs
  isSleeping?: boolean;
  isBoss?: boolean;
  isNightStalker?: boolean;
  morphStage?: MorphStage;
  lookTargetAngle?: number;
  selectedOrganId?: string | null;
  isPlayer?: boolean;
  scaleX?: number;
  scaleY?: number;
}

// Reusable offscreen scratch canvas for true destination-out eraser-bite cutouts (zero per-frame GC!)
let biteScratchCanvas: HTMLCanvasElement | null = null;
let biteScratchCtx: CanvasRenderingContext2D | null = null;

function getBiteScratchBuffer(pixelSize: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const clamped = Math.max(96, Math.min(720, Math.ceil(pixelSize)));
  if (!biteScratchCanvas) {
    biteScratchCanvas = document.createElement('canvas');
    biteScratchCanvas.width = clamped;
    biteScratchCanvas.height = clamped;
    biteScratchCtx = biteScratchCanvas.getContext('2d');
  } else if (biteScratchCanvas.width < clamped || biteScratchCanvas.height < clamped) {
    const nextSize = Math.min(720, Math.max(biteScratchCanvas.width, clamped));
    biteScratchCanvas.width = nextSize;
    biteScratchCanvas.height = nextSize;
    biteScratchCtx = biteScratchCanvas.getContext('2d');
  }
  if (!biteScratchCtx) return null;
  return { canvas: biteScratchCanvas, ctx: biteScratchCtx };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(60, 190, 175, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Renders a complete organic cell with multi-segment physics flagella, translucent cytoplasm,
 * breathing membrane contour, nucleus, pattern, and all attached organelles.
 * Used in both live Tidepool Simulation and the interactive Cell Editor.
 */
export function renderOrganicCell(ctx: CanvasRenderingContext2D, opts: CellRenderOptions): void {
  const {
    x,
    y,
    angle,
    radius,
    morphology,
    time,
    flagellaPhase,
    speedRatio,
    angularVelocity,
    biteAnim = 0,
    hitFlash = 0,
    telegraph = 0,
    shockCharge = 0,
    stunned = 0,
    wounds,
    hasUndiscoveredGene = false,
    isSleeping = false,
    isBoss = false,
    isNightStalker = false,
    morphStage = 'cell',
    lookTargetAngle,
    selectedOrganId,
    scaleX = 1,
    scaleY = 1,
  } = opts;

  const isFishOrHigher =
    morphStage === 'fish' || morphStage === 'fish_arms' || morphStage === 'amphibian_snout';
  const hasProtoArms = morphStage === 'fish_arms' || morphStage === 'amphibian_snout';
  const hasAmphibSnoutAndLegs = morphStage === 'amphibian_snout';

  const customStyle = morphology.morphStyle;
  const resolvedTailStyle =
    customStyle?.tailFinStyle !== undefined
      ? customStyle.tailFinStyle
      : isFishOrHigher
        ? 'fish'
        : 'none';
  const resolvedSnoutStyle =
    customStyle?.snoutStyle !== undefined
      ? customStyle.snoutStyle
      : hasAmphibSnoutAndLegs
        ? 'amphibian'
        : 'none';
  const snoutScale = Math.max(0.7, Math.min(1.45, customStyle?.snoutScale ?? 1.0));
  const allowAutoLimbs = customStyle?.autoLimbs !== false;
  const showScales = customStyle?.showScales !== false;

  const appearance = resolveCellAppearance(morphology);
  const { primaryColor, secondaryColor, patternColor, pattern } = appearance;

  const rx = radius * morphology.lengthScale * (isFishOrHigher ? 1.14 : 1);
  const ry = radius * morphology.widthScale * (isFishOrHigher ? 0.9 : 1);

  // 1. Render articulated multi-segment flagella in world space behind the cell body
  for (const organ of morphology.organs) {
    if (organ.type === 'flagellum') {
      const chain = computeFlagellumChain({
        organ,
        cellX: x,
        cellY: y,
        cellAngle: angle,
        cellRadius: radius,
        lengthScale: morphology.lengthScale,
        widthScale: morphology.widthScale,
        phase: flagellaPhase + (organ.localY >= 0 ? 0 : 1.4),
        speedRatio,
        angularVelocity,
      });

      const isSelected = selectedOrganId === organ.id;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(chain.nodes[0].x, chain.nodes[0].y);
      for (let i = 1; i < chain.nodes.length; i++) {
        ctx.lineTo(chain.nodes[i].x, chain.nodes[i].y);
      }
      ctx.strokeStyle = isSelected
        ? 'rgba(255, 232, 132, 0.85)'
        : hexToRgba(patternColor, 0.36);
      ctx.lineWidth = Math.max(4, radius * 0.24 * organ.scale);
      ctx.stroke();

      for (let i = 0; i < chain.nodes.length - 1; i++) {
        const t = i / (chain.nodes.length - 1);
        ctx.beginPath();
        ctx.moveTo(chain.nodes[i].x, chain.nodes[i].y);
        ctx.lineTo(chain.nodes[i + 1].x, chain.nodes[i + 1].y);
        ctx.strokeStyle =
          hitFlash > 0.2
            ? '#ffffff'
            : i % 2 === 0
              ? secondaryColor
              : patternColor;
        ctx.lineWidth = Math.max(1.5, radius * 0.16 * organ.scale * (1 - t * 0.72));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scaleX, scaleY);

  // Menacing Boss Crown / Aura Ring
  if (isBoss) {
    ctx.save();
    const bPulse = 1.24 + Math.sin(time * 4.5) * 0.06;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * bPulse, ry * bPulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 92, 72, 0.72)';
    ctx.lineWidth = Math.max(3, radius * 0.07);
    ctx.setLineDash([12, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Nocturnal Stalker sinister bioluminescent night-hunter ring
  if (isNightStalker) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(218, 92, 255, ${0.42 + Math.sin(time * 9) * 0.22})`;
    ctx.lineWidth = Math.max(2, radius * 0.065);
    ctx.stroke();
    ctx.restore();
  }

  // Telegraph aura for lunging predators
  if (telegraph > 0.05) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * (1.28 + telegraph * 0.22), ry * (1.28 + telegraph * 0.22), 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 92, 74, ${0.25 + telegraph * 0.65})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.restore();
  }

  // Golden subtle genetic aura for NPCs carrying an organ the player hasn't unlocked yet!
  if (hasUndiscoveredGene) {
    ctx.save();
    const pulse = 1.2 + Math.sin(time * 4.2) * 0.08;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 224, 112, 0.58)';
    ctx.lineWidth = Math.max(1.8, radius * 0.08);
    ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 1b. Customizable Caudal Tail Fin & Optional Fallback Auto-Limbs (Stages 6–8)
  if (isFishOrHigher) {
    if (resolvedTailStyle !== 'none') {
      const tailWag = Math.sin(flagellaPhase * 0.95) * (0.28 + Math.min(0.28, speedRatio * 0.18));
      ctx.save();
      ctx.translate(-rx * 0.84, 0);
      ctx.rotate(tailWag);
      if (resolvedTailStyle === 'shark') {
        // Sharp swept crescent shark tail fin (secondary color + patternColor trim)
        ctx.beginPath();
        ctx.moveTo(rx * 0.14, -ry * 0.22);
        ctx.quadraticCurveTo(-rx * 0.34, -ry * 0.24, -rx * 0.88, -ry * 0.86);
        ctx.quadraticCurveTo(-rx * 0.42, -ry * 0.08, -rx * 0.44, 0);
        ctx.quadraticCurveTo(-rx * 0.42, ry * 0.08, -rx * 0.72, ry * 0.64);
        ctx.quadraticCurveTo(-rx * 0.34, ry * 0.18, rx * 0.14, ry * 0.22);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(secondaryColor, 0.9);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(patternColor, 0.9);
        ctx.lineWidth = Math.max(2, radius * 0.065);
        ctx.stroke();
      } else if (resolvedTailStyle === 'amphibian') {
        // Long sinuous newt/amphibian paddle tail crest
        ctx.beginPath();
        ctx.moveTo(rx * 0.18, -ry * 0.28);
        ctx.quadraticCurveTo(-rx * 0.42, -ry * 0.42, -rx * 0.96, 0);
        ctx.quadraticCurveTo(-rx * 0.42, ry * 0.42, rx * 0.18, ry * 0.28);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(secondaryColor, 0.86);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(patternColor, 0.85);
        ctx.lineWidth = Math.max(2, radius * 0.06);
        ctx.stroke();
        // Central tail spine
        ctx.beginPath();
        ctx.moveTo(rx * 0.1, 0);
        ctx.lineTo(-rx * 0.82, 0);
        ctx.strokeStyle = hexToRgba(primaryColor, 0.72);
        ctx.lineWidth = Math.max(1.8, radius * 0.06);
        ctx.stroke();
      } else {
        // Classic undulating muscular fish caudal tail fin
        ctx.beginPath();
        ctx.moveTo(rx * 0.14, -ry * 0.26);
        ctx.quadraticCurveTo(-rx * 0.36, -ry * 0.16, -rx * 0.72, -ry * 0.68);
        ctx.quadraticCurveTo(-rx * 0.48, 0, -rx * 0.72, ry * 0.68);
        ctx.quadraticCurveTo(-rx * 0.36, ry * 0.16, rx * 0.14, ry * 0.26);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(secondaryColor, 0.84);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(patternColor, 0.85);
        ctx.lineWidth = Math.max(2, radius * 0.065);
        ctx.stroke();
        // Tail fin rays
        ctx.strokeStyle = hexToRgba(patternColor, 0.55);
        ctx.lineWidth = Math.max(1.2, radius * 0.03);
        for (const ryMult of [-0.4, -0.18, 0, 0.18, 0.4]) {
          ctx.beginPath();
          ctx.moveTo(-rx * 0.05, 0);
          ctx.lineTo(-rx * 0.6, ry * ryMult);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Fallback evolutionary limbs ONLY when allowAutoLimbs is true (NPCs or un-materialized legacy saves)
    if (allowAutoLimbs) {
      const hasCustomFrontLimb = morphology.organs.some(
        (o) => o.type === 'pectoral_fin' || o.type === 'claw_arm' || o.type === 'grab_hand'
      );
      const hasCustomBackLimb = morphology.organs.some(
        (o) => o.type === 'webbed_leg' || o.type === 'amphib_leg'
      );

      if (!hasCustomFrontLimb) {
        const stroke = Math.sin(time * (5.5 + speedRatio * 4.2)) * 0.28;
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.translate(rx * 0.24, dir * ry * 0.78);
          ctx.rotate(dir * (0.45 + stroke * dir));
          if (hasProtoArms) {
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(rx * 0.16, dir * ry * 0.36);
            ctx.lineTo(rx * 0.42, dir * ry * 0.44);
            ctx.strokeStyle = morphology.secondaryColor;
            ctx.lineWidth = Math.max(4, radius * 0.19);
            ctx.stroke();
            ctx.strokeStyle = morphology.primaryColor;
            ctx.lineWidth = Math.max(2.5, radius * 0.13);
            ctx.stroke();
            ctx.strokeStyle = morphology.accentColor;
            ctx.lineWidth = Math.max(1.5, radius * 0.055);
            for (const f of [-0.28, 0, 0.28]) {
              ctx.beginPath();
              ctx.moveTo(rx * 0.42, dir * ry * 0.44);
              ctx.lineTo(rx * (0.56 + Math.abs(f) * 0.06), dir * ry * (0.46 + f * 0.48));
              ctx.stroke();
            }
          } else {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(rx * 0.22, dir * ry * 0.56, -rx * 0.28, dir * ry * 0.62);
            ctx.quadraticCurveTo(-rx * 0.22, dir * ry * 0.22, -rx * 0.1, 0);
            ctx.closePath();
            ctx.fillStyle = hexToRgba(morphology.accentColor, 0.58);
            ctx.fill();
            ctx.strokeStyle = hexToRgba(morphology.accentColor, 0.85);
            ctx.lineWidth = Math.max(1.5, radius * 0.045);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      if (hasAmphibSnoutAndLegs && !hasCustomBackLimb) {
        const kick = Math.sin(time * (5.2 + speedRatio * 4.5) + Math.PI) * 0.32;
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.translate(-rx * 0.36, dir * ry * 0.72);
          ctx.rotate(dir * (0.7 + kick * dir));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-rx * 0.14, dir * ry * 0.38);
          ctx.lineTo(rx * 0.12, dir * ry * 0.54);
          ctx.strokeStyle = morphology.secondaryColor;
          ctx.lineWidth = Math.max(4.5, radius * 0.21);
          ctx.stroke();
          ctx.strokeStyle = morphology.primaryColor;
          ctx.lineWidth = Math.max(3, radius * 0.14);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(rx * 0.18, dir * ry * 0.58, radius * 0.16, radius * 0.1, dir * 0.3, 0, Math.PI * 2);
          ctx.fillStyle = hexToRgba(morphology.accentColor, 0.72);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // 2. Render rear/side protruding organs (cilia, jets, spikes, tentacles, limbs, poison glands, chitin plates)
  for (const organ of morphology.organs) {
    if (
      organ.type === 'cilia' ||
      organ.type === 'jet' ||
      organ.type === 'spike' ||
      organ.type === 'tentacle_whip' ||
      organ.type === 'spitter' ||
      organ.type === 'poison_gland' ||
      organ.type === 'electric_organ' ||
      organ.type === 'chitin_plate' ||
      organ.type === 'chemoreceptor' ||
      organ.type === 'pectoral_fin' ||
      organ.type === 'claw_arm' ||
      organ.type === 'grab_hand' ||
      organ.type === 'webbed_leg' ||
      organ.type === 'amphib_leg'
    ) {
      drawLocalOrgan(ctx, organ, rx, ry, radius, morphology, time, speedRatio, biteAnim, selectedOrganId === organ.id);
    }
  }

  // 3. Render organism body — with TRUE ERASER-STYLE BITE CHUNK CUTOUTS via destination-out offscreen composite!
  const activeWounds = wounds ? wounds.filter((w) => w.depth > 0.03) : [];
  const drawOrganismBody = (targetCtx: CanvasRenderingContext2D) => {
    const pts = 40;
    const wobbleAmp = isSleeping ? 0.014 : isFishOrHigher ? 0.018 : 0.036 + Math.min(0.03, speedRatio * 0.02);
    const contour: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= pts; i++) {
      const theta = (i / pts) * Math.PI * 2;
      const harmonic =
        Math.sin(theta * morphology.spineNodes + time * (isSleeping ? 1.4 : 3.1)) * wobbleAmp +
        Math.cos(theta * 2 - time * 2.2) * (wobbleAmp * 0.55);
      // Streamlined fish/amphibian torso tapering smoothly at tail and shaping custom snout style!
      const cosT = Math.cos(theta);
      let tailTaper = cosT < 0 ? 1 + cosT * (isFishOrHigher ? 0.34 : 0.08) : 1;
      let snoutPush = 1;
      if (isFishOrHigher && resolvedSnoutStyle !== 'none' && cosT > 0.45) {
        const snoutFactor = (cosT - 0.45) / 0.55;
        if (resolvedSnoutStyle === 'predator') {
          snoutPush = 1 + snoutFactor * 0.28 * snoutScale;
          tailTaper *= 1 - snoutFactor * 0.3;
        } else if (resolvedSnoutStyle === 'beak') {
          snoutPush = 1 + snoutFactor * 0.24 * snoutScale;
          tailTaper *= 1 - snoutFactor * 0.38;
        } else if (resolvedSnoutStyle === 'broad') {
          snoutPush = 1 + snoutFactor * 0.12 * snoutScale;
          tailTaper *= 1 + snoutFactor * 0.08;
        } else {
          // 'amphibian' classic sculpted snout
          snoutPush = 1 + snoutFactor * 0.18 * snoutScale;
          tailTaper *= 1 - snoutFactor * 0.18;
        }
      } else if (isFishOrHigher && cosT > 0.4) {
        tailTaper *= 1 - ((cosT - 0.4) / 0.6) * 0.14;
      }
      const px = cosT * rx * snoutPush * (1 + harmonic);
      const py = Math.sin(theta) * ry * tailTaper * (1 + harmonic);
      contour.push({ x: px, y: py });
    }

    targetCtx.save();
    targetCtx.beginPath();
    for (let i = 0; i < contour.length; i++) {
      if (i === 0) targetCtx.moveTo(contour[i].x, contour[i].y);
      else targetCtx.lineTo(contour[i].x, contour[i].y);
    }
    targetCtx.closePath();

    targetCtx.fillStyle = hitFlash > 0.25 ? '#ffeae6' : hexToRgba(primaryColor, 0.94);
    targetCtx.fill();

    targetCtx.save();
    targetCtx.clip();

    if (hitFlash <= 0.25) {
      if (pattern === 'gradient') {
        // Smooth head-to-tail / dorsal-to-ventral gradient between primaryColor & secondaryColor
        const grad = targetCtx.createLinearGradient(-rx, -ry * 0.45, rx, ry * 0.55);
        grad.addColorStop(0, secondaryColor);
        grad.addColorStop(0.52, primaryColor);
        grad.addColorStop(1, patternColor);
        targetCtx.fillStyle = grad;
        targetCtx.fillRect(-rx * 1.35, -ry * 1.35, rx * 2.7, ry * 2.7);
      } else {
        // Soft ventral / secondary belly band & inner cytoplasmic sheen
        targetCtx.beginPath();
        targetCtx.ellipse(-rx * 0.02, ry * 0.32, rx * 0.82, ry * 0.52, 0, 0, Math.PI * 2);
        targetCtx.fillStyle = hexToRgba(secondaryColor, 0.52);
        targetCtx.fill();

        targetCtx.beginPath();
        targetCtx.ellipse(-rx * 0.12, -ry * 0.14, rx * 0.6, ry * 0.52, 0, 0, Math.PI * 2);
        targetCtx.fillStyle = hexToRgba(primaryColor, 0.55);
        targetCtx.fill();
      }

      // Pattern rendering using dedicated patternColor (distinct from primary & secondary!)
      if (pattern === 'spots') {
        const spotCoords: ReadonlyArray<[number, number, number]> = [
          [-0.44, -0.26, 0.21],
          [-0.08, -0.34, 0.17],
          [0.26, -0.24, 0.15],
          [-0.24, 0.24, 0.18],
          [0.18, 0.26, 0.16],
          [0.44, 0.04, 0.12],
          [-0.56, 0.12, 0.14],
        ];
        for (const [sx, sy, sr] of spotCoords) {
          targetCtx.beginPath();
          targetCtx.ellipse(sx * rx, sy * ry, sr * radius * 1.12, sr * radius * 0.88, sx * 0.6, 0, Math.PI * 2);
          targetCtx.fillStyle = hexToRgba(patternColor, 0.66);
          targetCtx.fill();
          targetCtx.strokeStyle = hexToRgba(secondaryColor, 0.32);
          targetCtx.lineWidth = Math.max(1, radius * 0.03);
          targetCtx.stroke();
        }
      } else if (pattern === 'stripes') {
        targetCtx.strokeStyle = hexToRgba(patternColor, 0.72);
        targetCtx.lineWidth = Math.max(2.6, radius * 0.135);
        targetCtx.lineCap = 'round';
        for (const s of [-0.56, -0.2, 0.16, 0.48]) {
          targetCtx.beginPath();
          targetCtx.moveTo(s * rx, -ry * 0.82);
          targetCtx.quadraticCurveTo(s * rx + rx * 0.16, 0, s * rx - rx * 0.04, ry * 0.82);
          targetCtx.stroke();
        }
      } else if (pattern === 'gradient') {
        // Subtle iridescent sheen arc along the dorsal flank
        targetCtx.beginPath();
        targetCtx.ellipse(0, -ry * 0.18, rx * 0.72, ry * 0.26, -0.08, 0, Math.PI * 2);
        targetCtx.fillStyle = hexToRgba(patternColor, 0.22);
        targetCtx.fill();
      } else if (pattern === 'biolum') {
        const pulse = 0.58 + Math.sin(time * 4.5) * 0.28;
        const glowDots: ReadonlyArray<[number, number, number]> = [
          [-0.52, -0.24, 0.11],
          [-0.24, -0.44, 0.1],
          [0.12, -0.42, 0.095],
          [0.44, -0.22, 0.085],
          [-0.52, 0.24, 0.11],
          [-0.24, 0.44, 0.1],
          [0.12, 0.42, 0.095],
          [0.44, 0.22, 0.085],
          [-0.08, 0, 0.12],
        ];
        for (let i = 0; i < glowDots.length; i++) {
          const [gx, gy, gr] = glowDots[i];
          const dotPulse = Math.max(0.35, Math.min(1, pulse + Math.sin(time * 5.2 + i * 0.9) * 0.16));
          // Outer soft neon halo
          targetCtx.beginPath();
          targetCtx.arc(gx * rx, gy * ry, gr * radius * 2.1, 0, Math.PI * 2);
          targetCtx.fillStyle = hexToRgba(patternColor, dotPulse * 0.34);
          targetCtx.fill();
          // Bright luminous dot core
          targetCtx.beginPath();
          targetCtx.arc(gx * rx, gy * ry, gr * radius * 0.92, 0, Math.PI * 2);
          targetCtx.fillStyle = hexToRgba(patternColor, Math.min(0.98, dotPulse + 0.18));
          targetCtx.fill();
          // Pinpoint specular center
          targetCtx.beginPath();
          targetCtx.arc(gx * rx, gy * ry, gr * radius * 0.42, 0, Math.PI * 2);
          targetCtx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          targetCtx.fill();
        }
      } else if (pattern === 'marble') {
        targetCtx.strokeStyle = hexToRgba(patternColor, 0.44);
        targetCtx.lineWidth = Math.max(2, radius * 0.085);
        targetCtx.lineCap = 'round';
        targetCtx.beginPath();
        targetCtx.moveTo(-rx * 0.65, -ry * 0.24);
        targetCtx.bezierCurveTo(-rx * 0.15, -ry * 0.58, rx * 0.15, ry * 0.52, rx * 0.62, ry * 0.1);
        targetCtx.stroke();
        targetCtx.beginPath();
        targetCtx.moveTo(-rx * 0.5, ry * 0.34);
        targetCtx.bezierCurveTo(-rx * 0.08, ry * 0.08, rx * 0.22, -ry * 0.42, rx * 0.56, -ry * 0.16);
        targetCtx.stroke();
      }
    }

    if (isFishOrHigher && showScales) {
      // Vertebral dorsal ridge + subtle fish/amphibian scales & gill slits!
      targetCtx.strokeStyle = hexToRgba(morphology.accentColor, 0.48);
      targetCtx.lineWidth = Math.max(2.4, radius * 0.08);
      targetCtx.lineCap = 'round';
      targetCtx.beginPath();
      targetCtx.moveTo(-rx * 0.72, 0);
      targetCtx.lineTo(rx * 0.48, 0);
      targetCtx.stroke();

      // Subtle dorsal scale chevrons
      targetCtx.strokeStyle = hexToRgba(morphology.secondaryColor, 0.36);
      targetCtx.lineWidth = Math.max(1.4, radius * 0.045);
      for (let k = -2; k <= 1; k++) {
        const gx = k * rx * 0.22;
        targetCtx.beginPath();
        targetCtx.arc(gx, 0, ry * 0.38, -0.75, 0.75);
        targetCtx.stroke();
      }

      // Gill slits on Stage 6-7 (fading out as proto-lungs take over on Stage 8!)
      if (!hasAmphibSnoutAndLegs) {
        targetCtx.strokeStyle = hexToRgba(morphology.secondaryColor, 0.65);
        targetCtx.lineWidth = Math.max(1.6, radius * 0.045);
        for (const dir of [-1, 1]) {
          for (let g = 0; g < 3; g++) {
            const gx = rx * (0.32 - g * 0.1);
            targetCtx.beginPath();
            targetCtx.moveTo(gx, dir * ry * 0.34);
            targetCtx.lineTo(gx - rx * 0.06, dir * ry * 0.58);
            targetCtx.stroke();
          }
        }
      }
    } else if (!isFishOrHigher) {
      // Translucent nucleus & cytoplasmic vacuoles for Strata 1-5 cell form
      const nucleusPulse = 1 + Math.sin(time * 2.8) * 0.06;
      targetCtx.beginPath();
      targetCtx.ellipse(
        -rx * 0.08,
        0,
        radius * 0.32 * nucleusPulse,
        radius * 0.25 * nucleusPulse,
        0.15,
        0,
        Math.PI * 2
      );
      targetCtx.fillStyle = hexToRgba(morphology.secondaryColor, 0.52);
      targetCtx.fill();
      targetCtx.beginPath();
      targetCtx.arc(-rx * 0.12, -radius * 0.04, radius * 0.13, 0, Math.PI * 2);
      targetCtx.fillStyle = hexToRgba(morphology.accentColor, 0.58);
      targetCtx.fill();

      for (let v = 0; v < 3; v++) {
        const vx = Math.cos(time * 0.8 + v * 2.1) * rx * 0.34 - rx * 0.1;
        const vy = Math.sin(time * 1.1 + v * 2.4) * ry * 0.34;
        targetCtx.beginPath();
        targetCtx.arc(vx, vy, radius * (0.065 + (v % 2) * 0.025), 0, Math.PI * 2);
        targetCtx.fillStyle = 'rgba(230, 255, 252, 0.22)';
        targetCtx.fill();
      }
    }

    // Stage 6–8 customizable snout / muzzle ("мордочка") — 4 distinct styles or completely hidden ('none')!
    if (isFishOrHigher && resolvedSnoutStyle !== 'none') {
      const sn = snoutScale;
      if (resolvedSnoutStyle === 'predator') {
        // Sleek elongated predatory snout with angular bridge & narrow nostrils
        targetCtx.fillStyle = hexToRgba(morphology.secondaryColor, 0.32);
        targetCtx.beginPath();
        targetCtx.moveTo(rx * 0.42, -ry * 0.42);
        targetCtx.quadraticCurveTo(rx * (0.86 + 0.14 * sn), -ry * 0.22, rx * (1.06 + 0.16 * sn), 0);
        targetCtx.quadraticCurveTo(rx * (0.86 + 0.14 * sn), ry * 0.22, rx * 0.42, ry * 0.42);
        targetCtx.closePath();
        targetCtx.fill();

        for (const dir of [-1, 1]) {
          targetCtx.fillStyle = '#071c22';
          targetCtx.beginPath();
          targetCtx.ellipse(rx * (0.84 + 0.08 * sn), dir * ry * 0.18, radius * 0.085 * sn, radius * 0.032, dir * 0.2, 0, Math.PI * 2);
          targetCtx.fill();
        }
        targetCtx.strokeStyle = hexToRgba(morphology.accentColor, 0.62);
        targetCtx.lineWidth = Math.max(1.6, radius * 0.042);
        targetCtx.beginPath();
        targetCtx.moveTo(rx * 0.48, 0);
        targetCtx.lineTo(rx * (0.98 + 0.12 * sn), 0);
        targetCtx.stroke();
      } else if (resolvedSnoutStyle === 'beak') {
        // Armored chitin beak / rostrum shield
        targetCtx.fillStyle = hexToRgba('#f2dfb8', 0.42);
        targetCtx.beginPath();
        targetCtx.moveTo(rx * 0.54, -ry * 0.36);
        targetCtx.lineTo(rx * (1.06 + 0.14 * sn), 0);
        targetCtx.lineTo(rx * 0.54, ry * 0.36);
        targetCtx.quadraticCurveTo(rx * 0.68, 0, rx * 0.54, -ry * 0.36);
        targetCtx.closePath();
        targetCtx.fill();
        targetCtx.strokeStyle = hexToRgba('#ffe9bf', 0.72);
        targetCtx.lineWidth = Math.max(1.8, radius * 0.048);
        targetCtx.stroke();
        for (const dir of [-1, 1]) {
          targetCtx.fillStyle = '#1b1610';
          targetCtx.beginPath();
          targetCtx.arc(rx * (0.76 + 0.06 * sn), dir * ry * 0.14, radius * 0.042 * sn, 0, Math.PI * 2);
          targetCtx.fill();
        }
      } else if (resolvedSnoutStyle === 'broad') {
        // Wide salamander / frog broad muzzle with wide-set nostrils & cheek pads
        targetCtx.fillStyle = hexToRgba(morphology.accentColor, 0.38);
        targetCtx.beginPath();
        targetCtx.ellipse(rx * (0.64 + 0.05 * sn), 0, rx * 0.4 * sn, ry * 0.58, 0, 0, Math.PI * 2);
        targetCtx.fill();
        for (const dir of [-1, 1]) {
          targetCtx.fillStyle = hexToRgba(morphology.secondaryColor, 0.6);
          targetCtx.beginPath();
          targetCtx.arc(rx * (0.78 + 0.05 * sn), dir * ry * 0.36, radius * 0.088 * sn, 0, Math.PI * 2);
          targetCtx.fill();
          targetCtx.fillStyle = '#071c22';
          targetCtx.beginPath();
          targetCtx.arc(rx * (0.8 + 0.05 * sn), dir * ry * 0.35, radius * 0.052 * sn, 0, Math.PI * 2);
          targetCtx.fill();
        }
        targetCtx.strokeStyle = hexToRgba(morphology.secondaryColor, 0.55);
        targetCtx.lineWidth = Math.max(1.8, radius * 0.048);
        targetCtx.beginPath();
        targetCtx.arc(rx * 0.52, 0, ry * 0.6, -1.15, 1.15);
        targetCtx.stroke();
      } else {
        // Classic 'amphibian' sculpted muzzle highlight + paired nostrils
        targetCtx.fillStyle = hexToRgba(morphology.accentColor, 0.34);
        targetCtx.beginPath();
        targetCtx.ellipse(rx * (0.68 + 0.05 * sn), 0, rx * 0.38 * sn, ry * 0.44, 0, 0, Math.PI * 2);
        targetCtx.fill();

        for (const dir of [-1, 1]) {
          targetCtx.fillStyle = hexToRgba(morphology.secondaryColor, 0.55);
          targetCtx.beginPath();
          targetCtx.ellipse(rx * (0.76 + 0.05 * sn), dir * ry * 0.28, radius * 0.095 * sn, radius * 0.062 * sn, dir * 0.32, 0, Math.PI * 2);
          targetCtx.fill();
          targetCtx.fillStyle = '#071c22';
          targetCtx.beginPath();
          targetCtx.ellipse(rx * (0.78 + 0.05 * sn), dir * ry * 0.27, radius * 0.062 * sn, radius * 0.038 * sn, dir * 0.32, 0, Math.PI * 2);
          targetCtx.fill();
        }
        targetCtx.strokeStyle = hexToRgba(morphology.secondaryColor, 0.6);
        targetCtx.lineWidth = Math.max(1.8, radius * 0.048);
        targetCtx.beginPath();
        targetCtx.arc(rx * 0.56, 0, ry * 0.48, -1.02, 1.02);
        targetCtx.stroke();
      }
    }

    // Top-left glossy highlight
    targetCtx.beginPath();
    targetCtx.ellipse(-rx * 0.22, -ry * 0.36, rx * 0.42, ry * 0.18, -0.22, 0, Math.PI * 2);
    targetCtx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    targetCtx.fill();

    targetCtx.restore();

    // Outer membrane rim
    targetCtx.beginPath();
    for (let i = 0; i < contour.length; i++) {
      if (i === 0) targetCtx.moveTo(contour[i].x, contour[i].y);
      else targetCtx.lineTo(contour[i].x, contour[i].y);
    }
    targetCtx.closePath();
    targetCtx.lineWidth = Math.max(2, radius * 0.085);
    targetCtx.strokeStyle =
      hitFlash > 0.25
        ? '#ffffff'
        : hexToRgba(pattern === 'biolum' ? patternColor : secondaryColor, 0.86);
    targetCtx.stroke();
    targetCtx.restore();
  };

  // If bitten, composite through scratch canvas and literally ERASE real missing chunks with destination-out!
  const maxDim = Math.max(rx, ry);
  const scratchPadding = maxDim * 1.48;
  const scratchPx = Math.ceil(scratchPadding * 2.2);
  const scratch = activeWounds.length > 0 ? getBiteScratchBuffer(scratchPx) : null;

  if (scratch && activeWounds.length > 0) {
    const sCtx = scratch.ctx;
    const drawScale = Math.min(1.5, (scratch.canvas.width * 0.46) / Math.max(16, scratchPadding));
    const halfW = scratch.canvas.width * 0.5;
    const halfH = scratch.canvas.height * 0.5;

    sCtx.save();
    sCtx.setTransform(1, 0, 0, 1, 0, 0);
    sCtx.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
    sCtx.translate(halfW, halfH);
    sCtx.scale(drawScale, drawScale);

    // 1. Draw intact body onto scratch canvas
    drawOrganismBody(sCtx);

    // 2. Subtle raw tissue shadow inside the bite border (source-atop so it stays ONLY on remaining flesh!)
    sCtx.globalCompositeOperation = 'source-atop';
    for (const w of activeWounds) {
      const ex = Math.cos(w.angle) * rx * 0.94;
      const ey = Math.sin(w.angle) * ry * 0.94;
      const scoopR = Math.max(rx, ry) * (0.24 + w.depth * 0.72);
      sCtx.beginPath();
      sCtx.arc(ex, ey, scoopR * 1.15, 0, Math.PI * 2);
      sCtx.fillStyle = w.freshness > 0.4 ? 'rgba(180, 48, 52, 0.52)' : 'rgba(92, 32, 42, 0.36)';
      sCtx.fill();
    }

    // 3. TRUE ERASER CUTOUT ('destination-out') — literally removes bitten chunks so background shows right through!
    sCtx.globalCompositeOperation = 'destination-out';
    for (const w of activeWounds) {
      const ex = Math.cos(w.angle) * rx * 0.96;
      const ey = Math.sin(w.angle) * ry * 0.96;
      const scoopR = Math.max(rx, ry) * (0.22 + w.depth * 0.68);
      // Main curved bite scoop
      sCtx.beginPath();
      sCtx.arc(ex, ey, scoopR, 0, Math.PI * 2);
      sCtx.fill();
      // Twin flanking tooth scallops for authentic jagged bite silhouette
      const tangentX = -Math.sin(w.angle);
      const tangentY = Math.cos(w.angle);
      sCtx.beginPath();
      sCtx.arc(ex + tangentX * scoopR * 0.58, ey + tangentY * scoopR * 0.58, scoopR * 0.54, 0, Math.PI * 2);
      sCtx.arc(ex - tangentX * scoopR * 0.58, ey - tangentY * scoopR * 0.58, scoopR * 0.54, 0, Math.PI * 2);
      sCtx.fill();
    }

    sCtx.restore();

    // Blit the genuinely chunk-bitten organism onto the live canvas!
    const worldSize = scratch.canvas.width / drawScale;
    ctx.drawImage(scratch.canvas, -worldSize * 0.5, -worldSize * 0.5, worldSize, worldSize);
  } else {
    drawOrganismBody(ctx);
  }

  // 4. Render foreground organs (mouths, all 5 eye types, ganglia, internal bio-organs) on top of the body
  for (const organ of morphology.organs) {
    if (
      organ.type === 'filter_mouth' ||
      organ.type === 'jaws' ||
      organ.type === 'proboscis' ||
      organ.type === 'eyespot' ||
      organ.type === 'stalk_eye' ||
      organ.type === 'compound_eye' ||
      organ.type === 'predator_eye' ||
      organ.type === 'abyssal_eye' ||
      organ.type === 'ganglion' ||
      organ.type === 'regen_gland' ||
      organ.type === 'chloroplast' ||
      organ.type === 'bio_heart' ||
      organ.type === 'air_sac'
    ) {
      drawLocalOrgan(
        ctx,
        organ,
        rx,
        ry,
        radius,
        morphology,
        time,
        speedRatio,
        biteAnim,
        selectedOrganId === organ.id,
        lookTargetAngle !== undefined ? lookTargetAngle - angle : 0
      );
    }
  }

  // Calm sleeping Zzz floaters above cell when curled in sleep mode
  if (isSleeping) {
    ctx.save();
    ctx.rotate(-angle);
    ctx.fillStyle = 'rgba(184, 245, 255, 0.85)';
    ctx.font = `700 ${Math.max(10, Math.round(radius * 0.45))}px "Manrope", sans-serif`;
    ctx.textAlign = 'center';
    const floatY = ((time * 16) % 20);
    ctx.fillText('z', radius * 0.65, -radius * 0.85 - floatY * 0.5);
    ctx.fillText('Z', radius * 0.95, -radius * 1.15 - floatY);
    ctx.restore();
  }

  // Delayed electric charge buildup warning (contracts inward until overload stun triggers!)
  if (shockCharge > 0.02) {
    const ringScale = 1.65 - shockCharge * 0.62;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * ringScale, ry * ringScale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(122, 238, 255, ${0.4 + shockCharge * 0.58})`;
    ctx.lineWidth = 2.5 + shockCharge * 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Crackling pre-overload sparks
    ctx.strokeStyle = '#d9fcff';
    ctx.lineWidth = 1.6;
    const a = time * 24;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * rx * 0.8, Math.sin(a) * ry * 0.8);
    ctx.lineTo(Math.cos(a + 0.35) * rx * ringScale, Math.sin(a + 0.35) * ry * ringScale);
    ctx.stroke();
    ctx.restore();
  }

  // Electric paralysis stun arcs
  if (stunned > 0.05) {
    ctx.strokeStyle = `rgba(145, 232, 255, ${0.5 + Math.sin(time * 36) * 0.4})`;
    ctx.lineWidth = 2.4;
    for (let k = 0; k < 4; k++) {
      const a0 = time * 10 + k * 1.57;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * rx * 0.88, Math.sin(a0) * ry * 0.88);
      ctx.lineTo(Math.cos(a0 + 0.42) * rx * 1.28, Math.sin(a0 + 0.42) * ry * 1.28);
      ctx.lineTo(Math.cos(a0 + 0.9) * rx * 0.95, Math.sin(a0 + 0.9) * ry * 0.95);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawLocalOrgan(
  ctx: CanvasRenderingContext2D,
  organ: AttachedOrgan,
  rx: number,
  ry: number,
  radius: number,
  morphology: CellMorphology,
  time: number,
  speedRatio: number,
  biteAnim: number,
  isSelected: boolean,
  relLookAngle = 0
): void {
  const ox = organ.localX * rx * 0.92;
  const oy = organ.localY * ry * 0.92;
  const s = radius * 0.36 * organ.scale;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(organ.angle);

  if (isSelected) {
    ctx.beginPath();
    ctx.arc(0, 0, s * 1.35, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 230, 128, 0.95)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  switch (organ.type) {
    case 'filter_mouth': {
      // Soft ruffled emerald filter cilia funnel
      const pulse = 1 + Math.sin(time * 9) * 0.08 + biteAnim * 0.25;
      ctx.fillStyle = '#1b6d5a';
      ctx.strokeStyle = '#8ef5c8';
      ctx.lineWidth = Math.max(1.5, s * 0.14);
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.55);
      ctx.quadraticCurveTo(s * 0.6 * pulse, -s * 0.85 * pulse, s * 0.95 * pulse, -s * 0.45);
      ctx.lineTo(s * 0.55, 0);
      ctx.lineTo(s * 0.95 * pulse, s * 0.45);
      ctx.quadraticCurveTo(s * 0.6 * pulse, s * 0.85 * pulse, -s * 0.35, s * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner filter filaments
      ctx.strokeStyle = '#c4ffe2';
      ctx.lineWidth = Math.max(1, s * 0.09);
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * s * 0.18);
        ctx.lineTo(s * 0.72 * pulse, i * s * 0.25);
        ctx.stroke();
      }
      break;
    }

    case 'jaws': {
      // Twin serrated chitin mandibles that snap shut on bite
      const openAngle = 0.42 - biteAnim * 0.34 + Math.sin(time * 5.2) * 0.07;
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.rotate(dir * openAngle);
        ctx.beginPath();
        ctx.moveTo(-s * 0.25, dir * s * 0.15);
        ctx.quadraticCurveTo(s * 0.65, dir * s * 0.85, s * 1.25, dir * s * 0.12);
        ctx.lineTo(s * 0.82, dir * s * 0.08);
        ctx.lineTo(s * 0.62, dir * s * 0.24);
        ctx.lineTo(s * 0.35, dir * s * 0.08);
        ctx.closePath();
        ctx.fillStyle = '#e7684b';
        ctx.fill();
        ctx.strokeStyle = '#fff0d6';
        ctx.lineWidth = Math.max(1.4, s * 0.12);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'proboscis': {
      // Omnivore flexible siphon tube
      const extend = 1 + biteAnim * 0.35 + Math.sin(time * 6) * 0.06;
      ctx.beginPath();
      ctx.moveTo(-s * 0.25, -s * 0.36);
      ctx.quadraticCurveTo(s * 0.45, -s * 0.22, s * 1.28 * extend, -s * 0.24);
      ctx.lineTo(s * 1.42 * extend, 0);
      ctx.lineTo(s * 1.28 * extend, s * 0.24);
      ctx.quadraticCurveTo(s * 0.45, s * 0.22, -s * 0.25, s * 0.36);
      ctx.closePath();
      ctx.fillStyle = '#d98a3b';
      ctx.fill();
      ctx.strokeStyle = '#ffe3a8';
      ctx.lineWidth = Math.max(1.4, s * 0.12);
      ctx.stroke();

      // Suction ring tip
      ctx.beginPath();
      ctx.ellipse(s * 1.3 * extend, 0, s * 0.16, s * 0.28, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#472112';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'cilia': {
      // Fluttering comb of agile micro-oars
      const hairCount = 6;
      ctx.strokeStyle = morphology.accentColor;
      ctx.lineWidth = Math.max(1.3, s * 0.12);
      ctx.lineCap = 'round';
      for (let i = 0; i < hairCount; i++) {
        const offset = ((i / (hairCount - 1)) - 0.5) * s * 1.35;
        const flutter = Math.sin(time * (12 + speedRatio * 10) + i * 0.9) * 0.45;
        ctx.beginPath();
        ctx.moveTo(0, offset);
        ctx.quadraticCurveTo(
          s * 0.55,
          offset + Math.sin(flutter) * s * 0.42,
          s * 0.98,
          offset + flutter * s * 0.55
        );
        ctx.stroke();
      }
      break;
    }

    case 'jet': {
      // Pressurized bio-nozzle with vent glow
      ctx.beginPath();
      ctx.moveTo(-s * 0.45, -s * 0.46);
      ctx.lineTo(s * 0.65, -s * 0.28);
      ctx.lineTo(s * 0.85, -s * 0.42);
      ctx.lineTo(s * 0.85, s * 0.42);
      ctx.lineTo(s * 0.65, s * 0.28);
      ctx.lineTo(-s * 0.45, s * 0.46);
      ctx.closePath();
      ctx.fillStyle = '#205b73';
      ctx.fill();
      ctx.strokeStyle = '#8be9ff';
      ctx.lineWidth = Math.max(1.4, s * 0.12);
      ctx.stroke();

      // Glowing exhaust core
      ctx.beginPath();
      ctx.arc(s * 0.72, 0, s * (0.2 + Math.min(0.18, speedRatio * 0.12)), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(130, 245, 255, 0.85)';
      ctx.fill();
      break;
    }

    case 'eyespot': {
      // Cute Spore-like organic eye with pupil gaze tracking
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.56, 0, Math.PI * 2);
      ctx.fillStyle = '#f6fffd';
      ctx.fill();
      ctx.strokeStyle = morphology.secondaryColor;
      ctx.lineWidth = Math.max(1.5, s * 0.14);
      ctx.stroke();

      const lookX = Math.cos(relLookAngle) * s * 0.18;
      const lookY = Math.sin(relLookAngle) * s * 0.18;
      ctx.beginPath();
      ctx.arc(lookX, lookY, s * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = '#091821';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(lookX - s * 0.09, lookY - s * 0.09, s * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      break;
    }

    case 'stalk_eye': {
      // Flexible eyestalk extending outward with wide bright teal iris
      const sway = Math.sin(time * 3.8 + organ.localY * 2) * s * 0.12;
      ctx.strokeStyle = morphology.secondaryColor;
      ctx.lineWidth = Math.max(3, s * 0.34);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, 0);
      ctx.quadraticCurveTo(s * 0.4, sway, s * 0.85, sway * 0.6);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(s * 0.88, sway * 0.6, s * 0.56, 0, Math.PI * 2);
      ctx.fillStyle = '#e8fffb';
      ctx.fill();
      ctx.strokeStyle = '#5ee8d4';
      ctx.lineWidth = Math.max(1.5, s * 0.13);
      ctx.stroke();

      const lx = s * 0.88 + Math.cos(relLookAngle) * s * 0.18;
      const ly = sway * 0.6 + Math.sin(relLookAngle) * s * 0.18;
      ctx.beginPath();
      ctx.arc(lx, ly, s * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#104954';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, ly, s * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = '#061218';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx - s * 0.09, ly - s * 0.09, s * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      break;
    }

    case 'compound_eye': {
      // Faceted amber-teal advanced optical organ
      ctx.beginPath();
      ctx.ellipse(s * 0.1, 0, s * 0.68, s * 0.54, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#183f4f';
      ctx.fill();
      ctx.strokeStyle = '#ffd670';
      ctx.lineWidth = Math.max(1.6, s * 0.14);
      ctx.stroke();

      const facets = [
        [0.12, 0],
        [-0.18, -0.2],
        [-0.18, 0.2],
        [0.36, -0.18],
        [0.36, 0.18],
      ];
      for (const [fx, fy] of facets) {
        ctx.beginPath();
        ctx.arc(fx * s, fy * s, s * 0.14, 0, Math.PI * 2);
        ctx.fillStyle = '#7bf5ff';
        ctx.fill();
      }
      break;
    }

    case 'predator_eye': {
      // Fierce amber-gold slit-pupil reptilian lens eye with armored brow ridge
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.68, s * 0.54, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb838';
      ctx.fill();
      ctx.strokeStyle = '#3d1c0c';
      ctx.lineWidth = Math.max(1.8, s * 0.16);
      ctx.stroke();

      const lx = Math.cos(relLookAngle) * s * 0.16;
      const ly = Math.sin(relLookAngle) * s * 0.12;
      // Vertical predator slit pupil
      ctx.beginPath();
      ctx.ellipse(lx, ly, s * 0.13, s * 0.36, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#0e0708';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx - s * 0.14, ly - s * 0.14, s * 0.11, 0, Math.PI * 2);
      ctx.fillStyle = '#fff9d9';
      ctx.fill();
      break;
    }

    case 'abyssal_eye': {
      // Bioluminescent deep-sea telescopic eye with luminous rings (100% full-screen night vision!)
      const glow = 0.72 + Math.sin(time * 5.2) * 0.22;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(98, 240, 255, ${(glow * 0.28).toFixed(2)})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, s * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = '#0a293d';
      ctx.fill();
      ctx.strokeStyle = '#78f5ff';
      ctx.lineWidth = Math.max(1.8, s * 0.14);
      ctx.stroke();

      const lx = Math.cos(relLookAngle) * s * 0.16;
      const ly = Math.sin(relLookAngle) * s * 0.16;
      ctx.beginPath();
      ctx.arc(lx, ly, s * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = '#36d6ff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, ly, s * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#fff5b5';
      ctx.fill();
      break;
    }

    case 'chemoreceptor': {
      // Twin delicate sensing antennae with glowing tips
      const sway = Math.sin(time * 4.5) * 0.22;
      ctx.strokeStyle = '#9ef7c8';
      ctx.lineWidth = Math.max(1.4, s * 0.11);
      ctx.lineCap = 'round';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, dir * s * 0.14);
        ctx.quadraticCurveTo(s * 0.65, dir * s * 0.55, s * 1.18, dir * (s * 0.45 + sway * s));
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(s * 1.18, dir * (s * 0.45 + sway * s), s * 0.15, 0, Math.PI * 2);
        ctx.fillStyle = '#d4ff8a';
        ctx.fill();
      }
      break;
    }

    case 'ganglion': {
      // Glowing neural hub with dendritic filaments
      const pulse = 0.72 + Math.sin(time * 6.5) * 0.25;
      ctx.strokeStyle = `rgba(170, 232, 255, ${pulse * 0.7})`;
      ctx.lineWidth = Math.max(1.2, s * 0.1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * s * 0.85, Math.sin(a) * s * 0.85);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(124, 219, 255, ${pulse})`;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      break;
    }

    case 'spike': {
      // Sharp armored keratin/chitin horn
      ctx.beginPath();
      ctx.moveTo(-s * 0.25, -s * 0.42);
      ctx.lineTo(s * 1.48, 0);
      ctx.lineTo(-s * 0.25, s * 0.42);
      ctx.quadraticCurveTo(s * 0.08, 0, -s * 0.25, -s * 0.42);
      ctx.closePath();
      ctx.fillStyle = '#d9c6a3';
      ctx.fill();
      ctx.strokeStyle = '#5c462e';
      ctx.lineWidth = Math.max(1.5, s * 0.13);
      ctx.stroke();

      // Highlight ridge
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.08);
      ctx.lineTo(s * 1.2, 0);
      ctx.strokeStyle = '#fff9eb';
      ctx.lineWidth = Math.max(1, s * 0.08);
      ctx.stroke();
      break;
    }

    case 'spitter': {
      // Organic ranged bio-cannon gland with luminous caustic tip
      const recoil = 1 - biteAnim * 0.24;
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, -s * 0.45);
      ctx.quadraticCurveTo(s * 0.25, -s * 0.52, s * 1.15 * recoil, -s * 0.22);
      ctx.lineTo(s * 1.25 * recoil, 0);
      ctx.lineTo(s * 1.15 * recoil, s * 0.22);
      ctx.quadraticCurveTo(s * 0.25, s * 0.52, -s * 0.3, s * 0.45);
      ctx.closePath();
      ctx.fillStyle = '#8b46b5';
      ctx.fill();
      ctx.strokeStyle = '#e5b8ff';
      ctx.lineWidth = Math.max(1.4, s * 0.12);
      ctx.stroke();

      // Glowing caustic projectile bulb at muzzle
      ctx.beginPath();
      ctx.arc(s * 1.12 * recoil, 0, s * (0.2 + Math.sin(time * 8) * 0.04), 0, Math.PI * 2);
      ctx.fillStyle = '#d8ff7a';
      ctx.fill();
      break;
    }

    case 'poison_gland': {
      // Bubbling toxic sac
      const throb = 1 + Math.sin(time * 5.2) * 0.1;
      ctx.beginPath();
      ctx.ellipse(s * 0.35, 0, s * 0.62 * throb, s * 0.48 * throb, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#48a846';
      ctx.fill();
      ctx.strokeStyle = '#c8ff6b';
      ctx.lineWidth = Math.max(1.5, s * 0.13);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(s * 0.55, -s * 0.1, s * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = '#d8ff8a';
      ctx.fill();
      break;
    }

    case 'electric_organ': {
      // Twin bio-capacitor prongs
      ctx.fillStyle = '#2d5c8a';
      ctx.strokeStyle = '#9ce9ff';
      ctx.lineWidth = Math.max(1.5, s * 0.13);
      ctx.beginPath();
      ctx.roundRect(-s * 0.25, -s * 0.42, s * 0.85, s * 0.84, s * 0.2);
      ctx.fill();
      ctx.stroke();

      // Crackling node
      const spark = 0.65 + Math.sin(time * 18) * 0.35;
      ctx.beginPath();
      ctx.arc(s * 0.72, -s * 0.24, s * 0.18, 0, Math.PI * 2);
      ctx.arc(s * 0.72, s * 0.24, s * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(146, 244, 255, ${spark})`;
      ctx.fill();
      break;
    }

    case 'chitin_plate': {
      // Curved protective ridge plate
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.78, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.lineWidth = Math.max(4, s * 0.36);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#8b7355';
      ctx.stroke();
      ctx.lineWidth = Math.max(2, s * 0.16);
      ctx.strokeStyle = '#e8d7bc';
      ctx.stroke();
      break;
    }

    case 'tentacle_whip': {
      // Articulated grasping bio-tentacle with undulating suction pads
      const whip = Math.sin(time * (6.2 + speedRatio * 4.5) + organ.localY * 3) * 0.52;
      const lash = biteAnim * 0.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.15, 0);
      ctx.bezierCurveTo(
        s * 0.75,
        s * (0.55 * whip),
        s * 1.55,
        s * (-0.75 * whip + lash),
        s * 2.25,
        s * (0.42 * whip - lash)
      );
      ctx.strokeStyle = '#9c3d72';
      ctx.lineWidth = Math.max(3.2, s * 0.36);
      ctx.stroke();
      ctx.strokeStyle = '#ff9ed2';
      ctx.lineWidth = Math.max(1.5, s * 0.15);
      ctx.stroke();
      // Glowing barbed tip
      ctx.beginPath();
      ctx.arc(s * 2.25, s * (0.42 * whip - lash), s * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd9f0';
      ctx.fill();
      break;
    }

    case 'regen_gland': {
      // Soft pulsing emerald-rose cellular regeneration gland
      const pulse = 1 + Math.sin(time * 4.5) * 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.56 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = '#259e78';
      ctx.fill();
      ctx.strokeStyle = '#a8ffe0';
      ctx.lineWidth = Math.max(1.4, s * 0.13);
      ctx.stroke();
      // Organic plus/cross cell motif inside
      ctx.strokeStyle = '#e8fff7';
      ctx.lineWidth = Math.max(1.6, s * 0.16);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.25, 0);
      ctx.lineTo(s * 0.25, 0);
      ctx.moveTo(0, -s * 0.25);
      ctx.lineTo(0, s * 0.25);
      ctx.stroke();
      break;
    }

    case 'chloroplast': {
      // Luminous layered emerald photosynthetic lamellae pod
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.64, s * 0.42, 0.2, 0, Math.PI * 2);
      ctx.fillStyle = '#2ea84b';
      ctx.fill();
      ctx.strokeStyle = '#c5ff85';
      ctx.lineWidth = Math.max(1.4, s * 0.12);
      ctx.stroke();
      ctx.fillStyle = '#7bf564';
      for (const lx of [-0.26, 0, 0.26]) {
        ctx.beginPath();
        ctx.ellipse(lx * s, 0, s * 0.11, s * 0.24, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bio_heart': {
      // Pulsing crimson-coral vascular heart node
      const beat = 1 + Math.pow(Math.max(0, Math.sin(time * 5.6)), 3) * 0.22;
      ctx.save();
      ctx.scale(beat, beat);
      ctx.beginPath();
      ctx.arc(-s * 0.18, -s * 0.14, s * 0.34, 0, Math.PI * 2);
      ctx.arc(s * 0.18, -s * 0.14, s * 0.34, 0, Math.PI * 2);
      ctx.moveTo(-s * 0.48, -s * 0.02);
      ctx.lineTo(0, s * 0.56);
      ctx.lineTo(s * 0.48, -s * 0.02);
      ctx.fillStyle = '#d94854';
      ctx.fill();
      ctx.strokeStyle = '#ffb5bc';
      ctx.lineWidth = Math.max(1.3, s * 0.11);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'air_sac': {
      // Translucent iridescent oxygen-storing proto-lung sac
      const breathe = 1 + Math.sin(time * 3.2) * 0.14;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.62 * breathe, s * 0.48 * breathe, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(130, 226, 255, 0.62)';
      ctx.fill();
      ctx.strokeStyle = '#d9f8ff';
      ctx.lineWidth = Math.max(1.4, s * 0.12);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.18, -s * 0.14, s * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fill();
      break;
    }

    case 'pectoral_fin': {
      // Graceful veined fish pectoral fin (secondaryColor fill + patternColor trim)
      const app = resolveCellAppearance(morphology);
      const sweep = Math.sin(time * (6 + speedRatio * 5) + organ.localY * 2) * 0.32;
      ctx.save();
      ctx.rotate(sweep);
      ctx.beginPath();
      ctx.moveTo(-s * 0.15, -s * 0.28);
      ctx.quadraticCurveTo(s * 0.95, -s * 0.68, s * 1.65, -s * 0.12);
      ctx.quadraticCurveTo(s * 1.15, s * 0.52, -s * 0.1, s * 0.3);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(app.secondaryColor, 0.78);
      ctx.fill();
      ctx.strokeStyle = app.patternColor;
      ctx.lineWidth = Math.max(1.5, s * 0.11);
      ctx.stroke();
      // Fin rays
      ctx.strokeStyle = hexToRgba(app.patternColor, 0.62);
      ctx.lineWidth = Math.max(1, s * 0.07);
      for (const fy of [-0.25, 0, 0.22]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 1.38, s * fy);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'claw_arm': {
      // Two-jointed muscular clawed forelimb that slashes on biteAnim!
      const app = resolveCellAppearance(morphology);
      const swing = Math.sin(time * (5.2 + speedRatio * 4.5) + organ.localY * 2) * 0.22 - biteAnim * 0.42;
      ctx.save();
      ctx.rotate(swing);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, 0);
      ctx.lineTo(s * 0.72, -s * 0.24);
      ctx.lineTo(s * 1.5, s * 0.08);
      ctx.strokeStyle = app.primaryColor;
      ctx.lineWidth = Math.max(4.5, s * 0.56);
      ctx.stroke();
      ctx.strokeStyle = app.secondaryColor;
      ctx.lineWidth = Math.max(2.6, s * 0.34);
      ctx.stroke();

      // Three razor keratin claws at the paw tip
      ctx.strokeStyle = '#fff1cf';
      ctx.lineWidth = Math.max(1.8, s * 0.14);
      for (const c of [-0.34, 0, 0.34]) {
        ctx.beginPath();
        ctx.moveTo(s * 1.48, s * (0.08 + c * 0.4));
        ctx.quadraticCurveTo(s * 1.88, s * (c * 0.8), s * 2.15, s * (0.22 + c * 0.72));
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'grab_hand': {
      // Dexterous proto-hand with 4 fanned webbed fingers
      const app = resolveCellAppearance(morphology);
      const reach = Math.sin(time * (4.8 + speedRatio * 4) + organ.localY * 2.5) * 0.2;
      ctx.save();
      ctx.rotate(reach);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, 0);
      ctx.lineTo(s * 0.72, -s * 0.12);
      ctx.lineTo(s * 1.38, 0);
      ctx.strokeStyle = app.primaryColor;
      ctx.lineWidth = Math.max(3.8, s * 0.44);
      ctx.stroke();
      ctx.strokeStyle = app.secondaryColor;
      ctx.lineWidth = Math.max(2.2, s * 0.28);
      ctx.stroke();

      // Palm + 4 dexterous fingers
      ctx.beginPath();
      ctx.arc(s * 1.42, 0, s * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = app.secondaryColor;
      ctx.fill();
      ctx.strokeStyle = app.patternColor;
      ctx.lineWidth = Math.max(1.4, s * 0.11);
      for (const f of [-0.52, -0.18, 0.18, 0.52]) {
        ctx.beginPath();
        ctx.moveTo(s * 1.44, s * f * 0.35);
        ctx.lineTo(s * 1.96, s * f * 0.92);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'webbed_leg': {
      // Powerful amphibious swimming hind leg with webbed flipper foot!
      const app = resolveCellAppearance(morphology);
      const kick = Math.sin(time * (6.2 + speedRatio * 5.2) + organ.localY * 3) * 0.34;
      ctx.save();
      ctx.rotate(kick);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.15, 0);
      ctx.lineTo(s * 0.68, s * 0.32);
      ctx.lineTo(s * 1.38, 0);
      ctx.strokeStyle = app.primaryColor;
      ctx.lineWidth = Math.max(4.6, s * 0.54);
      ctx.stroke();
      ctx.strokeStyle = app.secondaryColor;
      ctx.lineWidth = Math.max(2.8, s * 0.34);
      ctx.stroke();

      // Webbed frog-like flipper fan
      ctx.beginPath();
      ctx.moveTo(s * 1.32, 0);
      ctx.lineTo(s * 2.1, -s * 0.52);
      ctx.quadraticCurveTo(s * 2.24, 0, s * 2.1, s * 0.52);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(app.secondaryColor, 0.78);
      ctx.fill();
      ctx.strokeStyle = app.patternColor;
      ctx.lineWidth = Math.max(1.3, s * 0.1);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'amphib_leg': {
      // Heavy sturdy land-ready jointed amphibian leg with armored knee & 3 walking toes
      const app = resolveCellAppearance(morphology);
      const stride = Math.sin(time * (5.0 + speedRatio * 4.2) + organ.localY * 2.8) * 0.26;
      ctx.save();
      ctx.rotate(stride);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.15, 0);
      ctx.lineTo(s * 0.72, -s * 0.3);
      ctx.lineTo(s * 1.48, s * 0.14);
      ctx.strokeStyle = app.primaryColor;
      ctx.lineWidth = Math.max(5.5, s * 0.66);
      ctx.stroke();
      ctx.strokeStyle = app.secondaryColor;
      ctx.lineWidth = Math.max(3.4, s * 0.44);
      ctx.stroke();

      // Armored knee cap
      ctx.beginPath();
      ctx.arc(s * 0.72, -s * 0.28, s * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = '#d9c6a3';
      ctx.fill();

      // Broad padded foot with 3 sturdy toes
      ctx.fillStyle = app.patternColor;
      for (const t of [-0.36, 0, 0.36]) {
        ctx.beginPath();
        ctx.ellipse(s * 1.78, s * (0.16 + t * 0.75), s * 0.26, s * 0.13, t * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
