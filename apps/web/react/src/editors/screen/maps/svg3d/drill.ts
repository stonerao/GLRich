import { findAdcodeByName, hasMap, isMapChild, mapLevel } from './mapList';
import type { DrillDownConfig, DrillPathItem } from './core/types';

export interface DrillRoot { source: string; code: string; name: string }
export interface DrillTarget { id: string; name: string; featureId?: string | number; properties?: Record<string, unknown> }

export interface MapTransition {
    direction: 'down' | 'back';
    from: DrillPathItem;
    to: DrillPathItem;
    path: DrillPathItem[];
    index?: number;
}

export function validateChildMaps(config: DrillDownConfig) {
    if (config.regionKey !== undefined && typeof config.regionKey !== 'string') throw Error('区域业务键必须是字段名称');
    if (config.children === undefined) return;
    if (!Array.isArray(config.children)) throw Error('子地图规则 children 必须是数组');
    const keys = new Set<string>();
    for (const rule of config.children) {
        if (!rule || [rule.parent, rule.key, rule.map].some(key => typeof key !== 'string' || !key.trim())) throw Error('每条下钻规则需要 parent、key 和 map');
        const source = rule.source;
        if (source !== undefined && typeof source !== 'string' && (!source || !['Feature', 'FeatureCollection'].includes(source.type))) throw Error('子地图 source 需要 GeoJSON、地图文本或资源地址');
        if (!(typeof source === 'string' ? source.trim() : source) && !hasMap(rule.map)) throw Error('自定义子地图需要填写 source：' + rule.map);
        const key = JSON.stringify([rule.parent, rule.key]);
        if (keys.has(key)) throw Error('同一父地图重复配置了区域：' + rule.key);
        keys.add(key);
    }
}

export function regionKey(target: DrillTarget, field?: string): string {
    const properties = target.properties;
    const preferred = field ? properties?.[field] : undefined;
    const value = preferred ?? properties?.adcode ?? properties?.iso_a2 ?? target.featureId;
    return typeof value === 'number' || typeof value === 'string' ? String(value) : '';
}

export class MapDrill {
    private root: DrillRoot = { source: '', code: '', name: '地图' };
    private request: AbortController | null = null;
    path: DrillPathItem[] = [];
    constructor(
        private config: DrillDownConfig,
        private load: (code: string, signal: AbortSignal) => Promise<string>,
        private apply: (source: string, signal: AbortSignal, transition: MapTransition, commit: (content: string) => void) => Promise<void>,
        private notice: (message: string) => void,
        private busy: (value: boolean) => void
    ) {}

    get current(): DrillPathItem {
        return this.path.at(-1) ?? { name: this.root.name, level: mapLevel(this.root.code), regionId: '', adcode: this.root.code || 'root', svgSource: this.root.source };
    }

    configure(root: DrillRoot, config: DrillDownConfig, reset: boolean) {
        if (reset || JSON.stringify(config) !== JSON.stringify(this.config)) this.cancel();
        if (reset) { this.root = root; this.path = []; }
        this.config = config;
    }

    rootSource(source: string) { this.root.source = source; }

    async down(target: DrillTarget): Promise<boolean> {
        this.cancel();
        if (this.config.type === '0') return this.unavailable('当前地图未启用下钻');
        const from = this.current, key = regionKey(target, this.config.regionKey);
        const rule = this.config.children?.find(item => item.parent === from.adcode && item.key === key);
        let code = rule?.map;
        if (!rule) {
            if (from.adcode === 'world') {
                if (target.properties?.iso_a2 === 'CN') code = '100000';
            } else if (hasMap(from.adcode) || (!this.config.regionKey && !this.config.children?.length)) {
                const parent = hasMap(from.adcode) ? from.adcode : undefined;
                const adcode = target.properties?.adcode;
                const candidate = adcode != null ? String(adcode) : findAdcodeByName(target.name, parent);
                if (candidate && hasMap(candidate) && (!parent || isMapChild(parent, candidate))) code = candidate;
            }
        }
        if (!code) return this.unavailable('该区域没有配置下级地图');
        const before = this.path.length ? this.path : [from];
        if (before.some(item => item.adcode === code)) return this.unavailable('下钻目标已在当前路径中');
        const level = rule?.source ? from.level + 1 : mapLevel(code);
        if (this.config.levels.find(item => item.level === level)?.enabled === false) return this.unavailable('当前配置已关闭该层级下钻');
        const to: DrillPathItem = { name: target.name, level, regionId: target.id, adcode: code, svgSource: typeof rule?.source === 'string' ? rule.source : rule?.source ? JSON.stringify(rule.source) : '', properties: target.properties };
        return this.navigate({ from, to, path: [...before, to], direction: 'down' });
    }

    async back(index: number): Promise<boolean> {
        if (!Number.isInteger(index) || index < 0 || index >= this.path.length - 1) return false;
        this.cancel();
        return this.navigate({ from: this.current, to: this.path[index], path: index === 0 ? [] : this.path.slice(0, index + 1), direction: 'back', index });
    }

    private unavailable(message: string): false { this.notice(message); return false; }

    private async navigate(transition: MapTransition) {
        const request = new AbortController();
        this.request = request; this.busy(true); this.notice('');
        try {
            const source = transition.to.svgSource || await this.load(transition.to.adcode, request.signal);
            request.signal.throwIfAborted();
            await this.apply(source, request.signal, transition, content => {
                request.signal.throwIfAborted();
                transition.to.svgSource = content;
                this.path = transition.path;
            });
            return !request.signal.aborted;
        } catch (reason) {
            if (!request.signal.aborted) this.notice(reason instanceof Error ? reason.message : '地图切换失败，请重试');
            return false;
        } finally {
            if (this.request === request) { this.request = null; this.busy(false); }
        }
    }

    cancel() {
        if (this.request) { this.request.abort(); this.request = null; this.busy(false); }
    }
    dispose() { this.cancel(); }
}
