import React, { useState } from 'react';
import { Check, Copy, Link2, LogOut, Radio, Users, X } from 'lucide-react';
import type { CoopSessionState } from '../core/coopClient';

interface CoopModalProps {
  coop: CoopSessionState;
  speciesName: string;
  onCreateRoom: () => Promise<void>;
  onJoinRoom: (roomCode: string) => void;
  onLeaveRoom: () => void;
  onSendPing: () => void;
  onClose: () => void;
}

export const CoopModal: React.FC<CoopModalProps> = ({
  coop,
  speciesName,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendPing,
  onClose,
}) => {
  const [codeInput, setCodeInput] = useState(coop.roomCode ?? '');
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const isConnected = coop.status === 'connected' && Boolean(coop.roomCode);
  const isConnecting = coop.status === 'connecting';

  const handleCreate = async () => {
    setCreating(true);
    try {
      await onCreateRoom();
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    onJoinRoom(codeInput.trim());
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
      ? `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(coop.roomCode)}`
      : '';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#031018]/80 p-4"
      role="dialog"
      aria-label="Кооперативная сессия"
    >
      <div className="hud-surface w-full max-w-md rounded-xl p-6 text-[#e6f4f1]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#124554] text-[#7bf1d8]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#eefbf9]">
                Кооператив в реальном времени
              </h2>
              <p className="text-xs text-[#8db8bd]">
                Совместное плавание, маяки [V] и общая добыча ДНК
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть кооператив"
            className="rounded-md p-1.5 text-[#8cb6bb] hover:bg-[#0f3445] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {coop.errorMessage && (
          <div className="mt-4 rounded-lg border border-[#ff7a6b]/45 bg-[#471618]/80 px-3 py-2 text-xs text-[#ffd2cc]">
            {coop.errorMessage}
          </div>
        )}

        {isConnected && coop.roomCode ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-[#5de0cf]/35 bg-[#061e2a] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#84b8bd]">
                    Код комнаты
                  </div>
                  <div
                    className="font-mono-num text-2xl font-extrabold tracking-widest text-[#ffe38a]"
                    data-testid="coop-room-code"
                  >
                    {coop.roomCode}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(coop.roomCode!, 'code')}
                    className="flex items-center gap-1 rounded-md border border-[#74d4d6]/25 bg-[#0d3242] px-2.5 py-1.5 text-xs font-semibold text-[#d2f5f5] hover:bg-[#14475c] cursor-pointer"
                  >
                    {copied === 'code' ? <Check className="h-3.5 w-3.5 text-[#68f0b8]" /> : <Copy className="h-3.5 w-3.5" />}
                    Код
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(inviteUrl, 'link')}
                    className="flex items-center gap-1 rounded-md bg-[#2bb6a8] px-2.5 py-1.5 text-xs font-bold text-[#041820] hover:bg-[#3ad1c1] cursor-pointer"
                  >
                    {copied === 'link' ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                    Ссылка
                  </button>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-[#9fc8cc] mb-2">
                <span>Участники в водоёме</span>
                <span className="font-mono-num text-[#7bf1d8]" data-testid="coop-player-count">
                  {1 + coop.peers.length} / 6
                </span>
              </div>

              <div className="space-y-1.5 max-h-44 overflow-y-auto bio-scroll">
                <div className="flex items-center justify-between rounded-lg border border-[#74d4d6]/20 bg-[#0a2736] px-3 py-2 text-xs">
                  <span className="font-bold text-[#eefbf9]">{speciesName} (Вы)</span>
                  <span className="text-[#7bf1d8]">В сети</span>
                </div>

                {coop.peers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#74d4d6]/20 bg-[#061b26]/60 px-3 py-3 text-center text-xs text-[#86b0b5]">
                    Отправьте код комнаты или ссылку другу — его клетка появится рядом в реальном времени.
                  </div>
                ) : (
                  coop.peers.map((peer) => (
                    <div
                      key={peer.playerId}
                      className="flex items-center justify-between rounded-lg border border-[#74d4d6]/20 bg-[#0a2736] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#e6f7f5]">{peer.speciesName}</span>
                        <span className="ml-2 text-[#8cb8bd]">Слой {peer.sizeTier}</span>
                      </div>
                      <span className="font-mono-num text-[#7bf1d8]">
                        {peer.hp}/{peer.maxHp} HP
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onSendPing();
                  onClose();
                }}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-[#5de0cf]/40 bg-[#124554] py-2.5 text-xs font-bold text-[#d2fcf5] hover:bg-[#195c6e] cursor-pointer"
              >
                <Radio className="h-3.5 w-3.5" />
                Подать маяк [V]
              </button>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#ff7a6b]/35 bg-[#4a1a1c] px-4 py-2.5 text-xs font-semibold text-[#ffd6d1] hover:bg-[#662326] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Выйти
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={creating || isConnecting}
              onClick={handleCreate}
              data-testid="coop-create-btn"
              className="w-full rounded-lg bg-[#2bb6a8] py-3 text-sm font-bold text-[#041820] hover:bg-[#3ad1c1] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {creating || isConnecting ? 'Подключение к серверу...' : 'Создать кооперативную комнату'}
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#74d4d6]/15" />
              <span className="mx-3 shrink text-[11px] text-[#7ea7ac]">или войти по коду</span>
              <div className="flex-grow border-t border-[#74d4d6]/15" />
            </div>

            <form onSubmit={handleJoin} className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Например: BIO-4K9M"
                aria-label="Код комнаты кооператива"
                maxLength={12}
                className="flex-1 rounded-lg border border-[#74d4d6]/25 bg-[#04141d] px-3.5 py-2.5 font-mono-num text-sm font-semibold text-[#eefbf9] placeholder:text-[#5d848a] focus:border-[#5de0cf] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isConnecting || !codeInput.trim()}
                className="rounded-lg border border-[#74d4d6]/35 bg-[#10384a] px-4 py-2.5 text-xs font-bold text-[#d8f6f6] hover:bg-[#174d64] disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                Войти
              </button>
            </form>

            <p className="text-[11px] leading-relaxed text-[#84aeb3]">
              В кооперативе игроки видят клетки, жгутики и атаки друг друга в одном водоёме, могут отправлять координаты маяком <span className="text-[#c8f2f2]">[V]</span> и получают бонусную ДНК за победы союзников.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
