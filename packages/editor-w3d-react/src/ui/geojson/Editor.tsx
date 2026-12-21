import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, FieldRow, Input, Select } from '@w3d/ui';
import { cloneGeojsonCityDemo } from '@w3d/components/catalog';
import { asRecord, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { AssetPickerRequest } from '../ResourcePicker.js';
import { RawJson } from '../properties/Field.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';
import { geojsonLabelIds, geojsonLabelPatch, geojsonMockMetrics, geojsonSourcePatch, type RegionOption } from './data.js';
import { GeojsonRegions } from './Regions.js';

interface GeojsonInstance extends RuntimeEvents { regionMap: Map<string, { id: string; name: string }>; getRegionStats(): Config; getRegionMeta(id: string): Config | null; reload(): Promise<unknown>; updateData(data: Config[]): Promise<unknown>; focusRegion(id: string): boolean; setSelectedRegions(ids: string[]): unknown; clearSelection(): unknown }
const events = ['loaded', 'loadStart', 'loadError', 'selectionChange', 'dataUpdate', 'labelUpdate'] as const;
export function GeojsonEditor({ component, session, runtime, openAsset }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; openAsset(request: AssetPickerRequest): void }) {
    const [activeId, setActiveId] = useState(''), [sourceChoice, setSourceChoice] = useState<string | null>(null), [error, setError] = useState(''), [sourceError, setSourceError] = useState(''), [busy, setBusy] = useState(false), ticket = useRef(0), mounted = useRef(false);
    const read = useCallback((instance: GeojsonInstance | null) => ({ stats: instance?.getRegionStats() || {}, regions: instance?.regionMap ? [...instance.regionMap.values()].map(row => ({ id: row.id, name: row.name })) : [], meta: instance?.getRegionMeta(activeId) || null }), [activeId]);
    const { instance, data } = useRuntimeState<GeojsonInstance, { stats: Config; regions: RegionOption[]; meta: Config | null }>(runtime, component.name, events, read), authoredSource = String(component.config.sourceType || 'inline'), sourceType = sourceChoice || authoredSource, labels = geojsonLabelIds(component.config);
    useEffect(() => { setSourceChoice(null); }, [authoredSource]);
    useEffect(() => { if (!data.regions.some(row => row.id === activeId)) setActiveId(data.regions[0]?.id || ''); }, [data.regions, activeId]);
    useEffect(() => {
        mounted.current = true; setBusy(false); setSourceError(''); setError('');
        const failed = (payload: unknown) => setSourceError(String(asRecord(payload).message || 'GeoJSON 数据加载失败')), clear = () => setSourceError('');
        instance?.on('loadError', failed); instance?.on('loadStart', clear); instance?.on('loaded', clear);
        return () => { mounted.current = false; ticket.current++; instance?.off('loadError', failed); instance?.off('loadStart', clear); instance?.off('loaded', clear); };
    }, [instance]);
    const current = (allowLocked: boolean) => { const target = session.getSnapshot().document.components.find(row => row.id === component.id); if (!target || !instance || runtime?.getScene()?.componentManager.get(target.name) !== instance as unknown) throw new Error('数据城市组件尚未就绪'); if (target.locked && !allowLocked) throw new Error('请先解锁数据城市组件'); return instance; };
    const run = async (action: (target: GeojsonInstance) => unknown, allowLocked = false) => {
        const turn = ++ticket.current; setBusy(true); setError('');
        try { await action(current(allowLocked)); }
        catch (reason) { if (mounted.current && turn === ticket.current) setError(reason instanceof Error ? reason.message : '数据城市操作失败'); }
        finally { if (mounted.current && turn === ticket.current) setBusy(false); }
    };
    const commit = (config: Config): boolean => { try { session.execute({ type: 'update_component', id: component.id, config }); if (config.sourceType) setSourceChoice(null); setError(''); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : '保存数据城市配置失败'); return false; } };
    const chooseSource = (value: string) => {
        if (value === authoredSource) setSourceChoice(null);
        else if (value === 'url' ? Boolean(component.config.url) : Boolean(component.config.data)) commit({ sourceType: value });
        else setSourceChoice(value);
    };
    const focus = (id: string) => void run(target => { if (!target.focusRegion(id)) throw new Error('当前区域不可聚焦，请等待加载完成'); }, true);
    return <section className="w3dr-geojson-editor" aria-label="数据城市业务配置">{Boolean(error || sourceError) && <p role="alert" className="w3dr-error">{error || sourceError}</p>}
        <section className="w3dr-geojson-section"><h3>数据源</h3><FieldRow label="数据源类型"><Select label="城市数据源类型" value={sourceType} options={[{ value: 'inline', label: '内联 JSON' }, { value: 'url', label: 'URL' }]} disabled={component.locked} onValueChange={chooseSource} /></FieldRow>
            {sourceChoice && <p className="w3dr-property-message">提供{sourceChoice === 'url' ? '资源地址或选择资源' : '内联数据或使用模拟数据'}后切换，当前场景继续使用已加载的数据源。</p>}
            {sourceType === 'url' ? <FieldRow label="GeoJSON URL"><Input aria-label="城市 GeoJSON URL" key={String(component.config.url || '')} defaultValue={String(component.config.url || '')} disabled={component.locked} placeholder="/mock/geojson-city-demo.json" onBlur={event => { if (event.target.value !== component.config.url && (!sourceChoice || event.target.value.trim())) commit(sourceChoice ? geojsonSourcePatch('url', event.target.value) : { url: event.target.value }); }} /><Button size="sm" disabled={component.locked} onClick={() => openAsset({ componentId: component.id, field: 'url', category: 'geojson', label: 'GeoJSON 数据', currentValue: String(component.config.url || '') })}>选择 GeoJSON 资源</Button></FieldRow> : <><p className="w3dr-property-message">可使用模拟数据；手写 GeoJSON 放入高级配置。</p><RawJson label="城市内联 GeoJSON" value={component.config.data} disabled={component.locked} onCommit={value => commit(geojsonSourcePatch('inline', value, false))} /></>}
            <FieldRow label="居中模式" hint="自动居中将数据范围中心投影到原点；手动中心在基础属性中配置。"><Select label="城市居中模式" value={asRecord(component.config.coordinateSystem).centerMode === 'auto' ? 'auto' : 'manual'} options={[{ value: 'auto', label: '自动居中' }, { value: 'manual', label: '手动中心' }]} disabled={component.locked} onValueChange={value => commit({ coordinateSystem: { centerMode: value } })} /></FieldRow>
            <div className="w3dr-geojson-actions"><Button size="sm" disabled={component.locked} onClick={() => commit(geojsonSourcePatch('inline', cloneGeojsonCityDemo()))}>使用模拟数据</Button><Button size="sm" disabled={component.locked || busy || !instance} onClick={() => void run(target => target.reload())}>{busy ? '处理中…' : '重新加载'}</Button><Button size="sm" disabled={component.locked || busy || !data.regions.length} onClick={() => void run(target => target.updateData(geojsonMockMetrics(data.regions)))}>生成模拟指标</Button><Button size="sm" disabled={!data.regions.length || busy} onClick={() => { const first = data.regions[0].id; setActiveId(first); focus(first); }}>聚焦首个区域</Button><Button size="sm" disabled={!instance || busy} onClick={() => void run(target => target.clearSelection(), true)}>清空选中</Button></div>
        </section><section className="w3dr-geojson-section" aria-label="城市运行状态"><h3>运行状态</h3><dl className="w3dr-geojson-stats"><div><dt>区域数量</dt><dd>{String(data.stats.regionCount || 0)}</dd></div><div><dt>选中数量</dt><dd>{String(data.stats.selectedCount || 0)}</dd></div><div><dt>数据源</dt><dd>{String(data.stats.sourceType || sourceType)}</dd></div></dl></section>
        <GeojsonRegions regions={data.regions} activeId={activeId} meta={data.meta} selectedLabels={labels} disabled={component.locked || busy} onActive={setActiveId} onFocus={() => focus(activeId)} onSelect={() => void run(target => target.setSelectedRegions([activeId]))} onLabels={ids => commit(geojsonLabelPatch(ids))} />
    </section>;
}
