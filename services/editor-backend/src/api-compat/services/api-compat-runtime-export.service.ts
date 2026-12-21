import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { strToU8 } from 'fflate';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ProjectsService } from '../../projects/projects.service';
import type { Project } from '../../projects/entities/project.entity';
import { normalizeProjectPageIds } from '../../projects/page-identity';
import { ResourcesService } from '../../resources/resources.service';
import { getW3DRuntimePaths } from '../../config/runtime-paths';
import { ModelsService } from '../../models/models.service';
import { RuntimeArchive, fileSource, sourceBytes, writeArchive, type ArchiveSource } from './runtime-archive';
import { isHlsPlaylist, mapHlsReferences } from './hls-playlist';
import { withoutDraftBiSource } from '../../project-releases/draft-bi-source';
import { assertNoRetiredComponents } from '../../project-releases/retired-components';
import { projectStandaloneRuntimeScene, readStandaloneScene } from '../../public-share/scene-data';
import { isRuntimePublicPath, selectRuntimeAssets } from '../../../scripts/required-runtime-assets.cjs';
import { DataSource } from 'typeorm';
import { ProjectReleasesService } from '../../project-releases/project-releases.service';
import { desktopPlan, type DesktopInput } from './desktop/sources';
import { desktopScene } from './desktop/scene';

interface ExportManifestFile {
  path: string;
  size: number;
  requiredBy?: string[];
}

interface ExportManifest {
  version: number;
  rendererFramework?: string;
  assetBase?: string;
  nativeScene?: boolean;
  desktopSources?: number;
  generatedAt: string;
  files: ExportManifestFile[];
  optionalAssets?: Record<string, ExportManifestFile[]>;
}

interface BundledResource {
  originalUrl: string;
  bundledPath: string;
  fetchUrl: string;
  data: ArchiveSource;
  sha256: string;
  byteLength: number;
  sourceSha256: string;
  sourceByteLength: number;
}

interface ResourceScanOptions {
  allowRelative?: boolean;
  allowExtensionless?: boolean;
  baseUrl?: string;
  runtimeMedia?: Set<string>;
}

interface RuntimeSource {
  root?: string;
  zipPath?: string;
  manifest: ExportManifest;
  archive?: RuntimeArchive;
}

const EXPORT_MANIFEST_FILE = 'export-manifest.json';
const EXPORT_DATA_FILE = 'project-data.js';
const EXPORT_DATA_JSON_FILE = 'project-data.json';
const EXPORT_META_FILE = 'export-meta.json';
const EXPORT_RESOURCE_DIR = 'resources';
const LOCAL_ORIGIN = 'http://glrich-runtime.local';
const STATIC_REQUEST_DATA_TYPE = 0;

const RESOURCE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'bmp',
  'ico',
  'mp4',
  'webm',
  'mov',
  'm4v',
  'flv',
  'm3u8',
  'ts',
  'mp3',
  'wav',
  'ogg',
  'aac',
  'glb',
  'gltf',
  'fbx',
  'obj',
  'mtl',
  'stl',
  'ply',
  '3ds',
  'dae',
  'ifc',
  'zip',
  'bin',
  'hdr',
  'exr',
  'json',
  'geojson',
  'wasm',
  'basis',
  'ktx',
  'ktx2',
  'drc',
  'css',
  'js',
  'mjs',
  'ttf',
  'otf',
  'woff',
  'woff2',
]);

const TEXT_RESOURCE_EXTENSIONS = new Set([
  'css',
  'js',
  'mjs',
  'json',
  'geojson',
  'gltf',
  'm3u8',
  'svg',
]);

const STATIC_RESOURCE_PREFIXES = [
  '/media/',
  '/api/media/',
  '/api/video/stream/',
  '/w3d-api/video/stream/',
  '/video/',
  '/assets/',
  '/models/',
  '/w3d-api/models/',
  '/w3d-api/resources/',
  '/server-model-outputs/',
  '/outputs/',
];

const VIDEO_STREAM_PREFIXES = ['/api/video/stream/', '/w3d-api/video/stream/'];

const SUPPORTED_VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.ogg', '.ogv']);

const MIME_BY_EXTENSION: Record<string, string> = {
  css: 'text/css',
  js: 'application/javascript',
  mjs: 'application/javascript',
  json: 'application/json',
  geojson: 'application/json',
  gltf: 'model/gltf+json',
  svg: 'image/svg+xml',
  m3u8: 'application/vnd.apple.mpegurl',
};

@Injectable()
export class ApiCompatRuntimeExportService implements OnModuleInit, OnModuleDestroy {
  private readonly stopping = new AbortController();
  private readonly temporaryPrefix = `glrich-runtime-export-${createHash('sha256').update(hostname()).digest('hex').slice(0, 12)}-`;
  private readonly activeExports = new Set<{ generated: Promise<void>; cleanup: () => Promise<void> }>();

  constructor(
    private readonly projectsService: ProjectsService,
    private readonly resources: ResourcesService,
    private readonly models: ModelsService,
    private readonly database: DataSource,
    private readonly releases: ProjectReleasesService,
  ) {}

  async onModuleInit() {
    const root = getW3DRuntimePaths().exportRoot;
    const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith(this.temporaryPrefix)) continue;
      const match = /^([1-9]\d*)-[A-Za-z0-9]+$/.exec(entry.name.slice(this.temporaryPrefix.length));
      if (!match) continue;
      try {
        process.kill(Number(match[1]), 0);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') continue;
        await fs.promises.rm(path.join(root, entry.name), { recursive: true, force: true });
      }
    }
  }

  async onModuleDestroy() {
    this.stopping.abort();
    const active = [...this.activeExports];
    await Promise.allSettled(active.map((entry) => entry.generated));
    await Promise.allSettled(active.map((entry) => entry.cleanup()));
  }

  private desktopProject(userId: string, input: DesktopInput) {
    if (typeof input?.id !== 'string' || !input.id ||
        (input.releaseId !== undefined && (typeof input.releaseId !== 'string' || !input.releaseId))) {
      throw new BadRequestException('请选择项目和有效的打包版本');
    }
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const project = await this.projectsService.findOneAccessibleByUser(input.id, userId, manager);
      if (!(await this.projectsService.canEditProject(project, userId, manager))) {
        throw new ForbiddenException('无权打包该项目');
      }
      return this.releases.captureExportProject(manager, project, input.releaseId);
    });
  }

  private prepareDesktop(payload: any, api: string | undefined) {
    return desktopPlan(payload, api, (value) => this.hasDatasetSnapshot(value), (target) => {
      const urls = new Set<string>();
      this.collectResourceUrls(target, urls);
      return urls.size;
    });
  }

  async inspectDesktop(userId: string, input: DesktopInput, api: string) {
    const project = await this.desktopProject(userId, input);
    const payload = this.buildExportPayload(project, true);
    return this.prepareDesktop(payload, process.env.GLRICH_PUBLIC_API_BASE_URL || api).inspection;
  }

  async exportRuntimeProject(
    userId: string,
    projectId: string,
    requestApiBaseUrl?: string,
    signal?: AbortSignal,
    desktop?: DesktopInput,
  ) {
    if (desktop) {
      const project = await this.desktopProject(userId, desktop);
      return this.packageRuntimeProject(userId, project, { requestApiBaseUrl, signal, desktop });
    }
    const project = await this.projectsService.findOneAccessibleByUser(
      projectId,
      userId,
    );
    if (!(await this.projectsService.canEditProject(project, userId))) {
      throw new ForbiddenException('无权导出该项目');
    }
    return this.packageRuntimeProject(userId, project, { requestApiBaseUrl, signal });
  }

  async packageRuntimeProject(
    userId: string,
    project: Pick<Project, 'id' | 'name' | 'description' | 'projectType' | 'config'>,
    options: { requestApiBaseUrl?: string; signal?: AbortSignal; managedResourcesOnly?: boolean; desktop?: DesktopInput },
  ) {
    const { requestApiBaseUrl, managedResourcesOnly = false } = options;
    const signal = AbortSignal.any([this.stopping.signal, ...(options.signal ? [options.signal] : [])]);
    signal.throwIfAborted();
    const payload: any = this.buildExportPayload(project, Boolean(options.desktop));
    const apiBaseUrl = process.env.GLRICH_PUBLIC_API_BASE_URL || requestApiBaseUrl;
    const desktopSources = options.desktop
      ? this.prepareDesktop(payload, apiBaseUrl).apply(options.desktop)
      : undefined;
    if (!desktopSources && apiBaseUrl) {
      const parsed = new URL(apiBaseUrl);
      if (
        !['http:', 'https:'].includes(parsed.protocol) ||
        parsed.username || parsed.password || parsed.search || parsed.hash ||
        !parsed.pathname.replace(/\/+$/, '').endsWith('/api')
      ) {
        throw new BadRequestException('运行包公开API地址无效，须为以/api结束的HTTP(S)地址');
      }
      payload.apiBaseUrl = parsed.href.replace(/\/+$/, '');
    }
    if (
      this.industrialSourceSnapshots(payload.pages).length &&
      !payload.apiBaseUrl && !payload.desktop?.platform
    ) {
      throw new BadRequestException(
        '工业在线运行包缺少公开API地址，请配置GLRICH_PUBLIC_API_BASE_URL',
      );
    }
    const warnings = this.collectDataSnapshotWarnings(payload.pages, true);
    if (warnings.length) {
      payload.exportWarnings = {
        dataSnapshots: warnings,
      };
    }
    const exportRoot = getW3DRuntimePaths().exportRoot;
    await fs.promises.mkdir(exportRoot, { recursive: true });
    const workRoot = await fs.promises.mkdtemp(path.join(exportRoot, `${this.temporaryPrefix}${process.pid}-`));
    let finishGeneration!: () => void;
    const generated = new Promise<void>((resolve) => { finishGeneration = resolve; });
    let cleanupTask: Promise<void> | undefined;
    const cleanup = () => cleanupTask ||= fs.promises.rm(workRoot, {
      recursive: true, force: true, maxRetries: 3, retryDelay: 50,
    }).finally(() => this.activeExports.delete(active));
    const active = { generated, cleanup };
    this.activeExports.add(active);
    let runtimeSource: RuntimeSource | undefined;
    try {
      signal?.throwIfAborted();
      runtimeSource = await this.loadRuntimeSource(signal);
      const portable = runtimeSource.manifest.assetBase === './';
      if (desktopSources && (!portable || runtimeSource.manifest.desktopSources !== 1)) {
        throw new BadRequestException('站点运行包尚不支持桌面接口源，请更新 React 基础运行包');
      }
      if (payload.sceneData && (runtimeSource.manifest.nativeScene !== true || !portable)) {
        throw new BadRequestException('当前基础运行包不支持独立三维，请更新 React 离线运行包');
      }
      let runtime;
      try {
        runtime = selectRuntimeAssets(payload, runtimeSource.manifest, (file) => this.normalizeManifestPath(file));
      } catch (error) {
        throw new BadRequestException(error instanceof Error ? error.message : '基础运行包清单读取失败');
      }
      const bundled = await this.bundleExternalResources(
        runtime.payload, userId, workRoot, signal, portable, managedResourcesOnly,
        new Set(runtime.files.filter((file) => file.requiredBy?.length).map((file) => '/' + file.path)),
      );
      const zipFiles: Record<string, ArchiveSource> = {};
      await this.addRuntimeFilesToZip(zipFiles, runtimeSource, bundled.payload, bundled.resources, runtime.files);
      if (desktopSources) {
        zipFiles['desktop-sources.json'] = strToU8(JSON.stringify(desktopSources, null, 2));
      }
      const filePath = path.join(workRoot, 'project.zip');
      await writeArchive(filePath, zipFiles, signal);
      return {
        filePath,
        cleanup,
        signal,
        fileName: `${this.sanitizeFileName(bundled.payload.project?.projectName || project.name)}_runtime_${Date.now()}.zip`,
        warnings,
      };
    } catch (error) {
      await cleanup();
      throw error;
    } finally {
      try {
        await runtimeSource?.archive?.close();
      } finally {
        finishGeneration();
      }
    }
  }

  private async loadRuntimeSource(signal?: AbortSignal): Promise<RuntimeSource> {
    const configuredZip = process.env.GLRICH_REACT_BASE_RUNTIME_ZIP;
    const configuredRoot = process.env.GLRICH_REACT_RUNTIME_DIST_DIR;
    const defaultZip = path.join(getW3DRuntimePaths().runtimeRoot, 'glrich-react-runtime.zip');
    let source: RuntimeSource;
    if (configuredZip) {
      if (!fs.existsSync(configuredZip)) throw new BadRequestException('配置的 React 基础运行包不存在');
      source = await this.loadRuntimeZip(configuredZip, signal);
    } else if (configuredRoot) {
      source = { root: configuredRoot, manifest: this.loadExportManifest(configuredRoot) };
    } else if (fs.existsSync(defaultZip)) {
      source = await this.loadRuntimeZip(defaultZip, signal);
    } else {
      const root = [
        path.resolve(process.cwd(), 'apps/web/react/dist-runtime'),
        path.resolve(process.cwd(), '../../apps/web/react/dist-runtime'),
        path.resolve(process.cwd(), 'apps/web-react/dist-runtime'),
        path.resolve(process.cwd(), '../../apps/web-react/dist-runtime'),
      ].find((candidate) => fs.existsSync(path.join(candidate, EXPORT_MANIFEST_FILE)));
      if (!root) throw new BadRequestException('React 基础运行包不存在，请先构建并打包 React 运行时');
      source = { root, manifest: this.loadExportManifest(root) };
    }
    if (source.manifest.rendererFramework !== 'react') {
      await source.archive?.close();
      throw new BadRequestException('基础运行包不是 React 运行时');
    }
    return source;
  }

  private async loadRuntimeZip(zipPath: string, signal?: AbortSignal): Promise<RuntimeSource> {
    let archive: RuntimeArchive;
    try {
      archive = await RuntimeArchive.open(zipPath);
    } catch {
      throw new BadRequestException('基础运行包解压失败');
    }
    try {
      await this.verifyRuntimeZip(zipPath, archive, signal);
      const manifestFile = await sourceBytes(await archive.source(EXPORT_MANIFEST_FILE));
      return {
        zipPath,
        archive,
        manifest: JSON.parse(
          new TextDecoder().decode(manifestFile),
        ) as ExportManifest,
      };
    } catch (error) {
      await archive.close();
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('基础运行包清单读取失败');
    }
  }

  private async verifyRuntimeZip(zipPath: string, archive: RuntimeArchive, signal?: AbortSignal) {
    const metaPath = zipPath.replace(/\.zip$/i, '.meta.json');
    if (!fs.existsSync(metaPath)) return;

    try {
      const meta = JSON.parse(await fs.promises.readFile(metaPath, 'utf8')) as {
        sha256?: string;
      };
      if (!meta.sha256) return;
      const actual = await archive.sha256(signal);
      if (actual !== meta.sha256) {
        throw new BadRequestException('基础运行包校验失败');
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('基础运行包元信息读取失败');
    }
  }

  private loadExportManifest(runtimeRoot: string): ExportManifest {
    try {
      const text = fs.readFileSync(
        path.join(runtimeRoot, EXPORT_MANIFEST_FILE),
        'utf8',
      );
      return JSON.parse(text) as ExportManifest;
    } catch {
      throw new BadRequestException('基础运行包清单读取失败');
    }
  }

  private buildExportPayload(project: any, desktop = false) {
    const config = project.config || {};
    const pages = normalizeProjectPageIds<any>(project.id, Array.isArray(config.pages) ? config.pages : []).map((page) => ({
      ...page, contentJson: withoutDraftBiSource(page.contentJson || ''),
    }));
    assertNoRetiredComponents(pages);
    const scene = readStandaloneScene(project.projectType, config);
    if (!scene && !pages.length) {
      throw new BadRequestException(project.projectType === '3d'
        ? '当前项目没有已保存的三维场景，请保存后再打包'
        : '当前项目没有可导出的页面');
    }

    const homePage =
      pages.find((page: any) => Number(page?.isHome) === 1) || pages[0];

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      homePageUid: this.getPageUid(homePage),
      project: {
        id: project.id,
        projectName: project.name,
        projectCode: config.projectCode || '',
        description: project.description || '',
        projectType: project.projectType || '2d',
        coverImage: config.coverImage || '',
        theme: config.theme || '',
        defaultWidth: config.defaultWidth || 1920,
        defaultHeight: config.defaultHeight || 1080,
        responsiveEnabled: Boolean(config.responsiveEnabled),
        responsiveProfiles: Array.isArray(config.responsiveProfiles)
          ? config.responsiveProfiles
          : [],
        pageFolders: Array.isArray(config.pageFolders)
          ? config.pageFolders
          : [],
      },
      pages,
      ...(scene ? { sceneData: desktop ? desktopScene(scene) : projectStandaloneRuntimeScene(scene) } : {}),
    };
  }

  private async addRuntimeFilesToZip(
    zipFiles: Record<string, ArchiveSource>,
    runtimeSource: RuntimeSource,
    payload: any,
    resources: BundledResource[],
    files: ExportManifestFile[],
  ) {
    const { manifest } = runtimeSource;
    const indexHtml = new TextDecoder().decode(
      await this.readRuntimeFile(runtimeSource, 'index.html'),
    );
    zipFiles['index.html'] = strToU8(
      this.injectStandaloneScripts(indexHtml, payload, manifest.assetBase === './'),
    );
    zipFiles[EXPORT_DATA_FILE] = strToU8(
      `window.__GLRICH_EXPORT_PROJECT__=${this.safeJsonForScript(payload)};\n`,
    );
    zipFiles[EXPORT_DATA_JSON_FILE] = strToU8(JSON.stringify(payload, null, 2));
    zipFiles[EXPORT_META_FILE] = strToU8(
      JSON.stringify(
        {
          exportedAt: payload.exportedAt,
          projectId: payload.project?.id,
          projectName: payload.project?.projectName,
          runtimeManifest: {
            version: manifest.version,
            generatedAt: manifest.generatedAt,
            fileCount: files.length,
          },
          resourceCount: resources.length,
          warnings: payload.exportWarnings || {},
        },
        null,
        2,
      ),
    );

    resources.forEach((resource) => {
      zipFiles[resource.bundledPath] = resource.data;
    });

    for (const file of files) {
      const manifestPath = this.normalizeManifestPath(file.path);
      if (
        !manifestPath ||
        manifestPath === 'index.html' ||
        manifestPath === EXPORT_MANIFEST_FILE ||
        manifestPath.endsWith('.gz')
      ) {
        continue;
      }

      zipFiles[manifestPath] = await this.runtimeFileSource(
        runtimeSource,
        manifestPath,
      );
    }
  }

  private async readRuntimeFile(runtimeSource: RuntimeSource, filePath: string) {
    return sourceBytes(await this.runtimeFileSource(runtimeSource, filePath));
  }

  private async runtimeFileSource(runtimeSource: RuntimeSource, filePath: string): Promise<ArchiveSource> {
    const manifestPath = this.normalizeManifestPath(filePath);
    if (runtimeSource.archive) {
      return runtimeSource.archive.source(manifestPath);
    }

    const absolutePath = this.resolveSafePath(
      runtimeSource.root || '',
      manifestPath,
    );
    const stat = await fs.promises.stat(absolutePath).catch(() => null);
    if (!stat?.isFile()) {
      throw new BadRequestException(`基础运行文件缺失: ${manifestPath}`);
    }
    return fileSource(absolutePath);
  }

  private normalizeManifestPath(filePath: string) {
    const normalized = String(filePath || '').replace(/\\/g, '/');
    if (
      !normalized ||
      normalized.startsWith('/') ||
      normalized.includes('..')
    ) {
      throw new BadRequestException('基础运行包清单包含非法路径');
    }
    return normalized;
  }

  private async bundleExternalResources(
    payload: any,
    userId: string,
    workRoot: string,
    signal?: AbortSignal,
    portable = false,
    managedResourcesOnly = false,
    runtimeMedia?: Set<string>,
  ): Promise<{ payload: any; resources: BundledResource[] }> {
    const publicProtocol = payload.apiBaseUrl ? new URL(payload.apiBaseUrl).protocol : '';
    const normalizeUrl = (value: string, baseUrl?: string) => {
      const url = value.trim();
      if (url.startsWith('//') && publicProtocol && (!baseUrl || new URL(baseUrl).origin === LOCAL_ORIGIN)) {
        return `${publicProtocol}${url}`;
      }
      return this.normalizeResourceFetchUrl(url, baseUrl);
    };
    const sourceSnapshots = this.industrialSourceSnapshots(payload.pages);
    const immutableJsonHashes = new Map<string, string>();
    const sourceHashes = new Map<string, string>();
    const sourceContexts = new Map<string, Array<{ ref: string; assets: Map<string, string> }>>();
    for (const snapshot of sourceSnapshots) {
      const config = (snapshot.projectData as any).businessRuntime;
      const assets = config.assetManifest?.assets || [];
      const paths = new Map<string, string>();
      for (const asset of assets) {
        paths.set(new URL(asset.ref, LOCAL_ORIGIN).pathname, normalizeUrl(asset.url));
      }
      for (const asset of assets) {
        const url = normalizeUrl(asset.url);
        const contexts = sourceContexts.get(url) || [];
        contexts.push({ ref: asset.ref, assets: paths });
        sourceContexts.set(url, contexts);
        if (/^[a-f0-9]{64}$/i.test(asset.sha256)) {
          const hash = asset.sha256.toLowerCase();
          if (sourceHashes.has(url) && sourceHashes.get(url) !== hash) {
            throw new BadRequestException('固定资源的版本hash不一致');
          }
          sourceHashes.set(url, hash);
        }
        if (
          !['data', 'drawing'].includes(asset.kind) ||
          !/\.json$/i.test(asset.ref) ||
          !/^[a-f0-9]{64}$/i.test(asset.sha256)
        ) continue;
        const hash = asset.sha256.toLowerCase();
        if (immutableJsonHashes.has(url) && immutableJsonHashes.get(url) !== hash) {
          throw new BadRequestException('固定JSON资源的版本hash不一致');
        }
        immutableJsonHashes.set(url, hash);
      }
    }
    const scanTarget = {
      project: payload.project,
      sceneData: payload.sceneData,
      pages: payload.pages?.map((page: any) => ({
        ...page,
        content: this.parsePageContent(page.contentJson),
      })),
    };

    const urls = new Set<string>();
    const fontIds = new Set<string>();
    this.collectResourceUrls(scanTarget, urls, { runtimeMedia });
    this.collectFontIds(scanTarget, fontIds);

    const resources: BundledResource[] = [];
    const rewriteMap = new Map<string, string>();
    const resourceByFetchUrl = new Map<string, BundledResource>();
    const failedUrls: string[] = [];
    const resourceUrl = (bundledPath: string) => `${portable ? './' : '/'}${bundledPath}`;

    const downloadResource = async (originalUrl: string, baseUrl?: string, binary = false): Promise<string | undefined> => {
      try {
        let fetchUrl = normalizeUrl(originalUrl, baseUrl);
        const contexts = baseUrl && !/^(?:https?:\/\/|\/)/i.test(originalUrl) ? sourceContexts.get(baseUrl) : undefined;
        if (contexts) {
          const candidates = new Set<string>();
          for (const context of contexts) {
            const pathname = new URL(originalUrl, new URL(context.ref, LOCAL_ORIGIN)).pathname;
            const candidate = context.assets.get(pathname);
            if (candidate) candidates.add(candidate);
          }
          // 资源API的/file不是原文件目录；相对依赖只认固定清单中的唯一来源。
          if (candidates.size !== 1) throw new Error('相对依赖缺少固定来源或版本不唯一');
          fetchUrl = [...candidates][0];
        }
        const parsedUrl = new URL(fetchUrl);
        const suffix = parsedUrl.origin === LOCAL_ORIGIN && parsedUrl.pathname.startsWith('/template-assets/')
          ? parsedUrl.search + parsedUrl.hash
          : parsedUrl.hash;
        const existed = resourceByFetchUrl.get(fetchUrl);
        if (existed) {
          const url = resourceUrl(existed.bundledPath) + suffix;
          rewriteMap.set(originalUrl, url);
          return url;
        }

        signal?.throwIfAborted();
        const loaded = await this.loadResource(fetchUrl, userId, workRoot, signal, managedResourcesOnly);
        const immutableHash = immutableJsonHashes.get(fetchUrl);
        const sourceSha256 = loaded.sha256;
        if (
          sourceHashes.has(fetchUrl) && sourceSha256 !== sourceHashes.get(fetchUrl)
        ) throw new Error('固定资源内容与清单hash不一致');
        const fileName = this.getResourceFileName(
          loaded.fileName
            ? `/${encodeURIComponent(loaded.fileName)}`
            : fetchUrl,
          loaded.contentType,
        );
        const bundledPath = `${EXPORT_RESOURCE_DIR}/${this.hashString(fetchUrl)}-${fileName}`;
        const resource: BundledResource = {
          originalUrl,
          bundledPath,
          fetchUrl,
          data: loaded.data,
          sha256: loaded.sha256,
          byteLength: loaded.byteLength,
          sourceSha256,
          sourceByteLength: loaded.byteLength,
        };
        resources.push(resource);
        resourceByFetchUrl.set(fetchUrl, resource);
        rewriteMap.set(originalUrl, resourceUrl(bundledPath) + suffix);

        // 固定hash的业务JSON由显式依赖URL消费，内文来源/文件名不是glTF式资源图。
        const hls = !binary && isHlsPlaylist(fileName, loaded.contentType);
        if (!binary && !immutableHash && (hls || this.isTextResource(fileName, loaded.contentType))) {
          const text = new TextDecoder().decode(await sourceBytes(resource.data));
          const nestedUrls = new Set<string>();
          const nestedReferences = new Map<string, string>();
          const hlsBinary = new Set<string>();
          if (
            /\.(?:json|gltf)$/i.test(fileName) ||
            /(?:application\/json|model\/gltf\+json)/i.test(
              loaded.contentType || '',
            )
          ) {
            this.collectResourceUrls(JSON.parse(text) as unknown, nestedUrls, {
              allowRelative: true,
              baseUrl: fetchUrl,
            });
          } else if (hls) {
            mapHlsReferences(text, (url, kind) => {
              if (!/^[a-z][a-z\d+.-]*:/i.test(url) || /^https?:/i.test(url)) {
                if (this.isBundlableResourceUrl(url, { allowRelative: true, allowExtensionless: true, baseUrl: fetchUrl })) {
                  nestedUrls.add(url);
                  if (['KEY', 'SESSION-KEY', 'MAP', 'PART', 'SEGMENT'].includes(kind)) hlsBinary.add(url);
                }
              }
              return url;
            });
          } else {
            this.collectResourceUrlsFromString(text, nestedUrls, {
              allowRelative: true,
              baseUrl: fetchUrl,
            });
          }
          for (const nestedUrl of nestedUrls) {
            const previous = rewriteMap.get(nestedUrl);
            const nested = await downloadResource(nestedUrl, fetchUrl, hlsBinary.has(nestedUrl));
            if (nested) nestedReferences.set(nestedUrl, nested);
            if (previous === undefined) rewriteMap.delete(nestedUrl);
            else rewriteMap.set(nestedUrl, previous);
          }
          // 所有打包资源位于同一目录，资源内部的相对引用以当前资源为基准。
          const nestedMap = portable
            ? new Map(Array.from(nestedReferences, ([from, to]) => [from, to.replace(/^\.?\/resources\//, './')]))
            : nestedReferences;
          const rewritten = strToU8(hls ? mapHlsReferences(text, (url) => nestedMap.get(url) || url) : this.rewriteResourceString(text, nestedMap));
          const rewrittenPath = path.join(workRoot, randomUUID());
          await fs.promises.writeFile(rewrittenPath, rewritten, { signal });
          resource.data = fileSource(rewrittenPath, signal);
          resource.sha256 = createHash('sha256').update(rewritten).digest('hex');
          resource.byteLength = rewritten.byteLength;
        }
        return resourceUrl(bundledPath) + suffix;
      } catch {
        failedUrls.push(originalUrl);
        return undefined;
      }
    };

    // 桌面工程常有多个独立的大模型。只并发处理无需递归解析的受管二进制文件。
    if (payload.desktop) {
      const models = [...urls].filter(url => /^\/models\/[^/]+\/versions\/[^/]+\/.+\.glb(?:[?#]|$)/i.test(url));
      const queue = models.values();
      const collect = async () => {
        for (const url of queue) {
          if (signal?.aborted) break;
          await downloadResource(url);
          urls.delete(url);
        }
      };
      await Promise.all(Array.from({ length: Math.min(models.length, 4) }, collect));
      signal?.throwIfAborted();
    }
    for (const url of urls) {
      signal?.throwIfAborted();
      await downloadResource(url);
    }

    const fontCssMap: Record<string, string> = {};
    for (const fontId of Array.from(fontIds)) {
      try {
        const cssText = await this.buildFontCss(fontId, userId);
        const fontResourceUrls = new Set<string>();
        const cssUrl = `${LOCAL_ORIGIN}/api/media/font/${encodeURIComponent(fontId)}/css`;
        this.collectResourceUrlsFromString(cssText, fontResourceUrls, {
          allowRelative: true,
          baseUrl: cssUrl,
        });
        const fontReferences = new Map<string, string>();
        for (const fontResourceUrl of fontResourceUrls) {
          const previous = rewriteMap.get(fontResourceUrl);
          const url = await downloadResource(fontResourceUrl, cssUrl);
          if (url) fontReferences.set(fontResourceUrl, url);
          if (previous === undefined) rewriteMap.delete(fontResourceUrl);
          else rewriteMap.set(fontResourceUrl, previous);
        }
        fontCssMap[fontId] = this.rewriteResourceString(cssText, fontReferences);
      } catch {
        failedUrls.push(`/api/media/font/${fontId}/css`);
      }
    }

    if (failedUrls.length) {
      throw new BadRequestException(
        `外部资源打包失败：${failedUrls.slice(0, 5).join('、')}${failedUrls.length > 5 ? ' 等' : ''}`,
      );
    }

    const rewrittenPayload = this.rewriteResourceUrls(
      payload,
      rewriteMap,
    ) as any;
    if (Object.keys(fontCssMap).length) {
      rewrittenPayload.fontCssMap = fontCssMap;
    }
    if (sourceSnapshots.length) {
      const byPath = new Map(
        resources.map((resource) => [resourceUrl(resource.bundledPath), resource]),
      );
      // 原保存快照必须在总rewrite之后附加，不能被本地资源URL覆盖。
      rewrittenPayload.industrialRuntime = {
        version: 1,
        mode: 'online',
        sourceSnapshots,
        resourceRelocations: Array.from(rewriteMap, ([from, to]) => {
          const resource = byPath.get(to.split(/[?#]/, 1)[0])!;
          return {
            from,
            to,
            sha256: resource.sha256,
            byteLength: resource.byteLength,
            sourceSha256: resource.sourceSha256,
            sourceByteLength: resource.sourceByteLength,
          };
        }),
      };
    }

    return {
      payload: rewrittenPayload,
      resources,
    };
  }

  private industrialSourceSnapshots(pages: any[]) {
    const snapshots: Array<{
      pageUid: string;
      sceneInstanceId: string;
      projectSource: unknown;
      projectData: unknown;
    }> = [];
    const collect = (value: any, pageUid: string) => {
      if (Array.isArray(value)) {
        value.forEach((item) => collect(item, pageUid));
        return;
      }
      if (!value || typeof value !== 'object') return;
      if (
        value.key === 'W3DEditor' &&
        value.option?.projectData?.businessRuntime?.enabled
      ) {
        snapshots.push({
          pageUid,
          sceneInstanceId: value.id,
          projectSource: value.option.projectSource || null,
          projectData: value.option.projectData,
        });
      }
      collect(value.groupList, pageUid);
      collect(value.childrenList, pageUid);
    };
    pages.forEach((page) =>
      collect(
        this.parsePageContent(page.contentJson)?.componentList,
        this.getPageUid(page),
      ),
    );
    return snapshots;
  }

  private async loadResource(
    fetchUrl: string,
    userId: string,
    workRoot: string,
    signal?: AbortSignal,
    managedResourcesOnly = false,
  ): Promise<{ data: ArchiveSource; sha256: string; byteLength: number; contentType?: string; fileName?: string }> {
    const fontId = this.getFontCssRequestId(fetchUrl);
    if (fontId) {
      const data = strToU8(await this.buildFontCss(fontId, userId));
      return {
        data,
        sha256: createHash('sha256').update(data).digest('hex'),
        byteLength: data.byteLength,
        contentType: 'text/css',
      };
    }

    const resource = await this.resources.resolveExportSource(fetchUrl, {
      userId,
    });
    const model = resource ? null : await this.models.resolveExportSource(fetchUrl, { userId });
    const authorized: { localPath?: string; signedUrl?: string; contentType?: string; fileName?: string; sha256: string } | null = resource || model;
    const parsedUrl = new URL(fetchUrl, LOCAL_ORIGIN);
    const templateAsset = parsedUrl.origin === LOCAL_ORIGIN && parsedUrl.pathname.startsWith('/template-assets/');
    if (managedResourcesOnly && !authorized && !templateAsset) throw new Error('CLI 运行包只接受已授权的工程资源和内置模板素材');
    const localPath = authorized?.localPath || (!authorized ? this.resolveLocalResourcePath(fetchUrl) : '');
    if (!authorized && !localPath && parsedUrl.origin === LOCAL_ORIGIN && parsedUrl.pathname.startsWith('/template-assets/')) {
      throw new Error('模板素材不存在');
    }
    let stream: Readable;
    let contentType = authorized?.contentType;
    if (localPath) {
      stream = fs.createReadStream(localPath, { signal });
      contentType ||= this.getContentTypeFromPath(localPath);
    } else {
      const response = await fetch(authorized?.signedUrl || this.resolveRemoteResourceUrl(fetchUrl), {
        headers: this.isExternalHttpUrl(fetchUrl) ? {} : undefined,
        ...(managedResourcesOnly ? { redirect: 'error' as const } : {}),
        signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`resource request failed: ${response.status}`);
      }
      stream = Readable.fromWeb(response.body as any);
      contentType ||= response.headers.get('content-type') || undefined;
    }
    const filePath = path.join(workRoot, randomUUID());
    const hash = createHash('sha256');
    let byteLength = 0;
    const measure = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        hash.update(chunk);
        byteLength += chunk.byteLength;
        callback(null, chunk);
      },
    });
    await pipeline(stream, measure, fs.createWriteStream(filePath, { flags: 'wx' }), { signal });
    const sha256 = hash.digest('hex');
    if (authorized?.sha256 && authorized.sha256 !== sha256) throw new Error('固定资源内容与版本hash不一致');
    return {
      data: fileSource(filePath, signal),
      sha256,
      byteLength,
      contentType,
      fileName: authorized?.fileName,
    };
  }

  private async buildFontCss(fontId: string, userId: string) {
    const entity = await this.resources.getResourceEntity(fontId, {
      id: userId,
    });
    if (entity.resourceType !== 'font') {
      throw new BadRequestException('字体不存在');
    }

    const metadata = entity.metadata || {};
    const family = metadata.fontFamily || entity.resourceName;
    const format =
      metadata.format ||
      path.extname(entity.originalFileName).replace('.', '') ||
      'truetype';
    const normalizedFormat = format === 'ttf' ? 'truetype' : format;
    return `@font-face {\n  font-family: '${family}';\n  src: url('${entity.fileUrl}') format('${normalizedFormat}');\n  font-weight: ${metadata.fontWeight || 'normal'};\n  font-style: ${metadata.fontStyle || 'normal'};\n  font-display: swap;\n}`;
  }

  private resolveLocalResourcePath(fetchUrl: string) {
    const url = new URL(fetchUrl, LOCAL_ORIGIN);
    if (url.origin !== LOCAL_ORIGIN) return '';
    const pathname = this.safeDecodeURIComponent(url.pathname);

    if (pathname.startsWith('/template-assets/')) {
      const roots = process.env.GLRICH_TEMPLATE_ASSETS_DIR
        ? [process.env.GLRICH_TEMPLATE_ASSETS_DIR]
        : [];
      for (const root of roots) {
        const candidate = this.resolveSafePath(root, pathname.slice('/template-assets/'.length));
        if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
        const realRoot = fs.realpathSync(root);
        const realPath = fs.realpathSync(candidate);
        const relative = path.relative(realRoot, realPath);
        if (!relative || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
          throw new BadRequestException('文件路径越界');
        }
        return realPath;
      }
      return '';
    }

    const videoPath = this.resolveLocalVideoResourcePath(pathname);
    if (videoPath) return videoPath;

    if (!this.isLocalPublicResourcePath(pathname)) return '';

    const relativePath = pathname.replace(/^\/+/, '');
    for (const publicRoot of this.resolvePublicRoots()) {
      const localPath = this.resolveSafePath(publicRoot, relativePath);
      if (fs.existsSync(localPath) && fs.statSync(localPath).isFile())
        return localPath;
    }
    return '';
  }

  private resolvePublicRoots() {
    const roots = [
      getW3DRuntimePaths().publicRoot,
      process.env.EDITOR_PUBLIC_DIR,
      path.resolve(process.cwd(), 'public'),
      path.resolve(process.cwd(), 'packages', 'editor-backend', 'public'),
      path.resolve(__dirname, '..', '..', '..', 'public'),
      path.resolve(__dirname, '..', '..', '..', '..', 'public'),
    ].filter(Boolean) as string[];

    return Array.from(new Set(roots.map((item) => path.resolve(item))));
  }

  private resolveRemoteResourceUrl(fetchUrl: string) {
    const url = new URL(fetchUrl, LOCAL_ORIGIN);
    if (url.origin !== LOCAL_ORIGIN) return fetchUrl;
    if (url.pathname.startsWith('/server-model-outputs/')) {
      const target =
        process.env.SERVER_MODEL_TARGET ||
        process.env.VITE_SERVER_MODEL_TARGET ||
        'http://localhost:8000';
      return `${target.replace(/\/$/, '')}/outputs/${url.pathname.slice('/server-model-outputs/'.length)}${url.search}`;
    }
    if (url.pathname.startsWith('/outputs/')) {
      const target =
        process.env.SERVER_MODEL_TARGET ||
        process.env.VITE_SERVER_MODEL_TARGET ||
        'http://localhost:8000';
      return `${target.replace(/\/$/, '')}${url.pathname}${url.search}`;
    }
    return fetchUrl;
  }

  private isLocalPublicResourcePath(pathname: string) {
    return (
      pathname.startsWith('/media/') ||
      pathname.startsWith('/video/') ||
      pathname.startsWith('/assets/') ||
      pathname.startsWith('/models/')
    );
  }

  private resolveLocalVideoResourcePath(pathname: string) {
    const directPrefix = '/video/';
    const streamPrefix = VIDEO_STREAM_PREFIXES.find((prefix) =>
      pathname.startsWith(prefix),
    );
    const rawName = streamPrefix
      ? pathname.slice(streamPrefix.length)
      : pathname.startsWith(directPrefix)
        ? pathname.slice(directPrefix.length)
        : '';

    if (!rawName) return '';

    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName) return '';
    if (!SUPPORTED_VIDEO_EXTENSIONS.has(path.extname(safeName).toLowerCase()))
      return '';

    for (const publicRoot of this.resolvePublicRoots()) {
      const localPath = this.resolveSafePath(
        publicRoot,
        path.join('video', safeName),
      );
      if (fs.existsSync(localPath) && fs.statSync(localPath).isFile())
        return localPath;
    }

    return '';
  }

  private normalizeResourceFetchUrl(
    value: string,
    baseUrl: string = LOCAL_ORIGIN,
  ) {
    const url = value.trim();
    if (/^https?:\/\//i.test(url)) return url;
    return new URL(url, baseUrl).toString();
  }

  private isBundlableResourceUrl(
    value: string,
    options: ResourceScanOptions = {},
  ) {
    const url = value.trim();
    if (!url || url.length > 2048) return false;
    if (url.startsWith('/__sources/')) return false;
    if (/^(data|blob|javascript|mailto|tel):/i.test(url)) return false;
    if (url.startsWith('#')) return false;
    const isHttp = /^https?:\/\//i.test(url);
    const isProtocolRelative = url.startsWith('//');
    const isRootRelative = url.startsWith('/');
    const isExplicitRelative = url.startsWith('./') || url.startsWith('../');
    const hasStaticPrefix = this.hasStaticResourcePrefix(url);
    const isRelative = !isHttp && !isProtocolRelative && !isRootRelative;
    if (
      isRelative &&
      !isExplicitRelative &&
      !hasStaticPrefix &&
      !options.allowRelative
    )
      return false;
    if (
      isRelative &&
      options.allowRelative &&
      !hasStaticPrefix &&
      !options.allowExtensionless &&
      !this.hasResourceExtension(url)
    )
      return false;
    if (this.isRuntimeFileUrl(url, options)) return false;

    return Boolean(options.allowExtensionless) || this.hasStaticResourcePrefix(url) || this.hasResourceExtension(url);
  }

  private collectResourceUrls(
    value: unknown,
    urls: Set<string>,
    options: ResourceScanOptions = {},
  ) {
    if (typeof value === 'string') {
      this.collectResourceUrlsFromString(value, urls, options);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => this.collectResourceUrls(item, urls, options));
      return;
    }
    if (value && typeof value === 'object') {
      Object.values(value as Record<string, unknown>).forEach((item) =>
        this.collectResourceUrls(item, urls, options),
      );
    }
  }

  private collectResourceUrlsFromString(
    value: string,
    urls: Set<string>,
    options: ResourceScanOptions = {},
  ) {
    const trimmed = value.trim();
    // CSS 和脚本里的地址单独提取，避免把整段内容误当作文件路径。
    const embedded = (candidate: string) => {
      const literal = /^(?:https?:\/\/|\/\/|\/|\.\.?\/)[^\s"'<>`{}]*$/i.test(candidate);
      return !literal && (
        /^(?:\{(?=\s*["'}])|\[(?=\s*["{\[]))/.test(candidate) ||
        /(?:\b(?:url|import|fetch|resolveImage)\s*\(|\b(?:src|href|poster|data-src|xlink:href)\s*=\s*["'])/i.test(candidate) ||
        (!/^https?:\/\//i.test(candidate) && /https?:\/\//i.test(candidate))
      );
    };
    const regs = [
      /url\(\s*(['"]?)([^'")]+)\1\s*\)/g,
      /\b(?:src|href|poster|data-src|xlink:href)=["']([^"']+)["']/gi,
      /\b(?:import|fetch|resolveImage)\s*\(\s*["']([^"']+)["']/g,
      /https?:\/\/[^\s"'<>`\\)]+/g,
      /^\s*([^#\s][^\s]*)\s*$/gm,
    ];

    regs.forEach((reg, index) => {
      let match: RegExpExecArray | null;
      while ((match = reg.exec(value))) {
        const url = match[2] || match[1] || match[0];
        if (index === regs.length - 1 && embedded(url)) continue;
        if (this.isBundlableResourceUrl(url, options)) urls.add(url);
      }
    });

    if (!embedded(trimmed) && this.isBundlableResourceUrl(trimmed, options)) {
      urls.add(trimmed);
    }
  }

  private collectFontIds(value: unknown, ids: Set<string>) {
    if (Array.isArray(value)) {
      value.forEach((item) => this.collectFontIds(item, ids));
      return;
    }
    if (!value || typeof value !== 'object') return;

    Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
      if (
        key.toLowerCase() === 'fontid' &&
        typeof item === 'string' &&
        item.trim()
      ) {
        ids.add(item.trim());
      }
      this.collectFontIds(item, ids);
    });
  }

  private rewriteResourceUrls(
    value: unknown,
    rewriteMap: Map<string, string>,
  ): unknown {
    if (typeof value === 'string')
      return this.rewriteResourceString(value, rewriteMap);
    if (Array.isArray(value))
      return value.map((item) => this.rewriteResourceUrls(item, rewriteMap));
    if (value && typeof value === 'object') {
      const result: Record<string, unknown> = {};
      Object.entries(value as Record<string, unknown>).forEach(
        ([key, item]) => {
          result[key] = this.rewriteResourceUrls(item, rewriteMap);
        },
      );
      return result;
    }
    return value;
  }

  private rewriteResourceString(
    value: string,
    rewriteMap: Map<string, string>,
  ) {
    const externalRanges = Array.from(value.matchAll(/(?:https?:)?\/\/[^\s"'<>\`\\)]+/gi), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }));
    const replacements: Array<{ start: number; end: number; destination: string }> = [];
    for (const [originalUrl, destination] of Array.from(rewriteMap.entries()).sort((a, b) => b[0].length - a[0].length)) {
      let start = value.indexOf(originalUrl);
      while (start >= 0) {
        const end = start + originalUrl.length;
        const external = externalRanges.find((range) => range.start <= start && start < range.end);
        if (
          (!external || (external.start === start && external.end === end)) &&
          !replacements.some((match) => start < match.end && end > match.start)
        ) replacements.push({ start, end, destination });
        start = value.indexOf(originalUrl, end);
      }
    }
    replacements.sort((a, b) => a.start - b.start);
    let cursor = 0;
    return replacements.map(({ start, end, destination }) => {
      const text = value.slice(cursor, start) + destination;
      cursor = end;
      return text;
    }).join('') + value.slice(cursor);
  }

  private injectStandaloneScripts(html: string, payload: any, portable: boolean) {
    const bootstrapScript = [
      '<script>',
      'if(!crypto.randomUUID){crypto.randomUUID=function(){var b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;var h=Array.from(b,function(v){return v.toString(16).padStart(2,"0");}).join("");return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);};}',
      'window.__GLRICH_STANDALONE_EXPORT__=true;',
      '</script>',
      `<script src="${portable ? './' : '/'}${EXPORT_DATA_FILE}"></script>`,
      ...(payload.desktop?.platform
        ? ['<script>window.__GLRICH_EXPORT_PROJECT__.apiBaseUrl=location.origin+"/api";</script>']
        : []),
    ].join('');

    const normalizedHtml = this.normalizeIndexAssetPaths(html).replace(
      /<title>.*?<\/title>/i,
      `<title>${String(payload.project?.projectName || 'glRich 项目预览').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</title>`,
    );

    if (normalizedHtml.includes('<script type="module"')) {
      return normalizedHtml.replace(
        /<script type="module"/,
        `${bootstrapScript}\n    <script type="module"`,
      );
    }

    return normalizedHtml.replace('</body>', `${bootstrapScript}\n  </body>`);
  }

  private normalizeIndexAssetPaths(html: string) {
    return html;
  }

  private parsePageContent(contentJson?: string) {
    if (!contentJson) return {};
    try {
      return JSON.parse(contentJson);
    } catch {
      return {};
    }
  }

  private collectDataSnapshotWarnings(pages: any[], requireModelSnapshot = false) {
    const warnings: Array<{
      pageUid: string;
      pageName: string;
      componentId: string;
      componentName: string;
      requestDataType: number;
    }> = [];

    pages.forEach((page) => {
      const content = this.parsePageContent(page.contentJson);
      const components = this.collectDynamicComponents(
        content.componentList || [],
      );
      components.forEach((component) => {
        const requestDataType = Number(component?.request?.requestDataType ?? STATIC_REQUEST_DATA_TYPE);
        const analysisQuery = component?.option?.biQuery?.enabled === true;
        if ((!Number.isFinite(requestDataType) || requestDataType === STATIC_REQUEST_DATA_TYPE) && !analysisQuery) return;
        const modelId = component?.request?.dataModelConfig?.modelId;
        const verifiedModelSnapshot = requireModelSnapshot && requestDataType === 3
          ? Boolean(modelId && component.request.offlineModelSnapshotId === modelId)
          : undefined;
        if (verifiedModelSnapshot ?? this.hasDatasetSnapshot(component?.option?.dataset)) return;

        warnings.push({
          pageUid: this.getPageUid(page),
          pageName: String(page?.pageName || ''),
          componentId: String(component?.id || component?.key || ''),
          componentName: String(
            component?.chartConfig?.title ||
              component?.chartConfig?.package ||
              component?.key ||
              '',
          ),
          requestDataType: Number.isFinite(requestDataType) ? requestDataType : STATIC_REQUEST_DATA_TYPE,
          ...(analysisQuery ? { analysisQuery: true } : {}),
          ...(verifiedModelSnapshot === false ? { modelSnapshotMissing: true } : {}),
        });
      });
    });

    return warnings;
  }

  private collectDynamicComponents(
    value: unknown,
    result: any[] = [],
    seen = new Set<unknown>(),
  ) {
    if (!value || typeof value !== 'object' || seen.has(value)) return result;
    seen.add(value);

    if (((value as any).request && typeof (value as any).request === 'object') || (value as any).option?.biQuery?.enabled === true) {
      result.push(value);
    }

    if (Array.isArray(value)) {
      value.forEach((item) =>
        this.collectDynamicComponents(item, result, seen),
      );
      return result;
    }

    Object.values(value as Record<string, unknown>).forEach((item) =>
      this.collectDynamicComponents(item, result, seen),
    );
    return result;
  }

  private hasDatasetSnapshot(dataset: unknown) {
    if (dataset === null || dataset === undefined || dataset === '')
      return false;
    if (Array.isArray(dataset)) return dataset.length > 0;
    if (typeof dataset !== 'object') return true;

    const value = dataset as Record<string, any>;
    if (Array.isArray(value.source)) {
      const header = typeof value.sourceHeader === 'number' ? Math.max(0, Math.floor(value.sourceHeader)) : value.sourceHeader === true ? 1 : 0;
      return value.source.length > header;
    }
    if (Array.isArray(value.rows)) return value.rows.length > 0;
    if (Array.isArray(value.data)) return value.data.length > 0;
    return Object.keys(value).some((key) => !['dimensions', 'columns', 'sourceHeader'].includes(key));
  }

  private getPageUid(page: any) {
    return String(page?.pageUid || page?.id || '');
  }

  private getUrlPathname(value: string) {
    try {
      return new URL(value, LOCAL_ORIGIN).pathname;
    } catch {
      return '';
    }
  }

  private getResourceExtension(value: string) {
    const pathname = this.getUrlPathname(value);
    const filename = this.safeDecodeURIComponent(
      pathname.split('/').pop() || '',
    );
    const match = filename.match(/\.([a-zA-Z0-9]+)$/);
    return match?.[1]?.toLowerCase() || '';
  }

  private hasResourceExtension(value: string) {
    const extension = this.getResourceExtension(value);
    return Boolean(extension && RESOURCE_EXTENSIONS.has(extension));
  }

  private hasStaticResourcePrefix(value: string) {
    const pathname = this.getUrlPathname(value);
    return STATIC_RESOURCE_PREFIXES.some((prefix) =>
      pathname.startsWith(prefix),
    );
  }

  private isRuntimeFileUrl(value: string, { baseUrl = LOCAL_ORIGIN, runtimeMedia }: ResourceScanOptions) {
    let url: URL;
    try {
      url = new URL(value, baseUrl);
    } catch {
      return false;
    }
    if (url.origin !== LOCAL_ORIGIN) return false;
    const pathname = url.pathname;
    return (
      pathname.startsWith('/static/') ||
      pathname.startsWith('/basis/') ||
      pathname.startsWith('/draco/') ||
      runtimeMedia?.has(this.safeDecodeURIComponent(pathname)) ||
      isRuntimePublicPath(pathname) ||
      pathname.startsWith('/icons/') ||
      pathname.startsWith('/monacoeditorwork/') ||
      pathname.startsWith('/textures/') ||
      pathname.startsWith(`/${EXPORT_RESOURCE_DIR}/`) ||
      pathname === '/favicon.ico'
    );
  }

  private isTextResource(url: string, contentType?: string | null) {
    const extension = this.getResourceExtension(url);
    if (TEXT_RESOURCE_EXTENSIONS.has(extension)) return true;
    return Boolean(
      contentType &&
      /^(text\/|application\/(json|javascript|x-javascript))/i.test(
        contentType,
      ),
    );
  }

  private getResourceFileName(value: string, contentType?: string | null) {
    const pathname = this.getUrlPathname(value);
    const decodedName = this.safeDecodeURIComponent(
      pathname.split('/').pop() || '',
    );
    const cleanName = decodedName
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_');

    if (cleanName && cleanName.includes('.')) return cleanName.slice(0, 120);

    const typeExtension = contentType?.split(';')[0]?.split('/')[1];
    const extension =
      this.getResourceExtension(value) || (isHlsPlaylist('', contentType) ? 'm3u8' : typeExtension) || 'bin';
    return `resource.${extension.replace(/[^a-zA-Z0-9]/g, '') || 'bin'}`;
  }

  private getContentTypeFromPath(filePath: string) {
    const extension = path.extname(filePath).replace('.', '').toLowerCase();
    return MIME_BY_EXTENSION[extension] || 'application/octet-stream';
  }

  private getFontCssRequestId(value: string) {
    if (this.isExternalHttpUrl(value)) return '';
    const pathname = this.getUrlPathname(value);
    const match = pathname.match(/^\/api\/media\/font\/([^/]+)\/css$/);
    return match?.[1] ? this.safeDecodeURIComponent(match[1]) : '';
  }

  private safeDecodeURIComponent(value: string) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  private safeJsonForScript(value: unknown) {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  private hashString(value: string) {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash).toString(36);
  }

  private sanitizeFileName(name: string) {
    return (name || 'project')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 80);
  }

  private resolveSafePath(root: string, relativePath: string) {
    const rootPath = path.resolve(root);
    const resolvedPath = path.resolve(rootPath, relativePath);
    if (
      !resolvedPath.startsWith(rootPath + path.sep) &&
      resolvedPath !== rootPath
    ) {
      throw new BadRequestException('文件路径越界');
    }
    return resolvedPath;
  }

  private isExternalHttpUrl(fetchUrl: string) {
    try {
      const url = new URL(fetchUrl);
      return url.origin !== LOCAL_ORIGIN;
    } catch {
      return false;
    }
  }
}
