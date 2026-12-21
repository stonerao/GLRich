import { useEffect, useMemo, useRef } from 'react';
import { isCanonicalModelDataset } from '@w3d/screen-core';
import { Database } from 'lucide-react';
import { useComponentEvent, usePageControlContext } from '../provider';
import { useRuntimeOutputs } from '../../runtime/useOutputs';
import { useRenderStatus } from '../../runtime/health';
import type { PageRuntimeOverlays } from '../../runtime/overlays';
import type { ScreenRendererProps } from '../../types';
import { dataTable, distributionPlan, modelColumnAliases } from './model';
import './style.css';

export function DataSourceRenderer(props: ScreenRendererProps) {
    const { component, previewing } = props, context = usePageControlContext(), events = useComponentEvent(component);
    const datasetSignature = JSON.stringify(component.option.dataset), canonical = isCanonicalModelDataset(component.option.dataset);
    const table = useMemo(() => dataTable(props.dataState?.error ? null : component.option.dataset), [datasetSignature, props.dataState?.error]);
    const plan = useMemo(() => context ? distributionPlan(component, context.document, table, modelColumnAliases(component.request, props.dataState?.response)) : { patches: new Map<string, unknown>(), warnings: [] }, [context?.document, component.id, component.request, component.option.dataBindings, props.dataState?.response, table, canonical]);
    const owner = useRef<ReturnType<PageRuntimeOverlays['createOwner']> | null>(null), lastEvent = useRef('');
    useEffect(() => { const current = !previewing ? context?.scope.overlays.createOwner() : undefined; owner.current = current || null; return () => { owner.current = null; current?.dispose(); }; }, [context?.scope, component.id, previewing]);
    useEffect(() => { const current = owner.current; if (!current) return; current.batch(() => { current.restore(); for (const [id, value] of plan.patches) current.set(id, 'option', 'dataset', value); }); }, [context?.scope, context?.document, plan, previewing]);
    useRuntimeOutputs(component.id, { currentData: table.rows, rowCount: table.rows.length }, !previewing);
    const signature = JSON.stringify([datasetSignature, props.dataState?.requestIdentity, props.dataState?.updatedAt]), error = props.dataState?.error || '';
    useEffect(() => {
        if (previewing || !events.enabled || props.editing && !props.interacting || props.dataState?.loading) return;
        const key = error ? 'error:' + error + ':' + props.dataState?.requestIdentity : 'loaded:' + signature;
        if (lastEvent.current === key) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return; lastEvent.current = key;
            void events.emit(error ? 'onDataError' : 'onDataLoaded', error ? { error } : { data: table.rows, rowCount: table.rows.length });
        });
        return () => { cancelled = true; };
    }, [signature, error, previewing, events.enabled, props.editing, props.interacting, props.dataState?.loading]);
    useRenderStatus(error, props.dataState?.loading === true);
    return <div className="screen-data-distributor" aria-label="数据源"><Database size={28} aria-hidden="true" /><strong>数据源</strong>
        <span>{props.dataState?.loading ? '正在读取数据…' : error ? '读取失败' : table.rows.length + ' 行 · ' + plan.patches.size + ' 个绑定'}</span>
        {error && <span className="screen-data-distributor-warning" role="status">{error}</span>}
        {plan.warnings.length > 0 && <span className="screen-data-distributor-warning" role="status">{plan.warnings.join('；')}</span>}
    </div>;
}
