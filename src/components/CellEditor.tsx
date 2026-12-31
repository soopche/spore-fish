import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Dices,
  Download,
  FlipHorizontal2,
  Lock,
  Palette,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  APPEARANCE_PATTERNS,
  APPEARANCE_PRESETS,
  QUICK_COLOR_SWATCHES,
  applyAppearanceToMorphology,
  generateRandomHarmoniousAppearance,
  resolveCellAppearance,
} from '../core/appearance';
import {
  addOrganWithSymmetry,
  computeCellStats,
  getScaledOrganDnaCost,
  isOrganAllowedAtStratum,
  materializeStageEvolutionLimbs,
  ORGAN_CATALOG,
  ORGAN_LIST,
  removeOrganWithRefund,
  resizeOrganWithDnaDelta,
  swapOrganTypeWithDnaDelta,
} from '../core/organCatalog';
import type {
  AppearancePattern,
  CellAppearance,
  CellGeneUpgrades,
  CellMorphology,
  MorphCustomStyle,
  MorphStage,
  OrganCategory,
  OrganType,
  SnoutStyle,
  TailFinStyle,
} from '../core/types';
import { renderOrganicCell } from '../game/cellRenderer';
import {
  getGeneUpgradeCost,
  getGeneUpgradeRequiredStratum,
  getMorphStageForTier,
  getShelterUpgradeCost,
  getShelterUpgradeRequiredStratum,
  getStratumSpecByTier,
  MAX_SHELTER_UPGRADE_LEVEL,
} from '../game/scaleSystem';
import { getShelterStripMaxHp } from '../game/survivalMechanics';
import { soundEngine } from '../game/soundEngine';

interface CellEditorProps {
  initialMorphology: CellMorphology;
  initialDna: number;
  sizeTier: number;
  initialUpgrades: CellGeneUpgrades;
  unlockedOrgans: OrganType[];
  onApply: (morphology: CellMorphology, remainingDna: number, upgrades: CellGeneUpgrades) => void;
  onCancel: () => void;
}

const CATEGORY_TABS: Array<{ id: OrganCategory; label: string }> = [
  { id: 'mouth', label: 'Рты' },
  { id: 'locomotion', label: 'Движ.' },
  { id: 'control', label: 'Глаза' },
  { id: 'defense', label: 'Бой' },
  { id: 'vital', label: 'Орг.' },
  { id: 'limbs', label: 'Лапы' },
];

const MORPH_PREVIEW_MODES: Array<{ id: MorphStage; label: string; minTier: number }> = [
  { id: 'cell', label: 'Клетка (1–5)', minTier: 1 },
  { id: 'fish', label: 'Рыба (6)', minTier: 6 },
  { id: 'fish_arms', label: '+Лапы (7)', minTier: 7 },
  { id: 'amphibian_snout', label: 'Амфибия (8)', minTier: 8 },
];

const SNOUT_STYLES: Array<{ id: SnoutStyle; label: string }> = [
  { id: 'none', label: 'Нет' },
  { id: 'amphibian', label: 'Амфибия' },
  { id: 'predator', label: 'Хищная' },
  { id: 'beak', label: 'Клюв' },
  { id: 'broad', label: 'Широкая' },
];

const TAIL_FIN_STYLES: Array<{ id: TailFinStyle; label: string }> = [
  { id: 'none', label: 'Нет' },
  { id: 'fish', label: 'Рыбий' },
  { id: 'shark', label: 'Акулий' },
  { id: 'amphibian', label: 'Амфибия' },
];

const DIET_LABELS = {
  herbivore: 'Травоядный',
  omnivore: 'Всеядный',
  carnivore: 'Хищник',
};

const GENE_UPGRADE_SPECS: Array<{
  key: 'speed' | 'attack' | 'vitality' | 'metabolism';
  name: string;
  role: string;
  bonusText: string;
}> = [
  {
    key: 'speed',
    name: 'Подвижность',
    role: 'Ускоряет работу жгутиков, манёвренность и повышает предел скорости слоя.',
    bonusText: '+7% к скорости и +5.5% к потолку слоя за ур.',
  },
  {
    key: 'attack',
    name: 'Сила удара',
    role: 'Усиливает укус, урон шипов, плевков и таранную мощь в бою.',
    bonusText: '+11% к урону атак за уровень',
  },
  {
    key: 'vitality',
    name: 'Прочность мембраны',
    role: 'Увеличивает запас прочности (HP) и добавляет естественную броню.',
    bonusText: '+10% HP и +0.45 брони за уровень',
  },
  {
    key: 'metabolism',
    name: 'Метаболизм',
    role: 'Увеличивает запас энергии для рывков, яда, тока и плевков.',
    bonusText: '+10 к энергии за уровень',
  },
];

export const CellEditor: React.FC<CellEditorProps> = ({
  initialMorphology,
  initialDna,
  sizeTier,
  initialUpgrades,
  unlockedOrgans,
  onApply,
  onCancel,
}) => {
  const [morphology, setMorphology] = useState<CellMorphology>(() => {
    const resolved = applyAppearanceToMorphology(
      {
        ...initialMorphology,
        organs: initialMorphology.organs.map((o) => ({ ...o })),
        morphStyle: initialMorphology.morphStyle ? { ...initialMorphology.morphStyle } : undefined,
      },
      {}
    );
    return sizeTier >= 6 ? materializeStageEvolutionLimbs(resolved, sizeTier) : resolved;
  });
  const [dna, setDna] = useState<number>(initialDna);
  const [upgrades, setUpgrades] = useState<CellGeneUpgrades>(() => ({ ...initialUpgrades }));
  const [activeCategory, setActiveCategory] = useState<OrganCategory>('locomotion');
  const [placingType, setPlacingType] = useState<OrganType | null>(null);
  const [selectedOrganId, setSelectedOrganId] = useState<string | null>(
    () => initialMorphology.organs[0]?.id ?? null
  );
  const [symmetry, setSymmetry] = useState<boolean>(true);
  const [editorTab, setEditorTab] = useState<'organs' | 'detail' | 'appearance' | 'genes' | 'stats'>('organs');
  const [previewMorphStage, setPreviewMorphStage] = useState<MorphStage>(() =>
    getMorphStageForTier(sizeTier)
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStateRef = useRef<{ organId: string | null; active: boolean }>({
    organId: null,
    active: false,
  });
  const morphRef = useRef(morphology);
  const selectedRef = useRef(selectedOrganId);
  const previewMorphRef = useRef<MorphStage>(previewMorphStage);
  const pointerWorldRef = useRef({ x: 180, y: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  morphRef.current = morphology;
  selectedRef.current = selectedOrganId;
  previewMorphRef.current = previewMorphStage;

  const stratumSpec = useMemo(() => getStratumSpecByTier(sizeTier), [sizeTier]);
  const stats = useMemo(
    () => computeCellStats(morphology, { sizeTier, upgrades }),
    [morphology, sizeTier, upgrades]
  );
  const unlockedSet = useMemo(() => new Set(unlockedOrgans), [unlockedOrgans]);

  const selectedOrgan = useMemo(
    () => morphology.organs.find((o) => o.id === selectedOrganId) ?? null,
    [morphology.organs, selectedOrganId]
  );

  // Live animated preview canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let time = 0;
    let last = performance.now();

    const renderLoop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      const rect = canvas.getBoundingClientRect();
      const w = Math.max(300, rect.width);
      const h = Math.max(260, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Fast crisp microscopy petri dish backdrop
      ctx.fillStyle = '#07222f';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.5;
      const previewRadius = Math.min(w, h) * (h < 260 ? 0.27 : 0.21);

      ctx.beginPath();
      ctx.arc(cx, cy, previewRadius * 1.95, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(18, 72, 92, 0.45)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, previewRadius * 1.38, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(26, 98, 118, 0.28)';
      ctx.fill();

      // Subtle symmetry axis & placement rings
      ctx.save();
      ctx.strokeStyle = 'rgba(130, 224, 226, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, previewRadius * 1.48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.setLineDash([5, 6]);
      ctx.moveTo(cx - previewRadius * 1.9, cy);
      ctx.lineTo(cx + previewRadius * 1.9, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      const m = morphRef.current;
      const lookAngle = Math.atan2(pointerWorldRef.current.y, pointerWorldRef.current.x);

      renderOrganicCell(ctx, {
        x: cx,
        y: cy,
        angle: 0,
        radius: previewRadius,
        morphology: m,
        time,
        flagellaPhase: time * 9.5,
        speedRatio: 0.72,
        angularVelocity: Math.sin(time * 1.4) * 0.4,
        biteAnim: (Math.sin(time * 2.2) + 1) * 0.18,
        lookTargetAngle: lookAngle,
        selectedOrganId: selectedRef.current,
        morphStage: previewMorphRef.current,
      });

      // Orientation compass labels
      ctx.fillStyle = 'rgba(176, 228, 228, 0.48)';
      ctx.font = '600 11px "Manrope", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ПЕРЕД', cx + previewRadius * 1.72, cy + 4);
      ctx.fillText('ХВОСТ', cx - previewRadius * 1.72, cy + 4);

      ctx.restore();
      rafId = window.requestAnimationFrame(renderLoop);
    };

    rafId = window.requestAnimationFrame(renderLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const getLocalCoordsFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { lx: 0, ly: 0, radius: 80 };
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    const previewRadius = Math.min(rect.width, rect.height) * (rect.height < 260 ? 0.27 : 0.21);
    const dx = clientX - rect.left - cx;
    const dy = clientY - rect.top - cy;
    pointerWorldRef.current = { x: dx, y: dy };
    const isFishOrHigher =
      previewMorphRef.current === 'fish' ||
      previewMorphRef.current === 'fish_arms' ||
      previewMorphRef.current === 'amphibian_snout';
    const xMult = isFishOrHigher ? 1.14 : 1;
    const yMult = isFishOrHigher ? 0.9 : 1;
    return {
      lx: dx / (previewRadius * morphology.lengthScale * xMult * 0.92),
      ly: dy / (previewRadius * morphology.widthScale * yMult * 0.92),
      radius: previewRadius,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { lx, ly } = getLocalCoordsFromPointer(e.clientX, e.clientY);

    // If actively placing a selected organ from the catalog:
    if (placingType) {
      if (!isOrganAllowedAtStratum(placingType, sizeTier)) {
        setFeedback('Плавники и конечности доступны только с 6-го этапа эволюции!');
        setPlacingType(null);
        soundEngine.playHit(false);
        return;
      }
      // Snap gently toward membrane perimeter if clicked far outside
      const mag = Math.hypot(lx, ly);
      const snapX = mag > 1.05 ? (lx / mag) * 1.0 : lx;
      const snapY = mag > 1.05 ? (ly / mag) * 1.0 : ly;

      const result = addOrganWithSymmetry(
        morphology.organs,
        placingType,
        snapX,
        snapY,
        symmetry,
        dna,
        `org_${Date.now().toString(36)}`
      );

      if (result.error) {
        setFeedback(result.error);
        soundEngine.playHit(false);
        return;
      }

      setMorphology((prev) => ({ ...prev, organs: result.organs }));
      setDna((prev) => prev - result.dnaSpent);
      const newest = result.organs[result.organs.length - 1];
      setSelectedOrganId(newest?.id ?? null);
      setPlacingType(null);
      setFeedback(`Установлен орган: ${ORGAN_CATALOG[placingType].name} (-${result.dnaSpent} ДНК)`);
      soundEngine.playEatNutrient(false);
      return;
    }

    // Otherwise hit-test existing organs (including protruding limb shafts!) to select & drag
    let hitId: string | null = null;
    let bestDist = e.pointerType === 'touch' ? 0.56 : 0.42;
    for (const org of morphology.organs) {
      const rootDist = Math.hypot(org.localX - lx, org.localY - ly);
      let d = rootDist;
      if (
        org.type === 'pectoral_fin' ||
        org.type === 'claw_arm' ||
        org.type === 'grab_hand' ||
        org.type === 'webbed_leg' ||
        org.type === 'amphib_leg' ||
        org.type === 'tentacle_whip' ||
        org.type === 'flagellum'
      ) {
        const reach = 0.34 * org.scale;
        const midDist = Math.hypot(
          org.localX + Math.cos(org.angle) * reach - lx,
          org.localY + Math.sin(org.angle) * reach - ly
        );
        d = Math.min(d, midDist);
      }
      if (d < bestDist) {
        bestDist = d;
        hitId = org.id;
      }
    }

    setSelectedOrganId(hitId);
    if (hitId) {
      dragStateRef.current = { organId: hitId, active: true };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { lx, ly } = getLocalCoordsFromPointer(e.clientX, e.clientY);
    if (!dragStateRef.current.active || !dragStateRef.current.organId) return;

    const targetId = dragStateRef.current.organId;
    const clampedX = Math.max(-1.08, Math.min(1.08, lx));
    const clampedY = Math.max(-1.02, Math.min(1.02, ly));

    setMorphology((prev) => {
      const target = prev.organs.find((o) => o.id === targetId);
      if (!target) return prev;
      return {
        ...prev,
        organs: prev.organs.map((o) => {
          if (o.id === targetId) {
            return {
              ...o,
              localX: Number(clampedX.toFixed(3)),
              localY: Number(clampedY.toFixed(3)),
            };
          }
          if (symmetry && target.mirrorId && o.id === target.mirrorId) {
            return {
              ...o,
              localX: Number(clampedX.toFixed(3)),
              localY: Number((-clampedY).toFixed(3)),
            };
          }
          return o;
        }),
      };
    });
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.active) {
      dragStateRef.current = { organId: null, active: false };
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const quickAddOrgan = (type: OrganType) => {
    if (!isOrganAllowedAtStratum(type, sizeTier)) {
      setFeedback('Плавники и конечности открываются только с 6-го этапа (Прото-рыба)!');
      soundEngine.playHit(false);
      return;
    }
    if (!unlockedSet.has(type)) {
      setFeedback('Орган закрыт — разрушайте метеориты или побеждайте носителей в воде!');
      return;
    }

    // Default logical placement coordinates per organ category
    let lx = 0.85;
    let ly = 0.45;
    if (type === 'flagellum' || type === 'jet' || type === 'poison_gland') {
      lx = -1.0;
      ly = 0.28;
    } else if (type === 'filter_mouth' || type === 'jaws' || type === 'proboscis') {
      lx = 1.02;
      ly = 0;
    } else if (type === 'cilia' || type === 'chitin_plate' || type === 'electric_organ') {
      lx = 0.05;
      ly = 0.96;
    } else if (type === 'ganglion') {
      lx = 0.22;
      ly = 0;
    } else if (type === 'spike') {
      lx = 0.72;
      ly = 0.65;
    } else if (type === 'spitter') {
      lx = 0.94;
      ly = 0.34;
    } else if (type === 'tentacle_whip') {
      lx = 0.68;
      ly = 0.72;
    } else if (type === 'regen_gland') {
      lx = -0.22;
      ly = 0.28;
    } else if (type === 'chloroplast') {
      lx = 0.08;
      ly = -0.35;
    } else if (type === 'bio_heart') {
      lx = 0.0;
      ly = 0.0;
    } else if (type === 'air_sac') {
      lx = 0.36;
      ly = 0.34;
    } else if (type === 'eyespot' || type === 'stalk_eye' || type === 'compound_eye' || type === 'predator_eye' || type === 'abyssal_eye') {
      lx = 0.56;
      ly = 0.44;
    } else if (type === 'pectoral_fin') {
      lx = 0.2;
      ly = 0.92;
    } else if (type === 'claw_arm' || type === 'grab_hand') {
      lx = 0.45;
      ly = 0.88;
    } else if (type === 'webbed_leg' || type === 'amphib_leg') {
      lx = -0.34;
      ly = 0.9;
    }

    const result = addOrganWithSymmetry(
      morphology.organs,
      type,
      lx,
      ly,
      symmetry,
      dna,
      `org_${Date.now().toString(36)}`
    );

    if (result.error) {
      setFeedback(result.error);
      soundEngine.playHit(false);
      return;
    }

    setMorphology((prev) => ({ ...prev, organs: result.organs }));
    setDna((prev) => prev - result.dnaSpent);
    setSelectedOrganId(result.organs[result.organs.length - 1]?.id ?? null);
    setPlacingType(null);
    setFeedback(`Добавлено: ${ORGAN_CATALOG[type].name} (-${result.dnaSpent} ДНК)`);
    soundEngine.playEatNutrient(false);
  };

  const updateMorphStyle = (patch: Partial<MorphCustomStyle>) => {
    setMorphology((prev) => ({
      ...prev,
      morphStyle: {
        ...prev.morphStyle,
        autoLimbs: false,
        ...patch,
      },
    }));
  };

  const handleDeleteOrganById = (organId: string) => {
    const res = removeOrganWithRefund(morphology.organs, organId, symmetry);
    setMorphology((prev) => ({
      ...prev,
      organs: res.organs,
      morphStyle:
        sizeTier >= 6
          ? { ...prev.morphStyle, autoLimbs: false }
          : prev.morphStyle,
    }));
    setDna((prev) => prev + res.dnaRefunded);
    if (selectedOrganId === organId || !res.organs.some((o) => o.id === selectedOrganId)) {
      setSelectedOrganId(null);
    }
    setFeedback(`Удалено (+${res.dnaRefunded} ДНК возвращено)`);
    soundEngine.playEatNutrient(false);
  };

  const handleDeleteSelected = () => {
    if (!selectedOrganId) return;
    handleDeleteOrganById(selectedOrganId);
  };

  const handleSwapSelectedType = (nextType: OrganType) => {
    if (!selectedOrgan) return;
    if (!isOrganAllowedAtStratum(nextType, sizeTier)) {
      setFeedback('Этот орган доступен на более высоком слое глубины.');
      soundEngine.playHit(false);
      return;
    }
    if (!unlockedSet.has(nextType)) {
      setFeedback('Этот вариант органа ещё не открыт.');
      soundEngine.playHit(false);
      return;
    }
    const res = swapOrganTypeWithDnaDelta(
      morphology.organs,
      selectedOrgan.id,
      nextType,
      symmetry,
      dna
    );
    if (res.error) {
      setFeedback(res.error);
      soundEngine.playHit(false);
      return;
    }
    setMorphology((prev) => ({
      ...prev,
      organs: res.organs,
      morphStyle: sizeTier >= 6 ? { ...prev.morphStyle, autoLimbs: false } : prev.morphStyle,
    }));
    if (res.dnaDelta !== 0) {
      setDna((prev) => prev - res.dnaDelta);
    }
    setFeedback(
      res.dnaDelta > 0
        ? `Заменено на «${ORGAN_CATALOG[nextType].name}» (-${res.dnaDelta} ДНК)`
        : res.dnaDelta < 0
          ? `Заменено на «${ORGAN_CATALOG[nextType].name}» (+${Math.abs(res.dnaDelta)} ДНК)`
          : `Заменено на «${ORGAN_CATALOG[nextType].name}»`
    );
    soundEngine.playEatNutrient(false);
  };

  const handleClearAllLimbs = () => {
    const limbIds = morphology.organs
      .filter((o) => ORGAN_CATALOG[o.type]?.category === 'limbs')
      .map((o) => o.id);
    if (limbIds.length === 0) {
      updateMorphStyle({ autoLimbs: false });
      setFeedback('Все конечности уже удалены.');
      return;
    }
    let refund = 0;
    const remaining = morphology.organs.filter((o) => {
      if (ORGAN_CATALOG[o.type]?.category === 'limbs') {
        refund += getScaledOrganDnaCost(o.type, o.scale);
        return false;
      }
      return true;
    });
    setMorphology((prev) => ({
      ...prev,
      organs: remaining,
      morphStyle: { ...prev.morphStyle, autoLimbs: false },
    }));
    setDna((prev) => prev + refund);
    setSelectedOrganId(null);
    setFeedback(`Все конечности удалены (+${refund} ДНК возвращено)`);
    soundEngine.playEatNutrient(false);
  };

  // Delete / Backspace hotkey for selected organ in the editor
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRef.current) {
        e.preventDefault();
        const id = selectedRef.current;
        setMorphology((prev) => {
          const res = removeOrganWithRefund(prev.organs, id, symmetry);
          setDna((cur) => cur + res.dnaRefunded);
          setSelectedOrganId(null);
          setFeedback(`Удалено (+${res.dnaRefunded} ДНК возвращено)`);
          return {
            ...prev,
            organs: res.organs,
            morphStyle: sizeTier >= 6 ? { ...prev.morphStyle, autoLimbs: false } : prev.morphStyle,
          };
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sizeTier, symmetry]);

  const handleRotateSelected = (deltaRad: number) => {
    if (!selectedOrgan) return;
    setMorphology((prev) => ({
      ...prev,
      organs: prev.organs.map((o) => {
        if (o.id === selectedOrgan.id) {
          return { ...o, angle: Number((o.angle + deltaRad).toFixed(3)) };
        }
        if (symmetry && selectedOrgan.mirrorId && o.id === selectedOrgan.mirrorId) {
          return { ...o, angle: Number((o.angle - deltaRad).toFixed(3)) };
        }
        return o;
      }),
    }));
  };

  const handleSetSelectedAngleDeg = (deg: number) => {
    if (!selectedOrgan) return;
    const rad = Number(((deg * Math.PI) / 180).toFixed(3));
    setMorphology((prev) => ({
      ...prev,
      organs: prev.organs.map((o) => {
        if (o.id === selectedOrgan.id) {
          return { ...o, angle: rad };
        }
        if (symmetry && selectedOrgan.mirrorId && o.id === selectedOrgan.mirrorId) {
          return { ...o, angle: Number((-rad).toFixed(3)) };
        }
        return o;
      }),
    }));
  };

  const handleMoveSelected = (nextX: number, nextY: number) => {
    if (!selectedOrgan) return;
    const clampedX = Math.max(-1.08, Math.min(1.08, nextX));
    const clampedY = Math.max(-1.02, Math.min(1.02, nextY));
    setMorphology((prev) => ({
      ...prev,
      organs: prev.organs.map((o) => {
        if (o.id === selectedOrgan.id) {
          return {
            ...o,
            localX: Number(clampedX.toFixed(3)),
            localY: Number(clampedY.toFixed(3)),
          };
        }
        if (symmetry && selectedOrgan.mirrorId && o.id === selectedOrgan.mirrorId) {
          return {
            ...o,
            localX: Number(clampedX.toFixed(3)),
            localY: Number((-clampedY).toFixed(3)),
          };
        }
        return o;
      }),
    }));
  };

  const handleScaleSelected = (newScale: number) => {
    if (!selectedOrgan) return;
    const clampedScale = Math.max(0.7, Math.min(1.6, Number(newScale.toFixed(2))));
    const res = resizeOrganWithDnaDelta(
      morphology.organs,
      selectedOrgan.id,
      clampedScale,
      symmetry,
      dna
    );
    if (res.error) {
      setFeedback(res.error);
      soundEngine.playHit(false);
      return;
    }
    setMorphology((prev) => ({ ...prev, organs: res.organs }));
    if (res.dnaDelta !== 0) {
      setDna((prev) => prev - res.dnaDelta);
      setFeedback(
        res.dnaDelta > 0
          ? `Увеличение органа: -${res.dnaDelta} ДНК (выше мощь и тяжелее масса)`
          : `Уменьшение органа: +${Math.abs(res.dnaDelta)} ДНК возвращено`
      );
    }
  };

  const updateAppearance = (patch: Partial<CellAppearance>, notice?: string) => {
    setMorphology((prev) => applyAppearanceToMorphology(prev, patch));
    if (notice) setFeedback(notice);
  };

  const handleRandomAppearance = () => {
    const generated = generateRandomHarmoniousAppearance();
    updateAppearance(generated, 'Случайный гармоничный окрас применён!');
    soundEngine.playEatNutrient(false);
  };

  const currentAppearance = useMemo(() => resolveCellAppearance(morphology), [morphology]);

  const handleExportBlueprint = () => {
    const blob = new Blob([JSON.stringify(morphology, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${morphology.speciesName.toLowerCase().replace(/\s+/g, '_')}_cell.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Чертёж клетки экспортирован в JSON.');
  };

  const handleImportBlueprint = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as CellMorphology;
        if (parsed && Array.isArray(parsed.organs) && parsed.speciesName) {
          setMorphology(applyAppearanceToMorphology(parsed, {}));
          setFeedback(`Загружен вид: ${parsed.speciesName}`);
        }
      } catch {
        setFeedback('Некорректный файл чертежа.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleUpgradeGene = (key: 'speed' | 'attack' | 'vitality' | 'metabolism') => {
    const currentLvl = upgrades[key] ?? 0;
    if (currentLvl >= 10) return;
    const reqStratum = getGeneUpgradeRequiredStratum(currentLvl + 1);
    if (sizeTier < reqStratum) {
      setFeedback(`Для уровня ${currentLvl + 1} нужен слой глубины ${reqStratum}/8.`);
      soundEngine.playHit(false);
      return;
    }
    const cost = getGeneUpgradeCost(currentLvl);
    if (dna < cost) {
      setFeedback(`Недостаточно ДНК (нужно ${cost} ДНК).`);
      soundEngine.playHit(false);
      return;
    }
    const spec = GENE_UPGRADE_SPECS.find((g) => g.key === key);
    setDna((prev) => prev - cost);
    setUpgrades((prev) => ({ ...prev, [key]: currentLvl + 1 }));
    setFeedback(`Ген «${spec?.name ?? key}» повышен до ур. ${currentLvl + 1}/10 (-${cost} ДНК)`);
    soundEngine.playUnlockChime();
  };

  const handleUpgradeShelterStrength = () => {
    const currentLvl = upgrades.shelterStrength ?? 0;
    if (currentLvl >= MAX_SHELTER_UPGRADE_LEVEL) return;
    const reqStratum = getShelterUpgradeRequiredStratum(currentLvl + 1);
    if (sizeTier < reqStratum) {
      setFeedback(`Для прочности ${getShelterStripMaxHp(currentLvl + 1)} уд. нужен слой ${reqStratum}/8.`);
      soundEngine.playHit(false);
      return;
    }
    const cost = getShelterUpgradeCost(currentLvl);
    if (dna < cost) {
      setFeedback(`Недостаточно ДНК (нужно ${cost} ДНК).`);
      soundEngine.playHit(false);
      return;
    }
    const nextLvl = currentLvl + 1;
    setDna((prev) => prev - cost);
    setUpgrades((prev) => ({ ...prev, shelterStrength: nextLvl }));
    setFeedback(`Прочность полосок укрытия: ${getShelterStripMaxHp(nextLvl)} ударов (-${cost} ДНК)`);
    soundEngine.playUnlockChime();
  };

  const visibleCategoryTabs = useMemo(
    () => CATEGORY_TABS.filter((cat) => cat.id !== 'limbs' || sizeTier >= 6),
    [sizeTier]
  );
  const visibleMorphModes = useMemo(
    () => MORPH_PREVIEW_MODES.filter((m) => sizeTier >= m.minTier),
    [sizeTier]
  );
  const effectiveCategory: OrganCategory =
    activeCategory === 'limbs' && sizeTier < 6 ? 'locomotion' : activeCategory;
  const visibleOrgans = ORGAN_LIST.filter(
    (o) => o.category === effectiveCategory && isOrganAllowedAtStratum(o.type, sizeTier)
  );
  const mountedLimbs = useMemo(
    () => morphology.organs.filter((o) => ORGAN_CATALOG[o.type]?.category === 'limbs'),
    [morphology.organs]
  );
  const selectedSwapOptions = useMemo(() => {
    if (!selectedOrgan) return [];
    const cat = ORGAN_CATALOG[selectedOrgan.type]?.category;
    if (!cat) return [];
    return ORGAN_LIST.filter(
      (o) =>
        o.category === cat &&
        o.type !== selectedOrgan.type &&
        unlockedSet.has(o.type) &&
        isOrganAllowedAtStratum(o.type, sizeTier)
    );
  }, [selectedOrgan, sizeTier, unlockedSet]);

  const currentSnoutStyle: SnoutStyle =
    morphology.morphStyle?.snoutStyle ?? (sizeTier >= 8 ? 'amphibian' : 'none');
  const currentSnoutScale = morphology.morphStyle?.snoutScale ?? 1.0;
  const currentTailStyle: TailFinStyle =
    morphology.morphStyle?.tailFinStyle ?? (sizeTier >= 6 ? 'fish' : 'none');
  const currentShowScales = morphology.morphStyle?.showScales !== false;

  const renderStatsPanelContent = () => (
    <>
      <h3 className="font-display text-sm font-bold text-[#e6f7f5]">Параметры организма</h3>
      <p className="mt-1 text-xs text-[#8db6ba]">
        Органы напрямую влияют на физику жгутиков, манёвренность и обзор.
      </p>

      <div className="mt-3.5 space-y-3">
        <StatBar
          label={`Скорость (лимит слоя ${sizeTier}: ${stats.stratumSpeedCap})`}
          value={stats.maxSpeed}
          max={480}
          unit="мкм/с"
          color="#3ad1c1"
        />
        <StatBar label="Манёвренность" value={Math.round(stats.turnRate * 12)} max={100} unit="%" color="#66e0a8" />
        <StatBar label="Укус, шипы и лапы" value={stats.biteDamage + stats.spikeDamage + stats.limbDamage} max={200} unit="ур." color="#f0785a" />
        {stats.hasSpitter && (
          <StatBar label="Дальний плевок [R]" value={stats.spitDamage} max={120} unit="ур." color="#d8ff78" />
        )}
        <StatBar label="Прочность (HP)" value={stats.maxHp} max={420} unit="HP" color="#7ac4ff" />
        <StatBar label="Запас энергии" value={stats.maxEnergy} max={200} unit="эн." color="#7df7b4" />
        <StatBar
          label="Чёткость зрения (глаза)"
          value={Math.round(stats.visionClarity * 100)}
          max={100}
          unit="%"
          color="#7bf1d8"
        />
        <StatBar label="Дальность радара" value={stats.radarRange} max={1600} unit="мкм" color="#ffe38a" />
      </div>

      <div className="mt-4 border-t border-[#74d4d6]/15 pt-3.5 space-y-2 text-xs">
        <div className="flex justify-between text-[#a8cfd2]">
          <span>Потолок скорости слоя</span>
          <span className="font-mono-num font-bold text-[#7bf1d8]" data-testid="editor-speed-cap">
            {stats.maxSpeed} / {stats.stratumSpeedCap} мкм/с
          </span>
        </div>
        <div className="flex justify-between text-[#a8cfd2]">
          <span>Масса и баланс</span>
          <span
            className={`font-mono-num font-bold ${
              stats.speedPenaltyPct > 0 ? 'text-[#ffba78]' : 'text-[#7bf1d8]'
            }`}
            data-testid="editor-mass-penalty"
          >
            {stats.speedPenaltyPct > 0
              ? `${stats.totalMass} (−${stats.speedPenaltyPct}% скор.)`
              : `${stats.totalMass} (лёгкая)`}
          </span>
        </div>
        <div className="flex justify-between text-[#a8cfd2]">
          <span>Органы управления</span>
          <span className="font-mono-num font-bold text-[#7bf1d8]">Ур. {stats.controlTier} / 5</span>
        </div>
        <div className="flex justify-between text-[#a8cfd2]">
          <span>Тип питания</span>
          <span className="font-semibold text-[#e6f7f5]">{DIET_LABELS[stats.diet]}</span>
        </div>
        <div className="flex justify-between text-[#a8cfd2]">
          <span>Жгутиков / Ресничек / Помп</span>
          <span className="font-mono-num text-[#e6f7f5]">
            {stats.flagellaCount} / {stats.ciliaCount} / {stats.jetCount}
          </span>
        </div>
        <div className="flex justify-between text-[#a8cfd2]">
          <span>Активные навыки</span>
          <span className="text-right text-[#ffe38a]">
            {[
              stats.hasDash ? 'Рывок [Пробел]' : null,
              stats.hasSpitter ? 'Плевок [R]' : null,
              stats.hasPoison ? 'Яд [Q]' : null,
              stats.hasElectric ? 'Ток [F]' : null,
            ]
              .filter(Boolean)
              .join(', ') || 'Базовый'}
          </span>
        </div>
        {stats.hpRegenPerSec > 0 && (
          <div className="flex justify-between text-[#a8cfd2]">
            <span>Регенерация тканей</span>
            <span className="font-mono-num font-bold text-[#ff8ea8]">
              +{stats.hpRegenPerSec.toFixed(1)} HP/с
            </span>
          </div>
        )}
        {stats.solarRegen > 0 && (
          <div className="flex justify-between text-[#a8cfd2]">
            <span>Фотосинтез (днём)</span>
            <span className="font-mono-num font-bold text-[#7df7b4]">
              +{stats.solarRegen.toFixed(1)}/с
            </span>
          </div>
        )}
        {stats.maxOxygen > 100 && (
          <div className="flex justify-between text-[#a8cfd2]">
            <span>Запас воздуха O₂</span>
            <span className="font-mono-num font-bold text-[#9cf4ff]">
              {stats.maxOxygen} ед.
            </span>
          </div>
        )}
        {stats.fatigueResistance > 0 && (
          <div className="flex justify-between text-[#a8cfd2]">
            <span>Стойкость усталости</span>
            <span className="font-mono-num font-bold text-[#9cf5c8]">
              −{Math.round(stats.fatigueResistance * 100)}%
            </span>
          </div>
        )}
        {stats.nightVision > 0 && (
          <div className="flex justify-between text-[#a8cfd2]">
            <span>Ночное зрение</span>
            <span className="font-mono-num font-bold text-[#9be8ff]">
              +{Math.round(stats.nightVision * 100)}%
            </span>
          </div>
        )}
        {(stats.finCount > 0 || stats.armCount > 0 || stats.legCount > 0) && (
          <div className="flex justify-between text-[#a8cfd2]">
            <span>Плавники / Руки / Ноги</span>
            <span className="font-mono-num font-bold text-[#ffe38a]">
              {stats.finCount} / {stats.armCount} / {stats.legCount}
            </span>
          </div>
        )}
        <div className="flex justify-between text-[#a8cfd2]">
          <span>Открыто органов</span>
          <span className="font-mono-num font-semibold text-[#e6f7f5]">
            {unlockedOrgans.length} / {ORGAN_LIST.length}
          </span>
        </div>
      </div>

      <div className="mt-auto pt-4 text-xs text-[#7fa7ab]">
        Установлено органов: <span className="font-mono-num text-[#d8f3f2]">{morphology.organs.length}</span> ·
        Возврат ДНК при удалении: 100%
      </div>
    </>
  );

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col bg-[#061822] text-[#e6f4f1] overflow-hidden"
      role="dialog"
      aria-label="Редактор клетки"
    >
      {/* Top Editor Strip — responsive compact 2-row on Android phones, single-row on desktop */}
      <div className="flex flex-wrap items-center justify-between gap-2 lg:gap-4 border-b border-[#74d4d6]/20 bg-[#07202d] px-2.5 py-2 lg:px-5 lg:py-3 shrink-0">
        <div className="flex items-center gap-2 lg:gap-4 min-w-0 flex-1 lg:flex-initial">
          <h2 className="hidden lg:block font-display text-lg font-bold tracking-tight text-[#e8fbf8] whitespace-nowrap">
            Редактор клетки
          </h2>
          <input
            type="text"
            aria-label="Название вида"
            value={morphology.speciesName}
            onChange={(e) => setMorphology((p) => ({ ...p, speciesName: e.target.value.slice(0, 24) }))}
            className="min-w-0 flex-1 sm:flex-initial sm:w-44 rounded-md border border-[#74d4d6]/25 bg-[#04141d] px-2.5 py-1.5 text-xs sm:text-sm font-medium text-[#e6f4f1] focus:border-[#5de0cf] focus:outline-none"
          />
          <div className="hidden md:flex items-center gap-2 text-xs text-[#9ec7c9] whitespace-nowrap">
            <span>Диета: {DIET_LABELS[stats.diet]}</span>
            <span aria-hidden="true">·</span>
            <span>Упр.: {stats.controlTier}/5</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 lg:gap-3 shrink-0">
          <div className="flex items-center gap-1.5 rounded-md border border-[#f5cb6e]/35 bg-[#122d38] px-2 py-1 lg:px-3 lg:py-1.5">
            <span className="text-[10px] lg:text-xs font-medium text-[#d8c494]">ДНК</span>
            <span className="font-mono-num text-sm lg:text-base font-bold text-[#ffe38a]" data-testid="editor-dna">
              {dna}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSymmetry((s) => !s)}
            aria-label={`Симметрия: ${symmetry ? 'ВКЛ' : 'ВЫКЛ'}`}
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 lg:px-3 text-[11px] lg:text-xs font-semibold transition-colors whitespace-nowrap ${
              symmetry
                ? 'border-[#5de0cf]/60 bg-[#134652] text-[#bffcf2]'
                : 'border-[#74d4d6]/20 bg-[#08222f] text-[#8eb4b8]'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">{symmetry ? 'Симм' : '1×'}</span>
            <span className="hidden sm:inline">Симметрия: {symmetry ? 'ВКЛ' : 'ВЫКЛ'}</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Отмена"
            className="flex items-center gap-1 rounded-md border border-[#74d4d6]/25 bg-[#08222f] px-2 py-1.5 lg:px-3 text-[11px] lg:text-xs font-semibold text-[#b8d8da] hover:bg-[#0e3242] whitespace-nowrap"
          >
            <Undo2 className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Отмена</span>
          </button>

          <button
            type="button"
            onClick={() => onApply(morphology, dna, upgrades)}
            className="flex items-center gap-1 rounded-md bg-[#2bb6a8] px-2.5 py-1.5 lg:px-4 text-xs font-bold text-[#04171e] hover:bg-[#3ad1c1] transition-colors whitespace-nowrap"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">Готово</span>
            <span className="hidden sm:inline">Применить и в воду</span>
          </button>
        </div>
      </div>

      {/* Main Workspace: Mobile/Android = compact live preview TOP + spacious tabs BOTTOM; Desktop = 3-column grid */}
      <div className="flex flex-col flex-1 min-h-0 lg:grid lg:grid-cols-[310px_1fr_290px]">
        {/* Left/Bottom Panel: Game-2-inspired Organelles, Detail Scaling, Appearance Palette, Genes (+ mobile Stats) */}
        <aside className="order-2 lg:order-1 flex flex-col flex-1 min-h-0 lg:border-r border-[#74d4d6]/15 bg-[#071c27]">
          <div className="grid grid-cols-5 lg:grid-cols-4 border-b border-[#74d4d6]/15 p-1.5 lg:p-2 gap-1 shrink-0">
            <button
              type="button"
              data-testid="editor-tab-organs"
              onClick={() => setEditorTab('organs')}
              className={`rounded-md py-2 text-[11px] lg:text-xs font-semibold transition-colors whitespace-nowrap ${
                editorTab === 'organs'
                  ? 'bg-[#f59e0b] text-[#0b1720] shadow-sm'
                  : 'bg-[#0b2735] text-[#9ac2c5] hover:text-[#e6f7f5]'
              }`}
            >
              Органы
            </button>
            <button
              type="button"
              data-testid="editor-tab-detail"
              onClick={() => setEditorTab('detail')}
              className={`flex items-center justify-center gap-1 rounded-md py-2 text-[11px] lg:text-xs font-semibold transition-colors whitespace-nowrap ${
                editorTab === 'detail'
                  ? 'bg-[#f59e0b] text-[#0b1720] shadow-sm'
                  : 'bg-[#0b2735] text-[#9ac2c5] hover:text-[#e6f7f5]'
              }`}
            >
              <SlidersHorizontal className="hidden sm:inline h-3.5 w-3.5 shrink-0" />
              <span>Деталь</span>
            </button>
            <button
              type="button"
              data-testid="editor-tab-appearance"
              onClick={() => setEditorTab('appearance')}
              className={`flex items-center justify-center gap-1 rounded-md py-2 text-[11px] lg:text-xs font-semibold transition-colors whitespace-nowrap ${
                editorTab === 'appearance'
                  ? 'bg-[#2bb6a8] text-[#04171e] shadow-sm'
                  : 'bg-[#0b2735] text-[#9ac2c5] hover:text-[#e6f7f5]'
              }`}
            >
              <Palette className="hidden sm:inline h-3.5 w-3.5 shrink-0" />
              <span>Окрас</span>
            </button>
            <button
              type="button"
              data-testid="editor-tab-genes"
              onClick={() => setEditorTab('genes')}
              className={`rounded-md py-2 text-[11px] lg:text-xs font-semibold transition-colors whitespace-nowrap ${
                editorTab === 'genes'
                  ? 'bg-[#134454] text-[#ffe38a]'
                  : 'bg-[#0b2735] text-[#9ac2c5] hover:text-[#ffe38a]'
              }`}
            >
              Гены
            </button>
            <button
              type="button"
              data-testid="editor-tab-stats"
              onClick={() => setEditorTab('stats')}
              className={`lg:hidden rounded-md py-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                editorTab === 'stats'
                  ? 'bg-[#134454] text-[#7bf1d8]'
                  : 'bg-[#0b2735] text-[#9ac2c5] hover:text-[#7bf1d8]'
              }`}
            >
              Парам.
            </button>
          </div>

          {editorTab === 'stats' ? (
            <div className="flex-1 overflow-y-auto bio-scroll p-3.5 flex flex-col lg:hidden">
              {renderStatsPanelContent()}
            </div>
          ) : editorTab === 'organs' ? (
            <>
              <div
                className={`grid gap-1 border-b border-[#74d4d6]/15 px-2 py-2 shrink-0 ${
                  visibleCategoryTabs.length === 6 ? 'grid-cols-6' : 'grid-cols-5'
                }`}
              >
                {visibleCategoryTabs.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`organ-cat-${cat.id}`}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`rounded px-0.5 py-2 lg:py-1.5 text-[11px] lg:text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      effectiveCategory === cat.id
                        ? 'bg-[#2bb6a8] text-[#04171e]'
                        : 'bg-[#0b2836] text-[#9ac2c5] hover:bg-[#113747]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto bio-scroll p-2.5 lg:p-3 space-y-2">
                {visibleOrgans.map((organ) => {
                  const unlocked = unlockedSet.has(organ.type);
                  const isPlacing = placingType === organ.type;
                  const canAfford = dna >= organ.dnaCost;

                  return (
                    <div
                      key={organ.type}
                      className={`rounded-lg border p-3 transition-colors ${
                        isPlacing
                          ? 'border-[#ffe38a] bg-[#143d4d]'
                          : unlocked
                            ? 'border-[#74d4d6]/18 bg-[#0a2533]'
                            : 'border-[#74d4d6]/10 bg-[#061822]/70 opacity-65'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-[#ecfaf8]">
                            {!unlocked && <Lock className="h-3.5 w-3.5 text-[#f5cb6e]" />}
                            <span>{organ.name}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#91bbc0]">
                            {unlocked
                              ? organ.shortRole
                              : `Откройте в слое ${organ.minStratum}+ (осколки врагов / метеориты)`}
                          </p>
                        </div>
                        <span className="font-mono-num text-xs font-bold text-[#ffe38a] shrink-0">
                          {organ.dnaCost} ДНК
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!unlocked || !canAfford}
                          onClick={() => {
                            setPlacingType(isPlacing ? null : organ.type);
                            setFeedback(
                              isPlacing
                                ? null
                                : `Кликните по мембране клетки, чтобы установить: ${organ.name}`
                            );
                          }}
                          className="flex-1 rounded bg-[#144656] px-2.5 py-1.5 text-xs font-semibold text-[#d2fcf5] hover:bg-[#1c5c70] disabled:opacity-40 whitespace-nowrap"
                        >
                          {isPlacing ? 'Кликните на клетку' : 'Поставить на мембрану'}
                        </button>
                        <button
                          type="button"
                          disabled={!unlocked || !canAfford}
                          onClick={() => quickAddOrgan(organ.type)}
                          aria-label={`Быстро добавить ${organ.name}`}
                          className="rounded bg-[#2bb6a8] px-2.5 py-1.5 text-xs font-bold text-[#04171e] hover:bg-[#3ad1c1] disabled:opacity-40 whitespace-nowrap"
                        >
                          + Авто
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : editorTab === 'genes' ? (
            <div className="flex-1 overflow-y-auto bio-scroll p-3 space-y-2.5">
              <div className="rounded-lg border border-[#74d4d6]/20 bg-[#092330] p-2.5 text-xs text-[#9ec7ca]">
                Текущий слой: <strong className="text-[#7bf1d8]">{sizeTier}/8 ({stratumSpec.stratumName})</strong>.
                Постепенное улучшение генов и рост по слоям снимают предел скорости и усиливают организм.
              </div>
              {GENE_UPGRADE_SPECS.map((gene) => {
                const lvl = upgrades[gene.key] ?? 0;
                const maxed = lvl >= 10;
                const reqStratum = maxed ? 8 : getGeneUpgradeRequiredStratum(lvl + 1);
                const cost = maxed ? 0 : getGeneUpgradeCost(lvl);
                const stratumLocked = !maxed && sizeTier < reqStratum;
                const canUpgrade = !maxed && !stratumLocked && dna >= cost;

                return (
                  <div
                    key={gene.key}
                    data-testid={`gene-card-${gene.key}`}
                    className="rounded-lg border border-[#74d4d6]/18 bg-[#0a2533] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#ecfaf8]">{gene.name}</span>
                      <span
                        data-testid={`gene-level-${gene.key}`}
                        className="font-mono-num text-xs font-bold text-[#7bf1d8]"
                      >
                        Ур. {lvl} / 10
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#91bbc0]">{gene.role}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#b5dfde]">{gene.bonusText}</p>

                    <div className="mt-2 grid grid-cols-10 gap-1">
                      {Array.from({ length: 10 }, (_, idx) => (
                        <div
                          key={idx}
                          className={`h-1.5 rounded-[2px] ${
                            idx < lvl ? 'bg-[#3ad1c1]' : 'bg-[#04141d]'
                          }`}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      data-testid={`gene-upgrade-${gene.key}`}
                      disabled={!canUpgrade}
                      onClick={() => handleUpgradeGene(gene.key)}
                      className="mt-2.5 w-full rounded bg-[#2bb6a8] px-3 py-1.5 text-xs font-bold text-[#04171e] hover:bg-[#3ad1c1] disabled:bg-[#0e3242] disabled:text-[#7da4a8] transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {maxed
                        ? 'Максимальный уровень'
                        : stratumLocked
                          ? `Нужен слой ${reqStratum}/8`
                          : `Улучшить (-${cost} ДНК)`}
                    </button>
                  </div>
                );
              })}

              {/* Upgradeable Shelter Strip Durability (3 -> 4 -> 5 -> 6 -> 7 hits) */}
              {(() => {
                const sLvl = upgrades.shelterStrength ?? 0;
                const sMaxed = sLvl >= MAX_SHELTER_UPGRADE_LEVEL;
                const sHits = getShelterStripMaxHp(sLvl);
                const nextHits = getShelterStripMaxHp(sLvl + 1);
                const reqStratum = sMaxed ? 8 : getShelterUpgradeRequiredStratum(sLvl + 1);
                const cost = sMaxed ? 0 : getShelterUpgradeCost(sLvl);
                const stratumLocked = !sMaxed && sizeTier < reqStratum;
                const canUpgrade = !sMaxed && !stratumLocked && dna >= cost;

                return (
                  <div
                    data-testid="gene-card-shelterStrength"
                    className="rounded-lg border border-[#7df7b4]/25 bg-[#09292b] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#d4ffdf]">Прочность укрытия</span>
                      <span
                        data-testid="gene-level-shelterStrength"
                        className="font-mono-num text-xs font-bold text-[#7df7b4]"
                      >
                        {sHits} / 7 уд.
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#96c9b8]">
                      Укрепляет зелёные полоски укрытия [B]: выдерживают 3 → 4 → 5 → 6 → 7 ударов хищников.
                    </p>

                    <div className="mt-2 grid grid-cols-5 gap-1">
                      {[3, 4, 5, 6, 7].map((hitsMark) => (
                        <div
                          key={hitsMark}
                          className={`rounded-[2px] py-0.5 text-center font-mono-num text-[10px] font-bold ${
                            hitsMark <= sHits
                              ? 'bg-[#3cc974] text-[#041712]'
                              : 'bg-[#04141d] text-[#6d988c]'
                          }`}
                        >
                          {hitsMark}
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      data-testid="gene-upgrade-shelterStrength"
                      disabled={!canUpgrade}
                      onClick={handleUpgradeShelterStrength}
                      className="mt-2.5 w-full rounded bg-[#3cc974] px-3 py-1.5 text-xs font-bold text-[#041712] hover:bg-[#5ce08e] disabled:bg-[#0e3242] disabled:text-[#7da4a8] transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {sMaxed
                        ? 'Максимум (7 ударов)'
                        : stratumLocked
                          ? `Нужен слой ${reqStratum}/8`
                          : `Укрепить до ${nextHits} уд. (-${cost} ДНК)`}
                    </button>
                  </div>
                );
              })()}
            </div>
          ) : editorTab === 'detail' ? (
            <div className="flex-1 overflow-y-auto bio-scroll p-3 space-y-3.5" data-testid="editor-detail-panel">
              {/* Game-2-style Selected Part Scaler & Fine-Tuner */}
              <div className="rounded-lg border border-[#f59e0b]/35 bg-[#092330] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#ffe38a]">
                    {selectedOrgan
                      ? `Деталь: ${ORGAN_CATALOG[selectedOrgan.type].name}`
                      : 'Деталь: выберите орган'}
                  </span>
                  {selectedOrgan && (
                    <button
                      type="button"
                      data-testid="detail-reset-organ-btn"
                      onClick={() => handleScaleSelected(1.0)}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#5de0cf] hover:text-[#9ef8ec] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Сброс
                    </button>
                  )}
                </div>

                {/* Quick clickable chips of ALL mounted organs so resizing any part works effortlessly on phone & desktop */}
                {morphology.organs.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {morphology.organs.map((org) => {
                      const active = selectedOrganId === org.id;
                      return (
                        <button
                          key={org.id}
                          type="button"
                          onClick={() => setSelectedOrganId(org.id)}
                          className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-[#f59e0b] bg-[#2a2c1c] text-[#ffe38a]'
                              : 'border-[#74d4d6]/18 bg-[#0b2735] text-[#a9cfd2] hover:bg-[#103445]'
                          }`}
                        >
                          {ORGAN_CATALOG[org.type].name} · {Math.round(org.scale * 100)}%
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedOrgan ? (
                  <div className="space-y-3 pt-1">
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#c5e6e8] mb-1">
                        <span>Размер детали</span>
                        <span
                          className="font-mono-num font-bold text-[#ffe38a]"
                          data-testid="detail-organ-scale-val"
                        >
                          {Math.round(selectedOrgan.scale * 100)}% ({getScaledOrganDnaCost(selectedOrgan.type, selectedOrgan.scale)} ДНК)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Уменьшить деталь"
                          data-testid="detail-scale-minus"
                          onClick={() => handleScaleSelected(selectedOrgan.scale - 0.1)}
                          className="h-7 w-7 shrink-0 rounded bg-[#103445] text-sm font-bold text-[#e6f7f5] hover:bg-[#1a4c63] cursor-pointer"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          aria-label="Размер выбранной детали"
                          data-testid="detail-organ-scale-slider"
                          min={0.7}
                          max={1.6}
                          step={0.05}
                          value={selectedOrgan.scale}
                          onChange={(e) => handleScaleSelected(Number(e.target.value))}
                          className="flex-1 accent-[#f59e0b]"
                        />
                        <button
                          type="button"
                          aria-label="Увеличить деталь"
                          data-testid="detail-scale-plus"
                          onClick={() => handleScaleSelected(selectedOrgan.scale + 0.1)}
                          className="h-7 w-7 shrink-0 rounded bg-[#103445] text-sm font-bold text-[#e6f7f5] hover:bg-[#1a4c63] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex justify-between text-[11px] text-[#9ec7ca] mb-1">
                          <span>Сдвиг X</span>
                          <span className="font-mono-num">{Math.round(selectedOrgan.localX * 100)}</span>
                        </div>
                        <input
                          type="range"
                          aria-label="Позиция детали по X"
                          min={-1.05}
                          max={1.05}
                          step={0.04}
                          value={selectedOrgan.localX}
                          onChange={(e) =>
                            handleMoveSelected(Number(e.target.value), selectedOrgan.localY)
                          }
                          className="w-full accent-[#f59e0b]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] text-[#9ec7ca] mb-1">
                          <span>Высота Y</span>
                          <span className="font-mono-num">{Math.round(selectedOrgan.localY * 100)}</span>
                        </div>
                        <input
                          type="range"
                          aria-label="Позиция детали по Y"
                          min={-1.0}
                          max={1.0}
                          step={0.04}
                          value={selectedOrgan.localY}
                          onChange={(e) =>
                            handleMoveSelected(selectedOrgan.localX, Number(e.target.value))
                          }
                          className="w-full accent-[#f59e0b]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-[#9ec7ca] mb-1">
                        <span>Поворот</span>
                        <span className="font-mono-num">
                          {Math.round((selectedOrgan.angle * 180) / Math.PI)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Поворот детали"
                        min={-180}
                        max={180}
                        step={5}
                        value={Math.max(-180, Math.min(180, Math.round((selectedOrgan.angle * 180) / Math.PI)))}
                        onChange={(e) => handleSetSelectedAngleDeg(Number(e.target.value))}
                        className="w-full accent-[#f59e0b]"
                      />
                    </div>

                    {selectedSwapOptions.length > 0 && (
                      <div className="border-t border-[#74d4d6]/15 pt-2">
                        <div className="text-[11px] text-[#9ec7ca] mb-1.5">Заменить тип:</div>
                        <div className="flex flex-wrap gap-1">
                          {selectedSwapOptions.map((opt) => (
                            <button
                              key={opt.type}
                              type="button"
                              onClick={() => handleSwapSelectedType(opt.type)}
                              className="rounded border border-[#74d4d6]/25 bg-[#0f3444] px-2 py-1 text-[11px] font-semibold text-[#d2fcf5] hover:bg-[#184b61] cursor-pointer"
                            >
                              {opt.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="w-full flex items-center justify-center gap-1.5 rounded bg-[#6b2121] py-1.5 text-xs font-semibold text-[#ffd9d4] hover:bg-[#8a2b2b] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Удалить деталь (+100% ДНК)
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-[#8eb6ba]">
                    Нажмите на любой орган на клетке или выберите его выше, чтобы менять размер, поворот и позицию.
                  </p>
                )}
              </div>

              {/* Game-2-style Body & Spine Proportions Card */}
              <div className="rounded-lg border border-[#74d4d6]/20 bg-[#092330] p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#ffe38a]">Форма: Тело и хребет</span>
                  <button
                    type="button"
                    data-testid="reset-body-shape-btn"
                    onClick={() => {
                      setMorphology((p) => ({ ...p, lengthScale: 1.0, widthScale: 1.0 }));
                      setFeedback('Пропорции тела сброшены к 100%');
                    }}
                    className="text-[11px] font-semibold text-[#5de0cf] hover:text-[#9ef8ec] cursor-pointer"
                  >
                    Сброс
                  </button>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-[#b5d9dc] mb-1">
                    <span>Длина тела</span>
                    <span className="font-mono-num text-[#ffe38a]">
                      {Math.round(morphology.lengthScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Длина тела"
                    min={0.85}
                    max={1.5}
                    step={0.05}
                    value={morphology.lengthScale}
                    onChange={(e) =>
                      setMorphology((p) => ({ ...p, lengthScale: Number(e.target.value) }))
                    }
                    className="w-full accent-[#f59e0b]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-[#b5d9dc] mb-1">
                    <span>Масса / Ширина</span>
                    <span className="font-mono-num text-[#ffe38a]">
                      {Math.round(morphology.widthScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Ширина мембраны"
                    min={0.78}
                    max={1.32}
                    step={0.04}
                    value={morphology.widthScale}
                    onChange={(e) =>
                      setMorphology((p) => ({ ...p, widthScale: Number(e.target.value) }))
                    }
                    className="w-full accent-[#f59e0b]"
                  />
                </div>
              </div>

              {sizeTier >= 6 && (
                <div
                  data-testid="stage-morph-customizer"
                  className="space-y-4 rounded-lg border border-[#5de0cf]/25 bg-[#092330] p-3"
                >
                  <div className="text-xs font-bold text-[#7bf1d8]">
                    Морда, хвост и конечности (слои 6–8)
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-[#b5d9dc] mb-1.5">
                      <span>Морда</span>
                      {currentSnoutStyle !== 'none' && (
                        <button
                          type="button"
                          data-testid="remove-snout-btn"
                          onClick={() => {
                            updateMorphStyle({ snoutStyle: 'none' });
                            setFeedback('Морда удалена — чистый силуэт головы');
                          }}
                          className="text-[11px] font-semibold text-[#ff9b90] hover:text-[#ffd0c9] cursor-pointer"
                        >
                          Удалить
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {SNOUT_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          data-testid={`snout-style-${st.id}`}
                          onClick={() => {
                            updateMorphStyle({ snoutStyle: st.id });
                            setFeedback(
                              st.id === 'none'
                                ? 'Морда удалена'
                                : `Выбрана морда: ${st.label}`
                            );
                          }}
                          className={`rounded border py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                            currentSnoutStyle === st.id
                              ? 'border-[#ffe38a] bg-[#144757] text-[#ffe38a]'
                              : 'border-[#74d4d6]/15 bg-[#0a2431] text-[#9ec2c5] hover:bg-[#103344]'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                    {currentSnoutStyle !== 'none' && (
                      <div className="mt-2.5">
                        <div className="flex justify-between text-[11px] text-[#9ec7ca] mb-1">
                          <span>Размер морды</span>
                          <span className="font-mono-num">{Math.round(currentSnoutScale * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          aria-label="Размер морды"
                          min={0.7}
                          max={1.45}
                          step={0.05}
                          value={currentSnoutScale}
                          onChange={(e) =>
                            updateMorphStyle({ snoutScale: Number(e.target.value) })
                          }
                          className="w-full accent-[#ffe38a]"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-[#b5d9dc] mb-1.5">
                      <span>Хвостовой плавник</span>
                      {currentTailStyle !== 'none' && (
                        <button
                          type="button"
                          data-testid="remove-tail-btn"
                          onClick={() => {
                            updateMorphStyle({ tailFinStyle: 'none' });
                            setFeedback('Хвостовой плавник удалён');
                          }}
                          className="text-[11px] font-semibold text-[#ff9b90] hover:text-[#ffd0c9] cursor-pointer"
                        >
                          Удалить
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {TAIL_FIN_STYLES.map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          data-testid={`tail-style-${tf.id}`}
                          onClick={() => {
                            updateMorphStyle({ tailFinStyle: tf.id });
                            setFeedback(
                              tf.id === 'none'
                                ? 'Хвостовой плавник удалён'
                                : `Выбран хвост: ${tf.label}`
                            );
                          }}
                          className={`rounded border py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                            currentTailStyle === tf.id
                              ? 'border-[#5de0cf] bg-[#144757] text-[#dffef9]'
                              : 'border-[#74d4d6]/15 bg-[#0a2431] text-[#9ec2c5] hover:bg-[#103344]'
                          }`}
                        >
                          {tf.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-[#b5d9dc]">Чешуя и жабры</span>
                    <button
                      type="button"
                      data-testid="toggle-scales-btn"
                      onClick={() => updateMorphStyle({ showScales: !currentShowScales })}
                      className={`rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        currentShowScales
                          ? 'border-[#5de0cf]/60 bg-[#144757] text-[#d9fff8]'
                          : 'border-[#74d4d6]/20 bg-[#0a2431] text-[#8ab2b5]'
                      }`}
                    >
                      {currentShowScales ? 'ВКЛ' : 'ВЫКЛ'}
                    </button>
                  </div>

                  <div className="border-t border-[#74d4d6]/15 pt-2.5">
                    <div className="flex items-center justify-between text-xs font-medium text-[#b5d9dc] mb-1.5">
                      <span>Конечности ({mountedLimbs.length})</span>
                      {mountedLimbs.length > 0 && (
                        <button
                          type="button"
                          data-testid="clear-all-limbs-btn"
                          onClick={handleClearAllLimbs}
                          className="text-[11px] font-semibold text-[#ff9b90] hover:text-[#ffd0c9] cursor-pointer"
                        >
                          Удалить все
                        </button>
                      )}
                    </div>
                    {mountedLimbs.length === 0 ? (
                      <p className="text-[11px] text-[#7ea6aa]">
                        Конечности удалены. Добавьте новые во вкладке «Органы → Лапы».
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {mountedLimbs.map((limb) => (
                          <div
                            key={limb.id}
                            className={`flex items-center justify-between gap-1.5 rounded border px-2 py-1 text-[11px] ${
                              selectedOrganId === limb.id
                                ? 'border-[#ffe38a] bg-[#143d4d] text-[#ffe38a]'
                                : 'border-[#74d4d6]/15 bg-[#0a2431] text-[#cbe9eb]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedOrganId(limb.id)}
                              className="flex-1 text-left truncate cursor-pointer"
                            >
                              {ORGAN_CATALOG[limb.type].name} ({Math.round(limb.scale * 100)}%)
                            </button>
                            <button
                              type="button"
                              aria-label={`Удалить ${ORGAN_CATALOG[limb.type].name}`}
                              onClick={() => handleDeleteOrganById(limb.id)}
                              className="rounded bg-[#5e1d1d] px-1.5 py-0.5 text-[10px] font-semibold text-[#ffd6d0] hover:bg-[#7d2727] cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto bio-scroll p-3 space-y-4" data-testid="editor-appearance-panel">
              {/* Presets + Random Harmonious Palette Button */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#d8f3f2]">Пресеты окраса</span>
                  <button
                    type="button"
                    data-testid="random-appearance-btn"
                    onClick={handleRandomAppearance}
                    className="flex items-center gap-1 rounded-md border border-[#ffe38a]/40 bg-[#1a3a45] px-2.5 py-1 text-[11px] font-bold text-[#ffe38a] hover:bg-[#234e5c] transition-colors cursor-pointer"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    Случайный окрас
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {APPEARANCE_PRESETS.map((preset) => {
                    const active =
                      currentAppearance.primaryColor === preset.appearance.primaryColor &&
                      currentAppearance.secondaryColor === preset.appearance.secondaryColor &&
                      currentAppearance.patternColor === preset.appearance.patternColor &&
                      currentAppearance.pattern === preset.appearance.pattern;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`appearance-preset-${preset.id}`}
                        onClick={() =>
                          updateAppearance(preset.appearance, `Окрас «${preset.name}» применён`)
                        }
                        className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          active
                            ? 'border-[#ffe38a] bg-[#143d4d] text-white'
                            : 'border-[#74d4d6]/18 bg-[#0a2431] text-[#b4d7da] hover:bg-[#103445]'
                        }`}
                      >
                        <span
                          className="h-5 w-5 rounded-full shrink-0 border border-white/35"
                          style={{
                            background: `linear-gradient(135deg, ${preset.appearance.primaryColor} 0% 45%, ${preset.appearance.secondaryColor} 45% 75%, ${preset.appearance.patternColor} 75% 100%)`,
                          }}
                        />
                        <span className="truncate font-medium">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5 Pattern Buttons with Live Preview Swatches */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#d8f3f2]">Тип узора</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {APPEARANCE_PATTERNS.map((pat) => {
                    const active = currentAppearance.pattern === pat.id;
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        data-testid={`appearance-pattern-${pat.id}`}
                        title={pat.shortDesc}
                        onClick={() =>
                          updateAppearance({ pattern: pat.id }, `Узор: ${pat.label}`)
                        }
                        className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-[#ffe38a] bg-[#144757] text-[#ffe38a]'
                            : 'border-[#74d4d6]/18 bg-[#0a2431] text-[#a3c9cc] hover:bg-[#103445]'
                        }`}
                      >
                        <PatternPreviewSwatch
                          pattern={pat.id}
                          primary={currentAppearance.primaryColor}
                          secondary={currentAppearance.secondaryColor}
                          patternColor={currentAppearance.patternColor}
                        />
                        <span className="text-[10px] font-semibold leading-tight truncate w-full">
                          {pat.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3 Free Color Pickers + Quick Swatches */}
              <div className="space-y-3 rounded-lg border border-[#74d4d6]/20 bg-[#092330] p-3">
                <ColorPickerRow
                  label="Основной цвет (тело)"
                  value={currentAppearance.primaryColor}
                  testId="appearance-color-primary"
                  onChange={(hex) => updateAppearance({ primaryColor: hex })}
                />
                <ColorPickerRow
                  label="Вторичный (живот, лапы, хвост)"
                  value={currentAppearance.secondaryColor}
                  testId="appearance-color-secondary"
                  onChange={(hex) => updateAppearance({ secondaryColor: hex })}
                />
                <ColorPickerRow
                  label="Цвет узора (пятна, полосы, свет)"
                  value={currentAppearance.patternColor}
                  testId="appearance-color-pattern"
                  onChange={(hex) => updateAppearance({ patternColor: hex })}
                />
              </div>

              {/* Blueprint JSON Export / Import */}
              <div className="pt-2 border-t border-[#74d4d6]/15 flex gap-2">
                <button
                  type="button"
                  onClick={handleExportBlueprint}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded border border-[#74d4d6]/25 bg-[#0a2634] py-2 text-xs font-semibold text-[#c4e6e8] hover:bg-[#11394c] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Экспорт JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded border border-[#74d4d6]/25 bg-[#0a2634] py-2 text-xs font-semibold text-[#c4e6e8] hover:bg-[#11394c] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Импорт JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportBlueprint}
                  className="hidden"
                />
              </div>
            </div>
          )}
        </aside>

        {/* Center/Top Live Animated Microscopy Preview — compact top strip on Android phones, full center canvas on desktop */}
        <main className="order-1 lg:order-2 relative flex flex-col shrink-0 lg:shrink lg:min-h-[280px] bg-[#051721] border-b lg:border-b-0 border-[#74d4d6]/20">
          <div className="relative h-[188px] sm:h-[225px] lg:h-full w-full">
            <canvas
              ref={canvasRef}
              data-testid="cell-editor-canvas"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              className={`block h-full w-full touch-none ${placingType ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
            />

            {/* Top placement guidance + Stage 6-8 Evolution Morphogenesis Preview Bar */}
            <div className="absolute top-2 lg:top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 lg:gap-2 max-w-[96%]">
              <div
                className={`pointer-events-none rounded-md bg-[#061c27]/90 border border-[#74d4d6]/25 px-2.5 py-1 lg:px-3.5 lg:py-1.5 text-[11px] lg:text-xs text-[#cceced] text-center ${
                  feedback || placingType ? 'block' : 'hidden lg:block'
                }`}
              >
                {feedback ??
                  (placingType
                    ? `Нажмите на клетку: ${ORGAN_CATALOG[placingType].name}`
                    : 'Перетаскивайте органы по мембране мышью или выберите новый орган слева')}
              </div>
              {visibleMorphModes.length > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-1 rounded-md border border-[#74d4d6]/20 bg-[#061c27]/92 p-1">
                  <span className="hidden sm:inline px-1.5 text-[10px] font-semibold text-[#89b5b9] whitespace-nowrap">
                    Форма:
                  </span>
                  {visibleMorphModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`morph-preview-${m.id}`}
                      onClick={() => setPreviewMorphStage(m.id)}
                      className={`rounded px-1.5 sm:px-2 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        previewMorphStage === m.id
                          ? 'bg-[#2bb6a8] text-[#04171e]'
                          : 'text-[#9cc5c8] hover:bg-[#103445]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                  {sizeTier >= 6 && (
                    <button
                      type="button"
                      data-testid="open-morph-customizer-btn"
                      onClick={() => setEditorTab('detail')}
                      className="rounded border border-[#ffe38a]/40 bg-[#183842] px-1.5 sm:px-2 py-0.5 text-[10px] font-semibold text-[#ffe38a] hover:bg-[#234d5b] whitespace-nowrap cursor-pointer"
                    >
                      Морда/хвост
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Selected Organ Controls — inline strip BELOW preview on mobile so cell stays 100% visible, floating overlay on desktop */}
          {selectedOrgan && (
            <div
              data-testid="selected-organ-bar"
              className="w-full lg:w-auto lg:max-w-[92%] lg:absolute lg:bottom-4 lg:left-1/2 lg:-translate-x-1/2 flex flex-wrap items-center justify-center gap-2 lg:gap-3 lg:rounded-lg border-t lg:border border-[#ffe38a]/35 bg-[#082230]/96 px-2.5 py-2 lg:px-4 lg:py-2.5"
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-xs font-bold text-[#ffe38a]">
                  {ORGAN_CATALOG[selectedOrgan.type].name}
                </span>
                <span
                  className="font-mono-num text-[11px] font-semibold text-[#c9ebe8]"
                  data-testid="selected-organ-cost"
                >
                  {getScaledOrganDnaCost(selectedOrgan.type, selectedOrgan.scale)} ДНК
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleRotateSelected(-0.35)}
                className="flex items-center gap-1 rounded bg-[#12394a] px-2 py-1 lg:px-2.5 text-xs font-medium text-[#d6f5f5] hover:bg-[#1b4e63]"
              >
                <RotateCw className="h-3 w-3 -scale-x-100" />
                -20°
              </button>
              <button
                type="button"
                onClick={() => handleRotateSelected(0.35)}
                className="flex items-center gap-1 rounded bg-[#12394a] px-2 py-1 lg:px-2.5 text-xs font-medium text-[#d6f5f5] hover:bg-[#1b4e63]"
              >
                <RotateCw className="h-3 w-3" />
                +20°
              </button>
              <label className="flex items-center gap-1.5 text-xs text-[#a9d1d4]">
                <span className="hidden sm:inline">Размер</span>
                <input
                  type="range"
                  aria-label="Размер органа"
                  min={0.7}
                  max={1.6}
                  step={0.05}
                  value={selectedOrgan.scale}
                  onChange={(e) => handleScaleSelected(Number(e.target.value))}
                  className="w-20 sm:w-24 accent-[#ffe38a]"
                />
                <span className="font-mono-num text-[11px] font-bold text-[#ffe38a] w-9">
                  {Math.round(selectedOrgan.scale * 100)}%
                </span>
              </label>
              <button
                type="button"
                data-testid="delete-selected-organ-btn"
                onClick={handleDeleteSelected}
                className="flex items-center gap-1 rounded bg-[#6b2121] px-2.5 py-1 text-xs font-semibold text-[#ffd9d4] hover:bg-[#8a2b2b] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Удалить
              </button>
              {selectedSwapOptions.length > 0 && (
                <div className="w-full flex flex-wrap items-center justify-center gap-1.5 border-t border-[#74d4d6]/15 pt-1.5">
                  <span className="text-[11px] text-[#9ec7ca]">Заменить:</span>
                  {selectedSwapOptions.map((opt) => (
                    <button
                      key={opt.type}
                      type="button"
                      data-testid={`swap-organ-${opt.type}`}
                      onClick={() => handleSwapSelectedType(opt.type)}
                      className="rounded border border-[#74d4d6]/30 bg-[#0f3444] px-2 py-1 lg:py-0.5 text-[11px] font-semibold text-[#d2fcf5] hover:bg-[#184b61] cursor-pointer"
                    >
                      {opt.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="hidden lg:block w-full text-center text-[11px] text-[#92bcc1]">
                Крупнее орган = выше урон и цена ДНК, но больше масса и ниже скорость · Del удаляет выбранное
              </div>
            </div>
          )}
        </main>

        {/* Right Panel (Desktop only — mobile accesses this cleanly via the 'Парам.' tab) */}
        <aside className="hidden lg:flex lg:order-3 flex-col border-l border-[#74d4d6]/15 bg-[#071c27] p-4 overflow-y-auto bio-scroll">
          {renderStatsPanelContent()}
        </aside>
      </div>
    </div>
  );
};

const ColorPickerRow: React.FC<{
  label: string;
  value: string;
  testId: string;
  onChange: (hex: string) => void;
}> = ({ label, value, testId, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={testId} className="text-[11px] font-semibold text-[#c5e5e7]">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <span className="font-mono-num text-[10px] uppercase text-[#8db5b8]">{value}</span>
        <input
          id={testId}
          data-testid={testId}
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-9 cursor-pointer rounded border border-[#74d4d6]/35 bg-transparent p-0"
        />
      </div>
    </div>
    <div className="grid grid-cols-12 gap-1">
      {QUICK_COLOR_SWATCHES.map((swatch) => {
        const active = value.toLowerCase() === swatch.toLowerCase();
        return (
          <button
            key={swatch}
            type="button"
            aria-label={`${label}: ${swatch}`}
            onClick={() => onChange(swatch)}
            className={`h-4 rounded-sm border transition-transform cursor-pointer ${
              active ? 'border-white scale-110 ring-1 ring-[#ffe38a]' : 'border-white/20 hover:scale-105'
            }`}
            style={{ backgroundColor: swatch }}
          />
        );
      })}
    </div>
  </div>
);

const PatternPreviewSwatch: React.FC<{
  pattern: AppearancePattern;
  primary: string;
  secondary: string;
  patternColor: string;
}> = ({ pattern, primary, secondary, patternColor }) => {
  let background = primary;
  if (pattern === 'spots') {
    background = `radial-gradient(circle at 28% 34%, ${patternColor} 0 18%, transparent 19%), radial-gradient(circle at 70% 66%, ${patternColor} 0 16%, transparent 17%), radial-gradient(circle at 64% 28%, ${patternColor} 0 12%, transparent 13%), linear-gradient(180deg, ${primary} 0 65%, ${secondary} 100%)`;
  } else if (pattern === 'stripes') {
    background = `repeating-linear-gradient(115deg, ${primary} 0 6px, ${patternColor} 6px 10px)`;
  } else if (pattern === 'gradient') {
    background = `linear-gradient(125deg, ${secondary} 0%, ${primary} 52%, ${patternColor} 100%)`;
  } else if (pattern === 'biolum') {
    background = `radial-gradient(circle at 26% 36%, #ffffff 0 6%, ${patternColor} 7% 19%, transparent 25%), radial-gradient(circle at 72% 38%, #ffffff 0 5%, ${patternColor} 6% 17%, transparent 23%), radial-gradient(circle at 50% 72%, #ffffff 0 6%, ${patternColor} 7% 20%, transparent 26%), linear-gradient(180deg, ${primary} 0%, ${secondary} 100%)`;
  } else {
    background = `linear-gradient(180deg, ${primary} 0 68%, ${secondary} 100%)`;
  }

  return (
    <span
      aria-hidden="true"
      className="h-6 w-full rounded border border-white/25 block"
      style={{ background }}
    />
  );
};

const StatBar: React.FC<{
  label: string;
  value: number;
  max: number;
  unit: string;
  color: string;
}> = ({ label, value, max, unit, color }) => {
  const pct = Math.max(4, Math.min(100, (value / max) * 100));
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="text-[#a9cfd2]">{label}</span>
        <span className="font-mono-num font-semibold text-[#e8faf8]">
          {value} {unit}
        </span>
      </div>
      <div className="h-2 w-full rounded-sm bg-[#04141d] overflow-hidden">
        <div
          className="h-full rounded-sm transition-transform duration-150 origin-left"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
};
