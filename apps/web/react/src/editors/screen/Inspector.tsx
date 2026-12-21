import { applyContainerLayout, findComponentById, isAutoLayoutChild, isLocked, record, selectionBounds, selectionRoots, transformSelection, writePath,
    type Rect, type ScreenComponent, type ScreenSession, type ScreenSnapshot } from '@w3d/screen-core';
import { Fragment, memo, Suspense, use, useCallback, useState, type ReactNode } from 'react';
import { Leaf, Rocket, Wrench, Zap } from 'lucide-react';
import type { ScreenInspectorProps } from './types';
import { CommitTextField, EmptyState, FieldRow, FormDensity, PanelHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { PageAssetProvider } from '../../api/assets/provider';
import { screenInspector } from './registry';
import type { ScreenComponentLoader } from './load-component';
import { ComponentRenderBoundary } from './runtime/health';
import { ComponentDataSettings } from './data/Settings';
import { VariableBindingsInspector } from './variables/BindingsInspector';
import { EventsInspector } from './runtime/EventsInspector';
import { ResolutionOverride } from './profiles/Override';
import type { ResolutionProfile } from './profiles/model';
import { ResponsiveConstraints } from './profiles/Constraints';
import { CanvasSettings } from './canvas/Settings';
import { ComponentEffects } from './appearance/Effects';
import { ComponentLayer } from './appearance/Layer';
import { ComponentAnimations } from './appearance/Animations';
import { SceneTimeDraftNotice } from './components/Webgl/Controls/SceneTimeController/drafts';
import { GeometryFields } from './geometry/Fields';
import { ContainerSettings } from './layout/ContainerSettings';
import { ItemLayoutFields } from './layout/ItemSettings';
import { ComponentSettingsAIEntry } from './ai-settings/ComponentSettings';
import './inspector.css';
import './charts/styles.css';

type InspectorProps = { session: ScreenSession; editingSession?: ScreenSession; snapshot: ScreenSnapshot; onError?: (message: string) => void; pageRole?: 'display' | 'control'; profile?: ResolutionProfile; sizeLocked?: boolean; disabled?: boolean; sceneEditorRequest?: ScreenInspectorProps['sceneEditorRequest']; prepareInput?: () => void };

export const Inspector = memo(function Inspector(props: InspectorProps) {
    return <PageAssetProvider><InspectorContent {...props} /></PageAssetProvider>;
});

function SelectedComponentInspector({ load, ...props }: ScreenInspectorProps & { load: ScreenComponentLoader<ScreenInspectorProps> }) {
    const renderer = load();
    const Inspector = typeof renderer === 'function' ? renderer : use(renderer);
    return <Inspector {...props} />;
}

function InspectorContent({ session, editingSession = session, snapshot, onError, pageRole, profile, sizeLocked, disabled = false, sceneEditorRequest, prepareInput }: InspectorProps) {
    const locations = selectionRoots(editingSession.getSnapshot().document, snapshot.selection), bounds = selectionBounds(locations);
    const component = locations.length === 1 ? findComponentById(snapshot.document, locations[0].component.id) : undefined;
    const loadInspector = component && screenInspector(component.key || component.chartConfig?.key);
    const propertiesDisabled = disabled || snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving';
    const positionLocked = locations.some(isLocked), automatic = locations.some(isAutoLayoutChild);
    const flowing = component && locations[0].position === 'flow', fixed = component && locations[0].position === 'fixed';
    const run = useCallback((action: () => unknown) => { try { if (disabled) throw new Error('当前工作区不可编辑，请稍后重试'); action(); onError?.(''); } catch (reason) { onError?.(reason instanceof Error ? reason.message : '修改属性失败'); } }, [disabled, onError]);
    if (!bounds) return <aside className="screen-inspector"><PanelHeader title="画布设置" /><SceneTimeDraftNotice session={editingSession} run={run} prepareInput={prepareInput} /><CanvasSettings session={session} snapshot={snapshot} pageRole={pageRole} profile={profile} sizeLocked={sizeLocked} disabled={disabled} run={run} />
        <EmptyState title="选择对象以编辑属性" description="支持框选、多选与组合编辑。" /></aside>;
    const rect = component ? locations[0].component.attr : bounds;
    const changeRect = (key: keyof Rect, value: number) => run(() => {
        const next = { x: rect.x, y: rect.y, w: rect.w, h: rect.h, [key]: value };
        if (fixed) session.updateComponent(component.id, draft => { draft.attr[key] = value; }, { label: '修改固定组件的几何' });
        else editingSession.setRects(component ? { [component.id]: next } : transformSelection(locations, next));
    });
    const fitCanvas = component && !locations[0].parent && !fixed && !flowing ? () => run(() => {
        prepareInput?.();
        const { width, height } = editingSession.getSnapshot().document.editCanvasConfig;
        editingSession.setRects({ [component.id]: { x: 0, y: 0, w: width, h: height } }, { label: '铺满画布' });
    }) : undefined;
    const container = component?.childrenList ? record(component.containerConfig) : null;
    const customization = <>
        <div className="screen-component-properties">
            <div className="inspector-section screen-geometry">
                {component && <FieldRow className="screen-property-row" label="名称"><CommitTextField label="组件名称" key={component.id + String(component.chartConfig?.title)} value={component.chartConfig?.title || ''} disabled={propertiesDisabled} maxLength={12}
                    onValueCommit={value => {
                        if (!value.length) {
                            run(() => { throw new Error('请输入至少一个字符的组件名称'); });
                        } else if (value !== component.chartConfig?.title) {
                            run(() => session.updateComponent(component.id, draft => {
                                draft.chartConfig = { ...draft.chartConfig, title: value };
                            }, { label: '重命名组件' }));
                        }
                    }} /></FieldRow>}
                {component && <ItemLayoutFields location={locations[0]} session={session} disabled={propertiesDisabled || positionLocked} run={run} />}
                {!flowing && <GeometryFields rect={rect} disabled={propertiesDisabled || automatic || (positionLocked && !component)} positionLocked={positionLocked} alignToCanvas={locations.length === 1} onChange={changeRect} onFitCanvas={fitCanvas}
                    anchors={fixed ? component.layoutItem : undefined} hideAlignment={Boolean(fixed)}
                    onDistribute={locations.length >= 3 ? axis => run(() => { prepareInput?.(); editingSession.distribute(snapshot.selection, axis); }) : undefined}
                    onAlign={alignment => run(() => { prepareInput?.(); editingSession.align(snapshot.selection, alignment, locations.length === 1); })} />}
                {automatic && !flowing && <p className="muted inspector-note">位置和尺寸由容器自动布局决定。</p>}
                {positionLocked && <p className="muted inspector-note">位置已锁定，仍可编辑组件属性。</p>}
                {profile && <p className="muted">当前档案位置与尺寸使用画布像素。</p>}
            </div>
            {component && <ComponentLayer component={component} session={session} topLevel={!locations[0].ancestors.length} disabled={propertiesDisabled} run={run} />}
            {profile && component && <ResolutionOverride session={session} profile={profile} componentId={component.id} disabled={propertiesDisabled} positionLocked={positionLocked} layoutManaged={Boolean(flowing || fixed)} />}
            {component && !flowing && !fixed && <ResponsiveConstraints id={component.id} responsive={component.responsive} session={session} disabled={propertiesDisabled} run={run} />}
            {component && <ComponentEffects id={component.id} styles={component.styles} grouped={Boolean(component.groupList)} session={session} disabled={propertiesDisabled} run={run} />}
        </div>
        {container && component && <><PanelHeader title="容器子项布局" /><div className="inspector-section">
            <ContainerSettings config={container} disabled={propertiesDisabled || positionLocked}
                changeLayout={layout => run(() => session.updateComponent(component.id, draft => applyContainerLayout(draft, layout), { label: '修改容器子项布局' }))}
                edit={(path, value) => run(() => session.updateComponent(component.id, draft => {
                    const config = record(draft.containerConfig);
                    writePath(config, path.split('.'), value);
                    draft.containerConfig = config;
                }, { label: '修改容器布局参数' }))} />
        </div></>}
        {loadInspector && component && <><PanelHeader title="组件配置" />
            <div className="screen-component-config">
                <ComponentRenderBoundary identity={loadInspector}><Suspense fallback={<p role="status">正在加载组件配置</p>}>
                    <SelectedComponentInspector load={loadInspector} component={component} session={session} disabled={propertiesDisabled} sceneEditorRequest={sceneEditorRequest} />
                </Suspense></ComponentRenderBoundary>
            </div>
        </>}
    </>;

    return <FormDensity value="compact"><aside className={component ? 'screen-inspector screen-inspector--component' : 'screen-inspector'} data-mogl-form-density="compact" aria-label="组件属性">
        <SceneTimeDraftNotice session={editingSession} activeId={component?.id} run={run} prepareInput={prepareInput} />
        <Fragment key={JSON.stringify([profile?.key, component?.key || component?.chartConfig?.key, ...locations.map(location => location.component.id)])}>
            {component ? <ComponentInspectorTabs component={component} session={session} disabled={propertiesDisabled} run={run} prepareInput={prepareInput} onError={onError}>
                {customization}
            </ComponentInspectorTabs> : customization}
            {snapshot.error && <p className="form-error inspector-section" role="alert">{snapshot.error.message}</p>}
        </Fragment>
    </aside></FormDensity>;
}

function ComponentInspectorTabs({ children, component, session, disabled, run, prepareInput, onError }: {
    children: ReactNode;
    component: ScreenComponent;
    session: ScreenSession;
    disabled: boolean;
    run: (action: () => unknown) => void;
    prepareInput?: () => void;
    onError?: (message: string) => void;
}) {
    const [tab, setTab] = useState('customization');
    // 首次打开后保持挂载，切回时保留未提交的表单内容。
    const [visited, setVisited] = useState<string[]>([]);
    const changeTab = (value: string) => {
        try {
            prepareInput?.();
            setVisited(current => current.includes(value) ? current : [...current, value]);
            setTab(value);
            onError?.('');
        } catch (reason) {
            onError?.(reason instanceof Error ? reason.message : '切换组件配置失败');
        }
    };

    const area = { customization: '组件设置 · 定制', animation: '组件设置 · 动画', data: '组件设置 · 数据', events: '组件设置 · 事件' }[tab] ?? '组件设置';
    return <><PanelHeader title="组件设置" actions={<ComponentSettingsAIEntry component={component} session={session} area={area} disabled={disabled} prepareInput={prepareInput} />} />
        <Tabs className="screen-inspector-tabs" value={tab} onValueChange={changeTab}>
        <TabsList className="screen-inspector-tab-list" aria-label="组件配置">
            <TabsTrigger value="customization">定制<Wrench size={14} aria-hidden="true" /></TabsTrigger>
            <TabsTrigger value="animation">动画<Leaf size={14} aria-hidden="true" /></TabsTrigger>
            <TabsTrigger value="data">数据<Zap size={14} aria-hidden="true" /></TabsTrigger>
            <TabsTrigger value="events">事件<Rocket size={14} aria-hidden="true" /></TabsTrigger>
        </TabsList>
        <TabsContent value="customization" forceMount hidden={tab !== 'customization'}>{children}</TabsContent>
        <TabsContent value="animation" forceMount={visited.includes('animation') || undefined} hidden={tab !== 'animation'}>
            <ComponentAnimations component={component} session={session} disabled={disabled} run={run} />
        </TabsContent>
        <TabsContent value="data" className="screen-inspector-inset screen-inspector-data" forceMount={visited.includes('data') || undefined} hidden={tab !== 'data'}>
            <ComponentDataSettings component={component} session={session} disabled={disabled} />
            <VariableBindingsInspector session={session} component={component} disabled={disabled} />
        </TabsContent>
        <TabsContent value="events" className="screen-inspector-inset" forceMount={visited.includes('events') || undefined} hidden={tab !== 'events'}>
            <EventsInspector session={session} component={component} disabled={disabled} />
        </TabsContent>
    </Tabs></>;
}
