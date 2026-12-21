export type MockScenarioCategory = 'numeric' | 'chart' | 'three';

export interface MockScenarioDescriptor {
  id: string;
  name: string;
  category: MockScenarioCategory;
  description: string;
  channels: Array<'get' | 'post' | 'websocket' | 'mqtt'>;
}

export interface MockScenarioRequestOptions {
  now?: number;
  limit?: number;
  intervalMs?: number;
  page?: number;
  pageSize?: number;
}

export interface MockScenarioSnapshot {
  scenarioId: string;
  category: MockScenarioCategory;
  name: string;
  ts: string;
  data: Record<string, any>;
}

export interface MockMqttPacket {
  topic: string;
  payload: Record<string, any>;
}
