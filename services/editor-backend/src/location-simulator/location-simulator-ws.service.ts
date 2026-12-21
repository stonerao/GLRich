import { Injectable, Logger } from '@nestjs/common';
import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Socket } from 'net';
import { URL } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { LocationSimulatorService } from './location-simulator.service';
import {
  CreateLocationSimulatorSessionDto,
  LocationSimulatorPushPoint,
  LocationSimulatorSnapshot,
} from './location-simulator.types';

type LocationWsClient = {
  ws: WebSocket;
  sessionId: string;
  unsubscribe: (() => void) | null;
};

@Injectable()
export class LocationSimulatorWsService {
  private readonly logger = new Logger(LocationSimulatorWsService.name);
  private readonly clients = new Set<LocationWsClient>();
  private wss: WebSocketServer | null = null;
  private initialized = false;

  constructor(private readonly locationSimulatorService: LocationSimulatorService) {}

  initialize(server: HttpServer, options?: { enabled?: boolean; path?: string }) {
    if (this.initialized) return;

    const enabled = options?.enabled ?? true;
    if (!enabled) {
      this.initialized = true;
      return;
    }

    const wsPath = options?.path || '/api/ws/location-simulator';
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
      const pathname = this.getPathname(req);
      if (pathname !== wsPath) return;

      this.wss?.handleUpgrade(req, socket, head, (ws) => {
        this.registerClient(req, ws);
      });
    });

    this.initialized = true;
    this.logger.log(`定位模拟 WS 已启用: ${wsPath}`);
  }

  private registerClient(req: IncomingMessage, ws: WebSocket) {
    const parsed = new URL(req.url || '', 'http://localhost');
    let sessionId = '';
    try {
      const requestedSessionId = parsed.searchParams.get('sessionId');
      sessionId = requestedSessionId
        ? this.locationSimulatorService.ensureSession(requestedSessionId).id
        : this.createDefaultSessionId();
    } catch (error) {
      this.safeSend(ws, {
        type: 'error',
        message: error instanceof Error ? error.message : '定位模拟会话初始化失败',
      });
      ws.close(1008, 'Invalid location simulator session');
      return;
    }

    const client: LocationWsClient = {
      ws,
      sessionId,
      unsubscribe: null,
    };

    this.clients.add(client);
    this.subscribeClient(client, sessionId);

    ws.on('message', (buffer) => this.handleClientMessage(client, buffer.toString()));
    ws.on('close', () => this.unregisterClient(client));
    ws.on('error', () => this.unregisterClient(client));
  }

  private handleClientMessage(client: LocationWsClient, text: string) {
    try {
      const message = JSON.parse(text);
      if (message?.type === 'subscribe' && typeof message.sessionId === 'string') {
        this.subscribeClient(client, message.sessionId);
        return;
      }

      if (message?.type === 'create') {
        const item = this.locationSimulatorService.createSession(
          (message.payload || {}) as CreateLocationSimulatorSessionDto,
        );
        this.subscribeClient(client, item.id);
        return;
      }

      if (message?.type === 'start') {
        this.locationSimulatorService.startSession(client.sessionId);
        return;
      }

      if (message?.type === 'stop') {
        this.locationSimulatorService.stopSession(client.sessionId);
      }
    } catch (error) {
      this.safeSend(client.ws, {
        type: 'error',
        message: error instanceof Error ? error.message : '定位模拟 WS 消息处理失败',
      });
    }
  }

  private subscribeClient(client: LocationWsClient, sessionId: string) {
    try {
      client.unsubscribe?.();
      client.sessionId = sessionId;
      client.unsubscribe = this.locationSimulatorService.subscribe(
        sessionId,
        (payload: LocationSimulatorSnapshot) => this.safeSend(client.ws, this.toPushPayload(payload)),
      );
    } catch (error) {
      this.safeSend(client.ws, {
        type: 'error',
        message: error instanceof Error ? error.message : `定位模拟会话不可用: ${sessionId}`,
      });
    }
  }

  private unregisterClient(client: LocationWsClient) {
    client.unsubscribe?.();
    client.unsubscribe = null;
    this.clients.delete(client);
  }

  private safeSend(ws: WebSocket, payload: unknown) {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(payload));
  }

  private toPushPayload(snapshot: LocationSimulatorSnapshot): LocationSimulatorPushPoint[] {
    const position = snapshot.position || { x: 0, y: 0, z: 0 };
    return [{
      id: snapshot.deviceId || snapshot.sessionId,
      name: snapshot.sessionName || snapshot.deviceId || snapshot.sessionId,
      x: this.toFiniteNumber(position.x),
      y: this.toFiniteNumber(position.y),
      z: this.toFiniteNumber(position.z),
    }];
  }

  private toFiniteNumber(value: unknown) {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : 0;
  }

  private createDefaultSessionId() {
    const existing = this.locationSimulatorService.listSessions()[0];
    if (existing) return existing.id;
    const session = this.locationSimulatorService.createSession({ autoStart: true });
    return session.id;
  }

  private getPathname(req: IncomingMessage): string {
    const parsed = new URL(req.url || '', 'http://localhost');
    return parsed.pathname;
  }
}
