import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { DataSource, type EntityManager } from 'typeorm';
import { DataAccess } from '../entities/data-access.entity';
import { DataAccessDataset, DataAccessWebhook } from './entities';
import type { DatasetDraftDto } from './draft.dto';
import { projectRequestHash } from '../../projects/project-creation-requests';
import {
  applyDatasetEdits,
  calculateDatasetEdits,
  datasetByteLimit,
  datasetRows,
  indexDataset,
  primaryField,
  webhookRows,
  type DatasetRow,
} from './rows';

interface WebhookConfiguration {
  responsePath?: string;
  primaryKey?: string;
}

interface WebhookNode {
  id: string;
  type: 'source';
  sourceType: 'webhook';
  webhookConfig?: WebhookConfiguration;
}

interface DatasetVersion {
  revision: number;
  rows: unknown[];
}

function webhookNode(access: DataAccess, nodeId: string): WebhookNode {
  const nodes: unknown = access.blueprintData?.pipeline?.nodes;
  const node = Array.isArray(nodes) && (nodes as WebhookNode[]).find(item =>
    item?.id === nodeId && item.type === 'source' && item.sourceType === 'webhook',
  );
  if (!node) throw new NotFoundException('已保存的接入中没有该 Webhook 来源');
  return node;
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function configurationHash(config: WebhookConfiguration) {
  return digest(JSON.stringify([config.responsePath || '', config.primaryKey || '']));
}

@Injectable()
export class EditableDatasetService {
  constructor(private readonly db: DataSource) {}

  read(accessId: string) {
    return this.db.manager.findOneBy(DataAccessDataset, { accessId });
  }

  describe(snapshot: DataAccessDataset | null) {
    if (!snapshot) return null;
    return {
      primaryKey: snapshot.primaryKey,
      revision: snapshot.revision,
      refreshedAt: snapshot.refreshedAt,
      sourceRows: snapshot.rows,
      rows: this.output(snapshot),
    };
  }

  output(snapshot: DataAccessDataset) {
    return applyDatasetEdits(snapshot.rows, snapshot.edits, snapshot.primaryKey);
  }

  prepareRun(access: DataAccess, actorId: string, snapshot: DataAccessDataset | null, value: unknown) {
    const sourceRows = datasetRows(value);
    const revision = snapshot?.revision ?? 0;
    const rows = snapshot ? applyDatasetEdits(sourceRows, snapshot.edits, snapshot.primaryKey) : sourceRows;
    return {
      revision,
      primaryKey: snapshot?.primaryKey,
      rows,
      run: { sourceRows, proof: this.runProof(access, access.id ?? null, actorId, revision, sourceRows) },
    };
  }

  async publishDraft(manager: EntityManager, access: DataAccess, previewId: string | null, actorId: string, draft: DatasetDraftDto) {
    await this.lockAccess(manager, access.id);
    const saved = await manager.findOneBy(DataAccessDataset, { accessId: access.id });
    if ((saved?.revision ?? 0) !== draft.revision) {
      throw new ConflictException('结果已被更新，请重新打开接入后再保存');
    }
    const primaryKey = primaryField(draft.primaryKey);
    if (saved && saved.primaryKey !== primaryKey) {
      throw new ConflictException('已保存的结果必须沿用原主键');
    }

    let rows = saved?.rows;
    if (draft.run) {
      rows = datasetRows(draft.run.sourceRows);
      const expected = this.runProof(access, previewId, actorId, draft.revision, rows);
      if (!timingSafeEqual(Buffer.from(expected), Buffer.from(draft.run.proof))) {
        throw new ConflictException('来源或字段配置已变化，请重新运行后保存结果');
      }
    }
    if (!rows) throw new BadRequestException('请先运行接入再保存结果');
    indexDataset(rows, primaryKey);
    const edits = saved?.edits ?? [];
    const snapshot = manager.create(DataAccessDataset, {
      accessId: access.id,
      primaryKey,
      rows,
      edits: draft.rows ? calculateDatasetEdits(rows, datasetRows(draft.rows), edits, primaryKey) : edits,
      revision: draft.revision + 1,
      refreshedAt: draft.run || !saved ? new Date() : saved.refreshedAt,
    });
    datasetRows(this.output(snapshot));
    await manager.save(snapshot);
  }

  private runProof(access: DataAccess, previewId: string | null, actorId: string, revision: number, rows: DatasetRow[]) {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new BadRequestException('结果保存需要服务端签名配置');
    return createHmac('sha256', secret).update('data-access-result:' + projectRequestHash([
      actorId, previewId, revision, access.blueprintData?.pipeline ?? access.blueprintData?.pipelineDesigner ?? null,
      access.inputParams ?? [], access.outputFields ?? [], rows,
    ])).digest('hex');
  }

  async refresh(access: DataAccess, field: unknown, run: () => Promise<unknown>) {
    const primaryKey = primaryField(field);
    const previous = await this.read(access.id);
    if (previous && previous.primaryKey !== primaryKey) {
      throw new ConflictException('已保存的数据集必须沿用原主键');
    }
    const rows = datasetRows(await run());
    indexDataset(rows, primaryKey);
    return this.db.transaction(async manager => {
      const current = await this.lockAccess(manager, access.id);
      if (
        current.status !== 1 ||
        current.updatedAt.getTime() !== access.updatedAt.getTime() ||
        !isDeepStrictEqual(current.blueprintData, access.blueprintData) ||
        !isDeepStrictEqual(current.outputFields, access.outputFields) ||
        !isDeepStrictEqual(current.inputParams, access.inputParams)
      ) {
        throw new ConflictException('运行期间接入配置已变化，请重新刷新');
      }
      const stored = await manager.findOneBy(DataAccessDataset, { accessId: access.id });
      if (stored?.revision !== previous?.revision) {
        throw new ConflictException('数据集已有更新，请重新读取后刷新');
      }
      const snapshot = manager.create(DataAccessDataset, {
        accessId: access.id,
        primaryKey,
        revision: (stored?.revision ?? 0) + 1,
        rows,
        edits: stored?.edits ?? [],
        refreshedAt: new Date(),
      });
      datasetRows(this.output(snapshot));
      await manager.save(snapshot);
      return this.describe(snapshot);
    });
  }

  async save(accessId: string, { revision, rows }: DatasetVersion) {
    const edited = datasetRows(rows);
    return this.db.transaction(async manager => {
      await this.lockAccess(manager, accessId);
      const snapshot = await manager.findOneBy(DataAccessDataset, { accessId });
      if (!snapshot || snapshot.revision !== revision) {
        throw new ConflictException('数据集已有更新，请重新读取后提交');
      }
      snapshot.edits = calculateDatasetEdits(snapshot.rows, edited, snapshot.edits, snapshot.primaryKey);
      snapshot.revision++;
      await manager.save(snapshot);
      return this.describe(snapshot);
    });
  }

  async webhook(access: DataAccess, nodeId: string) {
    webhookNode(access, nodeId);
    const receipt = await this.db.manager.findOneBy(DataAccessWebhook, { accessId: access.id, nodeId });
    return { enabled: Boolean(receipt), receivedAt: receipt?.receivedAt ?? null, sample: receipt?.sample ?? null };
  }

  async rotateWebhook(accessId: string, nodeId: string) {
    const token = randomBytes(32).toString('base64url');
    await this.db.transaction(async manager => {
      const access = await this.lockAccess(manager, accessId);
      const config = webhookNode(access, nodeId).webhookConfig || {};
      const saved = await manager.findOneBy(DataAccessWebhook, { accessId, nodeId });
      const entry = saved ?? manager.create(DataAccessWebhook, {
        accessId, nodeId, configurationHash: configurationHash(config),
        sample: null, rows: [], deliveries: [], receivedAt: null,
      });
      entry.tokenHash = digest(token);
      await manager.save(entry);
    });
    return { token };
  }

  async receive(accessId: string, nodeId: string, auth: string | undefined, delivery: string | undefined, payload: unknown) {
    const token = auth?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/i)?.[1];
    if (!token) throw new UnauthorizedException('Webhook 凭证无效');
    const supplied = Buffer.from(digest(token), 'hex');
    const key = delivery ? digest(delivery) : undefined;
    return this.db.transaction(async manager => {
      const access = await this.lockAccess(manager, accessId);
      const entry = await manager.findOneBy(DataAccessWebhook, { accessId, nodeId });
      if (access.status !== 1 || !entry || !timingSafeEqual(supplied, Buffer.from(entry.tokenHash, 'hex'))) {
        throw new UnauthorizedException('Webhook 凭证无效');
      }
      const config = webhookNode(access, nodeId).webhookConfig || {};
      const hash = configurationHash(config);
      const sameConfig = entry.configurationHash === hash;
      if (sameConfig && key && entry.deliveries.includes(key)) {
        return { duplicate: true, receivedAt: entry.receivedAt };
      }
      if (payload == null || Buffer.byteLength(JSON.stringify(payload), 'utf8') > datasetByteLimit) {
        throw new BadRequestException('推送必须包含 JSON，且不能超过 2 MB');
      }
      const incoming = webhookRows(payload, config.responsePath || '');
      const field = config.primaryKey;
      if (field) {
        const rows = indexDataset(sameConfig ? entry.rows : [], field);
        for (const [id, row] of indexDataset(incoming, field)) rows.set(id, row);
        entry.rows = datasetRows([...rows.values()]);
      } else {
        entry.rows = incoming;
      }
      entry.configurationHash = hash;
      entry.sample = payload;
      entry.receivedAt = new Date();
      if (!sameConfig) entry.deliveries = [];
      if (key) entry.deliveries = [...entry.deliveries.slice(-255), key];
      await manager.save(entry);
      return { duplicate: false, receivedAt: entry.receivedAt, rows: incoming.length };
    });
  }

  async webhookSource(accessId: string, nodeId: string, config: WebhookConfiguration) {
    const entry = await this.db.manager.findOneBy(DataAccessWebhook, { accessId, nodeId });
    if (!entry?.receivedAt) return { rows: [], sample: null };
    if (entry.configurationHash === configurationHash(config)) {
      return { rows: entry.rows, sample: entry.sample };
    }
    return { rows: webhookRows(entry.sample, config.responsePath || ''), sample: entry.sample };
  }

  async pruneWebhooks(manager: EntityManager, before: DataAccess, after: DataAccess) {
    const previous: unknown = before.blueprintData?.pipeline?.nodes ?? before.blueprintData?.pipelineDormant?.nodes;
    const current: unknown = after.blueprintData?.pipeline?.nodes ?? after.blueprintData?.pipelineDormant?.nodes;
    if (!Array.isArray(previous)) return;
    const remaining = (Array.isArray(current) ? current as WebhookNode[] : [])
      .filter(node => node?.type === 'source' && node.sourceType === 'webhook')
      .map(node => node.id);
    const removed = (previous as WebhookNode[])
      .filter(node => node?.type === 'source' && node.sourceType === 'webhook' && !remaining.includes(node.id))
      .map(node => ({ accessId: before.id, nodeId: node.id }));
    if (removed.length) await manager.delete(DataAccessWebhook, removed);
  }

  private async lockAccess(manager: EntityManager, id: string) {
    const access = await manager.findOne(DataAccess, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!access) throw new NotFoundException('数据接入不存在');
    return access;
  }
}
