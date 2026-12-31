import { resolveCellAppearance } from './appearance';
import { computeCellStats, ORGAN_CATALOG } from './organCatalog';
import type {
  CellAppearance,
  CellMorphology,
  CellStageProgress,
  DietType,
  MorphStage,
  OrganCategory,
  OrganType,
  SnoutStyle,
  TailFinStyle,
} from './types';

export const DEFAULT_STAGE2_URL = 'https://spore-man.vercel.app';

export function normalizeStage2BaseUrl(url: string | undefined | null): string {
  if (typeof url !== 'string') return DEFAULT_STAGE2_URL;
  const cleaned = url
    .trim()
    .replace(/^(https?:\/\/)+/i, (m) => (m.toLowerCase().startsWith('http://') ? 'http://' : 'https://'))
    .replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(cleaned)) {
    return DEFAULT_STAGE2_URL;
  }
  return cleaned;
}

const rawStage2Env = import.meta.env ? import.meta.env.VITE_STAGE2_URL : undefined;

export const STAGE2_URL = normalizeStage2BaseUrl(rawStage2Env);

export interface Stage2Traits {
  speed: number;
  health: number;
  attack: number;
  vision: number;
  size: number;
}

export interface Stage2PartItem {
  type: OrganType;
  category: OrganCategory;
  localX: number;
  localY: number;
  angle: number;
  scale: number;
}

export interface Stage2PartsSnapshot {
  morphStage: MorphStage;
  lengthScale: number;
  widthScale: number;
  snoutStyle: SnoutStyle;
  snoutScale: number;
  tailFinStyle: TailFinStyle;
  showScales: boolean;
  counts: {
    fins: number;
    arms: number;
    legs: number;
    mouths: number;
    eyes: number;
    tails: number;
  };
  organs: Stage2PartItem[];
}

export interface Stage2TransferPayload {
  speciesName: string;
  diet: DietType;
  primaryColor: string;
  secondaryColor: string;
  appearance: CellAppearance;
  parts: Stage2PartsSnapshot;
  dnaPoints: number;
  traits: Stage2Traits;
  room?: string;
  isHost?: boolean;
  playerName?: string;
}

export interface BuildStage2PayloadInput {
  morphology: CellMorphology;
  progress: CellStageProgress;
  /** Optional live DNA override from the active HUD telemetry */
  liveDna?: number;
  /** Active co-op room code (only included when connected/active) */
  coopRoomCode?: string | null;
  /** Whether the local player is the co-op room host (duplicated in JSON & URL when co-op is active) */
  isHost?: boolean;
  /** Local co-op display name (duplicated in JSON & URL when co-op is active) */
  playerName?: string | null;
}

/**
 * Collects the current cell/fish state into a compact, deterministic JSON payload
 * ready for handoff to the external Stage 2 site (including full appearance & aquatic parts).
 */
export function buildStage2TransferPayload(
  input: BuildStage2PayloadInput
): Stage2TransferPayload {
  const { morphology, progress, liveDna, coopRoomCode, isHost, playerName } = input;
  const computed = computeCellStats(morphology, {
    sizeTier: progress.sizeTier,
    upgrades: progress.upgrades,
  });

  const appearance = resolveCellAppearance(morphology);
  const dnaPoints = Math.max(0, Math.round(typeof liveDna === 'number' ? liveDna : progress.dna));
  const bestAttack = Math.max(
    computed.biteDamage,
    computed.spikeDamage,
    computed.limbDamage,
    computed.spitDamage,
    computed.tentacleDamage
  );

  const speciesName = morphology.speciesName.trim() || 'Акваспора';

  const organs: Stage2PartItem[] = morphology.organs.map((o) => ({
    type: o.type,
    category: ORGAN_CATALOG[o.type]?.category ?? 'vital',
    localX: Number(o.localX.toFixed(2)),
    localY: Number(o.localY.toFixed(2)),
    angle: Number(o.angle.toFixed(2)),
    scale: Number(o.scale.toFixed(2)),
  }));

  const mouthsCount = organs.filter((o) => o.category === 'mouth').length;
  const eyesCount = organs.filter(
    (o) =>
      o.type === 'eyespot' ||
      o.type === 'stalk_eye' ||
      o.type === 'compound_eye' ||
      o.type === 'predator_eye' ||
      o.type === 'abyssal_eye'
  ).length;
  const isFishOrHigher = progress.sizeTier >= 6;
  const tailFinStyle: TailFinStyle =
    morphology.morphStyle?.tailFinStyle ?? (isFishOrHigher ? 'fish' : 'none');
  const snoutStyle: SnoutStyle =
    morphology.morphStyle?.snoutStyle ?? (progress.sizeTier >= 8 ? 'amphibian' : 'none');
  const snoutScale = Number(
    Math.max(0.7, Math.min(1.45, morphology.morphStyle?.snoutScale ?? 1.0)).toFixed(2)
  );
  const tailsCount =
    (tailFinStyle !== 'none' ? 1 : 0) +
    organs.filter((o) => o.type === 'flagellum').length;

  const payload: Stage2TransferPayload = {
    speciesName,
    diet: computed.diet,
    primaryColor: appearance.primaryColor,
    secondaryColor: appearance.secondaryColor,
    appearance,
    parts: {
      morphStage: computed.morphStage,
      lengthScale: Number(morphology.lengthScale.toFixed(2)),
      widthScale: Number(morphology.widthScale.toFixed(2)),
      snoutStyle,
      snoutScale,
      tailFinStyle,
      showScales: morphology.morphStyle?.showScales !== false,
      counts: {
        fins: computed.finCount,
        arms: computed.armCount,
        legs: computed.legCount,
        mouths: mouthsCount,
        eyes: eyesCount,
        tails: tailsCount,
      },
      organs,
    },
    dnaPoints,
    traits: {
      speed: Math.round(computed.maxSpeed),
      health: Math.round(computed.maxHp),
      attack: Math.round(bestAttack),
      vision: Math.round(computed.visionClarity * 100),
      size: Math.max(1, Math.round(progress.sizeTier)),
    },
  };

  const cleanRoom = typeof coopRoomCode === 'string' ? coopRoomCode.trim() : '';
  if (cleanRoom) {
    payload.room = cleanRoom;
    payload.isHost = Boolean(isHost);
    payload.playerName =
      (typeof playerName === 'string' && playerName.trim()) || speciesName;
  }

  return payload;
}

/**
 * UTF-8 safe Base64URL encoder (via TextEncoder so Cyrillic/Unicode species names never break btoa).
 */
export function encodeUtf8ToBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Matching UTF-8 Base64URL decoder for verification and round-trip safety.
 */
export function decodeBase64UrlToUtf8(encoded: string): string {
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeStage2Payload(payload: Stage2TransferPayload): string {
  return encodeUtf8ToBase64Url(JSON.stringify(payload));
}

export function decodeStage2Payload(encoded: string): Stage2TransferPayload {
  return JSON.parse(decodeBase64UrlToUtf8(encoded)) as Stage2TransferPayload;
}

/**
 * Builds the final Stage 2 transition URL:
 * - Solo: `${STAGE2_URL}/?from=${encodeURIComponent(origin)}#dna=${encoded}`
 * - Active co-op: `${STAGE2_URL}/?room=${room}&host=${1|0}&name=${name}&from=${origin}#dna=${encoded}`
 */
export function buildStage2Url(
  payload: Stage2TransferPayload,
  options?: { baseUrl?: string; origin?: string }
): string {
  const rawBase = normalizeStage2BaseUrl(options?.baseUrl ?? STAGE2_URL);
  const origin =
    options?.origin ??
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  const encoded = encodeStage2Payload(payload);

  const cleanRoom = typeof payload.room === 'string' ? payload.room.trim() : '';
  if (cleanRoom) {
    const hostFlag = payload.isHost ? '1' : '0';
    const playerName =
      (typeof payload.playerName === 'string' && payload.playerName.trim()) ||
      payload.speciesName;
    return `${rawBase}/?room=${encodeURIComponent(cleanRoom)}&host=${hostFlag}&name=${encodeURIComponent(playerName)}&from=${encodeURIComponent(origin)}#dna=${encoded}`;
  }

  return `${rawBase}/?from=${encodeURIComponent(origin)}#dna=${encoded}`;
}

/**
 * Copies text to clipboard using navigator.clipboard with an execCommand fallback
 * for restricted iframes or older browsers.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
