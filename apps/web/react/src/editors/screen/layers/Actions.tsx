import { useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { canGroup, containsLockedComponent, record, type ScreenComponent, type ScreenSession, type ScreenSnapshot } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FieldRow, Input, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@w3d/ui';
import { SelectionMenuItems, type CopySelectionToPage, type SharedSelectionActions } from '../SelectionActions';
import type { ReplaceSelection } from '../library/replace';
import type { ScreenCommands } from '../useScreenCommands';
import { normalizeLayerValue } from '../w3d/layer-visibility';
import { layerStatus } from './model';

export type LayerMenuTarget = { kind: 'selection'; ids: string[]; x: number; y: number } | { kind: 'section'; layer: number; x: number; y: number };
type LayerDialogTarget = { mode: 'assign' | 'copy'; ids: string[]; layer?: number; owner: ScreenSession } | { mode: 'delete'; ids: string[]; layer?: number; removeIds: string[]; owner: ScreenSession };

function currentRoots(session: ScreenSession, target: LayerDialogTarget) {
    const components = session.getSnapshot().document.componentList, ids = new Set(target.ids);
    const found = components.filter(item => ids.has(item.id));
    if (found.length !== ids.size || target.layer !== undefined && components.filter(item => normalizeLayerValue(item.layer) === target.layer).some(item => !ids.has(item.id))) throw Error('图层内容已变化，请重新操作');
    if (target.layer !== undefined && found.some(item => normalizeLayerValue(item.layer) !== target.layer)) throw Error('图层内容已变化，请重新操作');
    return found;
}

export function LayerActions({ target, dismiss, session, snapshot, commands, copyToPage, onReplace, run, disabled, collapsed, setCollapsed, origin, createShared, editShared }: SharedSelectionActions & {
    target: LayerMenuTarget | null; dismiss: () => void; session: ScreenSession; snapshot: ScreenSnapshot; commands: ScreenCommands;
    copyToPage?: CopySelectionToPage;
    onReplace?: ReplaceSelection;
    run: (action: () => unknown) => void; disabled: boolean; collapsed: Set<string>; setCollapsed: Dispatch<SetStateAction<Set<string>>>; origin: RefObject<HTMLElement | null>;
}) {
    const [dialog, setDialog] = useState<LayerDialogTarget | null>(null), [value, setValue] = useState('0'), [error, setError] = useState('');
    const openingDialog = useRef(false), layer = target?.kind === 'section' ? target.layer : null;
    const section = layer === null ? [] : snapshot.document.componentList.filter(item => normalizeLayerValue(item.layer) === layer);
    const selectedRoots = target?.kind === 'selection' ? snapshot.document.componentList.filter(item => target.ids.includes(item.id)) : [];
    const candidates = section.filter(item => !record(item.status).lock).map(item => item.id);
    const removeIds = section.filter(item => !containsLockedComponent(item)).map(item => item.id);
    const groups = section.filter(item => (item.isGroup || item.groupList && !item.isContainer) && !record(item.status).lock).map(item => item.id);
    const containers = section.filter(item => item.isContainer || item.childrenList).map(item => item.id);
    const currentLayer = normalizeLayerValue(snapshot.document.editCanvasConfig.displayLayer);
    const capture = (mode: LayerDialogTarget['mode'], items: ScreenComponent[], sourceLayer?: number) => {
        openingDialog.current = true; setError(''); setValue(String(mode === 'copy' ? (sourceLayer || 0) + 1 : sourceLayer ?? currentLayer));
        const ids = items.map(item => item.id);
        setDialog(mode === 'delete' ? { mode, ids, layer: sourceLayer, owner: session, removeIds } : { mode, ids, layer: sourceLayer, owner: session });
    };
    const deleting = dialog?.mode === 'delete';
    const assign = (items: ScreenComponent[], next: number) => run(() => {
        const ids = new Set(items.map(item => item.id));
        session.execute({ label: '设置图层 Layer' }, document => { for (const item of document.componentList) if (ids.has(item.id)) item.layer = next; }, [...ids]);
    });
    const submit = () => {
        if (!dialog) return;
        const number = Number(value), valid = value.trim() !== '' && Number.isSafeInteger(number) && number >= 0 && (dialog.mode !== 'copy' || number !== dialog.layer);
        if (!deleting && !valid) { setError(dialog.mode === 'copy' && number === dialog.layer ? '目标 Layer 不能与来源相同' : '请输入大于或等于 0 的整数'); return; }
        run(() => {
            try {
                if (dialog.owner !== session) throw Error('编辑档案已变化，请重新操作');
                const ids = currentRoots(session, dialog).map(item => item.id);
                if (dialog.mode === 'delete') session.removeComponents(dialog.removeIds);
                else if (dialog.mode === 'copy') session.paste(session.copy(ids), () => crypto.randomUUID(), { x: 0, y: 0, targetLayer: number, preserveLock: true, numberTitles: true, insertAfterId: ids.at(-1) });
                else session.execute({ label: '设置图层 Layer' }, document => { for (const item of document.componentList) if (ids.includes(item.id)) item.layer = number; }, ids);
                setDialog(null); setError('');
            } catch (reason) { setError(reason instanceof Error ? reason.message : '图层操作失败'); throw reason; }
        });
    };
    const toggleSection = (field: 'hide' | 'editorHide' | 'lock') => run(() => session.setStatus(section.map(item => item.id), { [field]: layerStatus(section, field) !== true }));
    return <><Menu open={target !== null && !disabled} onOpenChange={open => { if (!open) dismiss(); }}><MenuTrigger asChild>
        <button aria-label="图层快捷菜单" tabIndex={-1} className="screen-context-anchor" style={target ? { left: target.x, top: target.y } : undefined} />
    </MenuTrigger><MenuContent className="screen-selection-menu" side="right" align="start" collisionPadding={8} onCloseAutoFocus={event => { event.preventDefault(); if (!openingDialog.current) origin.current?.focus({ preventScroll: true }); openingDialog.current = false; }}>
        {target?.kind === 'selection' ? <>
            {selectedRoots.length > 0 && <><MenuItem onSelect={() => assign(selectedRoots, 0)}>设为 Layer 0</MenuItem>
                <MenuItem onSelect={() => assign(selectedRoots, currentLayer)}>设为当前页面 Layer {currentLayer}</MenuItem>
                <MenuItem onSelect={() => capture('assign', selectedRoots)}>输入 Layer…</MenuItem><MenuSeparator /></>}
            <SelectionMenuItems session={session} snapshot={snapshot} commands={commands} disabled={disabled}
                createShared={createShared && (() => { openingDialog.current = true; createShared(); })} editShared={editShared}
                copyToPage={copyToPage && (ids => { openingDialog.current = true; copyToPage(ids, () => origin.current?.focus({ preventScroll: true })); })}
                replace={onReplace && (component => { openingDialog.current = true; onReplace(component, () => origin.current?.focus({ preventScroll: true })); })}
                copyOnSelect={selectedRoots.length ? () => run(() => session.paste(session.copy(target.ids), () => crypto.randomUUID(), { preserveLock: true, numberTitles: true })) : undefined} />
        </> : target?.kind === 'section' ? <>
            {(['hide', 'editorHide', 'lock'] as const).map(field => <MenuItem key={field} onSelect={() => toggleSection(field)}>{field === 'hide' ? '切换整层显示' : field === 'editorHide' ? '切换整层画布显示' : '切换整层锁定'}</MenuItem>)}
            <MenuItem disabled={!containers.length} onSelect={() => setCollapsed(current => {
                const next = new Set(current), close = containers.every(id => !current.has(id));
                for (const id of containers) if (close) next.add(id); else next.delete(id); return next;
            })}>{containers.length && containers.every(id => !collapsed.has(id)) ? '收起本层容器' : '展开本层容器'}</MenuItem>
            <MenuSeparator />
            <MenuItem disabled={!section.length} onSelect={() => capture('copy', section, target.layer)}>整层复制到 Layer…</MenuItem>
            <MenuItem disabled={!canGroup(snapshot.document, candidates)} onSelect={() => run(() => session.group(candidates, crypto.randomUUID()))}>整层分组（{candidates.length}）</MenuItem>
            <MenuItem disabled={!groups.length} onSelect={() => run(() => session.ungroup(groups))}>整层取消分组（{groups.length}）</MenuItem>
            <MenuItem danger disabled={!removeIds.length} onSelect={() => capture('delete', section, target.layer)}>整层删除…</MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => assign(section, 0)}>整层设为 Layer 0</MenuItem>
            <MenuItem onSelect={() => assign(section, currentLayer)}>整层设为当前页面 Layer {currentLayer}</MenuItem>
            <MenuItem onSelect={() => capture('assign', section, target.layer)}>整层输入 Layer…</MenuItem>
            <MenuItem onSelect={() => run(() => session.execute({ label: '切换画布显示层' }, document => { document.editCanvasConfig.displayLayer = target.layer; }))}>切换页面显示到 {target.layer === 0 ? '全部层' : 'Layer ' + target.layer}</MenuItem>
        </> : null}
    </MenuContent></Menu>
    <Dialog open={dialog !== null} onOpenChange={open => { if (!open) { setDialog(null); setError(''); } }}><DialogContent
        title={dialog?.mode === 'delete' ? '删除整层图层' : dialog?.mode === 'copy' ? '整层复制' : '设置图层 Layer'}
        description={dialog?.mode === 'delete' ? `删除 ${dialog.removeIds.length} 个不含锁定对象的顶层组件及其内容，保留其余 ${dialog.ids.length - dialog.removeIds.length} 个顶层组件。可通过撤销恢复。` : dialog?.mode === 'copy' ? `原位复制 ${dialog.ids.length} 个顶层组件到指定 Layer，保留组件状态。` : `将 ${dialog?.ids.length || 0} 个顶层组件设为指定 Layer。`}
        onCloseAutoFocus={event => { event.preventDefault(); origin.current?.focus({ preventScroll: true }); }}>
        {!deleting && <FieldRow label="目标 Layer"><Input aria-label="目标 Layer" type="number" min={0} step={1} value={value} onChange={event => { setValue(event.target.value); setError(''); }} /></FieldRow>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="screen-layer-dialog-actions"><Button variant="ghost" onClick={() => setDialog(null)}>取消</Button><Button variant={deleting ? 'danger' : 'primary'} disabled={disabled} onClick={submit}>{deleting ? '删除' : '确定'}</Button></div>
    </DialogContent></Dialog></>;
}
