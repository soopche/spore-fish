import React from 'react';
import {
  Check,
  Compass,
  Copy,
  Dna,
  ExternalLink,
  Eye,
  EyeOff,
  HeartHandshake,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Radio,
  Sparkles,
  Sun,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MqttRoomSnapshot } from '../net/mqttRoom';
import type { HudTelemetrySnapshot } from '../game/cellSimulation';
import { SHELTER_FIBER_COST } from '../game/survivalMechanics';

export type HudFocusLevel = 0 | 1 | 2 | 3;

interface CellHudProps {
  hud: HudTelemetrySnapshot;
  speciesName: string;
  muted: boolean;
  isFullscreen: boolean;
  focusLevel: HudFocusLevel;
  coop: MqttRoomSnapshot;
  onOpenEditor: () => void;
  onOpenCoop: () => void;
  onSendPing: () => void;
  onSummonMate: () => void;
  onOpenGalaxy: () => void;
  stage2Url: string;
  onLaunchStage2: (anchorEl: HTMLAnchorElement) => void;
  onCopyStage2Dna: () => Promise<boolean>;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onCycleFocus: () => void;
  onPause: () => void;
  onTriggerDash: () => void;
  onTriggerSpit: () => void;
  onTriggerPoison: () => void;
  onTriggerElectric: () => void;
  onBuildShelter: () => void;
  onToggleSleep: () => void;
  onToggleSurface: () => void;
}

const DIET_TEXT = {
  herbivore: 'Травоядный',
  omnivore: 'Всеядный',
  carnivore: 'Хищник',
};

const FOCUS_TITLES: Record<HudFocusLevel, string> = {
  0: 'Режим фокуса [H]: скрыть эпоху, карту, кооп, редактор, сердечко и скорость (1/3)',
  1: 'Режим фокуса 1/3 [H]: оставить только полоску HP/ДНК (2/3)',
  2: 'Режим фокуса 2/3 [H]: скрыть весь интерфейс (3/3)',
  3: 'Режим фокуса 3/3 [H]: вернуть полный интерфейс',
};

export const CellHud: React.FC<CellHudProps> = ({
  hud,
  speciesName,
  muted,
  isFullscreen,
  focusLevel,
  coop,
  onOpenEditor,
  onOpenCoop,
  onSendPing,
  onSummonMate,
  onOpenGalaxy,
  stage2Url,
  onLaunchStage2,
  onCopyStage2Dna,
  onToggleMute,
  onToggleFullscreen,
  onCycleFocus,
  onPause,
  onTriggerDash,
  onTriggerSpit,
  onTriggerPoison,
  onTriggerElectric,
  onBuildShelter,
  onToggleSleep,
  onToggleSurface,
}) => {
  const [dnaCopied, setDnaCopied] = React.useState(false);

  const handleCopyClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const ok = await onCopyStage2Dna();
    if (ok) {
      setDnaCopied(true);
      window.setTimeout(() => setDnaCopied(false), 2200);
    }
  };

  const hpRatio = Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)));
  const trailRatio = Math.max(hpRatio, Math.min(1, hud.trailingHp / Math.max(1, hud.maxHp)));
  const energyRatio = Math.max(0, Math.min(1, hud.energy / Math.max(1, hud.maxEnergy)));
  const fatigueRatio = Math.max(0, Math.min(1, hud.fatigue / 100));
  const oxygenRatio = Math.max(0, Math.min(1, hud.oxygen / Math.max(1, hud.maxOxygen)));

  const sockets = [0, 1, 2, 3, 4].map((idx) => {
    const low = idx * 0.2;
    const high = (idx + 1) * 0.2;
    if (hpRatio >= high - 0.02) return 'full' as const;
    if (hpRatio > low + 0.02) return 'damaged' as const;
    return 'empty' as const;
  });

  const canEvolve = hud.dna >= 15;
  const coopConnected = coop.status === 'connected' && Boolean(coop.roomCode);
  const coopActive =
    Boolean(coop.roomCode) &&
    (coop.status === 'connected' || coop.status === 'connecting' || coop.status === 'reconnecting');

  // Level 3: completely clean ocean viewport with only a subtle floating Focus button in top-right
  if (focusLevel === 3) {
    return (
      <div
        className="pointer-events-none fixed inset-0 z-10 p-3 sm:p-4"
        data-testid="hud-root"
        data-focus-level="3"
      >
        <div className="pointer-events-auto flex justify-end">
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-focus-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleFocus();
            }}
            aria-label={FOCUS_TITLES[3]}
            title={FOCUS_TITLES[3]}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#74d4d6]/40 bg-[#061c28]/65 px-2.5 text-[11px] font-bold text-[#c7eef0] opacity-70 hover:opacity-100 hover:bg-[#0d3447]/90 transition-all cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5 text-[#7bf1d8]" />
            <span className="font-mono-num">3/3</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2 sm:p-4"
      data-testid="hud-root"
      data-focus-level={String(focusLevel)}
    >
      {/* TOP ROW: Vitality & DNA (left) + Clock/Alerts (center) + Compact Utility Controls (right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Left Vitality Card — full at 0/1, compact HP+DNA strip at 2 */}
        {focusLevel === 2 ? (
          <div
            data-testid="hud-vitals"
            className="hud-surface rounded-lg px-3 py-2 min-w-[172px] shrink-0"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono-num text-xs font-bold text-[#cdeee9]" data-testid="hud-hp">
                HP {hud.hp}/{hud.maxHp}
              </span>
              <span
                className="font-mono-num text-sm font-bold text-[#ffe38a] hud-text-stroke leading-none"
                data-testid="hud-dna"
              >
                {hud.dna} ДНК
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-sm bg-[#04141d] overflow-hidden relative">
              <div
                className="absolute inset-y-0 left-0 bg-[#f06e58]"
                style={{ width: `${trailRatio * 100}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-[#38d39f]"
                style={{ width: `${hpRatio * 100}%` }}
              />
            </div>
          </div>
        ) : (
          <div
            data-testid="hud-vitals"
            className="hud-surface rounded-xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 w-[156px] sm:w-auto sm:min-w-[228px] sm:max-w-[260px] shrink-0"
          >
            <div className="flex items-baseline justify-between gap-2 sm:gap-3">
              <span className="font-display text-xs sm:text-sm font-bold text-[#edfbf9] truncate max-w-[82px] sm:max-w-[132px]">
                {speciesName}
              </span>
              <div className="flex items-baseline gap-1 sm:gap-1.5 shrink-0">
                <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-[#d8c494]">
                  ДНК
                </span>
                <span
                  className="font-mono-num text-base sm:text-xl font-bold text-[#ffe38a] hud-text-stroke leading-none"
                  data-testid="hud-dna"
                >
                  {hud.dna}
                </span>
              </div>
            </div>

            {/* Discrete Vitality Membrane Pips */}
            <div className="mt-1.5 sm:mt-2 flex items-center justify-between gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1 sm:gap-1.5" aria-label={`Здоровье ${hud.hp} из ${hud.maxHp}`}>
                {sockets.map((state, idx) => (
                  <svg key={idx} viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-5 sm:w-5">
                    <circle
                      cx="12"
                      cy="12"
                      r="9.5"
                      fill={
                        state === 'full'
                          ? '#38d39f'
                          : state === 'damaged'
                            ? '#e68c45'
                            : 'rgba(6, 22, 30, 0.9)'
                      }
                      stroke={state === 'empty' ? 'rgba(130, 185, 190, 0.35)' : '#c4ffea'}
                      strokeWidth="2"
                    />
                    {state === 'full' && <circle cx="9.5" cy="9.5" r="2.4" fill="#d8fff2" />}
                    {state === 'damaged' && (
                      <path
                        d="M8 7 L13 12 L9 17"
                        stroke="#3b160c"
                        strokeWidth="2"
                        fill="none"
                        strokeLinecap="round"
                      />
                    )}
                  </svg>
                ))}
              </div>
              <span className="font-mono-num text-xs font-semibold text-[#cdeee9]" data-testid="hud-hp">
                {hud.hp}/{hud.maxHp}
              </span>
            </div>

            {/* Continuous Trailing-Damage HP Bar */}
            <div className="mt-1.5 h-1.5 w-full rounded-sm bg-[#04141d] overflow-hidden relative">
              <div
                className="absolute inset-y-0 left-0 bg-[#f06e58]"
                style={{ width: `${trailRatio * 100}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-[#38d39f]"
                style={{ width: `${hpRatio * 100}%` }}
              />
            </div>

            {/* Metabolism / Sprint Energy Bar */}
            <div className="mt-1.5 sm:mt-2 flex items-center gap-1.5 sm:gap-2">
              <span className="text-[9px] sm:text-[10px] font-semibold text-[#8bbbc2] w-11 sm:w-14">ЭНЕРГ.</span>
              <div className="h-1.5 flex-1 rounded-sm bg-[#04141d] overflow-hidden">
                <div
                  className="h-full bg-[#5cd6f5]"
                  style={{ width: `${energyRatio * 100}%` }}
                />
              </div>
              <span className="font-mono-num text-[10px] sm:text-[11px] text-[#a7dbe6] w-7 sm:w-8 text-right">
                {hud.energy}
              </span>
            </div>

            {/* Fatigue Bar */}
            <div className="mt-1 sm:mt-1.5 flex items-center gap-1.5 sm:gap-2">
              <span className="text-[9px] sm:text-[10px] font-semibold text-[#8bbbc2] w-11 sm:w-14">УСТАЛ.</span>
              <div className="h-1.5 flex-1 rounded-sm bg-[#04141d] overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${fatigueRatio * 100}%`,
                    backgroundColor: hud.fatigue > 75 ? '#f0785a' : '#d6b865',
                  }}
                />
              </div>
              <span className="font-mono-num text-[10px] sm:text-[11px] text-[#d9d2ad] w-7 sm:w-8 text-right" data-testid="hud-fatigue">
                {hud.fatigue}%
              </span>
            </div>

            {/* Late-stage Surface Breathing O2 Bar (Strata 7-8) */}
            {hud.needsBreathing && (
              <div className="mt-1 sm:mt-1.5 flex items-center gap-1.5 sm:gap-2">
                <span className="text-[9px] sm:text-[10px] font-semibold text-[#9ef2ff] w-11 sm:w-14">ВОЗДУХ</span>
                <div className="h-1.5 flex-1 rounded-sm bg-[#04141d] overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${oxygenRatio * 100}%`,
                      backgroundColor: oxygenRatio < 0.26 ? '#ff6b63' : '#9cf4ff',
                    }}
                  />
                </div>
                <span className="font-mono-num text-[10px] sm:text-[11px] text-[#c2f7ff] w-7 sm:w-8 text-right">
                  {hud.oxygen}
                </span>
              </div>
            )}

            {/* Clean Unboxed Metadata Line (hidden at Focus >= 1) */}
            {focusLevel === 0 && (
              <div
                data-testid="hud-vitals-meta"
                className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#92bcc1]"
              >
                <span>{DIET_TEXT[hud.diet]}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-[#8ff5b4]" data-testid="hud-fibers">
                  Волокна {hud.plantFibers}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono-num ${
                    hud.visionClarityPct >= 98
                      ? 'text-[#7bf1d8]'
                      : hud.visionClarityPct < 55
                        ? 'text-[#ffcf7d]'
                        : 'text-[#a9d8dc]'
                  }`}
                  data-testid="hud-vision"
                >
                  Обзор {hud.visionClarityPct}%
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{hud.speedDisplay} мкм/с</span>
                {hud.woundCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-[#ff9388]">Укусы: {hud.woundCount}</span>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Center Day/Night Clock & Critical Alerts — drops cleanly below top strip on narrow phones */}
        <div className="fixed top-[106px] left-1/2 -translate-x-1/2 sm:static sm:translate-x-0 flex flex-col items-center gap-1 sm:gap-1.5 min-w-0 max-w-[92vw] sm:max-w-md text-center">
          {focusLevel < 2 && (
            <div
              data-testid="hud-day-clock"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                hud.isSleeping
                  ? 'border-[#ffe38a]/70 bg-[#123646]/95 text-[#fff0b8]'
                  : 'border-[#74d4d6]/25 bg-[#061c28]/90 text-[#cbe8ea]'
              }`}
            >
              {hud.dayPhase === 'night' ? (
                <Moon className="h-3.5 w-3.5 text-[#9eb8ff]" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-[#ffe38a]" />
              )}
              <span>{hud.dayPhaseLabel}</span>
              <span className="font-mono-num text-[#92c6cc]">{hud.clockText}</span>
              {hud.isSleeping && (
                <span className="font-mono-num font-bold text-[#ffe38a]">· СОН ×6</span>
              )}
              {hud.inShelter && (
                <span className="text-[#8ff5b4]">
                  · Укрытие ({hud.nearbyStripCount} · {hud.shelterHp}%)
                </span>
              )}
              {hud.dayPhase === 'night' && hud.nightStalkerCount > 0 && (
                <span className="font-mono-num font-bold text-[#e59eff]">
                  · Охотники: {hud.nightStalkerCount}
                </span>
              )}
            </div>
          )}

          {hud.buildMode && (
            <div
              data-testid="hud-build-banner"
              className="rounded-md border border-[#7df7b4]/85 bg-[#0c3b29]/95 px-3 py-1 text-xs font-bold text-[#c8ffdf]"
            >
              СТРОЙКА ПОЛОСОК: ЛКМ — поставить ({SHELTER_FIBER_COST} вол.) · Колёсико — поворот · ПКМ / [B] — выход
            </div>
          )}

          {hud.isSleeping && (
            <div
              data-testid="hud-sleep-banner"
              className="rounded-md border border-[#ffe38a]/75 bg-[#1b2c3b]/95 px-3 py-1 text-xs font-bold text-[#fff1c2]"
            >
              СОН (×6): вы не проснётесь сами при атаке — нажмите [Z] или WASD, чтобы бежать!
            </div>
          )}
          {hud.isDodging && (
            <div
              data-testid="hud-dodge-banner"
              className="rounded-md border border-[#8cf8ff]/85 bg-[#0e3e4f]/95 px-3 py-1 text-xs font-bold text-[#ccfaff]"
            >
              УВОРОТ (1с) — уклонение от атак!
            </div>
          )}
          {hud.isSurfaced && (
            <div className="rounded-md border border-[#ffe899]/80 bg-[#18434f]/95 px-3 py-1 text-xs font-bold text-[#fff5c2]">
              На поверхности: вдох O₂ (враги могут бить после 1с уворота) · [X] — нырнуть
            </div>
          )}
          {hud.needsBreathing && !hud.isSurfaced && oxygenRatio < 0.28 && (
            <div className="rounded-md border border-[#ff7a6b]/85 bg-[#521519]/95 px-3 py-1 text-xs font-bold text-[#ffdbd6]">
              Заканчивается воздух O₂! Нажмите [X], чтобы всплыть!
            </div>
          )}
          {hud.playerShockCharging && (
            <div className="rounded-md border border-[#7ef2ff]/80 bg-[#0b394d]/95 px-3 py-1 text-xs font-bold text-[#c7fbff]">
              ЗАРЯД ТОКА! Перегрузка и оглушение через мгновение...
            </div>
          )}
          {hud.playerStunned && (
            <div className="rounded-md border border-[#96f0ff]/80 bg-[#12304f]/95 px-3 py-1 text-xs font-bold text-[#d4fbff]">
              ПАРАЛИЧ ОТ РАЗРЯДА!
            </div>
          )}
          {hud.threatWarning && !hud.playerShockCharging && focusLevel === 0 && (
            <div className="rounded-md border border-[#ff7a6b]/70 bg-[#4f1315]/92 px-3 py-1 text-xs font-bold text-[#ffd7d2]">
              Внимание: рядом опасный хищник или выпад!
            </div>
          )}
          {hud.toastText && (
            <div className="hud-surface-warm rounded-lg px-3.5 py-1.5 text-xs font-semibold text-[#fff1c2]">
              {hud.toastText}
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Controls — super-small Co-op badge & exact 3-step Focus hiding */}
        <div
          data-testid="hud-top-right"
          className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 shrink-0"
        >
          {focusLevel === 0 && (
            <>
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-editor-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenEditor();
                }}
                aria-label="Открыть редактор клетки (E)"
                className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  canEvolve
                    ? 'border-[#ffe38a]/70 bg-[#1a4954] text-[#fff2c2] hover:bg-[#23606e]'
                    : 'border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a]'
                }`}
              >
                <Dna className="h-3.5 w-3.5 text-[#ffe38a]" />
                <span className="sm:hidden">Ред.</span>
                <span className="hidden sm:inline">Редактор [E]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-coop-pill"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenCoop();
                }}
                aria-label="Кооператив MQTT"
                title={
                  coopActive && coop.roomCode
                    ? `Кооператив #${coop.roomCode} · ${coop.playerCount}/${coop.maxPlayers}${
                        coop.pingMs !== null ? ` · ${coop.pingMs} мс` : ''
                      } · ${coop.brokerName} (${coop.isHost ? 'Хост' : 'Клиент'})`
                    : 'Кооператив (MQTT)'
                }
                className={`relative flex h-8 items-center justify-center rounded-lg border text-[10px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  coopActive && coop.roomCode
                    ? coopConnected
                      ? 'gap-1 px-1.5 border-[#5de0cf]/70 bg-[#104754] text-[#c8fff6] hover:bg-[#165c6c]'
                      : 'gap-1 px-1.5 border-[#ffe38a]/60 bg-[#2a3322] text-[#fff1c2]'
                    : 'w-8 border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a]'
                }`}
              >
                <Users className="h-3.5 w-3.5 text-[#7bf1d8] shrink-0" />
                {coopActive && coop.roomCode && (
                  <span className="font-mono-num leading-none">#{coop.roomCode}</span>
                )}
                {coopConnected && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#4cf5b4] ring-1 ring-[#05151e]"
                  />
                )}
              </button>

              {coopConnected && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="hud-beacon-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSendPing();
                  }}
                  aria-label="Отправить маяк союзникам (V)"
                  title="Отправить маяк союзникам [V]"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#5de0cf]/45 bg-[#0d3b4a]/90 text-[#9cf7ff] hover:bg-[#145063] transition-colors cursor-pointer"
                >
                  <Radio className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-mate-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSummonMate();
                }}
                aria-label="Позвать партнёра (C)"
                title="Позвать партнёра [C]"
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  hud.mateNearby
                    ? 'border-[#ffe38a] bg-[#2a4224] text-[#ffe38a]'
                    : 'border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a]'
                }`}
              >
                <HeartHandshake className="h-4 w-4" />
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-galaxy-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenGalaxy();
                }}
                aria-label="Открыть процедурную галактику (G)"
                title="Галактика и этапы [G]"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a] transition-colors cursor-pointer"
              >
                <Compass className="h-4 w-4" />
              </button>
            </>
          )}

          {focusLevel < 2 && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-mute-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Включить звук (M)' : 'Выключить звук (M)'}
              title="Звук [M]"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a] transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="h-4 w-4 text-[#f08b7d]" /> : <Volume2 className="h-4 w-4" />}
            </button>
          )}

          {/* 3-Step Focus Mode Toggle (0 -> 1/3 -> 2/3 -> 3/3 -> 0) */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-focus-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleFocus();
            }}
            aria-label={FOCUS_TITLES[focusLevel]}
            title={FOCUS_TITLES[focusLevel]}
            className={`flex h-8 items-center justify-center gap-1 rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              focusLevel > 0
                ? 'border-[#7bf1d8]/65 bg-[#124552] px-2 text-[#d6fff9] hover:bg-[#195a6b]'
                : 'w-8 border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a]'
            }`}
          >
            {focusLevel > 0 ? (
              <>
                <EyeOff className="h-3.5 w-3.5 text-[#7bf1d8]" />
                <span className="font-mono-num text-[11px] font-bold">{focusLevel}/3</span>
              </>
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-fullscreen-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? 'Выйти из полного экрана' : 'Полный экран'}
            title={isFullscreen ? 'Выйти из полного экрана' : 'На весь экран'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a] transition-colors cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 text-[#7bf1d8]" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-pause-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Пауза (Esc)"
            title="Пауза [Esc]"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#74d4d6]/25 bg-[#082433]/90 text-[#cbe9eb] hover:bg-[#10364a] transition-colors cursor-pointer"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM ROW: Bio-Radar (hidden at Focus >= 1) + Abilities (hidden at Focus >= 2) + 8-Stratum Scale Bar (hidden at Focus >= 1) */}
      {focusLevel < 2 && (
        <div className="flex items-end justify-between gap-4">
          {focusLevel === 0 ? (
            <div data-testid="hud-radar" className="hidden sm:flex flex-col items-center gap-1">
              <div className="hud-surface rounded-full p-1.5">
                <BioRadarCanvas blips={hud.radarBlips} />
              </div>
              <span className="text-[10px] font-medium text-[#8db8bd]">Биорадар</span>
            </div>
          ) : (
            <div className="hidden sm:block w-12 shrink-0" />
          )}

          <div className="mx-auto flex flex-col items-center gap-2.5 w-full max-w-4xl">
            {/* Active Organelle Ability & Survival Slots (kept at Focus 1, hidden at Focus >= 2) */}
            <div
              data-testid="hud-abilities"
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5"
            >
              <AbilityButton
                keyLabel="Пробел"
                name="Рывок"
                cooldownRatio={hud.dashCooldownRatio}
                unlocked={true}
                accent="#68e8f5"
                onClick={onTriggerDash}
              />
              <AbilityButton
                keyLabel="R"
                name="Плевок"
                cooldownRatio={hud.spitCooldownRatio}
                unlocked={hud.hasSpitter}
                accent="#d8ff78"
                onClick={onTriggerSpit}
              />
              <AbilityButton
                keyLabel="Q"
                name="Облако яда"
                cooldownRatio={hud.poisonCooldownRatio}
                unlocked={hud.hasPoison}
                accent="#a2f56b"
                onClick={onTriggerPoison}
              />
              <AbilityButton
                keyLabel="F"
                name="Ток (0.8с)"
                cooldownRatio={hud.electricCooldownRatio}
                unlocked={hud.hasElectric}
                accent="#96dcff"
                onClick={onTriggerElectric}
              />
              <AbilityButton
                keyLabel="B"
                name={hud.buildMode ? 'Стройка ВКЛ' : `Полоска (${hud.plantFibers})`}
                cooldownRatio={0}
                unlocked={true}
                active={hud.buildMode}
                accent="#7df7b4"
                onClick={onBuildShelter}
              />
              <AbilityButton
                keyLabel="Z"
                name={hud.isSleeping ? 'Проснуться' : 'Сон (×6)'}
                cooldownRatio={0}
                unlocked={true}
                accent="#ffe38a"
                onClick={onToggleSleep}
              />
              <AbilityButton
                keyLabel="X"
                name={
                  hud.needsBreathing
                    ? hud.isSurfaced
                      ? 'Нырнуть'
                      : 'Всплыть / Уворот'
                    : hud.isDodging
                      ? 'Над водой'
                      : 'Всплыть / Уворот'
                }
                cooldownRatio={hud.dodgeCooldownRatio}
                unlocked={true}
                active={hud.isDodging || hud.isSurfaced}
                accent="#9cf4ff"
                onClick={onToggleSurface}
              />
            </div>

            {/* Spore-Style 8-Stratum Ascent & Evolution Progress Bar (hidden on 1st Focus press!) */}
            {focusLevel === 0 && (
              <div
                data-testid="hud-evolution-bar"
                className="hud-surface w-full max-w-2xl rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className="font-display font-bold text-[#e8fbf8] truncate" data-testid="hud-stratum">
                      Слой {hud.sizeTier}/8: {hud.stratumName}
                    </span>
                    <span aria-hidden="true" className="hidden sm:inline text-[#69959a]">·</span>
                    <span className="hidden sm:inline font-mono-num text-[#8ad8d6] whitespace-nowrap">
                      {hud.tierLabel} ({hud.micronsLabel})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                    <span className="font-mono-num font-bold text-[#ffe38a]" data-testid="hud-evo-pct">
                      {Math.round(hud.evolutionProgress)}%
                    </span>
                    {hud.readyForLand && (
                      <>
                        <a
                          href={stage2Url}
                          target="_blank"
                          rel="noopener noreferrer"
                          tabIndex={-1}
                          data-testid="hud-stage2-link"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onLaunchStage2(e.currentTarget);
                          }}
                          className="pointer-events-auto flex items-center gap-1 rounded-md bg-[#e8b948] px-2.5 py-1 text-[11px] font-bold text-[#05161f] hover:bg-[#f5cb6e] whitespace-nowrap cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" />
                          Выйти на сушу (Этап 2)
                          <ExternalLink className="h-2.5 w-2.5 opacity-80" />
                        </a>
                        <button
                          type="button"
                          tabIndex={-1}
                          data-testid="hud-copy-dna-btn"
                          onClick={handleCopyClick}
                          title="Скопировать состояние вида в формате JSON для ручного переноса на Этап 2"
                          className="pointer-events-auto flex items-center gap-1 rounded-md border border-[#ffe38a]/40 bg-[#0c2c3b] px-2 py-1 text-[11px] font-semibold text-[#ffe8a3] hover:bg-[#144257] whitespace-nowrap cursor-pointer"
                        >
                          {dnaCopied ? (
                            <>
                              <Check className="h-3 w-3 text-[#7bf1d8]" />
                              Скопировано!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Скопировать код ДНК (JSON)
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="relative mt-2 h-2.5 w-full rounded-sm bg-[#04141d] overflow-hidden">
                  <div
                    className="h-full bg-[#2bb6a8]"
                    style={{ width: `${Math.max(2, hud.evolutionProgress)}%` }}
                  />
                  {/* 8 Ecological Stratum Milestones */}
                  {[12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((mark) => (
                    <div
                      key={mark}
                      className="absolute inset-y-0 w-[1.5px] bg-[#082433]"
                      style={{ left: `${mark}%` }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="hidden sm:block w-12 shrink-0" />
        </div>
      )}
    </div>
  );
};

const BioRadarCanvas: React.FC<{ blips: HudTelemetrySnapshot['radarBlips'] }> = ({ blips }) => {
  const ref = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, 96, 96);
    ctx.save();
    ctx.translate(48, 48);

    ctx.beginPath();
    ctx.arc(0, 0, 45, 0, Math.PI * 2);
    ctx.fillStyle = '#04151e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(116, 212, 214, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(116, 212, 214, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-45, 0);
    ctx.lineTo(45, 0);
    ctx.moveTo(0, -45);
    ctx.lineTo(0, 45);
    ctx.stroke();

    for (const b of blips) {
      const bx = b.dx * 41;
      const by = b.dy * 41;
      if (b.kind === 'mate') {
        ctx.beginPath();
        ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffe38a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe38a';
        ctx.fill();
      } else if (b.kind === 'boss') {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#ff3d54';
        ctx.fillRect(-4.2, -4.2, 8.4, 8.4);
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-4.2, -4.2, 8.4, 8.4);
        ctx.restore();
      } else if (b.kind === 'night_stalker') {
        ctx.beginPath();
        ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#d978ff';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (b.kind === 'titan') {
        ctx.beginPath();
        ctx.arc(bx, by, 5.6, 0, Math.PI * 2);
        ctx.strokeStyle = '#ff5c4d';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#ff7b6b';
        ctx.fill();
      } else if (b.kind === 'mid_giant') {
        ctx.beginPath();
        ctx.arc(bx, by, 4.4, 0, Math.PI * 2);
        ctx.strokeStyle = '#ff9d57';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = '#ff9d57';
        ctx.fill();
      } else if (b.kind === 'spiked_herbivore') {
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = '#d9ff9e';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = '#4be08a';
        ctx.fill();
      } else if (b.kind === 'ally') {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#6cf7ff';
        ctx.fillRect(-3, -3, 6, 6);
        ctx.restore();
      } else if (b.kind === 'organ_shard') {
        ctx.beginPath();
        ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe266';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (b.kind === 'fossil') {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#c4a66a';
        ctx.fillRect(-2.3, -2.3, 4.6, 4.6);
        ctx.restore();
      } else if (b.kind === 'cave') {
        ctx.beginPath();
        ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
        ctx.strokeStyle = '#e87a6e';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd666';
        ctx.fill();
      } else if (b.kind === 'shelter') {
        ctx.beginPath();
        ctx.arc(bx, by, 4.4, 0, Math.PI * 2);
        ctx.strokeStyle = '#52e894';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 2.0, 0, Math.PI * 2);
        ctx.fillStyle = '#a8ffd0';
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(bx, by, b.kind === 'predator' ? 3.1 : b.kind === 'prey' ? 2.4 : 1.7, 0, Math.PI * 2);
        ctx.fillStyle =
          b.kind === 'predator'
            ? '#ff6b5b'
            : b.kind === 'prey'
              ? '#7bf1d8'
              : b.kind === 'meat'
                ? '#f0945a'
                : '#4be08a';
        ctx.fill();
      }
    }

    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }, [blips]);

  return (
    <canvas
      ref={ref}
      width={96}
      height={96}
      aria-label="Биорадар"
      className="block h-24 w-24 rounded-full"
    />
  );
};

const AbilityButton: React.FC<{
  keyLabel: string;
  name: string;
  cooldownRatio: number;
  unlocked: boolean;
  active?: boolean;
  accent: string;
  onClick: () => void;
}> = ({ keyLabel, name, cooldownRatio, unlocked, active = false, accent, onClick }) => {
  const cooling = cooldownRatio > 0.02;
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={!unlocked}
      onClick={(e) => {
        e.currentTarget.blur();
        onClick();
      }}
      className={`relative overflow-hidden rounded-lg border px-2 py-1.5 sm:px-3 sm:py-1.5 text-left transition-colors whitespace-nowrap ${
        active
          ? 'border-[#7df7b4] bg-[#134f38] text-[#dcffea] cursor-pointer'
          : unlocked
            ? 'border-[#74d4d6]/30 bg-[#082433]/90 text-[#e6f7f5] hover:bg-[#10364a] cursor-pointer'
            : 'border-[#74d4d6]/12 bg-[#061822]/75 text-[#62848a] opacity-65'
      }`}
    >
      {unlocked && cooling && (
        <div
          className="absolute inset-0 bg-[#04121a]/75 origin-bottom"
          style={{ transform: `scaleY(${Math.min(1, cooldownRatio)})` }}
        />
      )}
      <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
        <span
          className="hidden sm:inline font-mono-num text-[10px] font-bold"
          style={{ color: unlocked ? accent : '#64858a' }}
        >
          [{keyLabel}]
        </span>
        <span className="font-semibold">{name}</span>
      </div>
    </button>
  );
};
