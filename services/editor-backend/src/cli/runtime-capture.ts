import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { crc32, inflate } from 'node:zlib';
import { MoreThan, type EntityManager } from 'typeorm';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliArtifactPath, cliArtifactRoot } from './artifact-storage';
import { CliExportJob, type CliCredential } from './entities';
import { readPageDocument, isEmbeddedScene, embeddedScene } from './page-document';
import { cliError } from './protocol';
import type { RuntimeCaptureArtifact, RuntimeReceipt, RuntimeTarget } from './runtime-session';
import { pageOf, sceneOf } from './runtime-target';

export const CLI_CAPTURE_BYTES = 8 * 1024 * 1024;
const MAX_EDGE = 2560;
const TTL = 24 * 60 * 60_000;
const signature = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const invalidPng = () => cliError(400, 'CAPTURE_PNG_INVALID', '截图须为完整 PNG，且宽高不超过 2560 像素');
const decompress = promisify(inflate);

export async function validateRuntimePng(file: Buffer) {
  if (file.length > CLI_CAPTURE_BYTES) throw cliError(413, 'INPUT_TOO_LARGE', '截图超过 8 MiB');
  if (file.length < 45 || !file.subarray(0, signature.length).equals(signature)) throw invalidPng();
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20);
  if (width < 1 || height < 1 || width > MAX_EDGE || height > MAX_EDGE) throw invalidPng();
  const colorType = file[25];
  if (file[24] !== 8 || colorType !== 2 && colorType !== 6 || file[26] || file[27] || file[28] ||
      crc32(file.subarray(12, 29)) !== file.readUInt32BE(29)) throw invalidPng();
  const rowSize = width * (colorType === 6 ? 4 : 3) + 1;
  const data: Buffer[] = [];
  let offset = 33;
  while (offset + 12 <= file.length) {
    const length = file.readUInt32BE(offset), type = file.toString('ascii', offset + 4, offset + 8);
    const next = offset + length + 12;
    if (next > file.length || type === 'IHDR' || crc32(file.subarray(offset + 4, next - 4)) !== file.readUInt32BE(next - 4)) throw invalidPng();
    if (type === 'IEND') {
      if (!data.length || length !== 0 || next !== file.length) throw invalidPng();
      const pixels = await decompress(Buffer.concat(data), { maxOutputLength: rowSize * height }).catch(() => { throw invalidPng(); });
      if (pixels.length !== rowSize * height) throw invalidPng();
      for (let row = 0; row < pixels.length; row += rowSize) if (pixels[row] > 4) throw invalidPng();
      return { width, height, bytes: file.length, sha256: createHash('sha256').update(file).digest('hex') };
    }
    if (type === 'IDAT' && length > 0) data.push(file.subarray(offset + 8, next - 4));
    offset = next;
  }
  throw invalidPng();
}

export async function runtimeFingerprint(manager: EntityManager, projectId: string, target: RuntimeTarget) {
  const pageUid = pageOf(target), sceneId = sceneOf(target), { releaseId } = target;
  if (pageUid) {
    const page = await manager.findOne(ProjectReleasePage, { select: { pageUid: true, contentJson: true }, where: { projectId, releaseId, pageUid } });
    if (page?.pageUid === pageUid) {
      const layer = sceneId && readPageDocument(page.contentJson).layers.find(item => item.id === sceneId && isEmbeddedScene(item));
      if (!sceneId || layer && embeddedScene(layer).kind === 'embedded') return projectRequestHash({ target, content: page.contentJson });
    }
  } else {
    const release = await manager.findOne(ProjectRelease, { select: { configSnapshot: true }, where: { id: releaseId, projectId, projectType: '3d' } });
    if (release?.configSnapshot) return projectRequestHash({ target, content: release.configSnapshot });
  }
  throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到该固定版本的截图来源');
}

export async function reserveRuntimeCapture(manager: EntityManager, key: CliCredential, receipt: RuntimeReceipt) {
  const jobs = manager.getRepository(CliExportJob);
  if (await jobs.countBy({ familyId: key.familyId, purpose: 'runtime-capture', expiresAt: MoreThan(new Date()) }) >= 30) {
    throw cliError(429, 'CAPTURE_LIMIT_REACHED', '该凭据保留中的截图已达 30 份');
  }
  const id = randomUUID();
  // 先保留一个可回收的路径。上传进程在文件写入后中断也可由同一清理任务回收。
  await jobs.insert({
    id, familyId: key.familyId, keyId: key.id, operationId: receipt.operationId, projectId: receipt.projectId,
    purpose: 'runtime-capture', status: 'queued', snapshot: null, leaseToken: randomUUID(), leaseUntil: null,
    expiresAt: new Date(Date.parse(receipt.expiresAt) + 60_000),
  });
  return id;
}

export async function storeRuntimeCapture(manager: EntityManager, job: CliExportJob, receipt: RuntimeReceipt, file: Buffer, capturedAt: string, image: Awaited<ReturnType<typeof validateRuntimePng>>): Promise<RuntimeCaptureArtifact> {
  if (!job.leaseToken || !receipt.sourceFingerprint) throw cliError(410, 'ARTIFACT_UNAVAILABLE', '截图暂存已经失效');
  const expiresAt = new Date(Date.now() + TTL);
  const artifact: RuntimeCaptureArtifact = {
    artifactId: job.id, fileName: 'preview-' + job.id + '.png', contentType: 'image/png', ...image,
    expiresAt: expiresAt.toISOString(), projectId: job.projectId, sessionId: receipt.sessionId, target: receipt.target,
    sourceFingerprint: receipt.sourceFingerprint, capturedAt,
  };
  await mkdir(cliArtifactRoot(), { recursive: true });
  await writeFile(cliArtifactPath(job.id, job.leaseToken), file, { mode: 0o600 });
  await manager.update(CliExportJob, { id: job.id }, { status: 'succeeded', expiresAt });
  return artifact;
}
