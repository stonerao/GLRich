import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createServer as createHttpServer, type Server as HttpServer } from 'http';
import { createServer as createNetServer, type Server as NetServer } from 'net';
import websocketStream from 'websocket-stream';
import { MockDataService } from './mock-data.service';

@Injectable()
export class MockDataMqttService implements OnModuleDestroy {
  private readonly logger = new Logger(MockDataMqttService.name);
  private broker: any = null;
  private tcpServer: NetServer | null = null;
  private wsServer: HttpServer | null = null;
  private publishTimer: NodeJS.Timeout | null = null;
  private initialized = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly mockDataService: MockDataService,
  ) {}

  async initialize() {
    if (this.initialized) {
      return;
    }

    const configuredEnabled = this.configService.get<string>(
      'MOCK_DATA_MQTT_ENABLED',
    );
    if (configuredEnabled !== 'true') {
      this.initialized = true;
      return;
    }

    const tcpPort = Number(
      this.configService.get<string>('MOCK_DATA_MQTT_TCP_PORT') || 18883,
    );
    const wsPort = Number(
      this.configService.get<string>('MOCK_DATA_MQTT_WS_PORT') || 18884,
    );
    const wsPath =
      this.configService.get<string>('MOCK_DATA_MQTT_WS_PATH') || '/mqtt';
    const publishInterval = Math.max(
      500,
      Number(
        this.configService.get<string>('MOCK_DATA_MQTT_PUBLISH_MS') || 1000,
      ),
    );

    const aedesModule: any = await import('aedes');
    this.broker = await aedesModule.Aedes.createBroker();
    this.tcpServer = createNetServer(this.broker.handle);
    await new Promise<void>((resolve, reject) => {
      this.tcpServer?.once('error', reject);
      this.tcpServer?.listen(tcpPort, () => resolve());
    });

    this.wsServer = createHttpServer();
    websocketStream.createServer(
      {
        server: this.wsServer,
        path: wsPath,
      },
      this.broker.handle,
    );
    await new Promise<void>((resolve, reject) => {
      this.wsServer?.once('error', reject);
      this.wsServer?.listen(wsPort, () => resolve());
    });

    this.publishTimer = setInterval(() => {
      void this.publishAllScenarios();
    }, publishInterval);

    this.initialized = true;
    this.logger.log(
      `模拟数据 MQTT 已启用: tcp=${tcpPort}, ws=${wsPort}${wsPath}`,
    );
  }

  async onModuleDestroy() {
    if (this.publishTimer) {
      clearInterval(this.publishTimer);
      this.publishTimer = null;
    }

    if (this.tcpServer) {
      await new Promise<void>((resolve) => this.tcpServer?.close(() => resolve()));
      this.tcpServer = null;
    }

    if (this.wsServer) {
      await new Promise<void>((resolve) => this.wsServer?.close(() => resolve()));
      this.wsServer = null;
    }

    if (this.broker) {
      await new Promise<void>((resolve) => this.broker?.close(() => resolve()));
      this.broker = null;
    }
  }

  private async publishAllScenarios() {
    if (!this.broker) {
      return;
    }

    const scenarios = this.mockDataService.listScenarios();
    for (const scenario of scenarios) {
      const packets = this.mockDataService.createMqttPackets(scenario.id);
      for (const packet of packets) {
        await new Promise<void>((resolve, reject) => {
          this.broker?.publish(
            {
              topic: packet.topic,
              payload: JSON.stringify(packet.payload),
              qos: 0,
              retain: false,
            },
            (error) => {
              if (error) {
                reject(error);
                return;
              }
              resolve();
            },
          );
        });
      }
    }
  }
}
