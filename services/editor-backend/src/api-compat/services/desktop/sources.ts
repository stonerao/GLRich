import { BadRequestException, ConflictException } from '@nestjs/common';
import { projectRequestHash } from '../../../projects/project-creation-requests';
import { mapScene } from './scene';
import { mapScreen } from './screen';

export type DocumentNode = Record<string, any>;
type SourceType = 'http' | 'websocket' | 'platform';
interface Choice {
  id: string;
  mode: 'live' | 'snapshot';
  target: string;
}
export interface Source extends Choice {
  name: string;
  type: SourceType;
  uses: string[];
  canSnapshot: boolean;
}
export interface DesktopInput {
  id: string;
  releaseId?: string;
  fingerprint?: string;
  sources?: Choice[];
}
export type SourceResolver = (
  type: SourceType | 'invalid', address: string, label: string, canSnapshot: boolean,
) => { id: string; path: string } | undefined;

const secret = /^(?:authorization|proxy-authorization|cookie|set-cookie|(?:x[-_])?(?:api[-_]?key|access[-_]?token|auth[-_]?token|secret|token)|client[-_]?secret|password|mqttPassword|mqttUsername|apiSecret|refreshToken)$/i;
function containsCredential(value: unknown): boolean {
  if (typeof value === 'string' && /^\s*[{[]/.test(value) && /(?:token|secret|password|authorization|api[-_]?key|cookie)/i.test(value)) {
    try { return containsCredential(JSON.parse(value)); } catch { return false; }
  }
  if (!value || typeof value !== 'object') return false;
  const node = value as DocumentNode;
  if (typeof node.key === 'string' && secret.test(node.key.trim()) && node.value) return true;
  return Object.entries(node).some(([key, item]) =>
    (secret.test(key.trim()) && Boolean(item) && ['string', 'number'].includes(typeof item)) || containsCredential(item));
}

function validateTarget(source: Source, value: unknown) {
  const fail = () => new BadRequestException(source.name + ' 部署地址不合法');
  if (typeof value !== 'string' || !URL.canParse(value) || /[\\\s?#@]/.test(value)) throw fail();
  const url = new URL(value);
  const protocols = source.type === 'websocket' ? ['ws:', 'wss:'] : ['http:', 'https:'];
  if (!protocols.includes(url.protocol) || !url.hostname || url.port === '0' ||
      !/^[/a-zA-Z0-9_~%.-]*$/.test(url.pathname) || (source.type === 'platform' && /\/api\/?$/.test(url.pathname))) throw fail();
  return url.href.replace(/\/+$/, '');
}

export function desktopPlan(
  payload: DocumentNode, api: string | undefined, hasData: (value: unknown) => boolean,
  countResources: (value: unknown) => number,
) {
  // 发布快照转换为编辑器页面时会临时补上当前时间，这两项不代表版本变更。
  const stablePages = (payload.pages as DocumentNode[]).map(page => ({
    ...page, createTime: undefined, updateTime: undefined,
  }));
  const fingerprint = projectRequestHash({ project: payload.project, pages: stablePages, scene: payload.sceneData });
  const warnings = new Set<string>(), blockers = new Set<string>();
  const platform = String(api || '').replace(/\/api\/?$/, '');
  const catalog = new Map<string, Source>();
  const snapshots: Array<(ids: Set<string>) => void> = [];
  let scenes = 0;
  const resolve: SourceResolver = (type, address, label, canSnapshot) => {
    const invalid = () => {
      blockers.add(label + ' 的接口地址或引用无法解析，请检查来源、协议及动态主机名');
      return undefined;
    };
    if (type === 'invalid') return invalid();
    let target = platform, suffix = '';
    if (type !== 'platform') {
      if (!address || /[\\\r\n]/.test(address) || /^(?:\{\{|\$\{)/.test(address)) return invalid();
      // 只解析源站，保留路径参数和变量表达式的原文。
      const absolute = /^(https?|wss?):\/\/([^/?#]+)(.*)$/i.exec(address);
      if (absolute) {
        if (/[{}$@]/.test(absolute[2])) return invalid();
        const origin = absolute[1] + '://' + absolute[2];
        if (!URL.canParse(origin)) return invalid();
        const parsed = new URL(origin);
        if ((type === 'websocket') !== parsed.protocol.startsWith('ws')) return invalid();
        target = parsed.origin;
        suffix = absolute[3];
        if (type === 'http' && target === platform && suffix.startsWith('/api/')) {
          type = 'platform';
          suffix = suffix.slice(5);
        }
      } else {
        if (address.startsWith('//') || /^[a-z][\w+.-]*:/i.test(address) || type !== 'http') return invalid();
        type = 'platform';
        suffix = address;
      }
      if (suffix.split('?')[0].split('/').some(part => /^(?:\.|%2e){2}$/i.test(part))) return invalid();
      if (Array.from(new URLSearchParams(suffix.split('?')[1]).keys()).some(key => secret.test(key))) {
        blockers.add(label + ' 的 URL 中包含凭据，不能写入交付包');
      }
    }
    const key = type + ':' + target;
    let source = catalog.get(key);
    if (!source) {
      const isPlatform = type === 'platform';
      source = {
        id: isPlatform ? 'platform' : 's' + (catalog.size + 1),
        name: isPlatform ? '平台业务服务' : new URL(target).host,
        type, target, mode: 'live', uses: [], canSnapshot: true,
      };
      catalog.set(key, source);
    }
    source.canSnapshot &&= canSnapshot;
    if (!source.uses.includes(label)) source.uses.push(label);
    return {
      id: source.id,
      path: (type === 'platform' ? '' : '/__sources/' + source.id + '/') + suffix.replace(/^\/+/, ''),
    };
  };
  const scene = (value: DocumentNode, label: string) => {
    scenes++;
    mapScene(value, label, resolve);
    if (containsCredential(value)) blockers.add(label + ' 含有凭据，请移除后改用现场认证或业务代理');
  };
  if (payload.sceneData) scene(payload.sceneData, '独立三维');
  const pages = (payload.pages as DocumentNode[]).map(page => {
    const label = String(page.pageName || page.pageUid || page.id);
    let content: DocumentNode;
    try { content = JSON.parse(page.contentJson || '{}'); }
    catch { throw new BadRequestException(label + ' 页面数据无法解析'); }
    if (page.pageRole === 'control') resolve('platform', '', label + ' · 遥控', false);
    snapshots.push(mapScreen(content, label, resolve, scene, hasData, warnings));
    if (containsCredential(content)) blockers.add(label + ' 含有凭据，请移除后改用现场认证或业务代理');
    if (/\b(?:fetch|WebSocket|XMLHttpRequest|EventSource)\s*\(/.test(page.contentJson)) {
      warnings.add(label + ' 存在脚本网络调用，脚本中的动态地址需另行核对');
    }
    return { page, content };
  });
  const sources = [...catalog.values()];
  const inspection = {
    fingerprint, pages: pages.length, scenes,
    resources: countResources({ pages: pages.map(item => item.content), scene: payload.sceneData, project: payload.project }),
    sources, warnings: [...warnings], blockers: [...blockers],
  };
  return {
    inspection,
    apply(input: DesktopInput) {
      if (input.fingerprint !== fingerprint) throw new ConflictException('项目内容已变化，请重新检查后打包');
      if (inspection.blockers.length) throw new BadRequestException(inspection.blockers[0]);
      const choices = new Map(Array.isArray(input.sources) ? input.sources.map(item => [item?.id, item] as const) : []);
      if (choices.size !== sources.length || input.sources?.length !== sources.length) throw new BadRequestException('接口源清单已变化，请重新检查');
      const saved = new Set<string>();
      const selected = sources.map(source => {
        const choice = choices.get(source.id);
        if (!choice || !(choice.mode === 'live' || (choice.mode === 'snapshot' && source.canSnapshot))) {
          throw new BadRequestException(source.name + ' 缺少有效的实时配置或数据快照');
        }
        if (choice.mode === 'snapshot') saved.add(source.id);
        return {
          id: source.id, name: source.name, type: source.type, mode: choice.mode,
          target: choice.mode === 'snapshot' ? '' : validateTarget(source, choice.target),
        };
      });
      snapshots.forEach(apply => apply(saved));
      for (const { page, content } of pages) page.contentJson = JSON.stringify(content);
      payload.desktop = {
        platform: selected.some(item => item.type === 'platform' && item.mode === 'live'),
        live: sources.length - saved.size, snapshots: saved.size,
      };
      return { version: 1, sources: selected };
    },
  };
}
