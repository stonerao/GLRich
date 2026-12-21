import type { CliPageMediaStreamOperation } from '@w3d/contracts/schemas';
import { projectRequestHash } from '../projects/project-creation-requests';
import { optionRecord as record } from './display-fields';
import { canSetMediaDataset } from './page-media';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Layer = { id: string; type: string; component: DataRecord; locked: boolean };
type Source = CliPageMediaStreamOperation['source'];
type Protocol = NonNullable<Source>['protocol'];

function supportedProtocol(type: string): Protocol | undefined {
  if (type === 'Video') return 'hls';
  if (type === 'FlvPlayer') return 'flv';
}

function isHls(option: DataRecord) {
  return option.videoType === 'hls' || typeof option.dataset === 'string' && /\.m3u8(?:[?#]|$)/i.test(option.dataset);
}

function requiresMediaAuth(option: DataRecord) {
  return Boolean(option.withCredentials) || ['bearer', 'basic', 'custom'].includes(String(option.authMode)) ||
    Array.isArray(option.customHeaders) && option.customHeaders.some(value => {
      const { key, value: header } = record(value);
      return typeof key === 'string' && key.trim() && typeof header === 'string' && header.trim();
    });
}

function summarizeSource(type: string, option: DataRecord) {
  const protocol = supportedProtocol(type);
  if ((protocol === 'hls' && !isHls(option)) || !option.dataset) return { kind: 'empty' as const };
  const url = typeof option.dataset === 'string' ? URL.parse(option.dataset) : null;
  if (url && ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) && !url.username && !url.password) {
    return { kind: 'network' as const, origin: url.origin, protocol };
  }
  return { kind: 'legacy' as const, protocol };
}

export function pageStreamSummary(layer: Layer) {
  const protocol = supportedProtocol(layer.type);
  if (!protocol) return;
  const option = record(layer.component.option), hasAuth = requiresMediaAuth(option);
  return {
    protocol, current: summarizeSource(layer.type, option), hasAuth,
    editable: !layer.locked && !hasAuth && canSetMediaDataset(layer.component),
  };
}

function patchOption(type: string, option: DataRecord, source: Source) {
  if (!source && summarizeSource(type, option).kind === 'empty') return option;
  return { ...option, dataset: source?.url ?? '', ...(type === 'Video' ? { videoType: source ? 'hls' : 'file' } : {}) };
}

export type PageStreamChange = {
  kind: 'page-stream'; id: string; type: string; source: Source; previousHash: string;
  previous: ReturnType<typeof summarizeSource>; next: ReturnType<typeof summarizeSource>;
};

export function planPageStreamChange(layer: Layer, source: Source): PageStreamChange | undefined {
  const summary = pageStreamSummary(layer);
  if (!summary || !summary.editable || source && summary.protocol !== source.protocol) {
    throw cliError(422, 'PAGE_STREAM_TARGET_UNAVAILABLE', '当前组件、直播协议或数据及鉴权配置不支持修改直播源');
  }
  const option = record(layer.component.option), next = patchOption(layer.type, option, source);
  const previousHash = projectRequestHash(option);
  if (previousHash === projectRequestHash(next)) return;
  layer.component.option = next;
  return { kind: 'page-stream', id: layer.id, type: layer.type, source, previousHash,
    previous: summary.current, next: summarizeSource(layer.type, next) };
}

export function applyPageStreamChange(layer: Layer | undefined, change: PageStreamChange) {
  if (!layer || layer.type !== change.type || !pageStreamSummary(layer)?.editable ||
      projectRequestHash(record(layer.component.option)) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '视频来源或权限已变化，请重新预检');
  }
  layer.component.option = patchOption(layer.type, record(layer.component.option), change.source);
}
