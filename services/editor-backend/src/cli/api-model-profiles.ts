import { cliDbProfileIdSchema, cliModelQueryParameterNameSchema, cliModelResponsePathSchema, cliProjectIdSchema } from '@w3d/contracts/schemas';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { HttpSource } from '../data-access/entities/http-source.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';

const profilesSchema = z.array(z.strictObject({
  id: cliDbProfileIdSchema,
  name: z.string().trim().min(1).max(100),
  sourceId: cliProjectIdSchema,
  url: z.string().max(2048).url(),
  responsePath: cliModelResponsePathSchema.optional(),
  authHeader: z.enum(['Authorization', 'X-API-Key']).optional(),
  parameters: z.array(cliModelQueryParameterNameSchema).max(24).default([]),
  fields: z.array(z.strictObject({
    path: cliModelResponsePathSchema,
    dataType: z.enum(['VARCHAR', 'DOUBLE', 'BIGINT', 'BOOLEAN', 'DATE', 'DATETIME', 'JSON']).optional(),
  })).min(1).max(100),
})).max(100);

async function profiles() {
  const path = process.env.GLRICH_CLI_API_MODEL_PROFILES_FILE?.trim();
  if (!path) return [];
  try {
    const items = profilesSchema.parse(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')));
    const signingKey = process.env.JWT_SECRET;
    if (!signingKey || new Set(items.map(item => item.id)).size !== items.length) throw new Error('Invalid profile configuration');
    return items.map(item => {
      const url = new URL(item.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash ||
        /[{}]|【apiKey】/.test(item.url) ||
        new Set(item.parameters).size !== item.parameters.length || item.parameters.some(name => url.searchParams.has(name)) ||
        new Set(item.fields.map(field => field.path)).size !== item.fields.length) {
        throw new Error('Invalid endpoint configuration');
      }
      const { id, name, sourceId, parameters, fields } = item;
      return {
        item, view: { id, name, sourceId, parameters, fields,
          endpointRevision: createHmac('sha256', signingKey).update('cli-api-model:' + projectRequestHash(item)).digest('hex'),
        },
      };
    });
  } catch {
    throw cliError(503, 'API_MODEL_PROFILES_UNAVAILABLE', '实例的 API 模型预设暂不可用');
  }
}

export async function apiModelProfileCatalog(manager: EntityManager, ownerId: string) {
  const owned = new Set((await manager.find(HttpSource, {
    where: { ownerId, status: 1 }, select: ['id'],
  })).map(source => source.id));
  return (await profiles()).filter(({ item }) => owned.has(item.sourceId)).map(({ view }) => view);
}

export async function resolveApiModelProfile(manager: EntityManager, ownerId: string, id: string, revision: string) {
  const chosen = (await profiles()).find(({ item }) => item.id === id);
  const source = chosen && await manager.findOne(HttpSource, {
    where: { ownerId, id: chosen.item.sourceId, status: 1 }, lock: { mode: 'pessimistic_read' },
  });
  if (!chosen || !source) throw cliError(404, 'API_MODEL_PROFILE_NOT_FOUND', '找不到可用的 API 模型预设');
  if (chosen.view.endpointRevision !== revision) {
    throw cliError(409, 'API_MODEL_PROFILE_CHANGED', 'API 模型预设已变更，请重新读取并预检');
  }
  return { ...chosen, source };
}

export function managedHttpProfileConfig(item: Awaited<ReturnType<typeof resolveApiModelProfile>>['item']) {
  return {
    sourceId: item.sourceId,
    method: 'GET', url: item.url, responsePath: item.responsePath, maxResponseBytes: 2 * 1024 * 1024,
    ...(item.authHeader ? { headers: [{ key: item.authHeader, value: item.authHeader === 'Authorization' ? 'Bearer {{auth.apiKey}}' : '{{auth.apiKey}}' }] } : {}),
  };
}
