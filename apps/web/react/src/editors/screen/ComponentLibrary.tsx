import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronsDown, ChevronsUp, Grid2X2, Info, List, RefreshCw } from 'lucide-react';
import type { ComponentMetadata, ScreenSession } from '@w3d/screen-core';
import { Accordion, Button, IconButton, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import type { CustomComponent } from '../../features/custom-components/source';
import { PageAssetProvider } from '../../api/assets/provider';
import type { RegisteredScreenKey } from './registry';
import { useAvailableComponents } from './library/available';
import { LibraryCollectionControls, filterLibraryItems } from './library/Controls';
import { libraryItemKey, type LibraryCollection, type LibraryItem } from './library/catalog';
import { recordLibraryUse, useLibraryPreferences } from './library/preferences';
import { LibraryCard } from './library/Card';
import { LibrarySearch } from './library/Search';
import { centerLibraryComponent } from './library/placement';
import './library/style.css';
import '../../features/custom-components/style.css';

const CustomLibraryDialog = lazy(() => import('../../features/custom-components/Library').then(module => ({ default: module.CustomLibraryDialog })));
const IconMapping = lazy(() => import('./library/IconMapping').then(module => ({ default: module.IconMapping })));

type LibraryProps = { session: ScreenSession; run: (action: () => unknown) => void; allowed?: (key: RegisteredScreenKey) => boolean; disabled?: boolean };
export const ComponentLibrary = memo(function ComponentLibrary(props: LibraryProps) {
    return <PageAssetProvider key={readToken()}><ComponentLibraryBody {...props} /></PageAssetProvider>;
});

const ComponentCard = memo(function ComponentCard({ item, source, selected, busy, select, insert }: {
    item: ComponentMetadata; source?: CustomComponent; selected: boolean; busy: boolean;
    select: (key: string) => void; insert: (item: LibraryItem) => void;
}) {
    return <LibraryCard item={item} selected={selected} disabled={busy || !!item.disabled}
        select={() => select(libraryItemKey(item))} insert={() => insert(item)} onDragStart={event => {
            if (source) event.dataTransfer.setData('application/x-mogl-custom-component', JSON.stringify({ ...source, previewImage: null }));
            else event.dataTransfer.setData('application/x-mogl-component-key', item.key);
            event.dataTransfer.effectAllowed = 'copy';
        }}>{source?.version !== undefined && <small>v{source.version}</small>}</LibraryCard>;
});

function ComponentLibraryBody({ session, run, allowed, disabled = false }: LibraryProps) {
    const [query, setQuery] = useState('');
    const [collection, setCollection] = useState<LibraryCollection>('all');
    const [view, setView] = useState<'grid' | 'list'>('grid'), [closed, setClosed] = useState<string[]>([]), [mapping, setMapping] = useState(false);
    const [selectedKey, setSelectedKey] = useState('');
    const preferences = useLibraryPreferences();
    const sessionBusy = useSyncExternalStore(session.subscribe, () => {
        const snapshot = session.getSnapshot();
        return snapshot.committing || snapshot.agentExecuting;
    });
    const busy = disabled || sessionBusy;
    const [manage, setManage] = useState(false);
    const { items, custom, customSources, create } = useAvailableComponents(allowed);
    useEffect(() => { setClosed([]); }, [query, collection]);
    const { groups, customEntries } = useMemo(() => {
        const matches = filterLibraryItems(items, query, { collection, ...preferences });
        const customEntries: ComponentMetadata[] = [];
        const categories = new Map<string, { key: string; label: string; entries: ComponentMetadata[] }>();
        for (const item of matches) {
            if (collection === 'all' && customSources.has(item.key)) { customEntries.push(item); continue; }
            const key = collection === 'recent' ? 'recent' : item.package + '/' + item.category;
            if (!categories.has(key)) categories.set(key, { key, label: collection === 'recent' ? '最近使用' : item.categoryName, entries: [] });
            categories.get(key)!.entries.push(item);
        }
        return { groups: [...categories.values()], customEntries };
    }, [items, query, collection, preferences, customSources]);
    const showCustom = collection === 'all';
    const insert = useCallback((item: LibraryItem, afterInsert?: () => void) => run(() => {
        if (busy || item.disabled) throw Error('当前画布正在处理其它操作，请稍后添加');
        const component = create(item.key, crypto.randomUUID());
        centerLibraryComponent(component, session.getSnapshot().document);
        session.addComponent(component); session.select([component.id]); setSelectedKey(libraryItemKey(item)); recordLibraryUse(libraryItemKey(item)); afterInsert?.();
    }), [run, busy, create, session]);
    const groupKeys = [...groups.map(group => group.key), ...(showCustom ? ['custom'] : [])], openGroups = groupKeys.filter(key => !closed.includes(key));
    const renderEntries = (values: ComponentMetadata[]) => <ul className="screen-library-list">{values.map(item => {
        const key = libraryItemKey(item);
        return <li key={key}><ComponentCard item={item} source={customSources.get(item.key)} selected={selectedKey === key}
            busy={busy} select={setSelectedKey} insert={insert} /></li>;
    })}</ul>;
    return <div className="screen-component-library" data-library-view={view}>
        <LibrarySearch items={items} query={query} change={setQuery} disabled={busy} insert={insert} />
        {preferences.error && <p className="form-error" role="alert">{preferences.error}</p>}
        <div className="screen-library-layout-controls" role="toolbar" aria-label="组件库工具">
            <IconButton label="展开全部分类" size="sm" disabled={openGroups.length === groupKeys.length} onClick={() => setClosed([])}><ChevronsDown size={14} /></IconButton>
            <IconButton label="收起全部分类" size="sm" disabled={!openGroups.length} onClick={() => setClosed(groupKeys)}><ChevronsUp size={14} /></IconButton>
            <IconButton label="刷新组件库" size="sm" disabled={custom.loading} onClick={custom.reload}><RefreshCw size={14} /></IconButton>
            <IconButton label="组件图标映射" size="sm" onClick={() => setMapping(true)}><Info size={14} /></IconButton>
            <IconButton label="组件网格视图" size="sm" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={14} /></IconButton>
            <IconButton label="组件列表视图" size="sm" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={14} /></IconButton>
            <LibraryCollectionControls collection={collection} setCollection={setCollection} />
        </div>
        <Accordion className="screen-library-categories" value={openGroups} onValueChange={open => setClosed(groupKeys.filter(key => !open.includes(key)))} items={[
            ...groups.map(group => ({ key: group.key, label: group.label + '（' + group.entries.length + '）', content: renderEntries(group.entries) })),
            ...(showCustom ? [{ key: 'custom', label: '自定义组件（' + customEntries.length + '）', headerExtra: <Button size="sm" variant="ghost" onClick={() => setManage(true)}>管理组件库</Button>, content: <section className="screen-custom-library">
                {custom.loading ? <Spinner label="读取已发布组件" /> : custom.error ? <><p className="form-error" role="alert">{custom.error}</p><Button size="sm" onClick={custom.reload}>重试读取组件</Button></> : customEntries.length ? renderEntries(customEntries) : <p className="muted">暂无匹配的已发布组件</p>}
                <Button size="sm" variant="ghost" disabled={custom.loading} onClick={custom.reload}>刷新已发布组件</Button>
            </section> }] : [])
        ]} />{!groups.length && !showCustom && <p className="muted">没有匹配的组件</p>}
        {manage && <Suspense fallback={<Spinner label="加载组件库管理" />}><CustomLibraryDialog session={session} close={() => { setManage(false); custom.reload(); }} /></Suspense>}
        {mapping && <Suspense fallback={<Spinner label="加载图标映射" />}><IconMapping items={items} close={() => setMapping(false)} /></Suspense>}
    </div>;
}
