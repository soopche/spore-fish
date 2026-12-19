import type { CellMorphology } from './types';

export interface RemoteCoopPlayer {
  playerId: string;
  speciesName: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  sizeTier: number;
  dna: number;
  biteAnim: number;
  isDashing: boolean;
  morphology: CellMorphology | null;
  updatedAt: number;
}

export interface CoopSessionState {
  status: 'offline' | 'connecting' | 'connected' | 'error';
  roomCode: string | null;
  selfPlayerId: string;
  peers: RemoteCoopPlayer[];
  errorMessage: string | null;
}

export interface CoopCallbacks {
  onStateChange: (state: CoopSessionState) => void;
  onRemoteAbility?: (ev: {
    playerId: string;
    ability: string;
    x: number;
    y: number;
    angle: number;
  }) => void;
  onAssistDna?: (ev: { fromName: string; dnaBonus: number; biomassBonus: number }) => void;
  onRemotePing?: (ev: { fromName: string; x: number; y: number }) => void;
}

export class CoopWebSocketClient {
  private ws: WebSocket | null = null;
  private status: CoopSessionState['status'] = 'offline';
  private roomCode: string | null = null;
  private selfPlayerId: string;
  private peers = new Map<string, RemoteCoopPlayer>();
  private errorMessage: string | null = null;
  private callbacks: CoopCallbacks;
  private reconnectTimer: number | null = null;
  private shouldReconnect = false;
  private lastJoinPayload: {
    speciesName: string;
    morphology: CellMorphology;
    x: number;
    y: number;
    radius: number;
    hp: number;
    maxHp: number;
    sizeTier: number;
    dna: number;
  } | null = null;

  constructor(callbacks: CoopCallbacks) {
    this.callbacks = callbacks;
    this.selfPlayerId = `cell_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  public getState(): CoopSessionState {
    return {
      status: this.status,
      roomCode: this.roomCode,
      selfPlayerId: this.selfPlayerId,
      peers: Array.from(this.peers.values()),
      errorMessage: this.errorMessage,
    };
  }

  private emit(): void {
    this.callbacks.onStateChange(this.getState());
  }

  public async createAndJoinRoom(initial: {
    speciesName: string;
    morphology: CellMorphology;
    x: number;
    y: number;
    radius: number;
    hp: number;
    maxHp: number;
    sizeTier: number;
    dna: number;
  }): Promise<string | null> {
    try {
      const resp = await fetch('/api/coop/rooms', { method: 'POST' });
      if (!resp.ok) throw new Error('Сервер кооператива недоступен');
      const data = (await resp.json()) as { roomCode: string };
      this.joinRoom(data.roomCode, initial);
      return data.roomCode;
    } catch {
      this.status = 'error';
      this.errorMessage = 'Не удалось создать комнату. Проверьте соединение.';
      this.emit();
      return null;
    }
  }

  public joinRoom(
    roomCode: string,
    initial: {
      speciesName: string;
      morphology: CellMorphology;
      x: number;
      y: number;
      radius: number;
      hp: number;
      maxHp: number;
      sizeTier: number;
      dna: number;
    }
  ): void {
    const clean = roomCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
    if (!clean) {
      this.errorMessage = 'Введите корректный код комнаты';
      this.emit();
      return;
    }

    this.disconnect(false);
    this.roomCode = clean;
    this.lastJoinPayload = initial;
    this.shouldReconnect = true;
    this.status = 'connecting';
    this.errorMessage = null;
    this.emit();

    this.openSocket();
  }

  private openSocket(): void {
    if (typeof window === 'undefined' || !this.roomCode) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/coop`;

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (!this.roomCode || !this.lastJoinPayload) return;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode: this.roomCode,
            playerId: this.selfPlayerId,
            ...this.lastJoinPayload,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (msg.type === 'room:state') {
            this.status = 'connected';
            this.roomCode = String(msg.roomCode || this.roomCode);
            this.peers.clear();
            const list = Array.isArray(msg.players) ? (msg.players as RemoteCoopPlayer[]) : [];
            for (const p of list) {
              if (p.playerId !== this.selfPlayerId) {
                this.peers.set(p.playerId, p);
              }
            }
            this.emit();
          } else if (msg.type === 'player:joined') {
            const p = msg.player as RemoteCoopPlayer | undefined;
            if (p && p.playerId !== this.selfPlayerId) {
              this.peers.set(p.playerId, p);
              this.emit();
            }
          } else if (msg.type === 'player:snapshot') {
            const p = msg.player as RemoteCoopPlayer | undefined;
            if (p && p.playerId !== this.selfPlayerId) {
              this.peers.set(p.playerId, p);
            }
          } else if (msg.type === 'player:left') {
            const pid = String(msg.playerId || '');
            if (this.peers.delete(pid)) {
              this.emit();
            }
          } else if (msg.type === 'coop:ability') {
            this.callbacks.onRemoteAbility?.({
              playerId: String(msg.playerId || ''),
              ability: String(msg.ability || 'dash'),
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              angle: Number(msg.angle) || 0,
            });
          } else if (msg.type === 'coop:assist_dna') {
            this.callbacks.onAssistDna?.({
              fromName: String(msg.fromName || 'Союзник'),
              dnaBonus: Number(msg.dnaBonus) || 8,
              biomassBonus: Number(msg.biomassBonus) || 10,
            });
          } else if (msg.type === 'coop:ping') {
            this.callbacks.onRemotePing?.({
              fromName: String(msg.fromName || 'Союзник'),
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
            });
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (this.shouldReconnect && this.roomCode) {
          this.status = 'connecting';
          this.emit();
          this.reconnectTimer = window.setTimeout(() => {
            if (this.shouldReconnect) this.openSocket();
          }, 2200);
        } else {
          this.status = 'offline';
          this.emit();
        }
      };

      ws.onerror = () => {
        this.errorMessage = 'Разрыв соединения с комнатой кооператива';
        this.emit();
      };
    } catch {
      this.status = 'error';
      this.errorMessage = 'Не удалось открыть WebSocket соединение';
      this.emit();
    }
  }

  public sendSnapshot(payload: {
    speciesName: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    radius: number;
    hp: number;
    maxHp: number;
    sizeTier: number;
    dna: number;
    biteAnim: number;
    isDashing: boolean;
    morphology?: CellMorphology;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player:snapshot', ...payload }));
  }

  public sendAbility(ability: string, x: number, y: number, angle: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'coop:ability', ability, x, y, angle }));
  }

  public sendAssistDna(dnaBonus: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'coop:assist_dna', dnaBonus }));
  }

  public sendPing(x: number, y: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'coop:ping', x, y }));
  }

  public getPeersSnapshot(): RemoteCoopPlayer[] {
    return Array.from(this.peers.values());
  }

  public disconnect(emitState = true): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.roomCode = null;
    this.peers.clear();
    this.status = 'offline';
    this.errorMessage = null;
    if (emitState) this.emit();
  }
}
