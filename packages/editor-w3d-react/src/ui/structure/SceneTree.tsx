import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Box, ChevronDown, ChevronRight, Eye, EyeOff, Lock, MoreVertical, Trash2, Unlock } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, IconButton, Input, VirtualList } from '@w3d/ui';
import { createComponentMetadata } from '@w3d/components/catalog';
import type { W3DSession } from '../../core/index.js';
import { availableComponentName } from '../../core/duplicate.js';
import { ContextMenu, type ContextMenuItem } from './ContextMenu.js';
import { TreeNode } from './TreeNode.js';

type Pending = { type: 'rename' | 'delete'; id: string } | { type: 'clear' };
export function SceneTree({ session, focus, add, onSelect = session.select }: { session: W3DSession; focus: (id: string) => void; add: () => void; onSelect?: (id: string | null) => void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), components = snapshot.document.components;
    const list = useRef<HTMLDivElement>(null), returnFocus = useRef<HTMLElement | null>(null), keyboardFocus = useRef(false), [expanded, setExpanded] = useState(new Set<string>());
    const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null), [pending, setPending] = useState<Pending | null>(null), [name, setName] = useState(''), [error, setError] = useState('');
    useEffect(() => { setMenu(null); setPending(null); setError(''); setExpanded(new Set()); }, [session]);
    useEffect(() => {
        const index = components.findIndex(item => item.id === snapshot.selection), element = list.current;
        if (!element || index < 0) return;
        const top = index * 32, bottom = top + 32;
        if (top < element.scrollTop) element.scrollTop = top;
        else if (bottom > element.scrollTop + element.clientHeight) element.scrollTop = bottom - element.clientHeight;
        if (keyboardFocus.current) {
            keyboardFocus.current = false;
            const frame = requestAnimationFrame(() => element.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true }));
            return () => cancelAnimationFrame(frame);
        }
    }, [snapshot.selection, components]);
    const run = (action: () => void) => { try { action(); setError(''); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : '操作失败'); return false; } };
    const current = components.find(item => item.id === menu?.id);
    const items: ContextMenuItem[] = current ? [
        { label: '重命名', action: 'rename' }, { label: current.visible ? '编辑隐藏' : '编辑显示', action: 'visibility' },
        { label: current.locked ? '解锁' : '锁定', action: 'lock' }, { divider: true }, { label: '复制', action: 'duplicate' }, { divider: true },
        { label: '删除', action: 'delete', shortcut: 'Del', danger: true, disabled: current.locked }
    ] : [];
    const openMenu = (id: string, x: number, y: number, target: HTMLElement) => { returnFocus.current = target; setError(''); setMenu({ id, x, y }); };
    const selectAction = (item: ContextMenuItem) => {
        if (!current) return;
        if (item.action === 'rename') { setName(current.name); setPending({ type: 'rename', id: current.id }); }
        else if (item.action === 'delete') setPending({ type: 'delete', id: current.id });
        else if (item.action === 'visibility') run(() => { session.execute({ type: 'update_component_state', id: current.id, patch: { visible: !current.visible } }); });
        else if (item.action === 'lock') run(() => { session.execute({ type: 'update_component_state', id: current.id, patch: { locked: !current.locked } }); });
        else if (item.action === 'duplicate') run(() => { session.execute({ type: 'duplicate_component', id: current.id }); });
    };
    const confirm = () => {
        if (!pending) return;
        if (pending.type === 'rename' && !name.trim()) { setError('请输入组件名称'); return; }
        if (run(() => {
            if (pending.type === 'clear') session.execute({ type: 'clear_components' });
            else if (pending.type === 'delete') session.execute({ type: 'remove_component', id: pending.id });
            else session.execute({ type: 'update_component_state', id: pending.id, patch: { name: availableComponentName(name.trim(), session.getSnapshot().document.components, pending.id) } });
        })) setPending(null);
    };
    const dialogName = pending && pending.type !== 'clear' ? components.find(item => item.id === pending.id)?.name : '';
    return <div className="w3dr-scene-tree">
        <div className="w3dr-panel-heading"><strong>场景结构</strong><div className="w3dr-tree-tools"><IconButton label="展开全部" onClick={() => setExpanded(new Set(components.map(item => item.id)))}><ChevronDown size={14} /></IconButton><IconButton label="折叠全部" onClick={() => setExpanded(new Set())}><ChevronRight size={14} /></IconButton><IconButton label="清空场景" disabled={!components.some(item => !item.locked)} onClick={() => { setError(''); setPending({ type: 'clear' }); }}><Trash2 size={14} /></IconButton></div></div>
        <Button variant="ghost" className="w3dr-scene-select" aria-pressed={snapshot.selection===null} onClick={() => onSelect(null)}><Box size={15} />场景设置</Button>
        {error && !pending && <p role="alert" className="w3dr-error">{error}</p>}
        {components.length ? <VirtualList ref={list} className="w3dr-component-tree" role="tree" label="三维组件结构" items={components} itemHeight={32} overscan={5} itemKey={item => item.id} renderItem={(component, index) => <TreeNode node={{ id: component.id, label: component.name || createComponentMetadata(component.type)?.displayName || component.type }} selectedId={snapshot.selection} expandedIds={expanded} onSelect={onSelect} onFocus={focus} onToggle={id => setExpanded(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; })} onContextMenu={openMenu}
            onKeyDown={event => {
                if (event.key === 'Delete' && !component.locked) { event.preventDefault(); setPending({ type: 'delete', id: component.id }); }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); keyboardFocus.current = true; onSelect(components[Math.min(components.length-1,Math.max(0,index+(event.key==='ArrowDown'?1:-1)))].id); }
                if (event.shiftKey && event.key === 'F10') { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); openMenu(component.id, rect.left+24, rect.bottom, event.currentTarget); }
            }} actions={() => <div className="w3dr-tree-actions"><IconButton label={(component.visible?'编辑隐藏 ':'编辑显示 ')+component.name} onClick={() => run(() => { session.execute({ type:'update_component_state',id:component.id,patch:{visible:!component.visible} }); })}>{component.visible?<Eye size={13}/>:<EyeOff size={13}/>}</IconButton><IconButton label={(component.locked?'解锁 ':'锁定 ')+component.name} onClick={() => run(() => { session.execute({type:'update_component_state',id:component.id,patch:{locked:!component.locked}}); })}>{component.locked?<Lock size={13}/>:<Unlock size={13}/>}</IconButton><IconButton label={'更多操作 '+component.name} onClick={event => { const rect=event.currentTarget.getBoundingClientRect();openMenu(component.id,rect.right,rect.bottom,event.currentTarget); }}><MoreVertical size={13}/></IconButton></div>} />} /> : <EmptyState title="暂无组件" description="从组件库添加组件。" action={<Button onClick={add}>添加组件</Button>} />}
        <ContextMenu visible={menu!==null&&Boolean(current)} x={menu?.x||0} y={menu?.y||0} items={items} onVisibleChange={open => { if(!open)setMenu(null); }} onSelect={selectAction} restoreFocus={() => { if(!pending)returnFocus.current?.focus({preventScroll:true}); }} />
        <Dialog open={pending!==null} onOpenChange={open => { if(!open){setPending(null);setError('');} }}><DialogContent title={pending?.type==='rename'?'重命名组件':pending?.type==='clear'?'清空场景':'删除组件'} description={pending?.type==='clear'?'仅移除未锁定组件；可通过一次撤销恢复。':'操作保留在文档撤销历史中。'}>
            {pending?.type==='rename'?<Input aria-label="新组件名称" autoFocus value={name} onChange={event=>{setName(event.target.value);setError('');}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();confirm();}}}/>:<p>{pending?.type==='clear'?`确定清空 ${components.filter(item=>!item.locked).length} 个未锁定组件？`:`确定删除“${dialogName||'已移除组件'}”？`}</p>}
            {error&&<p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={()=>{setPending(null);setError('');}}>取消</Button><Button variant={pending?.type==='rename'?'primary':'danger'} onClick={confirm}>{pending?.type==='rename'?'确定':pending?.type==='clear'?'清空':'删除'}</Button></div>
        </DialogContent></Dialog>
    </div>;
}
