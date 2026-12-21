import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Socket } from 'net';
import { WebSocketServer, WebSocket } from 'ws';
import type { RawData } from 'ws';
import { URL } from 'url';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectShare } from '../../project-shares/entities/project-share.entity';
import {
  assertShareRead,
  hashShareToken,
  hasShareCredential,
} from '../../project-shares/access';
import { ProjectsService } from '../../projects/projects.service';
import type { RemoteControlMessage } from './api-compat-remote-control.service';
import { AuthService, type AuthTokenPayload } from '../../auth/auth.service';

type RemoteControlRoom = {
  clients: Set<WebSocket>;
  shareMode: boolean;
  idleTimeoutMs: number;
  lastDisplayActivity: number;
  lastControlActivity: number;
  releaseTimer?: NodeJS.Timeout;
  authorizationTimer?: NodeJS.Timeout;
};

type ShareSubscription = {
  shareCode: string;
  releaseId: string;
  tokenHash?: string;
};

type ProjectSubscription = { projectId: string; token: string };

type RemoteControlConnection = {
  roomKey: string;
  projectId: string;
  shareMode: boolean;
  idleTimeoutMs: number;
  role: 'display' | 'control';
  share?: ShareSubscription;
  project?: ProjectSubscription;
};

@Injectable()
export class ApiCompatRemoteControlChannelService {
  private readonly defaultDemoIdleTimeoutMs = 60 * 60 * 1000;
  private readonly minDemoIdleTimeoutMs = 60 * 1000;
  private readonly maxDemoIdleTimeoutMs = 24 * 60 * 60 * 1000;
  private readonly logger = new Logger(
    ApiCompatRemoteControlChannelService.name,
  );
  private readonly rooms = new Map<string, RemoteControlRoom>();
  private readonly clientRoles = new WeakMap<WebSocket, 'display' | 'control'>();
  private readonly shareSubscriptions = new WeakMap<
    WebSocket,
    ShareSubscription
  >();
  private readonly projectSubscriptions = new WeakMap<
    WebSocket,
    ProjectSubscription
  >();
  private wss: WebSocketServer | null = null;
  private initialized = false;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly projectsService: ProjectsService,
    private readonly authService: AuthService,
    @InjectRepository(ProjectShare)
    private readonly shareRepository: Repository<ProjectShare>,
  ) {}

  initialize(
    server: HttpServer,
    options?: { enabled?: boolean; path?: string },
  ) {
    if (this.initialized) {
      return;
    }

    const enabled = options?.enabled ?? true;
    if (!enabled) {
      this.initialized = true;
      this.logger.log('远控 WS 通道桥接已禁用');
      return;
    }

    const wsPath = options?.path || '/api/ws/remote-control';
    this.wss = new WebSocketServer({ noServer: true });

    server.on(
      'upgrade',
      (req: IncomingMessage, socket: Socket, head: Buffer) => {
        const handleUpgrade = async () => {
          const pathname = this.getPathname(req);
          if (pathname !== wsPath) {
            return;
          }

          const room = this.getRoomFromRequest(req);
          if (!room.roomKey) {
            socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
            socket.destroy();
            return;
          }

          let authorized: boolean;
          if (room.share) {
            const share = await this.shareRepository.findOneBy({
              shareCode: room.share.shareCode,
            });
            authorized = this.canReadShare(share, room.share.tokenHash);
            if (authorized) room.share.releaseId = share!.releaseId;
          } else {
            room.project = { projectId: room.projectId, token: this.getToken(req) };
            authorized = await this.authorize(req, room.projectId);
          }
          if (!authorized) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
          }

          this.wss?.handleUpgrade(req, socket, head, (ws) => {
            this.registerClient(room, ws);
          });
        };

        void handleUpgrade().catch(() => {
          socket.destroy();
        });
      },
    );

    this.initialized = true;
    this.logger.log(`远控 WS 通道桥接已启用: ${wsPath}`);
  }

  async publish(message: RemoteControlMessage): Promise<{ delivered: number }> {
    const roomKey = this.getMessageRoomKey(message);
    if (message.shareCode && message.demoSessionId) {
      this.touchControlActivity(roomKey, message.demoIdleTimeoutMs);
    }

    const room = this.rooms.get(roomKey);
    if (!room || room.clients.size === 0) {
      return { delivered: 0 };
    }

    const payload = JSON.stringify({ type: 'command', data: message });
    const share =
      room.shareMode && message.shareCode
        ? await this.shareRepository.findOneBy({ shareCode: message.shareCode })
        : null;
    let delivered = 0;
    const clients = room.shareMode
      ? [...room.clients]
      : await this.authorizedProjectClients(roomKey, room);

    clients.forEach((client) => {
      if (room.shareMode) {
        const subscription = this.shareSubscriptions.get(client);
        if (
          !subscription ||
          subscription.releaseId !== share?.releaseId ||
          !this.canReadShare(share, subscription.tokenHash)
        ) {
          client.close(1008, 'Share access revoked');
          return;
        }
        if (message.releaseId !== share?.releaseId) return;
      }
      const role = this.clientRoles.get(client);
      if (
        room.clients.has(client) &&
        client.readyState === WebSocket.OPEN &&
        (!room.shareMode || role !== 'control')
      ) {
        client.send(payload);
        delivered += 1;
      }
    });

    return { delivered };
  }

  private registerClient(roomInfo: RemoteControlConnection, ws: WebSocket) {
    const room = this.getOrCreateRoom(roomInfo);
    room.clients.add(ws);
    this.clientRoles.set(ws, roomInfo.role);
    if (roomInfo.share) this.shareSubscriptions.set(ws, roomInfo.share);
    if (roomInfo.project) this.projectSubscriptions.set(ws, roomInfo.project);

    if (room.shareMode) {
      if (roomInfo.role === 'control') {
        this.touchControlActivity(roomInfo.roomKey, roomInfo.idleTimeoutMs);
      } else {
        this.touchDisplayActivity(roomInfo.roomKey, roomInfo.idleTimeoutMs);
      }

    } else if (!room.authorizationTimer) {
      this.scheduleProjectAuthorization(roomInfo.roomKey, room);
    }

    ws.on('message', (data) => {
      void this.handleClientMessage(roomInfo.roomKey, data, ws).catch(() => {
        ws.close(1011, 'Channel validation unavailable');
      });
    });

    ws.on('close', () => {
      this.unregisterClient(roomInfo.roomKey, ws);
    });

    ws.on('error', () => {
      this.unregisterClient(roomInfo.roomKey, ws);
    });
  }

  private unregisterClient(roomKey: string, ws: WebSocket) {
    this.projectSubscriptions.delete(ws);
    this.shareSubscriptions.delete(ws);
    this.clientRoles.delete(ws);
    const room = this.rooms.get(roomKey);
    if (!room) {
      return;
    }

    room.clients.delete(ws);
    if (room.clients.size === 0) {
      this.clearReleaseTimer(room);
      if (room.authorizationTimer) clearTimeout(room.authorizationTimer);
      this.rooms.delete(roomKey);
    }
  }

  private getPathname(req: IncomingMessage): string {
    const parsed = new URL(req.url || '', 'http://localhost');
    return parsed.pathname;
  }

  private getProjectId(req: IncomingMessage): string {
    const parsed = new URL(req.url || '', 'http://localhost');
    return parsed.searchParams.get('projectId') || '';
  }

  private getRoomFromRequest(req: IncomingMessage): RemoteControlConnection {
    const parsed = new URL(req.url || '', 'http://localhost');
    const shareCode = parsed.searchParams.get('shareCode') || '';
    const demoSessionId = parsed.searchParams.get('demoSessionId') || '';
    const role =
      parsed.searchParams.get('role') === 'control' ? 'control' : 'display';
    if (shareCode && demoSessionId) {
      return {
        roomKey: this.buildShareRoomKey(shareCode, demoSessionId),
        projectId: '',
        shareMode: true,
        idleTimeoutMs: this.getIdleTimeoutFromSearchParams(parsed.searchParams),
        role,
        share: {
          shareCode,
          releaseId: '',
          tokenHash: hashShareToken(
            parsed.searchParams.get('shareToken') || '',
          ),
        },
      };
    }

    const projectId = this.getProjectId(req);
    return {
      roomKey: projectId,
      projectId,
      shareMode: false,
      idleTimeoutMs: this.defaultDemoIdleTimeoutMs,
      role: 'display',
    };
  }

  private getMessageRoomKey(message: RemoteControlMessage) {
    if (message.shareCode && message.demoSessionId) {
      return this.buildShareRoomKey(message.shareCode, message.demoSessionId);
    }
    return message.projectId;
  }

  private buildShareRoomKey(shareCode: string, demoSessionId: string) {
    return `share:${shareCode}:${demoSessionId}`;
  }

  private getOrCreateRoom(roomInfo: {
    roomKey: string;
    shareMode: boolean;
    idleTimeoutMs: number;
  }) {
    const existing = this.rooms.get(roomInfo.roomKey);
    if (existing) {
      existing.idleTimeoutMs = this.normalizeIdleTimeoutMs(roomInfo.idleTimeoutMs);
      return existing;
    }

    const now = Date.now();
    const room: RemoteControlRoom = {
      clients: new Set<WebSocket>(),
      shareMode: roomInfo.shareMode,
      idleTimeoutMs: this.normalizeIdleTimeoutMs(roomInfo.idleTimeoutMs),
      lastDisplayActivity: now,
      lastControlActivity: now,
    };
    this.rooms.set(roomInfo.roomKey, room);
    if (room.shareMode) {
      this.scheduleIdleRelease(roomInfo.roomKey);
    }
    return room;
  }

  private async handleClientMessage(
    roomKey: string,
    data: RawData,
    client: WebSocket,
  ) {
    let message: { type?: string; demoIdleTimeoutMs?: unknown };
    try {
      const text = typeof data === 'string' ? data : data.toString();
      message = JSON.parse(text) as typeof message;
    } catch {
      return;
    }
    if (message?.type !== 'activity') return;
    const room = this.rooms.get(roomKey);
    if (!room) return;
    if (!room.shareMode) {
      await this.authorizedProjectClients(roomKey, room);
      return;
    }
    const subscription = this.shareSubscriptions.get(client);
    const share =
      subscription &&
      (await this.shareRepository.findOneBy({
        shareCode: subscription.shareCode,
      }));
    if (
      !subscription ||
      subscription.releaseId !== share?.releaseId ||
      !this.canReadShare(share || null, subscription.tokenHash)
    ) {
      client.close(1008, 'Share access revoked');
      return;
    }
    const timeoutMs = this.normalizeIdleTimeoutMs(message.demoIdleTimeoutMs);
    if (this.clientRoles.get(client) === 'control')
      this.touchControlActivity(roomKey, timeoutMs);
    else this.touchDisplayActivity(roomKey, timeoutMs);
  }

  private canReadShare(share: ProjectShare | null, tokenHash?: string) {
    // 长连接绑定已登记访问凭据，开放分享也能在配置变更后撤销旧订阅。
    if (!share || !hasShareCredential(share, tokenHash, true)) return false;
    try {
      assertShareRead(share, tokenHash);
      return true;
    } catch {
      return false;
    }
  }

  private touchDisplayActivity(roomKey: string, idleTimeoutMs?: number) {
    const room = this.rooms.get(roomKey);
    if (!room || !room.shareMode) return;
    room.lastDisplayActivity = Date.now();
    if (idleTimeoutMs) {
      room.idleTimeoutMs = this.normalizeIdleTimeoutMs(idleTimeoutMs);
    }
    this.scheduleIdleRelease(roomKey);
  }

  private touchControlActivity(roomKey: string, idleTimeoutMs?: number) {
    const room = this.rooms.get(roomKey);
    if (!room || !room.shareMode) return;
    room.lastControlActivity = Date.now();
    if (idleTimeoutMs) {
      room.idleTimeoutMs = this.normalizeIdleTimeoutMs(idleTimeoutMs);
    }
    this.scheduleIdleRelease(roomKey);
  }

  private scheduleIdleRelease(roomKey: string) {
    const room = this.rooms.get(roomKey);
    if (!room || !room.shareMode) return;

    this.clearReleaseTimer(room);
    const now = Date.now();
    const releaseAt = Math.max(
      room.lastDisplayActivity + room.idleTimeoutMs,
      room.lastControlActivity + room.idleTimeoutMs,
    );
    const delay = Math.max(1000, releaseAt - now);
    room.releaseTimer = setTimeout(() => {
      this.releaseIfIdle(roomKey);
    }, delay);
  }

  private releaseIfIdle(roomKey: string) {
    const room = this.rooms.get(roomKey);
    if (!room || !room.shareMode) return;

    const now = Date.now();
    const displayIdle = now - room.lastDisplayActivity >= room.idleTimeoutMs;
    const controlIdle = now - room.lastControlActivity >= room.idleTimeoutMs;
    if (!displayIdle || !controlIdle) {
      this.scheduleIdleRelease(roomKey);
      return;
    }

    const payload = JSON.stringify({
      type: 'released',
      reason: 'IDLE_TIMEOUT',
      data: { idleTimeoutMs: room.idleTimeoutMs },
    });

    room.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
        client.close(4000, 'IDLE_TIMEOUT');
      }
    });

    this.clearReleaseTimer(room);
    this.rooms.delete(roomKey);
  }

  private clearReleaseTimer(room: RemoteControlRoom) {
    if (room.releaseTimer) {
      clearTimeout(room.releaseTimer);
      room.releaseTimer = undefined;
    }
  }

  private getIdleTimeoutFromSearchParams(params: URLSearchParams) {
    const fromMs = params.get('demoIdleTimeoutMs');
    if (fromMs) {
      return this.normalizeIdleTimeoutMs(Number(fromMs));
    }
    const fromMinutes = params.get('demoIdleTimeoutMinutes');
    if (fromMinutes) {
      return this.normalizeIdleTimeoutMs(Number(fromMinutes) * 60 * 1000);
    }
    return this.defaultDemoIdleTimeoutMs;
  }

  private normalizeIdleTimeoutMs(value: unknown) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      return this.defaultDemoIdleTimeoutMs;
    }
    return Math.min(
      this.maxDemoIdleTimeoutMs,
      Math.max(this.minDemoIdleTimeoutMs, Math.round(numeric)),
    );
  }

  private async authorize(
    req: IncomingMessage,
    projectId: string,
  ): Promise<boolean> {
    const userId = await this.projectPrincipal(this.getToken(req));
    if (!userId) return false;
    const project = await this.projectsService.findAccessSummary(projectId);
    return Boolean(
      project && await this.projectsService.getCurrentUserPermission(project, userId),
    );
  }

  private async projectPrincipal(token: string): Promise<string | null> {
    if (!token) return null;
    let payload: AuthTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AuthTokenPayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      return null;
    }
    try {
      const user = await this.authService.validateUser(payload);
      return user.status === 1 ? user.id : null;
    } catch (error) {
      if (error instanceof UnauthorizedException) return null;
      throw error;
    }
  }

  private async authorizedProjectClients(roomKey: string, room: RemoteControlRoom) {
    const principals = new Map<string, Promise<string | null>>();
    const identities = await Promise.all(
      [...room.clients].map(async (client) => {
        const subscription = this.projectSubscriptions.get(client);
        if (!subscription || subscription.projectId !== roomKey) {
          return { client, userId: null };
        }
        let principal = principals.get(subscription.token);
        if (!principal) {
          principal = this.projectPrincipal(subscription.token);
          principals.set(subscription.token, principal);
        }
        return { client, userId: await principal };
      }),
    );
    const project = await this.projectsService.findAccessSummary(roomKey);
    const permissions = new Map<string, Promise<unknown>>();
    const allowed = await Promise.all(identities.map(async ({ userId }) => {
      if (!project || !userId) return false;
      let permission = permissions.get(userId);
      if (!permission) {
        permission = this.projectsService.getCurrentUserPermission(project, userId);
        permissions.set(userId, permission);
      }
      return Boolean(await permission);
    }));
    return identities
      .filter(({ client }, index) => {
        if (!allowed[index]) {
          client.close(1008, 'Project access revoked');
          return false;
        }
        return room.clients.has(client) && client.readyState === WebSocket.OPEN;
      })
      .map(({ client }) => client);
  }

  private scheduleProjectAuthorization(roomKey: string, room: RemoteControlRoom) {
    room.authorizationTimer = setTimeout(() => {
      room.authorizationTimer = undefined;
      void this.authorizedProjectClients(roomKey, room)
        .catch(() => {
          room.clients.forEach((client) => client.close(1011, 'Project validation unavailable'));
        })
        .finally(() => {
          if (this.rooms.get(roomKey) === room && room.clients.size) {
            this.scheduleProjectAuthorization(roomKey, room);
          }
        });
    }, 30000);
    room.authorizationTimer.unref();
  }

  private getToken(req: IncomingMessage): string {
    const parsed = new URL(req.url || '', 'http://localhost');
    const queryToken = parsed.searchParams.get('token');
    if (queryToken) {
      return queryToken;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return '';
    }

    if (authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }

    return '';
  }
}
