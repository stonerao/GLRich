import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useInsightScope, useInsightValue, type PageInsightScope } from '../../../charts/analysis/scope';
import { useControlClock, usePageVisibility } from '../../../controls/clock';
import { resolveBusinessEntity, resolveEntityLocation } from '../../../monitor/entity-location';
import { bindSceneEntitySelections, sceneEntitySources, type SceneEntitySelection } from '../../../monitor/scene-adapter';
import type { useSceneControl } from './useSceneControl';

const defaultFields = { entity: 'entity', feature: 'sceneFeature', sceneEntity: 'sceneEntity' };
type SelectionMessage = ReturnType<PageInsightScope['channel']>['value'];
type Lease = { scope: PageInsightScope; ownerId: string; group: string; filterGroup: string; target: string; runtime: unknown; instance: unknown; fields: string; sourceId: string | null };

export function useSceneSelection(componentId: string, model: ReturnType<typeof useSceneControl>) {
    const scope = useInsightScope(), { option, scene } = model, group = option.interactionScope || '', filterGroup = option.filterScope || '', sample = option.dataMode === 'sample';
    const channel = scope.channel(group, sample), message = useInsightValue(channel), registered = useInsightValue(scope.filterSources(filterGroup, false)), selection = message?.selection;
    const fields = option.selectionFields || defaultFields, fieldsKey = JSON.stringify(fields), mode = option.dataMode || 'bound', visible = usePageVisibility();
    const [mappingError, setMappingError] = useState(''), enabled = Boolean(model.interactive && option.followSelection && mode === 'bound'), expected = model.instance;
    const active = useRef<SceneEntitySelection | null>(null), pending = useRef<{ event: SceneEntitySelection; token: SelectionMessage } | null>(null);
    const lease = useRef<Lease | null>(null), leaseEpoch = useRef(0);
    const loading = Object.values(registered).some(source => source.diagnostics?.status === 'loading');
    const waiting = Boolean(pending.current && pending.current.token === channel.value || loading && message?.ownerId === componentId && message.sourceId === lease.current?.sourceId);
    const resolvedLocation = resolveEntityLocation(selection, fields, model.snapshot?.entitySources || [], mode);
    const location = waiting ? { target: null, error: loading ? '数据源正在加载，暂不能确认场景映射' : mappingError } : resolvedLocation;
    const release = (owner: Lease | null) => {
        if (!owner?.sourceId) return;
        const target = owner.scope.channel(owner.group, false), current = target.value;
        if (current?.ownerId === owner.ownerId && current.sourceId === owner.sourceId) target.value = null;
        owner.sourceId = null;
    };
    const reconcile = (event: SceneEntitySelection) => {
        if (!enabled || !expected || !scene.target || scene.runtime?.getScene() !== expected || event.entityRef === null) return;
        if (!group) { pending.current = null; setMappingError('请设置实体联动组'); return; }
        const target = scope.channel(group, false), sourceId = `scene:${scene.target.id}:${event.featureRef}`;
        const owned = () => target.value?.ownerId === componentId && target.value.sourceId === sourceId;
        const sources = scope.filterSources(filterGroup, false).value, loading = Object.values(sources).some(source => source.diagnostics?.status === 'loading');
        if (loading) { pending.current = { event, token: target.value }; setMappingError('数据源正在加载，暂不能确认场景映射'); return; }
        const fail = (error: string) => {
            if (owned()) { target.value = null; if (lease.current?.sourceId === sourceId) lease.current.sourceId = null; }
            active.current = null; pending.current = { event, token: target.value }; setMappingError(error);
        };
        if (sceneEntitySources(expected).filter(source => source.ref === event.featureRef).length !== 1) { fail('场景中没有唯一匹配的实体来源'); return; }
        const rows = [...new Set(Object.entries(sources).sort(([a], [b]) => a.localeCompare(b)).flatMap(([, source]) => source.rows))];
        const mapped = resolveBusinessEntity(rows, fields, event.featureRef, event.entityRef);
        if (!mapped.rows.length) { fail(mapped.error || '所选场景实体尚未映射业务实体'); return; }
        const current = target.value, selected = current?.selection, sameEntity = selected?.entityValues?.length === 1 && Object.is(selected.entityValues[0], mapped.values[0]);
        pending.current = null; setMappingError('');
        if (sameEntity && !owned()) { active.current = null; return; }
        const label = String(mapped.rows[0].name ?? mapped.values[0]);
        active.current = event;
        if (owned() && sameEntity && selected?.label === label && JSON.stringify(selected.rows) === JSON.stringify(mapped.rows)) return;
        if (lease.current) lease.current.sourceId = sourceId;
        scope.publish(group, { sourceId, ownerId: componentId, sample: false, selection: { kind: 'rows', label, rows: mapped.rows, entityValues: mapped.values } });
    };
    const receive = (event: SceneEntitySelection) => {
        if (!enabled || !expected || scene.runtime?.getScene() !== expected) return;
        if (event.entityRef !== null) { pending.current = null; reconcile(event); return; }
        if (pending.current?.event.featureRef === event.featureRef && (!event.clearedEntityRef || pending.current.event.entityRef === event.clearedEntityRef)) { pending.current = null; setMappingError(''); }
        if (active.current?.featureRef === event.featureRef && (!event.clearedEntityRef || active.current.entityRef === event.clearedEntityRef)) {
            const waiting = pending.current, current = scope.channel(group, false), retain = waiting && waiting.token === current.value;
            release(lease.current); active.current = null;
            if (retain && pending.current === waiting) waiting.token = current.value;
            if (!pending.current) setMappingError('');
        }
    };
    const receiver = useRef(receive); useLayoutEffect(() => { receiver.current = receive; });
    useEffect(() => {
        const current = enabled && scene.runtime && scene.target && expected ? { scope, ownerId: componentId, group, filterGroup, target: scene.target.id, runtime: scene.runtime, instance: expected, fields: fieldsKey, sourceId: null } : null;
        const previous = lease.current, same = previous && current && previous.scope === current.scope && previous.ownerId === current.ownerId && previous.group === current.group && previous.filterGroup === current.filterGroup && previous.target === current.target && previous.runtime === current.runtime && previous.instance === current.instance && previous.fields === current.fields;
        if (previous && !same) { release(previous); active.current = null; pending.current = null; setMappingError(''); }
        if (!same) lease.current = current;
        const epoch = ++leaseEpoch.current;
        return () => { queueMicrotask(() => { if (leaseEpoch.current === epoch) { release(lease.current); lease.current = null; active.current = null; pending.current = null; } }); };
    }, [scope, group, filterGroup, fieldsKey, enabled, scene.runtime, scene.target?.id, expected, componentId]);
    const binding = useRef<ReturnType<typeof bindSceneEntitySelections> | null>(null);
    useEffect(() => {
        if (!enabled || !scene.runtime || !expected) return;
        const current = bindSceneEntitySelections(scene.runtime.getScene, event => receiver.current(event), { emitRepeated: true, emitRemoval: true }); binding.current = current;
        return () => { current.dispose(); if (binding.current === current) binding.current = null; };
    }, [enabled, scene.runtime, scene.target?.id, expected]);
    useEffect(() => {
        const waiting = pending.current, current = scope.channel(group, false).value;
        if (waiting) {
            if (current !== waiting.token) { pending.current = null; if (current?.selection) setMappingError(''); }
            else if (!Object.values(registered).some(source => source.diagnostics?.status === 'loading')) reconcile(waiting.event);
            return;
        }
        const event = active.current;
        if (!event || !scene.target) return;
        const sourceId = `scene:${scene.target.id}:${event.featureRef}`;
        if (current?.ownerId !== componentId || current.sourceId !== sourceId) { active.current = null; if (lease.current?.sourceId === sourceId) lease.current.sourceId = null; if (current?.selection) setMappingError(''); return; }
        if (!Object.values(registered).some(source => source.diagnostics?.status === 'loading')) reconcile(event);
    }, [scope, group, filterGroup, registered, message, enabled, scene.runtime, scene.target?.id, expected, fieldsKey, componentId]);
    useControlClock(Boolean(enabled && visible), 1000, () => binding.current?.sync());
    return { selection, location, resolvedLocation, mappingError };
}
