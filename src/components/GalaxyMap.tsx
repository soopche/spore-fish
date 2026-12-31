import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Compass, Copy, ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import { generateProceduralGalaxy, type ProceduralStarSystem } from '../core/galaxyGenerator';
import type { EvolutionSaveState } from '../core/types';

interface GalaxyMapProps {
  save: EvolutionSaveState;
  stage2Url: string;
  onChangeSeed: (newSeed: number) => void;
  onLaunchStage2: (anchorEl: HTMLAnchorElement) => void;
  onCopyStage2Dna: () => Promise<boolean>;
  onEnterCreatureStage: () => void;
  onBack: () => void;
}

export const GalaxyMap: React.FC<GalaxyMapProps> = ({
  save,
  stage2Url,
  onChangeSeed,
  onLaunchStage2,
  onCopyStage2Dna,
  onEnterCreatureStage,
  onBack,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const systems = useMemo(() => generateProceduralGalaxy(save.galaxy.seed, 175, 5), [save.galaxy.seed]);
  const [selectedId, setSelectedId] = useState<string>('sys_home_0');
  const [dnaCopied, setDnaCopied] = useState(false);

  const handleCopyDna = async () => {
    const ok = await onCopyStage2Dna();
    if (ok) {
      setDnaCopied(true);
      window.setTimeout(() => setDnaCopied(false), 2200);
    }
  };

  const selectedSystem = useMemo(
    () => systems.find((s) => s.id === selectedId) ?? systems[0],
    [systems, selectedId]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = 0;

    const draw = () => {
      t += 0.008;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, rect.width);
      const h = Math.max(280, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Fast deep space backdrop + subtle galactic halo
      ctx.fillStyle = '#040c16';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.5;
      const galR = Math.min(w, h) * 0.44;

      ctx.beginPath();
      ctx.arc(cx, cy, galR * 1.12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 42, 68, 0.38)';
      ctx.fill();

      // Soft spiral nebula glow arms
      ctx.save();
      ctx.translate(cx, cy);
      for (let arm = 0; arm < 5; arm++) {
        const baseA = (arm / 5) * Math.PI * 2;
        ctx.beginPath();
        for (let step = 0; step <= 28; step++) {
          const d = (step / 28) * galR;
          const a = baseA + (step / 28) * 3.85;
          const px = Math.cos(a) * d;
          const py = Math.sin(a) * d;
          if (step === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(72, 162, 204, 0.08)';
        ctx.lineWidth = 28;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Bright galactic core (layered circles)
      ctx.beginPath();
      ctx.arc(0, 0, galR * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(130, 198, 240, 0.2)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, galR * 0.11, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 242, 200, 0.72)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, galR * 0.045, 0, Math.PI * 2);
      ctx.fillStyle = '#fff9e6';
      ctx.fill();
      ctx.restore();

      // Draw all procedurally generated stars
      for (const sys of systems) {
        const sx = cx + sys.x * galR;
        const sy = cy + sys.y * galR;
        const isSelected = sys.id === selectedId;

        if (sys.isHome) {
          const pulse = 1 + Math.sin(t * 4.5) * 0.22;
          ctx.beginPath();
          ctx.arc(sx, sy, 14 * pulse, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(93, 224, 207, 0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(sx, sy, sys.radius + 7, 0, Math.PI * 2);
          ctx.strokeStyle = '#ffe38a';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, sys.radius, 0, Math.PI * 2);
        ctx.fillStyle = sys.color;
        ctx.fill();
      }

      // Label Home Planet
      const home = systems[0];
      if (home) {
        const hx = cx + home.x * galR;
        const hy = cy + home.y * galR;
        ctx.font = '600 12px "Manrope", sans-serif';
        ctx.fillStyle = '#bffcf2';
        ctx.fillText(home.name, hx + 16, hy + 4);
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [systems, selectedId]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    const galR = Math.min(rect.width, rect.height) * 0.44;
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    let closest: ProceduralStarSystem | null = null;
    let minDist = 22;
    for (const sys of systems) {
      const sx = cx + sys.x * galR;
      const sy = cy + sys.y * galR;
      const d = Math.hypot(clickX - sx, clickY - sy);
      if (d < minDist) {
        minDist = d;
        closest = sys;
      }
    }
    if (closest) setSelectedId(closest.id);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col bg-[#040c14] text-[#e6f4f1]"
      role="dialog"
      aria-label="Процедурная галактика и путь эволюции"
    >
      <div className="flex items-center justify-between gap-4 border-b border-[#74d4d6]/18 bg-[#071826] px-5 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 rounded-md border border-[#74d4d6]/25 bg-[#0b2434] px-3 py-1.5 text-xs font-semibold text-[#cbe9eb] hover:bg-[#13364b] whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Назад
          </button>
          <h2 className="font-display text-lg font-bold text-[#edf9fb] whitespace-nowrap">
            Процедурная галактика
          </h2>
          <span className="hidden sm:inline text-xs text-[#8db2c4] font-mono-num">
            Сид #{save.galaxy.seed} · {systems.length} звёздных систем
          </span>
        </div>

        <button
          type="button"
          onClick={() => onChangeSeed(Math.floor(10000 + Math.random() * 89999))}
          className="flex items-center gap-1.5 rounded-md border border-[#74d4d6]/25 bg-[#0c2638] px-3 py-1.5 text-xs font-semibold text-[#c5e8ec] hover:bg-[#133850] whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Сгенерировать новую галактику
        </button>
      </div>

      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[1fr_360px]">
        <div className="relative min-h-[300px]">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            data-testid="galaxy-canvas"
            className="h-full w-full cursor-pointer"
          />
          <div className="pointer-events-none absolute bottom-4 left-4 text-xs text-[#9ec2d4]">
            Нажмите на любую звезду, чтобы изучить систему · Бирюзовое кольцо — родная планета вида «{save.morphology.speciesName}»
          </div>
        </div>

        <aside className="flex flex-col border-l border-[#74d4d6]/15 bg-[#071622] p-5 overflow-y-auto bio-scroll space-y-5">
          {/* Selected System Info */}
          <section>
            <div className="text-xs font-medium text-[#8db2c4]">Выбранная система</div>
            <h3 className="mt-1 font-display text-xl font-bold text-[#f2fbfc]">
              {selectedSystem.name}
            </h3>
            <div className="mt-1 flex items-center gap-2 text-xs text-[#9ec2d4]">
              <span>Класс {selectedSystem.spectralClass}</span>
              <span aria-hidden="true">·</span>
              <span>Планет: {selectedSystem.planetsCount}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedSystem.isHome ? 'Родной мир' : 'Неизведана'}</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-md border border-[#74d4d6]/15 bg-[#0b2131] p-2.5">
                <div className="text-[#88aec2]">Пригодность</div>
                <div className="mt-0.5 font-mono-num text-base font-bold text-[#7bf1d8]">
                  {selectedSystem.habitableScore}%
                </div>
              </div>
              <div className="rounded-md border border-[#74d4d6]/15 bg-[#0b2131] p-2.5">
                <div className="text-[#88aec2]">Ресурс</div>
                <div className="mt-0.5 text-sm font-semibold text-[#ffe38a]">
                  {selectedSystem.spiceType}
                </div>
              </div>
            </div>
          </section>

          {/* 3-Stage Evolution Roadmap (No Tribal stage as requested!) */}
          <section className="border-t border-[#74d4d6]/15 pt-4 space-y-3">
            <h4 className="font-display text-sm font-bold text-[#e8f8fa]">
              Маршрут эволюции (без этапа племени)
            </h4>

            <div className="rounded-lg border border-[#5de0cf]/40 bg-[#0c2b38] p-3">
              <div className="flex items-center justify-between text-xs font-bold text-[#8cf7e4]">
                <span>01. Этап клетки</span>
                <span className="font-mono-num">{Math.round(save.cellProgress.evolutionProgress)}%</span>
              </div>
              <p className="mt-1 text-xs text-[#b5d6d9]">
                Физика жгутиков, поглощение микроорганизмов, динамический рост и редактор органов.
              </p>
            </div>

            <div className="rounded-lg border border-[#f5cb6e]/35 bg-[#112633] p-3">
              <div className="flex items-center justify-between text-xs font-bold text-[#ffe38a]">
                <span>02. Существо и Технологии</span>
                <span>Прототип готов</span>
              </div>
              <p className="mt-1 text-xs text-[#b5cedb]">
                Вид от своего персонажа (в духе Mount &amp; Blade), найм спутников-болванчиков, развитие ДНК → Опыт, голод, телосложение, ловкость прыжков и плавный прогресс технологий на часы.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                <a
                  href={stage2Url}
                  data-testid="galaxy-stage2-link"
                  onClick={(e) => {
                    e.preventDefault();
                    onLaunchStage2(e.currentTarget);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded-md bg-[#e8b948] px-3 py-2 text-xs font-bold text-[#07151f] hover:bg-[#f5cb6e] transition-colors cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Выйти на сушу (Этап 2)
                  <ExternalLink className="h-3 w-3 opacity-80" />
                </a>
                <button
                  type="button"
                  data-testid="galaxy-copy-dna-btn"
                  onClick={handleCopyDna}
                  className="w-full flex items-center justify-center gap-1.5 rounded-md border border-[#ffe38a]/35 bg-[#0c2635] px-3 py-1.5 text-xs font-semibold text-[#ffe8a3] hover:bg-[#143a4f] transition-colors cursor-pointer"
                >
                  {dnaCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#7bf1d8]" />
                      Код ДНК (JSON) скопирован!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Скопировать код ДНК (JSON)
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onEnterCreatureStage}
                  className="w-full rounded-md border border-[#74d4d6]/20 bg-[#0b1f2d] px-3 py-1.5 text-[11px] font-medium text-[#9ec7d4] hover:bg-[#113044] transition-colors cursor-pointer"
                >
                  Открыть локальный прототип суши
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-[#74d4d6]/15 bg-[#091c2a] p-3">
              <div className="flex items-center justify-between text-xs font-bold text-[#95bad1]">
                <span>03. Космическая цивилизация</span>
                <span>В основе архитектуры</span>
              </div>
              <p className="mt-1 text-xs text-[#83a6bd]">
                Межзвёздные перелёты по сгенерированной галактике и будущий онлайн-мультиплеер.
              </p>
            </div>
          </section>

          <div className="mt-auto flex items-center gap-2 text-xs text-[#799eb3] pt-2 border-t border-[#74d4d6]/10">
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>Весь прогресс и ДНК автоматически сохраняются между этапами.</span>
          </div>
        </aside>
      </div>
    </div>
  );
};
