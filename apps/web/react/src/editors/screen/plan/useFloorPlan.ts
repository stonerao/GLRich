import { useEffect, useMemo, useRef, useState } from 'react';
import { readToken } from '../../../api/client';
import { useComponentEvent, usePageControlContext } from '../data/provider';
import { useMonitor } from '../monitor/useMonitor';
import { bindSceneEntitySelections, sceneComponentType, sceneFeatureRef } from '../monitor/scene-adapter';
import { useSceneControl } from '../w3d/controls/ui/useSceneControl';
import type { ScreenRendererProps } from '../types';
import { mappedPlanFloor, planNodes, type FloorPlanOption, type PlanNode } from './model';
import { useRuntimeOutputs } from '../runtime/useOutputs';

export function useFloorPlan(props: ScreenRendererProps) {
    const monitor = useMonitor(props), option = monitor.option as unknown as FloorPlanOption, events = useComponentEvent(props.component), context = usePageControlContext();
    const interactive = monitor.interactive && events.enabled && !props.previewing, enabled = interactive && option.linkScene !== false && option.dataMode === 'bound';
    const parsed = useMemo(() => { try { return { nodes: planNodes(monitor.rows, option), error: '' }; } catch (reason) { return { nodes: [] as PlanNode[], error: reason instanceof Error ? reason.message : '平面数据无效' }; } }, [monitor.rows, option.floors, option.fields, option.coordinateMode, option.featureRef]);
    const nodes = parsed.nodes, floor = option.activeFloor ? option.floors.find(item => item.id === option.activeFloor) : option.floors[0], selected = nodes.filter(node => monitor.selectedKeys.has(node.key)), current = selected.length === 1 ? selected[0] : null;
    const selectionKey = JSON.stringify(selected.map(node => node.key)), scene = useSceneControl({ ...props, component: { ...props.component, option: { ...props.component.option, dataMode: enabled ? 'bound' : 'pending' } } }, false, JSON.stringify([selectionKey, option.floors, option.featureRef]));
    const [error, setError] = useState(''), [locating, setLocating] = useState(false), sequence = useRef(0), origin = useRef(''), actor = readToken();
    const latest = useRef({ scene, option, nodes, current, monitor, interactive, enabled, context, actor }); latest.current = { scene, option, nodes, current, monitor, interactive, enabled, context, actor };
    const output = useMemo(() => ({ currentEntity: current ? current.row[option.fields.entity] : null }), [current?.key, current?.row, option.fields.entity]);
    const writeOutput = useRuntimeOutputs(props.component.id, output, !props.previewing);
    const feature = (node: PlanNode) => { const sources = latest.current.scene.snapshot?.entitySources || [], matches = node.sceneFeature ? sources.filter(item => [item.ref, item.name].includes(node.sceneFeature)) : sources; return matches.length === 1 ? matches[0] : null; };
    const choose = (items: PlanNode[], source?: string, emit = true) => {
        if (!interactive) return;
        writeOutput({ currentEntity: items.length === 1 ? items[0].row[option.fields.entity] : null });
        if (items.length === 1) context?.scope.events.updateOption(props.component.id, { activeFloor: items[0].floor });
        monitor.select(items.map(node => node.row), items.map(node => node.label).join('、'), items.length === 1 ? items[0].row[option.fields.entity] : null, source, emit);
    };
    const changeFloor = (id: string) => { if (context && interactive) context.scope.events.updateOption(props.component.id, { activeFloor: id }); };
    const control = async (node: PlanNode | null, selectedFloor: string, focus: boolean) => {
        const run = ++sequence.current, lease = latest.current, valid = () => sequence.current === run && latest.current.enabled && latest.current.context?.scope === lease.context?.scope && latest.current.scene.scene.runtime === lease.scene.scene.runtime && readToken() === lease.actor;
        if (!enabled) return;
        setLocating(true);
        try {
            const mapped = option.floors.find(item => item.id === selectedFloor);
            if (mapped?.sceneBuildingRef && mapped.sceneFloorRef && !scene.snapshot?.buildings.find(item => item.ref === mapped.sceneBuildingRef)?.floors.some(item => item.ref === mapped.sceneFloorRef && item.selected)) {
                if (!await scene.execute({ type: 'floor', ref: mapped.sceneBuildingRef, floorRef: mapped.sceneFloorRef, action: 'select' }) || !valid()) return;
            }
            if (node && focus) {
                const source = feature(node); if (!node.sceneEntity || !source) throw Error('此实体需要唯一的三维目标与实体映射');
                if (!valid()) return;
                if (!await scene.execute({ type: 'entity', ref: source.ref, entityRef: node.sceneEntity, focus: true })) throw Error('三维实体定位失败，请检查映射');
            }
            if (valid()) setError('');
        } catch (reason) { if (valid()) setError(reason instanceof Error ? reason.message : '场景控制失败'); }
        finally { if (sequence.current === run) setLocating(false); }
    };
    const selectFloor = (id: string) => { changeFloor(id); choose([]); void control(null, id, false); };
    useEffect(() => {
        sequence.current++; setLocating(false);
        if (!interactive || !current) return;
        changeFloor(current.floor);
        if (origin.current === current.key || monitor.scope.channel(option.interactionScope, option.dataMode === 'sample').value?.sourceId.startsWith('scene:')) { origin.current = ''; void control(null, current.floor, false); return; }
        void control(current, current.floor, option.autoFocus);
    }, [selectionKey, current?.floor, enabled, scene.scene.runtime, scene.scene.target?.id]);
    useEffect(() => { if (selected.some(node => node.floor !== option.activeFloor) && option.activeFloor) choose([], undefined, false); }, [option.activeFloor]);
    useEffect(() => {
        sequence.current++; setError(''); setLocating(false);
        if (!enabled || !scene.scene.runtime) return;
        const runtime = scene.scene.runtime, scope = context?.scope; let disposed = false;
        const active = () => !disposed && latest.current.enabled && latest.current.context?.scope === scope && latest.current.scene.scene.runtime === runtime && readToken() === actor;
        const bindings = bindSceneEntitySelections(() => active() ? runtime.getScene() : null, detail => {
            if (!active()) return;
            const value = latest.current, matches = value.nodes.filter(node => feature(node)?.ref === detail.featureRef && node.sceneEntity === detail.entityRef), source = `scene:${value.scene.scene.target?.id}:${detail.featureRef}`;
            if (detail.entityRef === null) { if (value.current && feature(value.current)?.ref === detail.featureRef) value.monitor.select([], '', null, source, false); return; }
            if (matches.length > 1) { setError('同一三维实体映射到多个平面实体，请修正映射'); return; }
            const node = matches[0]; if (!node || node.key === value.current?.key) return;
            origin.current = node.key; value.monitor.select([node.row], node.label, node.row[value.option.fields.entity], source, false);
        });
        const floors: (() => void)[] = [];
        for (const component of [...(runtime.getScene()?.componentManager?.components || new Map()).values()]) {
            if (sceneComponentType(component) !== 'ExplodedView') continue;
            const callback = (detail: { floorIndex: string | number }) => {
                if (!active()) return;
                try {
                    const floorRef = detail.floorIndex === undefined || detail.floorIndex === null ? undefined : String(detail.floorIndex);
                    if (floorRef === undefined) return;
                    const mapped = mappedPlanFloor(latest.current.option.floors, sceneFeatureRef(component), floorRef);
                    if (!mapped) { setError('当前三维楼层未映射到平面资源'); return; }
                    sequence.current++; latest.current.context?.scope.events.updateOption(props.component.id, { activeFloor: mapped.id }); setError('');
                } catch (reason) { setError(reason instanceof Error ? reason.message : '楼层映射无效'); }
            };
            component.on('floorSelected', callback); floors.push(() => component.off('floorSelected', callback));
        }
        return () => { disposed = true; sequence.current++; bindings.dispose(); floors.forEach(stop => stop()); };
    }, [enabled, scene.scene.runtime, scene.instance, context?.scope, actor, props.component.id]);
    return { ...monitor, option, nodes, floor, current, selected, choose, selectFloor, locate: () => { void control(current, floor?.id || '', true); }, scene, interactive, busy: locating || scene.busy, error: error || (enabled ? scene.message : ''), message: monitor.message || parsed.error || (!floor ? option.floors.length ? '所选楼层不存在' : '请配置楼层和平面资源' : '') };
}
