import { Injectable, Logger } from '@nestjs/common';
import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Socket } from 'net';
import { URL } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { MockDataService } from './mock-data.service';

interface MockWsClient {
  ws: WebSocket;
  scenarioId: string;
  timer: NodeJS.Timeout | null;
}

@Injectable()
export class MockDataWsService {
  private readonly logger = new Logger(MockDataWsService.name);
  private readonly clients = new Set<MockWsClient>();
  private wss: WebSocketServer | null = null;
  private initialized = false;

  constructor(private readonly mockDataService: MockDataService) {}

  initialize(server: HttpServer, options?: { enabled?: boolean; path?: string }) {
    if (this.initialized) {
      return;
    }

    const enabled = options?.enabled ?? true;
    if (!enabled) {
      this.initialized = true;
      return;
    }

    const wsPath = options?.path || '/api/ws/mock-data';
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
      const pathname = this.getPathname(req);
      if (pathname !== wsPath) {
        return;
      }

      this.wss?.handleUpgrade(req, socket, head, (ws) => {
        this.registerClient(req, ws);
      });
    });

    this.initialized = true;
    this.logger.log(`模拟数据 WS 已启用: ${wsPath}`);
  }

  private registerClient(req: IncomingMessage, ws: WebSocket) {
    const parsed = new URL(req.url || '', 'http://localhost');
    const scenarioId =
      parsed.searchParams.get('scenarioId') ||
      this.mockDataService.listScenarios()[0]?.id ||
      'numeric-dashboard';
    const intervalMs = Math.max(
      500,
      Number(parsed.searchParams.get('intervalMs') || 1000),
    );

    const client: MockWsClient = {
      ws,
      scenarioId,
      timer: null,
    };
    this.clients.add(client);

    const sendPayload = () => {
      if (ws.readyState !== WebSocket.OPEN) {
        return;
      }

      const payload = this.mockDataService.createChannelPayload(
        client.scenarioId,
        'websocket',
        {
          intervalMs,
        },
      );
      ws.send(JSON.stringify(payload));
    };

    sendPayload();
    client.timer = setInterval(sendPayload, intervalMs);

    ws.on('message', (buffer) => {
      try {
        const text = buffer.toString();
        const message = JSON.parse(text);
        if (message?.type === 'subscribe' && typeof message.scenarioId === 'string') {
          client.scenarioId = message.scenarioId;
          sendPayload();
        }
      } catch {
        return;
      }
    });

    ws.on('close', () => this.unregisterClient(client));
    ws.on('error', () => this.unregisterClient(client));
  }

  private unregisterClient(client: MockWsClient) {
    if (client.timer) {
      clearInterval(client.timer);
      client.timer = null;
    }
    this.clients.delete(client);
  }

  private getPathname(req: IncomingMessage): string {
    const parsed = new URL(req.url || '', 'http://localhost');
    return parsed.pathname;
  }
}
