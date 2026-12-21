import { useRef, useState, useSyncExternalStore } from 'react';
import { Box } from 'lucide-react';
import { EmptyState, Input, Select } from '@w3d/ui';
import { libraryCategories, listLibraryComponents, type W3DSession } from '../../core/index.js';
import { ContextMenu } from '../structure/ContextMenu.js';
import icons from './icon-names.json' with { type: 'json' };

export function ComponentLibrary({ session, onAdd, allowDrag = true }: { session: W3DSession; onAdd: (type: string) => void; allowDrag?: boolean }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), [query, setQuery] = useState(''), [category, setCategory] = useState('all');
    const [menu, setMenu] = useState<{ type: string; x: number; y: number } | null>(null), focus = useRef<HTMLElement | null>(null);
    const components = listLibraryComponents(snapshot.document.components).filter(item => item.exposedInLibrary && item.enabled && !item.hidden && !item.disabled), keyword = query.toLowerCase();
    const filtered = components.filter(item => (category === 'all' || item.category === category) && [item.displayName, item.description, item.type].some(value => value.toLowerCase().includes(keyword)));
    const active = components.find(item => item.type === menu?.type);
    return <div className="w3dr-component-library"><div className="w3dr-component-filters"><Input aria-label="搜索三维组件" placeholder="搜索组件…" value={query} onChange={event => setQuery(event.target.value)} /><Select label="组件分类" value={category} onValueChange={setCategory} options={[{ value: 'all', label: '全部' }, ...libraryCategories.map(item => ({ value: item.key, label: item.label }))]} /></div>
        <div className="w3dr-component-cards" role="list" aria-label="组件库">{filtered.map(item => <div role="listitem" key={item.type}><button type="button" className="w3dr-component-card" aria-disabled={!item.canAdd} title={[item.description, !item.canAdd ? item.reason === 'unique' ? '场景中已存在，该组件只能添加一个实例' : '当前不可添加' : ''].filter(Boolean).join('\n')} onClick={() => onAdd(item.type)}
            draggable={allowDrag && item.canAdd} onDragStart={event => {
                if (!item.canAdd) { event.preventDefault(); return; }
                event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData('component-type', item.type); event.dataTransfer.setData('component-name', item.displayName);
            }} onContextMenu={event => { event.preventDefault(); focus.current = event.currentTarget; setMenu({ type: item.type, x: event.clientX, y: event.clientY }); }}>
            {icons.includes(item.type) ? <img src={new URL(`./icons/${item.type}.png`, import.meta.url).href} alt="" width={64} height={64} draggable={false} /> : <Box size={40} aria-hidden="true" />}<span>{item.displayName}</span></button></div>)}</div>
        {!filtered.length && <EmptyState title="暂无组件" description="调整分类或搜索词。" />}
        <ContextMenu visible={menu !== null && Boolean(active)} x={menu?.x || 0} y={menu?.y || 0} items={[{ label: '添加到场景', action: 'add', disabled: !active?.canAdd }, { divider: true }, { label: '查看详情', action: 'info', disabled: true }]} onVisibleChange={open => { if (!open) setMenu(null); }} onSelect={item => { if (item.action === 'add' && active) onAdd(active.type); }} restoreFocus={() => focus.current?.focus({ preventScroll: true })} />
    </div>;
}
