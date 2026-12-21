import { useMemo, useState } from 'react';
import { Grid2X2, List } from 'lucide-react';
import { walkComponents, type ScreenSession } from '@w3d/screen-core';
import { Badge, Button, IconButton, Input, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { useResource } from '../data/useResource';
import { fetchPublishedCombinations, type ComponentCombination } from './api';
import { createBuiltinCombinations } from './builtins';
import type { RegisteredScreenKey } from '../../editors/screen/registry';
import { COMBINATION_DRAG_TYPE, insertCombination } from './insertion';
import { LibraryCollectionControls, filterLibraryItems } from '../../editors/screen/library/Controls';
import type { LibraryCollection, LibraryCombinationItem } from '../../editors/screen/library/catalog';
import { recordLibraryUse, useLibraryPreferences } from '../../editors/screen/library/preferences';
import { LibraryCard } from '../../editors/screen/library/Card';
import { CombinationDrafts } from './Drafts';
import { useCombinationAuthority } from './permissions';
import './picker.css';

export function CombinationPicker({ session, run, allowed, disabled = false, view = 'grid', setView }: { session: ScreenSession; run: (action: () => unknown) => void; allowed?: (key: RegisteredScreenKey) => boolean; disabled?: boolean; view?: 'grid' | 'list'; setView?: (value: 'grid' | 'list') => void }) {
    const [keyword, setKeyword] = useState('');
    const [collection, setCollection] = useState<LibraryCollection>('all');
    const preferences = useLibraryPreferences();
    const authority = useCombinationAuthority();
    const [selectedId, setSelectedId] = useState('');
    const builtins = useResource('combination-builtins', () => createBuiltinCombinations());
    const published = useResource('published-combinations:' + readToken(), fetchPublishedCombinations);
    const items = useMemo<LibraryCombinationItem[]>(() => [...(builtins.data || []), ...(published.data || [])].filter(item => !allowed || [...walkComponents(item.definition.components)].every(component => component.isGroup || allowed(String(component.key || component.chartConfig?.key) as RegisteredScreenKey))).map(item => ({ __componentCombination: true, id: item.id, key: item.id, chartKey: 'component-combination-' + item.id, title: item.name, combination: item })), [builtins.data, published.data, allowed]);
    const rows = filterLibraryItems(items, keyword, { collection, ...preferences });
    const insert = (item: ComponentCombination) => run(() => { if (disabled) throw Error('当前画布正在处理其它操作，请稍后添加'); insertCombination(session, item); setSelectedId(item.id); recordLibraryUse('combination:' + item.id); });
    return <section className="combination-picker" data-library-view={view} aria-label="组件组合库"><Input aria-label="搜索组合" placeholder="搜索组合" value={keyword} onChange={event => setKeyword(event.target.value)} />
        {preferences.error && <p role="alert" className="form-error">{preferences.error}</p>}
        <div className="screen-library-layout-controls" role="toolbar" aria-label="组合库工具">
            {setView && <><IconButton label="组合网格视图" size="sm" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={14} /></IconButton><IconButton label="组合列表视图" size="sm" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={14} /></IconButton></>}
            <LibraryCollectionControls collection={collection} setCollection={setCollection} />
        </div>
        {authority.manage && collection === 'all' && <CombinationDrafts authority={authority} keyword={keyword} disabled={disabled} />}
        {(builtins.loading || published.loading) && <Spinner label="读取组件组合" />}
        {builtins.error && <div><p role="alert" className="form-error">{builtins.error}</p><Button size="sm" onClick={builtins.reload}>重试内置区块</Button></div>}
        {published.error && <div><p role="alert" className="form-error">{published.error}</p><Button size="sm" onClick={published.reload}>重试已发布组合</Button></div>}
        <div className="combination-picker-list">{rows.map(item => <LibraryCard key={item.id} item={item} label={'插入' + item.title} className="combination-picker-card" selected={selectedId === item.id} disabled={disabled} select={() => setSelectedId(item.id)} insert={() => insert(item.combination)} onDragStart={event => { event.dataTransfer.setData(COMBINATION_DRAG_TYPE, JSON.stringify({ ...item.combination, previewImage: null })); event.dataTransfer.effectAllowed = 'copy'; }}>
            <Badge tone="neutral">v{item.combination.version}</Badge>{item.combination.description && <span className="combination-picker-description">{item.combination.description}</span>}
            <span className="combination-picker-meta"><span>{[...walkComponents(item.combination.definition.components)].length} 个组件</span><span>{item.combination.definition.bounds.w} × {item.combination.definition.bounds.h}</span></span>
        </LibraryCard>)}</div>
        {!rows.length && !builtins.loading && !published.loading && <p className="muted">暂无匹配的组件组合</p>}
        <Button size="sm" variant="ghost" disabled={published.loading} onClick={published.reload}>刷新已发布组合</Button>
    </section>;
}
