import {
  ConflictException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import COS from 'cos-nodejs-sdk-v5';
import { createHash } from 'node:crypto';
import { Model } from '../entities/model.entity';

export type ModelFile = { name: string; body: Buffer; contentType: string };
type StorageLocation = { provider: 'cos'; prefix: string };

@Injectable()
export class CosModelStorage {
  readonly enabled = Boolean(process.env.COS_BUCKET);
  readonly root = (process.env.COS_KEY_PREFIX || 'w3d').replace(/\/+$/, '');
  readonly namespace = process.env.COS_PROJECT_NAMESPACE || '';
  private readonly bucket = process.env.COS_BUCKET || '';
  private readonly region = process.env.COS_REGION || '';
  private readonly client: COS;
  private readonly metadataCache = new Map<
    string,
    { etag: string; value: unknown }
  >();

  constructor() {
    if (
      this.enabled &&
      (!this.region ||
        !process.env.COS_SECRET_ID ||
        !process.env.COS_SECRET_KEY ||
        !/^[a-zA-Z0-9_-]+$/.test(this.namespace))
    ) {
      throw new Error(
        'COS 需要配置 COS_REGION、COS_SECRET_ID、COS_SECRET_KEY 和独立的 COS_PROJECT_NAMESPACE',
      );
    }
    this.client = new COS({
      SecretId: process.env.COS_SECRET_ID || '',
      SecretKey: process.env.COS_SECRET_KEY || '',
      Protocol: 'https:',
    });
  }

  private base() {
    return { Bucket: this.bucket, Region: this.region };
  }

  private async request<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      // SDK 错误对象含请求凭据，不把原始对象交给异常日志。
      throw new ServiceUnavailableException(
        `COS 请求失败 (${(error as { code?: string }).code || 'REQUEST_FAILED'})`,
      );
    }
  }

  private async json<T>(key: string, etag?: string): Promise<T | null> {
    const cached = this.metadataCache.get(key);
    if (etag && cached?.etag === etag) return cached.value as T;
    return this.request(async () => {
      try {
        const result = await this.client.getObject({
          ...this.base(),
          Key: key,
        });
        const value = JSON.parse(result.Body.toString('utf8')) as T;
        if (etag) this.metadataCache.set(key, { etag: result.ETag, value });
        return value;
      } catch (error: unknown) {
        if ((error as { statusCode?: number }).statusCode === 404) return null;
        throw error;
      }
    });
  }

  private catalogKey(id: string) {
    return `${this.root}/public/catalog/${id}.json`;
  }
  private deletedKey(id: string) {
    return `${this.root}/public/deleted/${id}.json`;
  }

  private async objects(prefix: string): Promise<COS.CosObject[]> {
    return this.request(async () => {
      const objects: COS.CosObject[] = [];
      let marker: string | undefined;
      do {
        const page = await this.client.getBucket({
          ...this.base(),
          Prefix: prefix,
          Marker: marker,
          MaxKeys: 1000,
        });
        objects.push(...page.Contents);
        marker = page.IsTruncated === 'true' ? page.NextMarker : undefined;
      } while (marker);
      return objects;
    });
  }

  async keys(prefix: string) {
    return (await this.objects(prefix)).map((item) => item.Key);
  }

  private async importedModels() {
    const objects = await this.objects(`${this.root}/public/imports/`);
    objects.sort(
      (a, b) =>
        a.LastModified.localeCompare(b.LastModified) ||
        a.Key.localeCompare(b.Key),
    );
    const models = new Map<string, Model>();
    for (const object of objects) {
      for (const model of (await this.json<Model[]>(object.Key, object.ETag)) ||
        []) {
        if (!models.has(model.id)) models.set(model.id, model);
      }
    }
    return models;
  }

  async publicDeleted(id: string) {
    return Boolean(await this.json(this.deletedKey(id)));
  }

  async publicModel(id: string): Promise<Model | null> {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) return null;
    const [model, deleted] = await Promise.all([
      this.json<Model>(this.catalogKey(id)),
      this.publicDeleted(id),
    ]);
    if (deleted) return null;
    return (
      model || structuredClone((await this.importedModels()).get(id) || null)
    );
  }

  async publicModels(): Promise<Model[]> {
    const [models, overrides, deleted] = await Promise.all([
      this.importedModels(),
      this.objects(`${this.root}/public/catalog/`),
      this.keys(`${this.root}/public/deleted/`),
    ]);
    const removed = new Set(
      deleted.map((key) =>
        key
          .split('/')
          .pop()
          ?.replace(/\.json$/, ''),
      ),
    );
    for (let offset = 0; offset < overrides.length; offset += 12) {
      const batch = await Promise.all(
        overrides
          .slice(offset, offset + 12)
          .map((item) => this.json<Model>(item.Key, item.ETag)),
      );
      for (const model of batch) if (model) models.set(model.id, model);
    }
    return structuredClone(
      [...models.values()].filter((model) => !removed.has(model.id)),
    );
  }

  private modelRoot(model: Model) {
    const owner =
      model.scope === 'public' ? 'public' : `projects/${this.namespace}`;
    return `${this.root}/${owner}/files/${model.id}/`;
  }

  location(model: Model, token: string): StorageLocation {
    return { provider: 'cos', prefix: this.modelRoot(model) + token + '/' };
  }

  async upload(model: Model, token: string, files: ModelFile[]) {
    const location = this.location(model, token);
    model.fileDetails = { ...model.fileDetails, storage: location };
    for (const file of files) {
      await this.request(() =>
        this.client.putObject({
          ...this.base(),
          Key: location.prefix + file.name,
          Body: file.body,
          ContentLength: file.body.length,
          ContentType: file.contentType,
        }),
      );
    }
  }

  async publish(model: Model) {
    if (model.scope !== 'public') return;
    if (await this.publicDeleted(model.id))
      throw new ConflictException('该公共模型已被删除');
    const fileDetails = { ...(model.fileDetails || {}) } as Record<
      string,
      unknown
    >;
    delete fileDetails.releasePins;
    delete fileDetails.deleting;
    await this.request(() =>
      this.client.putObject({
        ...this.base(),
        Key: this.catalogKey(model.id),
        Body: Buffer.from(JSON.stringify({ ...model, fileDetails })),
        ContentType: 'application/json',
      }),
    );
  }

  async importPublic(models: Model[]) {
    if (!models.length) return;
    // 导入包不可变，交互修改写单独记录；重跑迁移不会覆盖用户改名或删除。
    const body = Buffer.from(JSON.stringify(models));
    const hash = createHash('sha256').update(body).digest('hex');
    await this.request(() =>
      this.client.putObject({
        ...this.base(),
        Key: `${this.root}/public/imports/${hash}.json`,
        Body: body,
        ContentType: 'application/json',
      }),
    );
  }

  objectKey(model: Model, filename: string): string {
    const storage = model.fileDetails?.storage as StorageLocation | undefined;
    const legacy =
      model.scope === 'public' &&
      storage?.prefix === `${this.root}/legacy/models/${model.id}/`;
    if (
      storage?.provider !== 'cos' ||
      (!storage.prefix.startsWith(this.modelRoot(model)) && !legacy)
    )
      throw new ServiceUnavailableException(
        '模型尚未迁移到当前环境的 COS 存储',
      );
    return storage.prefix + filename;
  }

  signedUrl(key: string, method: 'GET' | 'HEAD' = 'GET') {
    // SDK 的 Method 类型遗漏 HEAD，实际签名实现支持该标准 HTTP 方法。
    return this.client.getObjectUrl({
      ...this.base(),
      Key: key,
      Sign: true,
      Method: method as COS.Method,
      Expires: 300,
    });
  }

  async putObjectBytes(key: string, body: Buffer, contentType: string) {
    await this.request(() =>
      this.client.putObject({
        ...this.base(),
        Key: key,
        Body: body,
        ContentLength: body.length,
        ContentType: contentType,
      }),
    );
  }

  async readObjectBytes(key: string): Promise<Buffer> {
    return this.request(async () => {
      const result = await this.client.getObject({ ...this.base(), Key: key });
      return Buffer.isBuffer(result.Body)
        ? result.Body
        : Buffer.from(result.Body);
    });
  }

  async deleteObjectExact(key: string) {
    await this.request(() =>
      this.client.deleteObject({ ...this.base(), Key: key }),
    );
  }

  async remove(model: Model) {
    this.objectKey(model, '');
    if (model.scope === 'public') {
      await this.request(() =>
        this.client.putObject({
          ...this.base(),
          Key: this.deletedKey(model.id),
          Body: Buffer.from(JSON.stringify({ deletedAt: new Date() })),
          ContentType: 'application/json',
        }),
      );
      // 公共库跨部署共享；本部署的 DB 无法证明其他部署已无发布引用。
      return;
    }
    const location = model.fileDetails.storage as StorageLocation;
    const prefix =
      location.prefix === `${this.root}/legacy/models/${model.id}/`
        ? location.prefix
        : this.modelRoot(model);
    for (const key of await this.keys(prefix))
      await this.request(() =>
        this.client.deleteObject({ ...this.base(), Key: key }),
      );
  }
}
