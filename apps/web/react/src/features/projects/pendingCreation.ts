import type { LegacyProjectType } from '../../api/project-transfer';
import type { ProjectCreateOptions } from '../../api/projects';

type PendingBase = { actorId: string; requestId: string };
export type PendingCreate = PendingBase & { kind: 'create'; name: string; projectType: string; options?: ProjectCreateOptions };
export type PendingCopy = PendingBase & { kind: 'copy'; sourceId: string; sourceName: string };
export type PendingImport = PendingBase & { kind: 'import'; digest: string; fileName: string; legacyType: LegacyProjectType; convert: boolean };
export type PendingCommunityCopy = PendingBase & { kind: 'community-copy'; communityId: string; sourceTitle: string; projectName: string; description: string };
type Pending = PendingCreate | PendingCopy | PendingImport | PendingCommunityCopy;
type Kind = Pending['kind'];
type PendingFor<T extends Kind> = Extract<Pending, { kind: T }>;

const key = (actorId: string, kind: Kind) => `glrich:project-request:${actorId}:${kind}`;

function storedCreateOptionsValid(options: ProjectCreateOptions | undefined) {
    return options === undefined || Boolean(options && typeof options.projectCode === 'string' && typeof options.description === 'string' &&
        Number.isSafeInteger(options.defaultWidth) && Number.isSafeInteger(options.defaultHeight) && typeof options.createDefaultPage === 'boolean' &&
        typeof options.responsiveEnabled === 'boolean' && Array.isArray(options.responsiveProfiles) && options.responsiveProfiles.every(profile =>
            profile && typeof profile.key === 'string' && typeof profile.name === 'string' && typeof profile.previewScaleType === 'string' &&
            Number.isSafeInteger(profile.width) && Number.isSafeInteger(profile.height)));
}

export function readPending<T extends Kind>(actorId: string, kind: T): PendingFor<T> | null {
    const value = localStorage.getItem(key(actorId, kind));
    if (!value) return null;
    let item: Pending;
    try { item = JSON.parse(value) as Pending; } catch { throw Error('无法读取待确认的项目操作，请先核对项目列表'); }
    if (!item || item.actorId !== actorId || item.kind !== kind || typeof item.requestId !== 'string' ||
        kind === 'create' && (!('name' in item) || typeof item.name !== 'string' || !['2d', '3d'].includes(item.projectType) || !storedCreateOptionsValid(item.options)) ||
        kind === 'copy' && (!('sourceId' in item) || typeof item.sourceId !== 'string' || typeof item.sourceName !== 'string') ||
        kind === 'import' && (!('digest' in item) || typeof item.digest !== 'string' || typeof item.fileName !== 'string' || !['auto', '2d', '3d'].includes(item.legacyType) || typeof item.convert !== 'boolean') ||
        kind === 'community-copy' && (!('communityId' in item) || typeof item.communityId !== 'string' || typeof item.sourceTitle !== 'string' || typeof item.projectName !== 'string' || typeof item.description !== 'string')) {
        throw Error('待确认的项目操作记录不完整，请先核对项目列表');
    }
    return item as PendingFor<T>;
}

export function savePending<T extends Pending>(pending: T): T {
    const existing = readPending(pending.actorId, pending.kind);
    if (existing) return existing as T;
    localStorage.setItem(key(pending.actorId, pending.kind), JSON.stringify(pending));
    return pending;
}

export function clearPending(pending: Pending): void {
    const current = readPending(pending.actorId, pending.kind);
    if (current?.requestId === pending.requestId) localStorage.removeItem(key(pending.actorId, pending.kind));
}
