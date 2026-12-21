import { createComponentMetadata } from '@w3d/components/catalog';
import { asRecord, mergeConfig, type Config, type W3DSession } from '../../../core/index.js';
import { markerNumber, markerRows, markerTarget, markerTypes, markerVector } from './data.js';

const defaults = createComponentMetadata('PointTypeMarkerManager')!.defaultConfig;
export const markerStates = [{ value: 'normal', label: '默认态' }, { value: 'hover', label: '悬停态' }, { value: 'click', label: '点击态' }, { value: 'highlight', label: '高亮态' }] as const;
export function markerStateStyles(config: Config, typeId: string): Config {
    const global = mergeConfig(asRecord(defaults.stateStyles), asRecord(config.stateStyles));
    const merged = mergeConfig(global, asRecord(asRecord(config.typeStateStyles)[typeId]));
    return Object.fromEntries(markerStates.map(({ value }) => {
        const style = asRecord(merged[value]);
        return [value, { ...style, color: style.color ?? null, scaleMultiplier: markerNumber(style.scaleMultiplier, 1), opacity: markerNumber(style.opacity, 1), offset: markerVector(style.offset) }];
    }));
}
export function updateMarkerState(session: W3DSession, id: string, typeId: string, patch: Config | null): void {
    const component = markerTarget(session, id), config = component.config;
    if (!markerTypes(config).some(type => type.id === typeId)) throw new Error('类型已移除');
    const map = { ...asRecord(config.typeStateStyles) };
    if (patch) map[typeId] = mergeConfig(asRecord(map[typeId]), patch);
    else delete map[typeId];
    session.execute({ type: 'update_marker_types', id, types: markerRows(config.types) as Config[], points: markerRows(config.points) as Config[], typeStateStyles: map });
}
export function markerMapping(config: Config): Config {
    return mergeConfig(asRecord(defaults.dataMapping), asRecord(config.dataMapping));
}
export function markerMappingTemplate(config: Config, template: string): Config {
    const next = markerMapping(config), paths = asRecord(next.paths);
    const values: Record<string, Config> = { separate: { types: 'types', points: 'points' }, list: { list: 'list' }, grouped: { types: 'types', groupedPoints: 'points' } };
    return { ...next, template, paths: { ...paths, ...values[template] } };
}
export function initializeMarkerBinding(session: W3DSession, id: string): void {
    const component = markerTarget(session, id), binding = asRecord(component.dataBinding), sources = markerRows(binding.sources);
    const existing = sources.some(raw => { const source = asRecord(raw); return source.bindProperty === 'dataSnapshot' || Array.isArray(source.bindProperties) && source.bindProperties.includes('dataSnapshot'); });
    const source = { id: 'source_' + crypto.randomUUID(), name: '点位快照数据源', mode: 'local', bindProperty: 'dataSnapshot', bindProperties: ['dataSnapshot'], localDataFormat: 'json', localFileName: '', localDataContent: '{\n  "types": [],\n  "points": []\n}', dataPath: '', transformFn: 'function transform(data) {\n  return data;\n}' };
    session.execute({ type: 'update_data_binding', id, expectedBinding: component.dataBinding, binding: { ...binding, enabled: true, sources: existing ? sources : [...sources, source] } });
}
