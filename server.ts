import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface CoopPlayerState {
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
  morphology: unknown;
  updatedAt: number;
}

interface CoopRoom {
  code: string;
  createdAt: number;
  worldSeed: number;
  players: Map<string, CoopPlayerState>;
  sockets: Map<string, WebSocket>;
}

const rooms = new Map<string, CoopRoom>();

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `BIO-${suffix}`;
}

function getOrCreateRoom(code: string): CoopRoom {
  let room = rooms.get(code);
  if (!room) {
    let seed = 0;
    for (let i = 0; i < code.length; i++) {
      seed = (seed * 31 + code.charCodeAt(i)) >>> 0;
    }
    room = {
      code,
      createdAt: Date.now(),
      worldSeed: seed || 42071,
      players: new Map(),
      sockets: new Map(),
    };
    rooms.set(code, room);
  }
  return room;
}

function broadcastRoom(room: CoopRoom, payload: object, excludePlayerId?: string): void {
  const serialized = JSON.stringify(payload);
  for (const [pid, ws] of room.sockets.entries()) {
    if (pid === excludePlayerId) continue;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/coop/health', (_req, res) => {
    let totalPlayers = 0;
    for (const r of rooms.values()) {
      totalPlayers += r.players.size;
    }
    res.json({
      ok: true,
      rooms: rooms.size,
      players: totalPlayers,
    });
  });

  app.post('/api/coop/rooms', (_req, res) => {
    let code = generateRoomCode();
    while (rooms.has(code)) {
      code = generateRoomCode();
    }
    const room = getOrCreateRoom(code);
    res.json({
      roomCode: room.code,
      worldSeed: room.worldSeed,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/coop' });

  wss.on('connection', (ws) => {
    let joinedRoom: CoopRoom | null = null;
    let currentPlayerId: string | null = null;

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;

      if (type === 'room:join') {
        const requestedCode = sanitizeRoomCode(msg.roomCode) || generateRoomCode();
        const playerId =
          typeof msg.playerId === 'string' && msg.playerId.length > 0
            ? msg.playerId.slice(0, 36)
            : `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

        // Leave previous room cleanly if already joined
        if (joinedRoom && currentPlayerId) {
          joinedRoom.players.delete(currentPlayerId);
          joinedRoom.sockets.delete(currentPlayerId);
          broadcastRoom(joinedRoom, { type: 'player:left', playerId: currentPlayerId });
          if (joinedRoom.players.size === 0) rooms.delete(joinedRoom.code);
        }

        const room = getOrCreateRoom(requestedCode);
        joinedRoom = room;
        currentPlayerId = playerId;

        const initialPlayer: CoopPlayerState = {
          playerId,
          speciesName:
            typeof msg.speciesName === 'string' && msg.speciesName.trim()
              ? msg.speciesName.trim().slice(0, 24)
              : 'Акваспора',
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          vx: 0,
          vy: 0,
          angle: Number(msg.angle) || 0,
          radius: Math.max(12, Math.min(240, Number(msg.radius) || 24)),
          hp: Number(msg.hp) || 84,
          maxHp: Number(msg.maxHp) || 84,
          sizeTier: Math.max(1, Math.min(8, Number(msg.sizeTier) || 1)),
          dna: Number(msg.dna) || 35,
          biteAnim: 0,
          isDashing: false,
          morphology: msg.morphology ?? null,
          updatedAt: Date.now(),
        };

        room.players.set(playerId, initialPlayer);
        room.sockets.set(playerId, ws);

        // Send authoritative room state snapshot to the newly joined player
        ws.send(
          JSON.stringify({
            type: 'room:state',
            roomCode: room.code,
            worldSeed: room.worldSeed,
            selfPlayerId: playerId,
            players: Array.from(room.players.values()),
          })
        );

        // Broadcast join event to existing teammates
        broadcastRoom(
          room,
          {
            type: 'player:joined',
            player: initialPlayer,
          },
          playerId
        );
        return;
      }

      if (!joinedRoom || !currentPlayerId) return;

      if (type === 'player:snapshot') {
        const existing = joinedRoom.players.get(currentPlayerId);
        if (!existing) return;

        existing.x = Number(msg.x) || existing.x;
        existing.y = Number(msg.y) || existing.y;
        existing.vx = Number(msg.vx) || 0;
        existing.vy = Number(msg.vy) || 0;
        existing.angle = Number(msg.angle) || 0;
        existing.radius = Math.max(12, Math.min(260, Number(msg.radius) || existing.radius));
        existing.hp = Math.max(0, Number(msg.hp) || 0);
        existing.maxHp = Math.max(1, Number(msg.maxHp) || existing.maxHp);
        existing.sizeTier = Math.max(1, Math.min(8, Number(msg.sizeTier) || existing.sizeTier));
        existing.dna = Math.max(0, Number(msg.dna) || 0);
        existing.biteAnim = Number(msg.biteAnim) || 0;
        existing.isDashing = Boolean(msg.isDashing);
        if (typeof msg.speciesName === 'string' && msg.speciesName.trim()) {
          existing.speciesName = msg.speciesName.trim().slice(0, 24);
        }
        if (msg.morphology) {
          existing.morphology = msg.morphology;
        }
        existing.updatedAt = Date.now();

        broadcastRoom(
          joinedRoom,
          {
            type: 'player:snapshot',
            player: existing,
          },
          currentPlayerId
        );
      } else if (type === 'coop:ability') {
        broadcastRoom(
          joinedRoom,
          {
            type: 'coop:ability',
            playerId: currentPlayerId,
            ability: typeof msg.ability === 'string' ? msg.ability : 'dash',
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            angle: Number(msg.angle) || 0,
          },
          currentPlayerId
        );
      } else if (type === 'coop:assist_dna') {
        const dnaBonus = Math.max(2, Math.min(60, Math.round(Number(msg.dnaBonus) || 8)));
        const sourceName =
          joinedRoom.players.get(currentPlayerId)?.speciesName ?? 'Союзник';
        broadcastRoom(
          joinedRoom,
          {
            type: 'coop:assist_dna',
            fromPlayerId: currentPlayerId,
            fromName: sourceName,
            dnaBonus,
            biomassBonus: Math.round(dnaBonus * 1.15),
          },
          currentPlayerId
        );
      } else if (type === 'coop:ping') {
        const sourceName =
          joinedRoom.players.get(currentPlayerId)?.speciesName ?? 'Союзник';
        broadcastRoom(
          joinedRoom,
          {
            type: 'coop:ping',
            fromPlayerId: currentPlayerId,
            fromName: sourceName,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
          },
          currentPlayerId
        );
      }
    });

    ws.on('close', () => {
      if (joinedRoom && currentPlayerId) {
        joinedRoom.players.delete(currentPlayerId);
        joinedRoom.sockets.delete(currentPlayerId);
        broadcastRoom(joinedRoom, {
          type: 'player:left',
          playerId: currentPlayerId,
        });
        if (joinedRoom.players.size === 0) {
          rooms.delete(joinedRoom.code);
        }
      }
    });
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BIOGENESIS server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
