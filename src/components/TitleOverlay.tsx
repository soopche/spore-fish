import React, { useRef } from 'react';
import { Compass, Download, Maximize2, Minimize2, Play, RotateCcw, Upload, Users } from 'lucide-react';
import type { EvolutionSaveState } from '../core/types';

interface TitleOverlayProps {
  save: EvolutionSaveState;
  coopRoomCode: string | null;
  coopPlayerCount: number;
  coopMaxPlayers: number;
  coopStatus: 'offline' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  isFullscreen: boolean;
  transferNotice: string | null;
  onStart: () => void;
  onOpenCoop: () => void;
  onOpenGalaxy: () => void;
  onToggleFullscreen: () => void;
  onExportSave: () => void;
  onImportSave: (rawJson: string) => void;
  onResetSave: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  save,
  coopRoomCode,
  coopPlayerCount,
  coopMaxPlayers,
  coopStatus,
  isFullscreen,
  transferNotice,
  onStart,
  onOpenCoop,
  onOpenGalaxy,
  onToggleFullscreen,
  onExportSave,
  onImportSave,
  onResetSave,
}) => {
  const hasProgress = save.cellProgress.biomass > 0 || save.cellProgress.totalDnaEarned > 35;
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const isCoopActive = Boolean(coopRoomCode) && (coopStatus === 'connected' || coopStatus === 'connecting' || coopStatus === 'reconnecting');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onImportSave(String(reader.result ?? ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-12 pointer-events-none overflow-y-auto">
      {/* Subtle left-side scrim over live primordial soup so title text sits cleanly in negative space */}
      <div
        className="pointer-events-none fixed inset-y-0 left-0 w-full max-w-2xl"
        style={{
          background:
            'linear-gradient(90deg, rgba(4, 17, 25, 0.84) 0%, rgba(4, 17, 25, 0.56) 62%, rgba(4, 17, 25, 0) 100%)',
        }}
      />

      {/* Top-Right Fullscreen Control */}
      <div className="relative z-10 flex justify-end">
        <button
          type="button"
          data-testid="title-fullscreen-btn"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Выйти из полного экрана' : 'На весь экран'}
          className="pointer-events-auto flex items-center gap-2 rounded-lg border border-[#74d4d6]/30 bg-[#082433]/88 px-3.5 py-2 text-xs font-semibold text-[#d2f2f2] hover:bg-[#11394d] transition-colors whitespace-nowrap cursor-pointer"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="h-4 w-4 text-[#7bf1d8]" />
              <span>Обычный экран</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-4 w-4 text-[#7bf1d8]" />
              <span>На весь экран</span>
            </>
          )}
        </button>
      </div>

      {/* Left-Third Asymmetric Title Lockup & Actions */}
      <div className="relative z-10 max-w-xl pointer-events-auto my-auto py-4">
        <div className="flex items-center gap-3.5 sm:gap-4">
          <svg
            viewBox="0 0 64 64"
            className="h-12 w-12 sm:h-14 sm:w-14 shrink-0"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="bioCoreGrad" cx="38%" cy="32%" r="65%">
                <stop offset="0%" stopColor="#9bfce8" />
                <stop offset="58%" stopColor="#2bb6a8" />
                <stop offset="100%" stopColor="#104954" />
              </radialGradient>
            </defs>
            <path
              d="M32 6 C47 6, 58 17, 57 32 C56 47, 46 58, 31 58 C16 58, 6 46, 7 31 C8 16, 18 6, 32 6 Z"
              fill="url(#bioCoreGrad)"
              stroke="#9ffae8"
              strokeWidth="2.5"
            />
            <ellipse cx="29" cy="31" rx="11" ry="9" fill="#0c3b46" fillOpacity="0.65" />
            <circle cx="27" cy="29" r="4.5" fill="#ffe38a" />
            <path
              d="M48 44 Q58 50, 61 59"
              fill="none"
              stroke="#7bf1d8"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </svg>
          <div>
            <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight text-[#effcf9] hud-text-stroke leading-none">
              БИОГЕНЕЗ
            </h1>
            <p className="mt-1.5 sm:mt-2 max-w-md text-xs sm:text-base font-medium text-[#a9d5d8] [text-wrap:balance]">
              От одноклеточной споры до существа и галактической цивилизации
            </p>
          </div>
        </div>

        {/* Quiet species status line when resuming */}
        {hasProgress && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#9ec7ca]">
            <span>Вид: {save.morphology.speciesName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">Слой {save.cellProgress.sizeTier}/8</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">ДНК: {Math.round(save.cellProgress.dna)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              Эволюция: {Math.round(save.cellProgress.evolutionProgress)}%
            </span>
          </div>
        )}

        {/* Compact Mode Switcher: Одиночная | Кооператив (MQTT) */}
        <div
          className="mt-6 inline-flex max-w-full rounded-lg border border-[#74d4d6]/25 bg-[#061c28]/90 p-1"
          role="tablist"
          aria-label="Режим игры"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isCoopActive}
            data-testid="mode-solo"
            onClick={onStart}
            className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              !isCoopActive
                ? 'bg-[#134657] text-[#e8fbf9] border border-[#5de0cf]/45'
                : 'text-[#9ac3c8] hover:text-[#e8fbf9]'
            }`}
          >
            Одиночная
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isCoopActive}
            data-testid="mode-coop"
            onClick={onOpenCoop}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              isCoopActive
                ? 'bg-[#134c5c] text-[#9ffae8] border border-[#5de0cf]/60'
                : 'text-[#9ac3c8] hover:text-[#e8fbf9]'
            }`}
          >
            <Users className="h-3.5 w-3.5 text-[#7bf1d8]" />
            <span>
              {isCoopActive && coopRoomCode
                ? `Кооператив (MQTT) #${coopRoomCode} · ${coopPlayerCount}/${coopMaxPlayers}`
                : 'Кооператив (MQTT)'}
            </span>
          </button>
        </div>

        {/* Primary & Secondary Menu Actions */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="flex items-center gap-2.5 rounded-lg bg-[#2bb6a8] px-5 sm:px-6 py-3 sm:py-3.5 text-sm font-bold text-[#041820] shadow-lg hover:bg-[#3ad1c1] active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            {isCoopActive && coopRoomCode
              ? `Войти в водоём (#${coopRoomCode})`
              : hasProgress
                ? 'Продолжить эволюцию'
                : 'Начать эволюцию'}
          </button>

          <button
            type="button"
            onClick={onOpenGalaxy}
            className="flex items-center gap-2 rounded-lg border border-[#74d4d6]/30 bg-[#082534]/90 px-4 sm:px-5 py-3 sm:py-3.5 text-sm font-semibold text-[#d2f2f2] hover:bg-[#0f364a] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Compass className="h-4 w-4 text-[#ffe38a]" />
            Галактика
          </button>

          {hasProgress && (
            <button
              type="button"
              onClick={onResetSave}
              className="flex items-center gap-1.5 rounded-lg border border-[#74d4d6]/20 bg-[#061c28]/80 px-3.5 py-3 sm:py-3.5 text-xs font-semibold text-[#9fc3c7] hover:text-[#ffe38a] hover:border-[#ffe38a]/35 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Новая игра
            </button>
          )}
        </div>

        {/* Cross-App Portable Save Capsule Transfer Row */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-testid="title-export-save-btn"
            onClick={onExportSave}
            className="flex items-center gap-1.5 rounded-md border border-[#74d4d6]/22 bg-[#071f2c]/85 px-3 py-1.5 text-xs font-medium text-[#b5dce0] hover:border-[#5de0cf]/50 hover:text-[#e8fbf9] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#7bf1d8]" />
            Экспорт сохранения (для Этапа 2 / Космоса)
          </button>
          <button
            type="button"
            data-testid="title-import-save-btn"
            onClick={() => importInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-md border border-[#74d4d6]/22 bg-[#071f2c]/85 px-3 py-1.5 text-xs font-medium text-[#b5dce0] hover:border-[#ffe38a]/50 hover:text-[#ffe8a3] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-[#ffe38a]" />
            Импорт сохранения
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          {transferNotice && (
            <span
              data-testid="title-transfer-notice"
              className="text-xs font-medium text-[#ffe38a]"
            >
              {transferNotice}
            </span>
          )}
        </div>
      </div>

      {/* Single Flat Borderless Control Hint Line */}
      <div className="relative z-10 text-xs text-[#95bfc4]">
        WASD / курсор — жгутики · Пробел / ЛКМ — рывок · R / ПКМ — выстрел · Q / F — яд и ток · E — редактор · V — маяк · C — партнёр
      </div>
    </div>
  );
};
