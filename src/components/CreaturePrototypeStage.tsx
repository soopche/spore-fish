import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, Footprints, Hammer, Plus, Users } from 'lucide-react';
import { applyCreatureProgressGain } from '../core/evolutionState';
import type { CreatureStageProgress, EvolutionSaveState } from '../core/types';
import { soundEngine } from '../game/soundEngine';

interface CreaturePrototypeStageProps {
  save: EvolutionSaveState;
  onUpdateCreatureProgress: (next: CreatureStageProgress) => void;
  onExportTransferSave: () => void;
  onReturnToCell: () => void;
}

/**
 * Early playable Stage 2 prototype ("заглушка на будущее") demonstrating:
 * - Seamless inheritance of species identity, colors, diet & traits from Cell Stage
 * - Direct personal character control (WASD + Space jump with agility height & shadow)
 * - Simple recruitable follower bots ("болванчики") following the player
 * - Hunger, Physique (body build), Jump Agility, Vitality, Cunning, Command
 * - Phase 1 DNA evolution -> Phase 2 XP leveling switch
 * - Hours-long gradual technology progression tree (no Tribal stage)
 */
export const CreaturePrototypeStage: React.FC<CreaturePrototypeStageProps> = ({
  save,
  onUpdateCreatureProgress,
  onExportTransferSave,
  onReturnToCell,
}) => {
  const [creature, setCreature] = useState<CreatureStageProgress>(save.creatureProgress);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const creatureRef = useRef(creature);
  creatureRef.current = creature;

  const simRef = useRef({
    px: 0,
    py: 0,
    pz: 0,
    vz: 0,
    angle: 0,
    keys: new Set<string>(),
    nodes: [
      { id: 1, x: 160, y: -90, kind: 'food' as const, active: true },
      { id: 2, x: -180, y: 110, kind: 'food' as const, active: true },
      { id: 3, x: 220, y: 140, kind: 'ore' as const, active: true },
      { id: 4, x: -140, y: -150, kind: 'ore' as const, active: true },
      { id: 5, x: 20, y: 185, kind: 'food' as const, active: true },
    ],
    followers: save.creatureProgress.companions.map((c) => ({ ...c })),
    hungerTick: 0,
  });

  // Sync follower list if new companion recruited
  useEffect(() => {
    const existingIds = new Set(simRef.current.followers.map((f) => f.id));
    for (const c of creature.companions) {
      if (!existingIds.has(c.id)) {
        simRef.current.followers.push({
          ...c,
          x: simRef.current.px - 60 + (Math.random() - 0.5) * 40,
          y: simRef.current.py + 50 + (Math.random() - 0.5) * 40,
        });
      }
    }
  }, [creature.companions]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      simRef.current.keys.add(e.code);
      if (e.code === 'Space' && simRef.current.pz <= 0.1) {
        e.preventDefault();
        const jumpPower = 240 + creatureRef.current.stats.jumpAgility * 12;
        simRef.current.vz = jumpPower;
        soundEngine.playDash();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      simRef.current.keys.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = simRef.current;
      const cur = creatureRef.current;

      // Personal character WASD movement
      const ix =
        (st.keys.has('KeyD') || st.keys.has('ArrowRight') ? 1 : 0) -
        (st.keys.has('KeyA') || st.keys.has('ArrowLeft') ? 1 : 0);
      const iy =
        (st.keys.has('KeyS') || st.keys.has('ArrowDown') ? 1 : 0) -
        (st.keys.has('KeyW') || st.keys.has('ArrowUp') ? 1 : 0);

      const moveSpeed = 145 + cur.stats.jumpAgility * 4.5;
      if (ix !== 0 || iy !== 0) {
        const len = Math.hypot(ix, iy);
        st.px += (ix / len) * moveSpeed * dt;
        st.py += (iy / len) * moveSpeed * dt;
        st.angle = Math.atan2(iy, ix);
      }

      // Jump arc physics driven by Jump Agility
      if (st.pz > 0 || st.vz > 0) {
        st.pz += st.vz * dt;
        st.vz -= 680 * dt;
        if (st.pz < 0) {
          st.pz = 0;
          st.vz = 0;
        }
      }

      // Companion bots ("болванчики") follow smoothly in Mount & Blade formation
      st.followers.forEach((f, idx) => {
        const targetAngle = st.angle + Math.PI + (idx - (st.followers.length - 1) * 0.5) * 0.65;
        const tx = st.px + Math.cos(targetAngle) * 68;
        const ty = st.py + Math.sin(targetAngle) * 68;
        f.x += (tx - f.x) * Math.min(1, dt * 3.5);
        f.y += (ty - f.y) * Math.min(1, dt * 3.5);
      });

      // Collect nearby food / tech resource nodes
      for (const node of st.nodes) {
        if (!node.active) continue;
        if (Math.hypot(node.x - st.px, node.y - st.py) < 34) {
          node.active = false;
          soundEngine.playEatNutrient(node.kind === 'food');
          // Respawn node elsewhere
          setTimeout(() => {
            node.x = st.px + (Math.random() - 0.5) * 440;
            node.y = st.py + (Math.random() - 0.5) * 320;
            node.active = true;
          }, 2600);

          setCreature((prev) => {
            const progressed = applyCreatureProgressGain(
              prev,
              node.kind === 'food' ? 14 : 6,
              node.kind === 'food' ? 28 : 42,
              node.kind === 'ore' ? 12 : 4
            );
            const next: CreatureStageProgress = {
              ...progressed,
              materials: prev.materials + (node.kind === 'ore' ? 15 : 5),
              stats: {
                ...progressed.stats,
                hunger: Math.min(
                  progressed.stats.maxHunger,
                  progressed.stats.hunger + (node.kind === 'food' ? 22 : 4)
                ),
              },
            };
            onUpdateCreatureProgress(next);
            return next;
          });
        }
      }

      // Gentle hunger drain
      st.hungerTick += dt;
      if (st.hungerTick >= 3.0) {
        st.hungerTick = 0;
        setCreature((prev) => ({
          ...prev,
          stats: {
            ...prev.stats,
            hunger: Math.max(8, prev.stats.hunger - 1),
          },
        }));
      }

      // Render simple crisp prototype terrain sandbox
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, rect.width);
      const h = Math.max(260, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#182b24';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w * 0.5 - st.px, h * 0.5 - st.py);

      // Subtle low-fi prototype grid
      ctx.strokeStyle = 'rgba(130, 195, 160, 0.1)';
      ctx.lineWidth = 1;
      const startX = Math.floor((st.px - w * 0.6) / 64) * 64;
      const endX = st.px + w * 0.6;
      const startY = Math.floor((st.py - h * 0.6) / 64) * 64;
      const endY = st.py + h * 0.6;
      for (let gx = startX; gx <= endX; gx += 64) {
        ctx.beginPath();
        ctx.moveTo(gx, startY);
        ctx.lineTo(gx, endY);
        ctx.stroke();
      }
      for (let gy = startY; gy <= endY; gy += 64) {
        ctx.beginPath();
        ctx.moveTo(startX, gy);
        ctx.lineTo(endX, gy);
        ctx.stroke();
      }

      // Resource nodes
      for (const node of st.nodes) {
        if (!node.active) continue;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 12, 0, Math.PI * 2);
        ctx.fillStyle = node.kind === 'food' ? '#62d97c' : '#e0a94c';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Companion bots
      for (const f of st.followers) {
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + 8, 12, 7, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(f.x, f.y, 13, 0, Math.PI * 2);
        ctx.fillStyle = f.color;
        ctx.fill();
        ctx.strokeStyle = '#091a16';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Player character scaled slightly by Physique ("телосложение можно накачать")
      const bodyRadius = 17 + Math.min(14, (cur.stats.physique - 10) * 0.85);
      // Ground shadow
      ctx.beginPath();
      ctx.ellipse(st.px, st.py + 10, bodyRadius * 0.9, bodyRadius * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fill();

      // Character elevated by jump height pz
      ctx.save();
      ctx.translate(st.px, st.py - st.pz * 0.55);
      ctx.rotate(st.angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, bodyRadius * 1.12, bodyRadius * 0.92, 0, 0, Math.PI * 2);
      ctx.fillStyle = save.morphology.primaryColor;
      ctx.fill();
      ctx.strokeStyle = save.morphology.accentColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Eyes facing heading
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bodyRadius * 0.48, -bodyRadius * 0.34, 4, 0, Math.PI * 2);
      ctx.arc(bodyRadius * 0.48, bodyRadius * 0.34, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
      ctx.restore();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [onUpdateCreatureProgress, save.morphology.accentColor, save.morphology.primaryColor]);

  const spendStatPoint = (key: 'physique' | 'jumpAgility' | 'vitality' | 'cunning' | 'command') => {
    if (creature.stats.unspentStatPoints <= 0) return;
    const next: CreatureStageProgress = {
      ...creature,
      stats: {
        ...creature.stats,
        [key]: creature.stats[key] + 1,
        unspentStatPoints: creature.stats.unspentStatPoints - 1,
      },
    };
    setCreature(next);
    onUpdateCreatureProgress(next);
    soundEngine.playEatNutrient(false);
  };

  const recruitCompanion = () => {
    if (creature.companions.length >= creature.stats.command || creature.materials < 15) return;
    const next: CreatureStageProgress = {
      ...creature,
      materials: creature.materials - 15,
      companions: [
        ...creature.companions,
        {
          id: `comp_${Date.now().toString(36)}`,
          name: `Боец отряда #${creature.companions.length + 1}`,
          role: creature.companions.length % 2 === 0 ? 'bruiser' : 'gatherer',
          color: save.morphology.accentColor,
          hp: 70,
          maxHp: 70,
          x: -60,
          y: 45,
        },
      ],
    };
    setCreature(next);
    onUpdateCreatureProgress(next);
    soundEngine.playUnlockChime();
  };

  const selectTech = (id: string) => {
    const target = creature.techTree.find((t) => t.id === id);
    if (!target || !target.unlocked) return;
    const next = { ...creature, activeTechId: id };
    setCreature(next);
    onUpdateCreatureProgress(next);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col bg-[#0c1a16] text-[#e6f5ee]"
      role="dialog"
      aria-label="Этап 2: Существо и технологии (Прототип)"
    >
      <div className="flex items-center justify-between gap-4 border-b border-[#80cfa8]/20 bg-[#10241e] px-5 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onReturnToCell}
            className="flex items-center gap-1.5 rounded-md border border-[#80cfa8]/25 bg-[#15332a] px-3 py-1.5 text-xs font-semibold text-[#cbeede] hover:bg-[#1d4539] whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Вернуться к клетке
          </button>
          <h2 className="font-display text-lg font-bold text-[#ebfaf2] truncate">
            Этап 2: {save.morphology.speciesName} (Прототип суши и технологий)
          </h2>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#a5ccb8] shrink-0">
          <button
            type="button"
            data-testid="creature-export-save-btn"
            onClick={onExportTransferSave}
            className="flex items-center gap-1.5 rounded-md border border-[#ffe38a]/40 bg-[#1a3a2f] px-3 py-1.5 text-xs font-semibold text-[#ffe8a3] hover:bg-[#234d3e] whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Экспорт для отдельной игры (Этап 2 / Космос)
          </button>
          <span>
            Голод: <strong className="font-mono-num text-[#9af0b4]">{creature.stats.hunger}%</strong>
          </span>
          <span>
            Ресурсы: <strong className="font-mono-num text-[#ffe38a]">{creature.materials}</strong>
          </span>
          <span>
            Отряд:{' '}
            <strong className="font-mono-num text-[#e6f5ee]">
              {creature.companions.length}/{creature.stats.command}
            </strong>
          </span>
        </div>
      </div>

      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[1fr_370px]">
        {/* Prototype Action-RPG Sandbox Viewport */}
        <div className="relative min-h-[280px]">
          <canvas ref={canvasRef} data-testid="creature-proto-canvas" className="h-full w-full" />
          <div className="pointer-events-none absolute top-3 left-3 rounded-md bg-[#0b1c17]/90 border border-[#80cfa8]/25 px-3 py-2 text-xs text-[#c7e6d6] max-w-md">
            <div className="font-semibold text-[#ffe38a]">Ранний прототип этапа «Существо + Технологии»</div>
            <p className="mt-0.5 text-[#a1c9b5]">
              WASD — движение персонажем · Пробел — прыжок (высота зависит от ловкости) · Собирайте зелёную пищу и янтарные ресурсы. Наследие клетки сохранено.
            </p>
          </div>
        </div>

        {/* Right RPG Character & Gradual Tech Tree Panel */}
        <aside className="flex flex-col border-l border-[#80cfa8]/18 bg-[#0e201b] p-4 overflow-y-auto bio-scroll space-y-4">
          {/* Inherited Traits from Cell Stage */}
          <section className="rounded-lg border border-[#80cfa8]/20 bg-[#132b24] p-3">
            <div className="text-xs font-semibold text-[#9ad9b8]">Наследие этапа клетки</div>
            <ul className="mt-1.5 space-y-1 text-xs text-[#cde8da]">
              {(creature.inheritedTraits.length > 0
                ? creature.inheritedTraits
                : ['Базовая адаптация мембраны (прогресс перенесён)']
              ).map((trait) => (
                <li key={trait}>· {trait}</li>
              ))}
            </ul>
          </section>

          {/* DNA -> XP Progression Switch */}
          <section className="rounded-lg border border-[#ffe38a]/25 bg-[#132922] p-3">
            {!creature.stats.xpUnlocked ? (
              <>
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-[#8df2c2]">Фаза 1: Развитие ДНК</span>
                  <span className="font-mono-num text-[#ffe38a]">
                    {Math.round(creature.stats.dnaEvolutionPercent)}% / 100%
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-sm bg-[#081511] overflow-hidden">
                  <div
                    className="h-full bg-[#4ad692]"
                    style={{ width: `${creature.stats.dnaEvolutionPercent}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#98bda9]">
                  Доведите ДНК до 100%, чтобы открыть прокачку Опыта (XP) и глубоких характеристик.
                </p>
              </>
            ) : (
              <>
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-[#ffe38a]">Фаза 2: Опыт персонажа (Ур. {creature.stats.level})</span>
                  <span className="font-mono-num text-[#d8f3e4]">
                    {creature.stats.xp} / {creature.stats.xpToNext} XP
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-sm bg-[#081511] overflow-hidden">
                  <div
                    className="h-full bg-[#e8b948]"
                    style={{ width: `${Math.min(100, (creature.stats.xp / creature.stats.xpToNext) * 100)}%` }}
                  />
                </div>
              </>
            )}
          </section>

          {/* Deep Character Attributes */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#e8f8f0]">Характеристики персонажа</h3>
              <span className="font-mono-num text-xs font-bold text-[#ffe38a]">
                Очков: {creature.stats.unspentStatPoints}
              </span>
            </div>

            {(
              [
                ['physique', 'Телосложение (масса и сила)', creature.stats.physique],
                ['jumpAgility', 'Ловкость прыжков и бега', creature.stats.jumpAgility],
                ['vitality', 'Выносливость и здоровье', creature.stats.vitality],
                ['cunning', 'Интеллект технологий', creature.stats.cunning],
                ['command', 'Лидерство (лимит спутников)', creature.stats.command],
              ] as const
            ).map(([key, label, val]) => (
              <div
                key={key}
                className="flex items-center justify-between rounded bg-[#132a23] px-3 py-2 text-xs"
              >
                <span className="text-[#c0dfd0]">{label}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num font-bold text-[#f0fbf5]">{val}</span>
                  <button
                    type="button"
                    disabled={creature.stats.unspentStatPoints <= 0}
                    onClick={() => spendStatPoint(key)}
                    aria-label={`Повысить ${label}`}
                    className="rounded bg-[#2bb67e] p-1 text-[#061c13] hover:bg-[#3ad194] disabled:opacity-35"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={recruitCompanion}
              disabled={creature.companions.length >= creature.stats.command || creature.materials < 15}
              className="w-full flex items-center justify-center gap-1.5 rounded-md border border-[#80cfa8]/30 bg-[#173b30] py-2 text-xs font-semibold text-[#d5f5e5] hover:bg-[#1f4d3f] disabled:opacity-40"
            >
              <Users className="h-3.5 w-3.5" />
              Нанять спутника-болванчика (15 ресурсов)
            </button>
          </section>

          {/* Gradual Multi-Hour Technology Tree */}
          <section className="space-y-2 border-t border-[#80cfa8]/15 pt-3">
            <div className="flex items-center gap-1.5 font-display text-sm font-bold text-[#e8f8f0]">
              <Hammer className="h-4 w-4 text-[#ffe38a]" />
              <span>Плавное развитие технологий</span>
            </div>
            {creature.techTree.map((node) => {
              const active = creature.activeTechId === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  disabled={!node.unlocked}
                  onClick={() => selectTech(node.id)}
                  className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#ffe38a] bg-[#18382e]'
                      : node.unlocked
                        ? 'border-[#80cfa8]/20 bg-[#122922] hover:bg-[#17332a]'
                        : 'border-[#80cfa8]/10 bg-[#0c1c17] opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#eaf9f1]">{node.name}</span>
                    <span className="font-mono-num text-[#ffe38a]">{Math.round(node.progress)}%</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#8db8a4]">
                    {node.era} · Темп: {node.hoursEstimate}
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-sm bg-[#071410] overflow-hidden">
                    <div
                      className="h-full bg-[#e8b948]"
                      style={{ width: `${node.progress}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </section>

          <div className="mt-auto flex items-center gap-1.5 text-[11px] text-[#7ea693]">
            <Footprints className="h-3.5 w-3.5 shrink-0" />
            <span>Архитектура готова к расширению 3D/онлайн-мира существ.</span>
          </div>
        </aside>
      </div>
    </div>
  );
};
