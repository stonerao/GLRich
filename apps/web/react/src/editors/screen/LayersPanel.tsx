import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Folder, Layers, Lock, Monitor, MonitorOff, MoreHorizontal, Unlock } from 'lucide-react';
import { locateComponents, record, type ScreenComponent, type ScreenSession, type ScreenSnapshot } from '@w3d/screen-core';
import { Button, IconButton, Input, Menu, MenuCheckboxItem, MenuContent, MenuSeparator, MenuTrigger } from '@w3d/ui';
import { screenComponentIcon } from './component-icons';
import { LayerActions, type LayerMenuTarget } from './layers/Actions';
import type { CopySelectionToPage, SharedSelectionActions } from './SelectionActions';
import type { ReplaceSelection } from './library/replace';
import { availableLayerLevels, layerChildren, layerFilters, layerSections, layerStatus, matchesLayer, type LayerFilter, type LayerSelection } from './layers/model';
import type { ScreenCommands } from './useScreenCommands';
import { normalizeLayerValue } from './w3d/layer-visibility';
import './layers/style.css';

export function LayersPanel({ session, snapshot, run, commands, copyToPage, onReplace, createShared, editShared, disabled = false }: SharedSelectionActions & { session: ScreenSession; snapshot: ScreenSnapshot; run: (action: () => unknown) => void; commands: ScreenCommands; copyToPage?: CopySelectionToPage; onReplace?: ReplaceSelection; disabled?: boolean }) {
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
    const [collapsedSections, setCollapsedSections] = useState<Set<number>>(new Set());
    const [search, setSearch] = useState(''), [filters, setFilters] = useState<Set<LayerFilter>>(new Set());
    const [layerSelection, setLayerSelection] = useState<LayerSelection>('all');
    const [drop, setDrop] = useState<{ id: string; position: 'before' | 'after' | 'inside' } | null>(null);
    const [menu, setMenu] = useState<LayerMenuTarget | null>(null);
    const dragging = useRef<string[]>([]);
    const anchor = useRef<string | null>(null);
    const menuOrigin = useRef<HTMLElement | null>(null);
    const tree = useRef<HTMLDivElement>(null);
    const levels = availableLayerLevels(snapshot.document.componentList);
    const layer = typeof layerSelection === 'number' && !levels.includes(layerSelection) ? 'all' : layerSelection;
    const query = search.trim().toLowerCase(), filtered = Boolean(query || filters.size || layer !== 'all'), currentLayer = normalizeLayerValue(snapshot.document.editCanvasConfig.displayLayer);
    const sections = layerSections(snapshot.document.componentList, query, filters, currentLayer, layer);
    const selected = snapshot.selection.length === 1 ? locateComponents(snapshot.document).find(item => item.component.id === snapshot.selection[0]) : undefined, selectedId = selected?.component.id;
    const selectedAncestors = JSON.stringify(selected?.ancestors.map(item => item.id) || []), selectedLayer = selected ? normalizeLayerValue((selected.ancestors[0] || selected.component).layer) : null;
    useEffect(() => {
        if (!selectedId) return;
        const ancestors = JSON.parse(selectedAncestors) as string[];
        setCollapsed(current => ancestors.some(id => current.has(id)) ? new Set([...current].filter(id => !ancestors.includes(id))) : current);
        setCollapsedSections(current => selectedLayer !== null && current.has(selectedLayer) ? new Set([...current].filter(layer => layer !== selectedLayer)) : current);
        const frame = window.requestAnimationFrame(() => {
            const selectedNode = [...tree.current?.querySelectorAll<HTMLElement>('[data-layer-id]') || []].find(item => item.dataset.layerId === selectedId);
            selectedNode?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [selectedId, selectedAncestors, selectedLayer]);
    useEffect(() => {
        if (!query) return;
        const expand = (items: readonly ScreenComponent[]): string[] => items.flatMap(item => matchesLayer(item, query) ? [item.id, ...expand(layerChildren(item) || [])] : []);
        const ids = new Set(expand(snapshot.document.componentList));
        setCollapsed(current => [...current].some(id => ids.has(id)) ? new Set([...current].filter(id => !ids.has(id))) : current);
    }, [query, snapshot.document.componentList]);
    useEffect(() => {
        if (query || filters.size || layer !== 'all') setCollapsedSections(current => current.size ? new Set() : current);
    }, [query, filters, layer]);
    useEffect(() => {
        if (menu?.kind === 'selection' && JSON.stringify(session.getSnapshot().selection) !== JSON.stringify(menu.ids)) setMenu(null);
    }, [menu, snapshot.selection, session]);
    useEffect(() => { setMenu(null); }, [session]);
    const openSelectionMenu = (id: string, position: { x: number; y: number }, origin: HTMLElement) => {
        if (disabled) return;
        run(() => {
            const current = session.getSnapshot(), topCount = current.document.componentList.filter(item => current.selection.includes(item.id)).length;
            const ids = current.selection.includes(id) && topCount > 1 ? [...current.selection] : [id];
            if (JSON.stringify(current.selection) !== JSON.stringify(ids)) session.select(ids);
            menuOrigin.current = origin; setMenu({ kind: 'selection', ids, ...position });
        });
    };
    const openSectionMenu = (layer: number, position: { x: number; y: number }, origin: HTMLElement) => {
        if (!disabled) run(() => { menuOrigin.current = origin; setMenu({ kind: 'section', layer, ...position }); });
    };
    const positionBelow = (element: HTMLElement) => { const rect = element.getBoundingClientRect(); return { x: rect.left, y: rect.bottom }; };
    const visibleIds: string[] = [];
    function collect(list: readonly ScreenComponent[]) {
        for (const component of list) { visibleIds.push(component.id); if (!collapsed.has(component.id)) collect([...(layerChildren(component) || [])].reverse().filter(item => matchesLayer(item, query))); }
    }
    for (const section of sections) if (!collapsedSections.has(section.layer)) collect(section.items);
    const choose = (id: string, shift: boolean, toggle: boolean) => {
        let selected = false;
        run(() => {
            if (shift && anchor.current && visibleIds.includes(anchor.current)) {
                const a = visibleIds.indexOf(anchor.current), b = visibleIds.indexOf(id);
                session.select(visibleIds.slice(Math.min(a, b), Math.max(a, b) + 1));
            } else {
                session.select(toggle ? snapshot.selection.includes(id) ? snapshot.selection.filter(value => value !== id) : [...snapshot.selection, id] : [id]);
                anchor.current = id;
            }
            selected = true;
        });
        return selected;
    };
    const keydown = (event: KeyboardEvent<HTMLButtonElement>, component: ScreenComponent) => {
        const index = visibleIds.indexOf(component.id);
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault(); event.stopPropagation();
            const next = visibleIds[Math.max(0, Math.min(visibleIds.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1)))];
            if (choose(next, event.shiftKey, false)) event.currentTarget.closest('[role="tree"]')?.querySelector<HTMLButtonElement>('[data-layer-id=' + JSON.stringify(next) + ']')?.focus();
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault(); event.stopPropagation();
            setCollapsed(value => { const next = new Set(value); if (event.key === 'ArrowLeft') next.add(component.id); else next.delete(component.id); return next; });
        } else if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') {
            event.preventDefault(); event.stopPropagation(); openSelectionMenu(component.id, positionBelow(event.currentTarget), event.currentTarget);
        }
    };
    function rows(list: readonly ScreenComponent[], depth = 0) {
        return list.map(component => {
            const children = layerChildren(component);
            const status = record(component.status), selected = snapshot.selection.includes(component.id);
            const Icon = screenComponentIcon(component.key || component.chartConfig?.key);
            return <div key={component.id} role="none">
                <div className="screen-layer-row" data-selected={selected || undefined} data-drop={drop?.id === component.id ? drop.position : undefined}
                    style={{ paddingLeft: 4 + depth * 14 }} draggable={!filtered && !disabled} onContextMenu={event => {
                        event.preventDefault(); event.stopPropagation();
                        const origin = event.currentTarget.querySelector<HTMLElement>('[data-layer-id]') || event.currentTarget;
                        openSelectionMenu(component.id, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : positionBelow(origin), origin);
                    }} onDragStart={event => {
                        if (filtered || disabled) { event.preventDefault(); return; }
                        let started = false;
                        run(() => {
                            dragging.current = selected ? [...snapshot.selection] : [component.id];
                            if (!selected) session.select([component.id]);
                            event.dataTransfer.setData('application/x-mogl-layer-ids', JSON.stringify(dragging.current)); event.dataTransfer.effectAllowed = 'move'; started = true;
                        });
                        if (!started) { event.preventDefault(); dragging.current = []; }
                    }} onDragEnd={() => { dragging.current = []; setDrop(null); }}
                    onDragOver={event => {
                        if (filtered || disabled || !dragging.current.length) return;
                        event.preventDefault(); event.stopPropagation();
                        const rect = event.currentTarget.getBoundingClientRect(), fraction = (event.clientY - rect.top) / rect.height;
                        setDrop({ id: component.id, position: component.childrenList && fraction > .25 && fraction < .75 ? 'inside' : fraction < .5 ? 'after' : 'before' });
                    }} onDrop={event => {
                        event.preventDefault(); event.stopPropagation();
                        if (!disabled && drop && dragging.current.length) commands.place(dragging.current, drop.id, drop.position);
                        dragging.current = []; setDrop(null);
                    }}>
                    {children ? <IconButton label={collapsed.has(component.id) ? '展开图层' : '折叠图层'} variant="ghost" size="sm" onClick={() => setCollapsed(value => {
                        const next = new Set(value); if (next.has(component.id)) next.delete(component.id); else next.add(component.id); return next;
                    })}>{collapsed.has(component.id) ? <ChevronRight size={12} /> : <ChevronDown size={12} />}</IconButton> : <span className="screen-layer-spacer" />}
                    <button type="button" data-layer-id={component.id} role="treeitem" aria-level={depth + 1} aria-selected={selected}
                        aria-expanded={children ? !collapsed.has(component.id) : undefined} className="screen-layer-target" title={String(component.chartConfig?.title || component.key || component.id)}
                        onClick={event => choose(component.id, event.shiftKey, event.ctrlKey || event.metaKey)} onKeyDown={event => keydown(event, component)}>
                        {component.childrenList ? <Folder size={13} /> : component.groupList ? <Layers size={13} /> : <Icon size={13} />}
                        <span>{component.chartConfig?.title || component.key || '组件'}</span>
                    </button>
                    <IconButton label={(status.editorHide ? '在画布中显示 ' : '仅在画布中隐藏 ') + (component.chartConfig?.title || component.key)} size="sm" variant="ghost"
                        disabled={disabled} aria-pressed={Boolean(status.editorHide)} onClick={() => run(() => session.setStatus([component.id], { editorHide: !status.editorHide }))}>{status.editorHide ? <MonitorOff size={12} /> : <Monitor size={12} />}</IconButton>
                    <IconButton label={(status.hide ? '显示 ' : '隐藏 ') + (component.chartConfig?.title || component.key)} size="sm" variant="ghost"
                        disabled={disabled} onClick={() => run(() => session.setStatus([component.id], { hide: !status.hide }))}>{status.hide ? <EyeOff size={12} /> : <Eye size={12} />}</IconButton>
                    <IconButton label={(status.lock ? '解锁 ' : '锁定 ') + (component.chartConfig?.title || component.key)} size="sm" variant="ghost"
                        disabled={disabled} onClick={() => run(() => session.setStatus([component.id], { lock: !status.lock }))}>{status.lock ? <Lock size={12} /> : <Unlock size={12} />}</IconButton>
                    <IconButton label={'图层操作 ' + (component.chartConfig?.title || component.key || component.id)} size="sm" variant="ghost" disabled={disabled}
                        onClick={event => openSelectionMenu(component.id, positionBelow(event.currentTarget), event.currentTarget)}><MoreHorizontal size={12} /></IconButton>
                </div>
                {children && !collapsed.has(component.id) && <div role="group">{rows([...children].reverse().filter(item => matchesLayer(item, query)), depth + 1)}</div>}
            </div>;
        });
    }
    return <div className="screen-layer-list"><div className="screen-layer-tools">
        <div className="screen-layer-meta">当前页面 · 显示 Layer: {currentLayer}</div>
        <Input aria-label="搜索图层" placeholder="搜索图层…" value={search} onChange={event => setSearch(event.target.value)} />
        <div className="screen-layer-filters" role="group" aria-label="图层筛选">
            <Button size="sm" variant="ghost" aria-pressed={layer === 'current'} onClick={() => setLayerSelection(layer === 'current' ? 'all' : 'current')}>当前层</Button>
            <Menu><MenuTrigger asChild><Button size="sm" variant="ghost" data-layer-filter={typeof layer === 'number' || undefined} aria-label="选择图层层级">
                L{typeof layer === 'number' ? layer : 0}<ChevronDown size={11} aria-hidden="true" />
            </Button></MenuTrigger><MenuContent className="screen-layer-level-menu" aria-label="图层层级" align="start" collisionPadding={8}>
                <MenuCheckboxItem checked={layer === 'all'} onSelect={() => setLayerSelection('all')}>全部图层</MenuCheckboxItem>
                <MenuSeparator />
                {levels.map(level => <MenuCheckboxItem key={level} checked={layer === level} onSelect={() => setLayerSelection(level)}>
                    L{level}{level === 0 ? ' · 默认层' : ''}
                </MenuCheckboxItem>)}
            </MenuContent></Menu>
            {layerFilters.map(item => <Button key={item.key} size="sm" variant="ghost" aria-pressed={filters.has(item.key)} onClick={() => setFilters(current => {
                const next = new Set(current); if (next.has(item.key)) next.delete(item.key); else next.add(item.key); return next;
            })}>{item.label}</Button>)}
        </div>
    </div><div ref={tree} role="tree" aria-label="页面图层" aria-multiselectable="true">{sections.map(section => {
        const label = section.layer === 0 ? '默认层' : '层' + section.layer, open = !collapsedSections.has(section.layer);
        const toggleStatus = (field: 'hide' | 'editorHide' | 'lock') => run(() => session.setStatus(section.all.map(item => item.id), { [field]: layerStatus(section.all, field) !== true }));
        const hidden = layerStatus(section.all, 'hide'), editorHidden = layerStatus(section.all, 'editorHide'), locked = layerStatus(section.all, 'lock');
        return <div className="screen-layer-section" role="none" key={section.layer}><div className="screen-layer-section-header" role="none" onContextMenu={event => {
            event.preventDefault(); event.stopPropagation(); const origin = event.currentTarget.querySelector<HTMLElement>('.screen-layer-section-title') || event.currentTarget;
            openSectionMenu(section.layer, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : positionBelow(origin), origin);
        }}>
            <button type="button" className="screen-layer-section-title" aria-expanded={open} onClick={() => setCollapsedSections(current => {
                const next = new Set(current); if (next.has(section.layer)) next.delete(section.layer); else next.add(section.layer); return next;
            })}>{open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}<span>{label}</span><small>{section.items.length === section.all.length ? section.all.length : `${section.items.length}/${section.all.length}`}</small></button>
            <IconButton label={(editorHidden === true ? '画布显示' : '仅画布隐藏') + label + '全部图层'} size="sm" variant="ghost" disabled={disabled} aria-pressed={editorHidden} onClick={() => toggleStatus('editorHide')}>{editorHidden === true ? <MonitorOff size={12} /> : <Monitor size={12} />}</IconButton>
            <IconButton label={(hidden === true ? '显示' : '隐藏') + label + '全部图层'} size="sm" variant="ghost" disabled={disabled} aria-pressed={hidden} onClick={() => toggleStatus('hide')}>{hidden === true ? <EyeOff size={12} /> : <Eye size={12} />}</IconButton>
            <IconButton label={(locked === true ? '解锁' : '锁定') + label + '全部图层'} size="sm" variant="ghost" disabled={disabled} aria-pressed={locked} onClick={() => toggleStatus('lock')}>{locked === true ? <Lock size={12} /> : <Unlock size={12} />}</IconButton>
            <IconButton label={label + '操作'} size="sm" variant="ghost" disabled={disabled} onClick={event => openSectionMenu(section.layer, positionBelow(event.currentTarget), event.currentTarget)}><MoreHorizontal size={12} /></IconButton>
        </div>{open && rows(section.items)}</div>;
    })}</div>
        {!sections.length && <p className="muted" role="status">{filtered ? '没有匹配的图层' : '从组件库添加内容'}</p>}
        {snapshot.selection.length === 1 && locateComponents(snapshot.document).some(item => item.component.id === snapshot.selection[0] && item.parent) &&
            <button className="screen-move-out" disabled={disabled} onClick={() => run(() => session.reparent(snapshot.selection, null))}>移出到画布</button>}
        <LayerActions target={menu} dismiss={() => setMenu(null)} session={session} snapshot={snapshot} commands={commands} copyToPage={copyToPage} onReplace={onReplace} createShared={createShared} editShared={editShared} run={run} disabled={disabled} collapsed={collapsed} setCollapsed={setCollapsed} origin={menuOrigin} />
    </div>;
}
