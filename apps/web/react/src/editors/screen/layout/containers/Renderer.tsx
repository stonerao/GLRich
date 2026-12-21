import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { activeContainerTab, containerChildren, containerInsets, containerOverflow, containerTabs, record, type ScreenComponent } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, DialogTrigger, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import type { ScreenRendererProps } from '../../types';
import { useComponentEvent } from '../../data/provider';
import { useInsightScope } from '../../charts/analysis/scope';
import { insightStyle } from '../../charts/analysis/themes';
import type { InsightTheme } from '../../charts/analysis/theme-types';
import { useContainerControl } from './control';
import { createContainerSelection } from './selection';
import { useAssetUrl } from '../../../../api/assets/provider';
import { useRenderStatus } from '../../runtime/health';
import './style.css';

function useSurfaceStyle(component: ScreenComponent): CSSProperties {
    const config = record(component.containerConfig), border = record(config.border);
    const background = useAssetUrl(String(config.backgroundImage || ''));
    useRenderStatus(background.error);
    return { ...insightStyle(component.option.themePreset as InsightTheme, String(component.option.density)),
        background: String(config.background || '') !== 'transparent' ? String(config.background || '') : undefined,
        backgroundImage: background.url ? 'url(' + JSON.stringify(background.url) + ')' : undefined,
        border: `${Number(border.width) || 0}px ${border.style || 'solid'} ${border.color || 'transparent'}`, borderRadius: Number(border.radius) || 0 };
}
function ContainerBody({ component, items, renderChildren, children }: { component: ScreenComponent; items: ScreenComponent[]; renderChildren: ScreenRendererProps['renderChildren']; children?: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null), [size, setSize] = useState<{ w: number; h: number }>(), insets = containerInsets(component), config = record(component.containerConfig);
    useLayoutEffect(() => {
        const target = ref.current;
        if (!target) return;
        const measure = () => setSize(previous => previous?.w === target.clientWidth && previous.h === target.clientHeight ? previous : { w: target.clientWidth, h: target.clientHeight });
        const observer = new ResizeObserver(measure); observer.observe(target); measure(); return () => observer.disconnect();
    }, []);
    return <div className="screen-interactive-container__body" ref={ref} style={{ ...insets, overflow: containerOverflow(config.overflow) }}>
        {children}{items.length || config.layoutEngine === 'css' ? renderChildren?.(items, size && { w: size.w + insets.left + insets.right, h: size.h + insets.top + insets.bottom }) : <div className="screen-interactive-container__empty">{component.key === 'TabsContainer' ? '将组件拖入当前页签' : '将组件拖入此处作为浮层内容'}</div>}
    </div>;
}

export function TabsContainerRenderer({ component, editing = false, renderChildren }: ScreenRendererProps) {
    const control = useContainerControl(component, 'activeTab', editing), events = useComponentEvent(component), scope = useInsightScope();
    const style = useSurfaceStyle(component);
    const tabs = containerTabs(component), active = tabs.some(tab => tab.key === control.value) ? String(control.value) : activeContainerTab(component), items = containerChildren(component, active);
    const owner = useMemo(() => ({ selection: createContainerSelection(component.id, scope), leases: 0 }), [component.id, scope]);
    const retained = useSyncExternalStore(owner.selection.subscribe, owner.selection.getSnapshot, owner.selection.getSnapshot), previous = useRef({ active, items });
    useLayoutEffect(() => {
        if (previous.current.active !== active) owner.selection.retain(previous.current.items);
        previous.current = { active, items };
    }, [owner, active, items]);
    useEffect(() => { owner.leases++; return () => { owner.leases--; queueMicrotask(() => { if (!owner.leases) owner.selection.dispose(); }); }; }, [owner]);
    const activate = (key: string) => {
        if (key === active) return;
        owner.selection.retain(items);
        if (control.change(key, '切换容器页签') && !editing) void events.emit('dataChange', { type: 'tabSelection', value: key, name: tabs.find(tab => tab.key === key)?.label || key, componentId: component.id });
    };
    return <Tabs className="screen-interactive-container" value={active} onValueChange={activate} style={style}>
        <header className="screen-interactive-container__header" style={{ height: Number(record(component.containerConfig).contentOffsetTop) || 44 }}>
            <strong>{String(component.option.heading || '标签页容器')}</strong>
            <TabsList aria-label={String(component.option.heading || '容器页签')} data-runtime-control onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
                {tabs.map(tab => <TabsTrigger key={tab.key} value={tab.key}>{tab.label}</TabsTrigger>)}
            </TabsList>
            {retained && <Button size="sm" data-runtime-control onClick={event => { event.stopPropagation(); owner.selection.clear(); }}>清除关联选择</Button>}
        </header>
        <TabsContent className="screen-interactive-container__panel" key={active} value={active}>
            <ContainerBody component={component} items={items} renderChildren={renderChildren} />
        </TabsContent>
        {control.error && <p className="screen-interactive-container__error" role="alert">{control.error}</p>}
    </Tabs>;
}

export function OverlayContainerRenderer({ component, editing = false, renderChildren }: ScreenRendererProps) {
    const control = useContainerControl(component, 'open', editing), events = useComponentEvent(component), option = component.option;
    const inline = editing || option.presentation === 'inline', style = useSurfaceStyle(component), heading = String(option.heading || '详情浮层容器');
    const setOpen = (open: boolean) => {
        if (Boolean(control.value) === open || !control.change(open, '修改浮层开关')) return;
        if (!editing) {
            const payload = { type: 'overlayVisibility', value: open, componentId: component.id };
            void events.emit('dataChange', payload); void events.emit('overlayVisibility', payload);
        }
    };
    const body = <ContainerBody component={component} items={component.childrenList || []} renderChildren={renderChildren} />;
    if (inline) return <section className="screen-interactive-container" style={style}>
        <header className="screen-interactive-container__header" style={{ height: Number(record(component.containerConfig).contentOffsetTop) || 44 }}><strong>{heading}</strong></header>{body}
    </section>;
    const drawer = option.presentation !== 'modal';
    return <Dialog open={Boolean(control.value)} onOpenChange={setOpen}>
        <div className="screen-interactive-container screen-interactive-container--trigger" style={{ ...style, pointerEvents: 'none' }} data-runtime-control>
            {option.showTrigger !== false && <DialogTrigger asChild><Button onClick={event => event.stopPropagation()}>{String(option.triggerLabel || '查看详情')}</Button></DialogTrigger>}
            {control.error && <p role="alert">{control.error}</p>}
        </div>
        <DialogContent className={'screen-interactive-container screen-interactive-overlay' + (drawer ? ' screen-interactive-overlay--drawer' : '')}
            title={heading} description="详情内容。按 Esc 或使用关闭按钮返回。" style={{ ...style, width: `min(${component.attr.w}px, calc(100vw - 48px))`, height: drawer ? '100dvh' : `min(${component.attr.h}px, calc(100dvh - 48px))`, '--container-header-height': `${Number(record(component.containerConfig).contentOffsetTop) || 44}px` } as CSSProperties}
            onPointerDownOutside={event => { if (option.maskClosable === false) event.preventDefault(); }}>
            {body}
        </DialogContent>
    </Dialog>;
}
