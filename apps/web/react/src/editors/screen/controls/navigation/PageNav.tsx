import { useEffect, useState, type CSSProperties } from 'react';
import { FileText, Home } from 'lucide-react';
import { record } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../../types';
import { useControl } from '../useControl';
import { ControlMessage } from '../Basic';
import { navigationRows, type NavRow } from './model';
import { useNavigator } from './Context';
import { option as defaults } from '../../components/Informations/Inputs/PageNav/defaults';
import './style.css';

export function PageNavRenderer(props: ScreenRendererProps) {
    const control = useControl(props), { navigation, go, error } = useNavigator(), option = { ...defaults, ...props.component.option }, colors = { ...defaults.colors, ...record(option.colors) };
    const [expanded, setExpanded] = useState<Record<string, boolean>>({}), isExpanded = (id: string) => expanded[id] ?? Boolean(option.defaultExpandAll), vertical = ['left', 'right'].includes(String(option.placement));
    const expansionKey = JSON.stringify([option.groupMode, option.sourceMode, option.defaultExpandAll, option.showRootGroup, option.showFolderTitle, option.folderCollapsible,
        option.selectedPageIds, option.selectedFolderIds, navigation?.project.pageFolders?.map(folder => [folder.id, folder.parentId]), navigation?.project.pages?.map(page => [page.id, page.pageUid, page.sourcePageId, page.folderId])]);
    useEffect(() => { setExpanded({}); }, [expansionKey]);
    let rows: NavRow[] = [], dataError = '';
    try { rows = navigationRows(navigation?.project.pages || [], navigation?.project.pageFolders || [], option, isExpanded); } catch (reason) { dataError = reason instanceof Error ? reason.message : '导航数据无效'; }
    const style = { padding: `${option.paddingY}px ${option.paddingX}px`, gap: option.itemGap, fontSize: option.fontSize, borderRadius: option.borderRadius, borderWidth: option.borderWidth,
        backdropFilter: `blur(${option.backdropBlur}px)`, ...Object.fromEntries(Object.entries(colors).map(([key, value]) => ['--page-nav-' + key, String(value)])) } as CSSProperties;
    return <nav className={'screen-page-nav ' + (vertical ? 'is-vertical' : 'is-horizontal')} style={style} data-variant={String(option.variant)} data-active-style={String(option.activeStyle)} aria-label="页面导航">
        {rows.map(row => row.type === 'group' ? <Button variant="ghost" key={row.key} className="screen-page-nav-group" aria-expanded={row.collapsible ? isExpanded(row.id) : undefined} disabled={!row.collapsible} onClick={event => { event.stopPropagation(); setExpanded(previous => ({ ...previous, [row.id]: !isExpanded(row.id) })); }} style={{ minHeight: option.itemHeight, paddingInlineStart: 14 + row.depth * 18, borderRadius: option.borderRadius }}>
            {row.collapsible && <span className="screen-page-nav-group-arrow" aria-hidden="true">{isExpanded(row.id) ? '−' : '+'}</span>}<span className="screen-page-nav-group-label">{row.label}</span><small>{row.count}</small>
        </Button> : <Button key={row.key} variant="ghost" className="screen-page-nav-item" aria-current={navigation?.pageUid === row.page.pageUid || navigation?.pageUid === row.page.id ? 'page' : undefined} disabled={!control.canInteract || Boolean(props.editing) || !control.context?.eventsEnabled}
            style={{ minHeight: option.itemHeight, borderRadius: option.borderRadius, borderWidth: option.itemBorderWidth, paddingInlineStart: vertical ? 14 + row.depth * 18 : 14 }} onClick={event => { event.stopPropagation(); void go(row.page.pageUid); }}>
            {Boolean(option.showIcon) && (Number(row.page.isHome) === 1 ? <Home size={Number(option.iconSize)} /> : <FileText size={Number(option.iconSize)} />)}
            <span className="screen-page-nav-text"><span>{row.page.pageName}</span>{vertical && row.page.description && <small style={{ fontSize: option.descFontSize }}>{row.page.description}</small>}</span>
            {Boolean(option.showHomeBadge) && Number(row.page.isHome) === 1 && <span className="screen-page-nav-badge" style={{ fontSize: option.badgeFontSize }}>首页</span>}
        </Button>)}
        {!rows.length && !dataError && <p role="status">{navigation ? '暂无页面' : '当前页面没有项目导航上下文'}</p>}<ControlMessage message={control.error || dataError || error} />
    </nav>;
}
