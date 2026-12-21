import { projectStandaloneRuntimeScene } from '../../../public-share/scene-data';
import type { DocumentNode, SourceResolver } from './sources';

const list = (value: unknown): DocumentNode[] => Array.isArray(value) ? value : [];

// 保留独立场景原有的方法事件白名单，桌面包另行解析私有工程的数据绑定。
export function desktopScene(scene: DocumentNode) {
  const projected = projectStandaloneRuntimeScene(scene);
  const bindings = new Map(list(scene.components).map(item => [item.id, item.dataBinding]));
  return {
    ...projected,
    components: projected.components.map(item => ({
      ...item, dataBinding: bindings.get((item as DocumentNode).id),
    })),
    dataSourceConfig: scene.dataSourceConfig || {},
    apiBaseUrl: scene.apiBaseUrl,
    alarmRules: list(Array.isArray(scene.alarmRules) ? scene.alarmRules : scene.alarmRules?.rules),
  };
}

export function mapScene(scene: DocumentNode, label: string, resolve: SourceResolver) {
  const global = scene.dataSourceConfig || {};
  const publicSources = list(global.publicDataSources);
  const used = new Set<DocumentNode>();
  const base = String(scene.apiBaseUrl || '');
  const bind = (source: DocumentNode, name: string) => {
    if (source.mode === 'local' || source.enabled === false) return;
    if (source.mode === 'public-source') {
      const shared = publicSources.find(item => item.id === source.publicSourceId);
      if (!shared) return resolve('invalid', '', name, false);
      used.add(shared);
      bindActual(shared, name);
      delete source.url;
      delete source.websocketUrl;
      return;
    }
    bindActual(source, name);
  };
  const paths = new Map<DocumentNode, string>();
  const bindActual = (source: DocumentNode, name: string) => {
    if (source.mode === 'data-access') return resolve('platform', '', name, false);
    const socket = source.mode === 'websocket' || source.mode === 'mqtt';
    if (!socket && source.mode && source.mode !== 'http') return resolve('invalid', '', name, false);
    const raw = String((source.mode === 'websocket' && source.websocketUrl) || source.url || '').trim();
    const service = source.mode === 'mqtt' ? global.mqttUrl
      : socket ? global.websocketUrl : global.baseUrl || base;
    const prefix = source.useGlobalUrl === false ? base : String(service || '');
    const url = !raw ? (source.useGlobalUrl === false ? '' : prefix)
      : /^(https?|wss?):\/\//i.test(raw) || !prefix
        ? raw : prefix.replace(/\/+$/, '') + '/' + raw.replace(/^\/+/, '');
    const route = resolve(socket ? 'websocket' : 'http', url, name, false);
    if (route) paths.set(source, route.id === 'platform' ? '/api/' + route.path : route.path);
  };

  if (scene.businessRuntime?.enabled) resolve('platform', '', label + ' · 工业服务', false);
  for (const component of list(scene.components)) {
    const binding = component.dataBinding;
    if (!binding) continue;
    binding.sources = list(binding.sources).filter(item => binding.enabled !== false && item.enabled !== false);
    for (const item of binding.sources) {
      bind(item, [label, component.name || component.id, item.name].filter(Boolean).join(' · '));
    }
  }
  for (const alarm of list(Array.isArray(scene.alarmRules) ? scene.alarmRules : scene.alarmRules?.rules)) {
    if (alarm.enabled === false) continue;
    const name = label + ' · ' + (alarm.name || '告警');
    if (alarm.sourceMode === 'data-source') resolve('platform', '', name, false);
    if (alarm.sourceMode === 'public-source') bind({ mode: 'public-source', publicSourceId: alarm.sourceId }, name);
  }
  for (const [source, path] of paths) {
    source.url = path;
    if (source.mode === 'websocket') source.websocketUrl = path;
  }
  if (scene.dataSourceConfig) {
    global.publicDataSources = publicSources.filter(item => used.has(item));
    delete global.baseUrl;
    delete global.websocketUrl;
    delete global.mqttUrl;
  }
  delete scene.apiBaseUrl;
}
