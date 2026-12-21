import { Suspense, use, useState } from 'react';
import { findComponentById, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { Sparkles } from 'lucide-react';
import { readToken } from '../../../api/client';
import { ScaledPreview } from '../charts/ScaledPreview';
import { useComponentPreview } from '../data/provider';
import { sourceMode } from '../data/request';
import type { ScreenComponentLoader } from '../load-component';
import { screenRenderer } from '../registry';
import { ComponentRenderBoundary } from '../runtime/health';
import type { ScreenRendererProps } from '../types';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { catalogFields, customInstanceFields, datasetFields, earthSettingsFields, settingsComponentType } from './fields';
import { applyDraftChanges, draftChanges } from './model';
import { useSettingsAI } from './useSettingsAI';

interface Props { component: ScreenComponent; session: ScreenSession; area: string; disabled: boolean; prepareInput?: () => void }
function Preview({ load, component }: { load: ScreenComponentLoader<ScreenRendererProps>; component: ScreenComponent }) {
    const value = load(), Renderer = typeof value === 'function' ? value : use(value);
    return <Renderer component={component} editing previewing />;
}

function ComponentSettingsDialog({ component, session, area, disabled, close, prepareInput }: Props & { close(): void }) {
    const [base] = useState(() => ({ option: component.option, request: component.request, actor: readToken() }));
    const [option, setOption] = useState(() => structuredClone(base.option)), [error, setError] = useState('');
    const key = settingsComponentType(component), local = sourceMode(component.request) === 0;
    const changes = draftChanges(base.option, option), markDraftInput = useStagedDraftRegistration(Boolean(changes.length), close);
    const ai = useSettingsAI({ component, session, disabled, area, draft: option, update: setOption, initialOpen: true, fields: draft =>
        key === 'ThreeEarth01' ? earthSettingsFields(draft) : [
            ...(key === 'CustomComponentRenderer' ? customInstanceFields(draft) : []), ...catalogFields(component, draft, local),
            ...(local && key !== 'HtmlCommon' && typeof draft.dataset !== 'string' ? datasetFields(draft, ['dataset']) : []),
        ] });
    const load = screenRenderer(key)?.Renderer, preview = useComponentPreview({ ...component, option });
    const apply = () => {
        try {
            prepareInput?.();
            const snapshot = session.getSnapshot(), current = findComponentById(snapshot.document, component.id);
            if (disabled || !current || readToken() !== base.actor || settingsComponentType(current) !== key) throw Error('当前组件不可编辑或已变化');
            if (current.request !== base.request) throw Error('数据来源已变化，请重新打开设置');
            const merged = applyDraftChanges(current.option, changes);
            session.updateComponent(component.id, draft => { draft.option = merged; }, { label: 'AI 修改组件设置' });
            close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '修改组件设置失败'); }
    };
    return <DialogContent title="AI 修改组件设置" description={String(component.chartConfig?.title || key)} className="screen-general-ai-dialog" onInputCapture={markDraftInput}>
        {ai.panel}
        {load && ai.hasChanges && <div className="screen-general-ai-preview">
            <p className="muted">{preview.remote ? '预览使用当前运行数据' : '预览使用静态数据'}</p>
            <ScaledPreview width={component.attr.w} height={component.attr.h} background="#121a26">
                <ComponentRenderBoundary identity={load}><Suspense fallback={<p role="status">正在加载组件预览</p>}><Preview load={load} component={preview.component} /></Suspense></ComponentRenderBoundary>
            </ScaledPreview>
        </div>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="screen-settings-ai-actions"><Button onClick={close}>取消</Button><Button variant="primary" onClick={apply} disabled={disabled || !changes.length}>确认修改</Button></div>
    </DialogContent>;
}

export function ComponentSettingsAIEntry(props: Props) {
    const [open, setOpen] = useState(false);
    return <><Button type="button" size="sm" variant="secondary" disabled={props.disabled} title={props.disabled ? '当前组件不可编辑' : undefined} onClick={() => setOpen(true)}>
        <Sparkles size={15} aria-hidden="true" />AI 修改
    </Button><Dialog open={open} onOpenChange={setOpen}>{open && <ComponentSettingsDialog {...props} close={() => setOpen(false)} />}</Dialog></>;
}
