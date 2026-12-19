import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Gift,
  Link2,
  LogOut,
  Play,
  Radio,
  ShieldCheck,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { MqttRoomSnapshot } from '../net/mqttRoom';

const COOP_SWATCHES: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Бирюзовый', hex: '#38d8c4' },
  { label: 'Янтарный', hex: '#f2b84b' },
  { label: 'Коралловый', hex: '#f06a6a' },
  { label: 'Лавандовый', hex: '#a47bf5' },
  { label: 'Изумрудный', hex: '#52e07c' },
  { label: 'Небесный', hex: '#58b4ff' },
];

interface CoopModalProps {
  coop: MqttRoomSnapshot;
  playerName: string;
  playerColor: string;
  currentDna: number;
  onChangeProfile: (name: string, color: string) => void;
  onCreateRoom: () => Promise<void>;
  onJoinRoom: (roomCode: string) => Promise<void>;
  onLeaveRoom: () => void;
  onSendPing: () => void;
  onShareDna: (amount: number) => void;
  onStartPlay: () => void;
  onClose: () => void;
}

const STATUS_LABELS: Record<MqttRoomSnapshot['status'], string> = {
  offline: 'Не подключено',
  connecting: 'Подключение...',
  connected: 'Подключено',
  reconnecting: 'Переподключение...',
  error: 'Ошибка сети',
};

export const CoopModal: React.FC<CoopModalProps> = ({
  coop,
  playerName,
  playerColor,
  currentDna,
  onChangeProfile,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendPing,
  onShareDna,
  onStartPlay,
  onClose,
}) => {
  const [codeInput, setCodeInput] = useState(coop.roomCode ?? '');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (coop.roomCode) {
      setCodeInput(coop.roomCode);
    }
  }, [coop.roomCode]);

  const inRoom =
    Boolean(coop.roomCode) &&
    (coop.status === 'connected' || coop.status === 'connecting' || coop.status === 'reconnecting');
  const isConnecting = coop.status === 'connecting' || busy;
  const canShareDna = coop.status === 'connected' && coop.peers.length > 0 && currentDna >= 15;

  const handleCreate = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      await onCreateRoom();
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = codeInput.replace(/\D/g, '').slice(0, 2);
    const num = Number(digits);
    if (digits.length !== 2 || !Number.isInteger(num) || num < 10 || num > 99) {
      setLocalError('Введите 2-значный код комнаты от 10 до 99.');
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      await onJoinRoom(digits);
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  const inviteUrl =
    typeof window !== 'undefined' && coop.roomCode
      ? `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(coop.roomCode)}${
          coop.brokerName === 'HiveMQ' ? '&b=hivemq' : ''
        }`
      : '';

  const displayError = localError || coop.errorMessage;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#031018]/82 p-3 sm:p-4"
      role="dialog"
      aria-label="Кооператив (MQTT)"
      data-testid="coop-modal"
    >
      <div className="hud-surface w-full max-w-md max-h-[92vh] overflow-y-auto bio-scroll rounded-xl p-4 sm:p-6 text-[#e6f4f1]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#124554] text-[#7bf1d8]">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#eefbf9] truncate">
                Кооператив (MQTT · 2–4 игрока)
              </h2>
              <p className="text-[11px] sm:text-xs text-[#8db8bd]">
                Общий водоём, маяки [V], возрождение у союзника
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть кооператив"
            className="rounded-md p-1.5 text-[#8cb6bb] hover:bg-[#0f3445] hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Profile: Name & Cell Color */}
        <div className="mt-4 rounded-lg border border-[#74d4d6]/20 bg-[#061b26]/90 p-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="coop-player-name"
                className="block text-[10px] font-semibold uppercase tracking-wider text-[#84b8bd] mb-1"
              >
                Имя игрока
              </label>
              <input
                id="coop-player-name"
                type="text"
                data-testid="coop-name-input"
                value={playerName}
                onChange={(e) => onChangeProfile(e.target.value.slice(0, 18), playerColor)}
                placeholder="Артур"
                maxLength={18}
                className="w-full rounded-md border border-[#74d4d6]/25 bg-[#04141d] px-2.5 py-1.5 text-xs font-semibold text-[#eefbf9] placeholder:text-[#5d848a] focus:border-[#5de0cf] focus:outline-none"
              />
            </div>

            <div className="shrink-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#84b8bd] mb-1">
                Цвет метки
              </div>
              <div className="flex items-center gap-1.5">
                {COOP_SWATCHES.map((swatch) => {
                  const selected = playerColor.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      data-testid="coop-color-swatch"
                      aria-label={`Цвет: ${swatch.label}`}
                      title={swatch.label}
                      onClick={() => onChangeProfile(playerName, swatch.hex)}
                      className={`h-6 w-6 rounded-full transition-transform cursor-pointer ${
                        selected ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-[#061b26]' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Network Status Bar */}
        {coop.status !== 'offline' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#74d4d6]/20 bg-[#051822] px-3 py-2 text-[11px]">
            <div className="flex items-center gap-2">
              <Wifi
                className={`h-3.5 w-3.5 ${
                  coop.status === 'connected'
                    ? 'text-[#52e07c]'
                    : coop.status === 'error'
                      ? 'text-[#ff7a6b]'
                      : 'text-[#ffe38a]'
                }`}
              />
              <span className="font-semibold text-[#e2f7f5]" data-testid="coop-status-label">
                {STATUS_LABELS[coop.status]}
              </span>
              <span
                data-testid="coop-broker-badge"
                className="rounded bg-[#10384a] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#7bf1d8]"
              >
                {coop.brokerName}
              </span>
            </div>

            <div className="flex items-center gap-2 font-mono-num text-[#a9d5d8]">
              <span data-testid="coop-player-count">
                {coop.playerCount}/{coop.maxPlayers}
              </span>
              <span aria-hidden="true">·</span>
              <span data-testid="coop-ping">
                {coop.pingMs !== null ? `${coop.pingMs} мс` : '— мс'}
              </span>
            </div>
          </div>
        )}

        {displayError && (
          <div className="mt-3 rounded-lg border border-[#ff7a6b]/45 bg-[#471618]/85 px-3 py-2 text-xs text-[#ffd2cc]">
            {displayError}
          </div>
        )}

        {inRoom && coop.roomCode ? (
          <div className="mt-4 space-y-3.5">
            {/* Big 2-Digit Room Code + Copy Controls */}
            <div className="rounded-lg border border-[#5de0cf]/35 bg-[#061e2a] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#84b8bd]">
                    <span>Код комнаты</span>
                    <span className="rounded bg-[#113d4f] px-1.5 py-0.5 text-[9px] text-[#ffe38a]">
                      {coop.isHost ? 'Хост' : 'Клиент'}
                    </span>
                  </div>
                  <div
                    className="font-mono-num text-3xl font-extrabold tracking-widest text-[#ffe38a] leading-tight"
                    data-testid="coop-room-code"
                  >
                    #{coop.roomCode}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(coop.roomCode!, 'code')}
                    className="flex items-center gap-1 rounded-md border border-[#74d4d6]/25 bg-[#0d3242] px-2.5 py-1.5 text-xs font-semibold text-[#d2f5f5] hover:bg-[#14475c] cursor-pointer"
                  >
                    {copied === 'code' ? (
                      <Check className="h-3.5 w-3.5 text-[#68f0b8]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Код
                  </button>
                  <button
                    type="button"
                    data-testid="coop-copy-link"
                    onClick={() => copyText(inviteUrl, 'link')}
                    className="flex items-center gap-1 rounded-md bg-[#2bb6a8] px-2.5 py-1.5 text-xs font-bold text-[#041820] hover:bg-[#3ad1c1] cursor-pointer"
                  >
                    {copied === 'link' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    Скопировать ссылку
                  </button>
                </div>
              </div>
              {inviteUrl && (
                <div className="mt-2 truncate rounded bg-[#04141d] px-2 py-1 font-mono-num text-[10px] text-[#7ca9ae]">
                  {inviteUrl}
                </div>
              )}
            </div>

            {/* Players List */}
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-[#9fc8cc] mb-1.5">
                <span>Участники в водоёме</span>
                <span className="font-mono-num text-[#7bf1d8]">
                  {coop.playerCount} / {coop.maxPlayers}
                </span>
              </div>

              <div className="space-y-1.5 max-h-40 overflow-y-auto bio-scroll">
                <div className="flex items-center justify-between rounded-lg border border-[#74d4d6]/25 bg-[#0a2736] px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: playerColor }}
                    />
                    <span className="font-bold text-[#eefbf9] truncate">
                      {playerName.trim() || 'Артур'} (Вы)
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#7bf1d8] shrink-0">
                    {coop.isHost ? 'Хост' : 'В сети'}
                  </span>
                </div>

                {coop.peers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#74d4d6]/20 bg-[#061b26]/60 px-3 py-2.5 text-center text-xs text-[#86b0b5]">
                    Сообщите другу код <strong className="text-[#ffe38a]">#{coop.roomCode}</strong> или отправьте ссылку — его клетка появится рядом.
                  </div>
                ) : (
                  coop.peers.map((peer) => {
                    const hpPct = Math.max(
                      0,
                      Math.min(100, Math.round((peer.hp / Math.max(1, peer.maxHp)) * 100))
                    );
                    return (
                      <div
                        key={peer.playerId}
                        className="rounded-lg border border-[#74d4d6]/20 bg-[#0a2736] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: peer.color || '#7bf1d8' }}
                            />
                            <span className="font-semibold text-[#e6f7f5] truncate">
                              {peer.name}
                            </span>
                            <span className="text-[11px] text-[#8cb8bd] shrink-0">
                              Сл. {peer.sizeTier}
                            </span>
                          </div>
                          <span className="font-mono-num text-[11px] text-[#7bf1d8] shrink-0">
                            {peer.hp}/{peer.maxHp} HP
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <div className="h-1 flex-1 rounded-sm bg-[#04141d] overflow-hidden">
                            <div
                              className="h-full"
                              style={{
                                width: `${hpPct}%`,
                                backgroundColor: hpPct > 35 ? '#4be08a' : '#ff6b5b',
                              }}
                            />
                          </div>
                          {peer.inEditor && (
                            <span className="text-[10px] font-semibold text-[#ffe38a]">
                              ✎ В редакторе
                            </span>
                          )}
                          {!peer.alive && (
                            <span className="text-[10px] font-semibold text-[#ff9d8f]">
                              Погиб
                            </span>
                          )}
                          {peer.stage2Ready && (
                            <span className="text-[10px] font-semibold text-[#ffe38a]">
                              ★ Этап 2
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Room Actions */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="coop-play-btn"
                onClick={onStartPlay}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg bg-[#2bb6a8] py-2.5 text-sm font-bold text-[#041820] hover:bg-[#3ad1c1] cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                Играть в комнате #{coop.roomCode}
              </button>

              <button
                type="button"
                disabled={!canShareDna}
                onClick={() => onShareDna(15)}
                title={
                  currentDna < 15
                    ? 'Нужно минимум 15 ДНК'
                    : coop.peers.length === 0
                      ? 'Дождитесь союзника в комнате'
                      : 'Передать 15 ДНК союзникам'
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#ffe38a]/40 bg-[#1b3a3e] py-2 text-xs font-bold text-[#ffe8a3] hover:bg-[#244d52] disabled:opacity-45 cursor-pointer"
              >
                <Gift className="h-3.5 w-3.5" />
                +15 ДНК союзникам
              </button>

              <button
                type="button"
                onClick={() => {
                  onSendPing();
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#5de0cf]/40 bg-[#124554] py-2 text-xs font-bold text-[#d2fcf5] hover:bg-[#195c6e] cursor-pointer"
              >
                <Radio className="h-3.5 w-3.5" />
                Маяк [V]
              </button>

              <button
                type="button"
                onClick={onLeaveRoom}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-[#ff7a6b]/35 bg-[#4a1a1c] py-2 text-xs font-semibold text-[#ffd6d1] hover:bg-[#662326] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Отключиться от комнаты
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <button
              type="button"
              disabled={isConnecting}
              onClick={handleCreate}
              data-testid="coop-create-btn"
              className="w-full rounded-lg bg-[#2bb6a8] py-3 text-sm font-bold text-[#041820] hover:bg-[#3ad1c1] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isConnecting ? 'Подключение к MQTT...' : 'Создать комнату'}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-[#74d4d6]/15" />
              <span className="mx-3 shrink text-[11px] text-[#7ea7ac]">или войти по 2-значному коду</span>
              <div className="flex-grow border-t border-[#74d4d6]/15" />
            </div>

            <form onSubmit={handleJoin} className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                data-testid="coop-code-input"
                value={codeInput}
                onChange={(e) => {
                  setLocalError(null);
                  setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 2));
                }}
                placeholder="Код 10–99 (напр. 42)"
                aria-label="2-значный код комнаты (10-99)"
                maxLength={2}
                className="flex-1 rounded-lg border border-[#74d4d6]/25 bg-[#04141d] px-3.5 py-2.5 font-mono-num text-sm font-bold tracking-widest text-[#eefbf9] placeholder:text-[#5d848a] placeholder:tracking-normal placeholder:font-normal focus:border-[#5de0cf] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="coop-join-btn"
                disabled={isConnecting || codeInput.trim().length < 2}
                className="rounded-lg border border-[#74d4d6]/35 bg-[#10384a] px-5 py-2.5 text-xs font-bold text-[#d8f6f6] hover:bg-[#174d64] disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                Войти
              </button>
            </form>

            <div className="flex items-start gap-2 rounded-lg border border-[#74d4d6]/15 bg-[#051822]/85 px-3 py-2.5 text-[11px] leading-relaxed text-[#89b5ba]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#7bf1d8] mt-0.5" />
              <span>
                Дружественный огонь выключен. Брокер EMQX с авто-резервом HiveMQ подключается только в кооперативе — одиночный режим работает полностью оффлайн.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
