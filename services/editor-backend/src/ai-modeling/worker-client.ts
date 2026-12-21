import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface WorkerTaskResult {
  success?: boolean;
  message?: string;
  error?: string;
  task_id?: string;
  status?: string;
  stage?: string;
  progress?: number | Record<string, unknown>;
  preview_url?: string;
  model_url?: string;
  blend_url?: string;
  manifest_url?: string;
  metrics?: Record<string, unknown>;
  result?: Record<string, unknown>;
}

@Injectable()
export class BlenderWorkerClient {
  private readonly logger = new Logger(BlenderWorkerClient.name);
  private readonly baseUrl: string;
  private readonly internalToken: string;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = (
      this.configService.get<string>('SERVER_MODEL_TARGET') ||
      process.env.SERVER_MODEL_TARGET ||
      'http://127.0.0.1:8000'
    ).replace(/\/$/, '');
    this.internalToken =
      this.configService.get<string>('AI_MODELING_INTERNAL_TOKEN') ||
      process.env.AI_MODELING_INTERNAL_TOKEN ||
      '';
  }

  async createTask(
    payload: Record<string, unknown>,
  ): Promise<WorkerTaskResult> {
    return this.request('/api/ai-modeling/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getTask(taskId: string): Promise<WorkerTaskResult> {
    return this.request(`/api/ai-modeling/tasks/${encodeURIComponent(taskId)}`);
  }

  async cancelTask(taskId: string): Promise<WorkerTaskResult> {
    return this.request(
      `/api/ai-modeling/tasks/${encodeURIComponent(taskId)}/cancel`,
      {
        method: 'POST',
      },
    );
  }

  async downloadArtifact(
    url: string,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    const response = await this.fetchWithTimeout(
      this.resolveUrl(url),
      {},
      Number(process.env.AI_MODELING_ARTIFACT_TIMEOUT_MS || 300_000),
    );
    if (!response.ok) {
      throw new ServiceUnavailableException(
        `下载 Blender 产物失败: ${response.status}`,
      );
    }
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType:
        response.headers.get('content-type') || 'application/octet-stream',
    };
  }

  private async request(
    path: string,
    init: RequestInit = {},
  ): Promise<WorkerTaskResult> {
    try {
      const response = await this.fetchWithTimeout(this.resolveUrl(path), {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(this.internalToken
            ? { 'X-AI-Modeling-Token': this.internalToken }
            : {}),
          ...(init.headers || {}),
        },
      });
      const payload = (await response
        .json()
        .catch(() => ({}))) as WorkerTaskResult;
      if (!response.ok) {
        throw new ServiceUnavailableException(
          payload.error ||
            payload.message ||
            `Blender Worker 请求失败: ${response.status}`,
        );
      }
      return payload;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.warn(
        `Blender Worker 不可用: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException(
        'Blender Worker 暂时不可用，请检查 servermodel 服务',
      );
    }
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit = {},
    timeoutMs = 20_000,
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  private resolveUrl(path: string) {
    if (/^https?:\/\//i.test(path)) return path;
    return `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }
}
