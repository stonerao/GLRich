import { HttpException } from '@nestjs/common';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RuntimeArchive } from '../api-compat/services/runtime-archive';
import { cliError } from './protocol';

export const CLI_IMPORT_BYTES = 32 * 1024 * 1024;
const projectEntries = ['project.json', 'project-export.json', 'data/project.json'];
const invalid = () => cliError(400, 'PROJECT_IMPORT_FORMAT_INVALID', '请选择 GLRich 工程 JSON 或含工程文件的 ZIP');
const runtimeBundle = () => cliError(400, 'RUNTIME_BUNDLE_NOT_IMPORTABLE', 'React 运行包用于部署，请导入工程 JSON');
const oversized = () => cliError(413, 'IMPORT_DOCUMENT_TOO_LARGE', '工程导入文件或解压后的工程文档超过 32 MiB');

export function importRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
}

function parse(buffer: Buffer): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
  } catch {
    throw invalid();
  }
  const record = importRecord(value);
  if (!record) throw invalid();
  return record;
}

async function projectBytes(file: Buffer) {
  const root = await mkdtemp(join(tmpdir(), 'glrich-cli-import-'));
  try {
    const path = join(root, 'project.zip');
    await writeFile(path, file, { flag: 'wx', mode: 0o600 });
    const archive = await RuntimeArchive.open(path).catch(() => { throw invalid(); });
    try {
      if (archive.has('project-data.json') && archive.has('index.html')) throw runtimeBundle();
      const entry = projectEntries.find((name) => archive.has(name));
      if (!entry) throw invalid();
      try {
        const source = await archive.source(entry);
        const chunks: Buffer[] = [];
        let bytes = 0;
        for await (const chunk of typeof source === 'function' ? source() : [source]) {
          bytes += chunk.length;
          if (bytes > CLI_IMPORT_BYTES) throw oversized();
          chunks.push(Buffer.from(chunk));
        }
        return Buffer.concat(chunks, bytes);
      } catch (error) {
        if (error instanceof HttpException) throw error;
        throw invalid();
      }
    } finally {
      await archive.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

export function* importFields(value: unknown): Generator<{ name: string; value: unknown }> {
  const stack = [{ name: '', value, depth: 0 }];
  while (stack.length) {
    const current = stack.pop()!;
    if (current.depth > 96) throw cliError(400, 'PROJECT_IMPORT_FORMAT_INVALID', '工程文档的嵌套层级过深');
    yield current;
    if (current.value && typeof current.value === 'object') {
      for (const [name, child] of Object.entries(current.value)) {
        stack.push({ name, value: child, depth: current.depth + 1 });
      }
    }
  }
}

export async function loadImportDocument(file: Buffer) {
  if (!file.length) throw invalid();
  if (file.length > CLI_IMPORT_BYTES) throw oversized();
  const document = parse(file[0] === 0x50 && file[1] === 0x4b ? await projectBytes(file) : file);
  if (Object.hasOwn(document, 'sceneData') || (document.version === 1 && Object.hasOwn(document, 'exportedAt'))) throw runtimeBundle();
  return normalizeProjectDocument(document);
}

export function normalizeProjectDocument(document: Record<string, unknown>) {
  const root = importRecord(document.project ?? document);
  if (!root || (!Object.hasOwn(root, 'config') && !Object.hasOwn(document, 'config') &&
      !Object.hasOwn(document, 'pages') && root.projectType !== '3d')) throw invalid();
  if (Object.hasOwn(root, 'config') && root.config != null && !importRecord(root.config)) throw invalid();
  const config = { ...importRecord(root.config ?? document.config) };
  for (const field of ['templateSource', 'templateAssetUseGrant', 'assetDependencies', 'collaborators', 'shares']) delete config[field];
  const pages = document.pages ?? config.pages;
  const pageDocuments: Record<string, unknown>[] = [];
  if (pages !== undefined && (!Array.isArray(pages) || !pages.every(importRecord))) throw invalid();
  if (Array.isArray(pages)) {
    for (const page of pages) {
      const text = page.contentJson;
      if (text == null || text === '') continue;
      if (typeof text !== 'string') throw invalid();
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { throw invalid(); }
      const pageDocument = importRecord(parsed);
      if (!pageDocument) throw invalid();
      pageDocuments.push(pageDocument);
    }
  }
  const sanitized = { ...document, project: { ...root, config } };
  for (const _ of importFields(sanitized)) { /* 限制正文深度以保证领域归一化可处理。 */ }
  return { document: sanitized, pageDocuments };
}
