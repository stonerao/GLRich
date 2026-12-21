import { cliDbProfileIdSchema, cliProjectIdSchema } from '@w3d/contracts/schemas';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { DB_TYPES, getDefaultDbPort } from '../data-access/db-types';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';

const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u);
const profilesSchema = z.array(z.strictObject({
  id: cliDbProfileIdSchema, name: text(100), dbType: z.enum(DB_TYPES), host: text(255),
  port: z.number().int().min(1).max(65535).optional(), username: text(100), database: text(100),
  passwordEnvKey: z.string().regex(/^GLRICH_CLI_DB_PASSWORD_[A-Z0-9_]{1,64}$/),
  allowedUserIds: z.array(cliProjectIdSchema).min(1).max(1000),
})).max(100);

export function dbConnectionRevision(domain: 'source' | 'profile', value: unknown) {
  const key = process.env.JWT_SECRET;
  if (!key) throw cliError(503, 'DB_PROFILES_UNAVAILABLE', '实例的连接预设暂不可用');
  return createHmac('sha256', key).update('cli-db:' + domain + ':' + projectRequestHash(value)).digest('hex');
}

async function accountProfiles(ownerId: string) {
  const path = process.env.GLRICH_CLI_DATABASE_PROFILES_FILE?.trim();
  if (!path) return [];
  try {
    const profiles = profilesSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    if (new Set(profiles.map(({ id }) => id)).size !== profiles.length) throw new Error('Duplicate profile ID');
    return profiles.filter(profile => profile.allowedUserIds.includes(ownerId)).flatMap(profile => {
      const password = process.env[profile.passwordEnvKey];
      if (!password || password.length > 255) return [];
      const { id, name, host, port = getDefaultDbPort(profile.dbType), dbType, username, database } = profile;
      const connection = { host, port, dbType, username, password, database };
      return [{ view: { id, name, dbType, profileRevision: dbConnectionRevision('profile', [id, name, connection]) }, connection }];
    });
  } catch {
    throw cliError(503, 'DB_PROFILES_UNAVAILABLE', '实例的连接预设暂不可用');
  }
}

export async function dbProfileCatalog(ownerId: string) {
  return (await accountProfiles(ownerId)).map(({ view }) => view);
}

export async function resolveDbProfile(ownerId: string, id: string, revision: string) {
  const profile = (await accountProfiles(ownerId)).find(candidate => candidate.view.id === id);
  if (!profile) throw cliError(404, 'DB_PROFILE_NOT_FOUND', '没有可用的数据库连接预设');
  if (profile.view.profileRevision !== revision) throw cliError(409, 'DB_PROFILE_CHANGED', '连接预设已变更，请重新读取并预检');
  return profile;
}
