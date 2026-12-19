import { computeCellStats } from './organCatalog';
import type { CellMorphology, CellStageProgress, DietType } from './types';

export function normalizeStage2BaseUrl(url: string): string {
  return url
    .trim()
    .replace(/^(https?:\/\/)+/i, (m) => (m.toLowerCase().startsWith('http://') ? 'http://' : 'https://'))
    .replace(/\/+$/, '');
}

const rawStage2Env = import.meta.env ? import.meta.env.VITE_STAGE2_URL : undefined;

export const STAGE2_URL = normalizeStage2BaseUrl(
  (typeof rawStage2Env === 'string' && rawStage2Env.trim()) || 'https://spore-man.vercel.app'
);

export interface Stage2Traits {
  speed: number;
  health: number;
  attack: number;
  vision: number;
  size: number;
}

export interface Stage2TransferPayload {
  speciesName: string;
  diet: DietType;
  primaryColor: string;
  secondaryColor: string;
  dnaPoints: number;
  traits: Stage2Traits;
  room?: string;
}

export interface BuildStage2PayloadInput {
  morphology: CellMorphology;
  progress: CellStageProgress;
  /** Optional live DNA override from the active HUD telemetry */
  liveDna?: number;
  /** Active co-op room code (only included when connected/active) */
  coopRoomCode?: string | null;
}

/**
 * Collects the current cell/fish state into a compact, deterministic JSON payload
 * ready for handoff to the external Stage 2 site.
 */
export function buildStage2TransferPayload(
  input: BuildStage2PayloadInput
): Stage2TransferPayload {
  const { morphology, progress, liveDna, coopRoomCode } = input;
  const computed = computeCellStats(morphology, {
    sizeTier: progress.sizeTier,
    upgrades: progress.upgrades,
  });

  const dnaPoints = Math.max(0, Math.round(typeof liveDna === 'number' ? liveDna : progress.dna));
  const bestAttack = Math.max(
    computed.biteDamage,
    computed.spikeDamage,
    computed.limbDamage,
    computed.spitDamage,
    computed.tentacleDamage
  );

  const payload: Stage2TransferPayload = {
    speciesName: morphology.speciesName.trim() || 'Акваспора',
    diet: computed.diet,
    primaryColor: morphology.primaryColor,
    secondaryColor: morphology.secondaryColor,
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
 * `${STAGE2_URL}/?from=${encodeURIComponent(origin)}#dna=${encoded}`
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
