import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { AlignCenterHorizontal, AlignLeft, AlignRight, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignHorizontalSpaceBetween, AlignVerticalSpaceBetween, Copy, CopyPlus, ClipboardPaste, FileOutput, Folder, Scissors, Group, Ungroup, Layers, LockKeyhole, LockKeyholeOpen, MessageSquarePlus, Monitor, MonitorOff, MoreHorizontal, Repeat2, Trash2 } from 'lucide-react';
import { canGroup, canWrap, containsLockedComponent, findComponentById, isAutoLayoutChild, isLocked, record, selectionRoots, walkComponents, type Alignment, type ComponentLocation, type ScreenComponent, type ScreenSession, type ScreenSnapshot } from '@w3d/screen-core';
import { IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger, MenuTrigger } from '@w3d/ui';
import type { CanvasContextTarget } from './ScreenCanvas';
import { screenComponentIcon } from './component-icons';
import { canReplaceComponent, type ReplaceSelection } from './library/replace';
import type { ScreenCommands } from './useScreenCommands';

const alignments: { key: Alignment; label: string; Icon: typeof AlignLeft }[] = [
    { key: 'left', label: '左对齐', Icon: AlignLeft }, { key: 'center', label: '水平居中', Icon: AlignCenterHorizontal },
    { key: 'right', label: '右对齐', Icon: AlignRight }, { key: 'top', label: '顶部对齐', Icon: AlignStartVertical },
    { key: 'middle', label: '垂直居中', Icon: AlignCenterVertical }, { key: 'bottom', label: '底部对齐', Icon: AlignEndVertical }
];
const distributions = [
    { axis: 'x', label: '水平等距分布', Icon: AlignHorizontalSpaceBetween },
    { axis: 'y', label: '垂直等距分布', Icon: AlignVerticalSpaceBetween }
] as const;

export function AlignmentButtons({ disabled, onAlign, size }: { disabled?: boolean; onAlign: (alignment: Alignment) => void; size?: 'sm' }) {
    return alignments.map(({ key, label, Icon }) => <IconButton key={key} size={size} label={label} variant={size === 'sm' ? 'secondary' : 'ghost'}
        disabled={disabled} onClick={() => onAlign(key)}><Icon size={15} aria-hidden="true" /></IconButton>);
}

export function DistributionButtons({ disabled, onDistribute, size }: { disabled?: boolean; onDistribute: (axis: 'x' | 'y') => void; size?: 'sm' }) {
    return distributions.map(({ axis, label, Icon }) => <IconButton key={axis} size={size} label={label} variant={size === 'sm' ? 'secondary' : 'ghost'}
        disabled={disabled} onClick={() => onDistribute(axis)}><Icon size={15} aria-hidden="true" /></IconButton>);
}
const layerOrders = [
    { value: 'front', label: '置于顶层', direction: 'forward' }, { value: 'forward', label: '上移一层', direction: 'forward' },
    { value: 'backward', label: '下移一层', direction: 'backward' }, { value: 'back', label: '置于底层', direction: 'backward' }
] as const;
export type CopySelectionToPage = (ids: readonly string[], restoreFocus?: () => void) => void;
export type SharedSelectionActions = { createShared?: () => void; editShared?: (id: string) => void };
type SelectionActionProps = SharedSelectionActions & { session: ScreenSession; snapshot: ScreenSnapshot; commands: ScreenCommands; disabled?: boolean; saveCombination?: () => void; copyToPage?: CopySelectionToPage };

function availableLayerOrders(roots: readonly ComponentLocation[]) {
    const selected = new Set(roots.map(item => item.component.id));
    const lists = new Set(roots.map(item => item.list));
    let forward = false, backward = false;
    for (const list of lists) {
        let previous = selected.has(list[0].id);
        for (let index = 1; index < list.length; index++) {
            const current = selected.has(list[index].id);
            forward ||= previous && !current;
            backward ||= !previous && current;
            if (forward && backward) return layerOrders;
            previous = current;
        }
    }
    return layerOrders.filter(item => item.direction === 'forward' ? forward : backward);
}

export function ClipboardMenuItems({ commands, disabled }: { commands: ScreenCommands; disabled?: boolean }) {
    if (disabled || !commands.canPaste) return null;
    return <>
        <MenuItem onSelect={commands.paste}><ClipboardPaste size={14} />粘贴<kbd>Ctrl+V</kbd></MenuItem>
        <MenuItem onSelect={commands.clearClipboard}>清空剪贴板</MenuItem>
    </>;
}

function SelectionLayoutItems({ session, snapshot, commands, disabled, count }: SelectionActionProps & { count: number }) {
    if (disabled) return null;
    return <>
        {alignments.map(({ key, label, Icon }) => <MenuItem key={key} onSelect={() => commands.run(() => session.align(snapshot.selection, key, count === 1))}><Icon size={14} />{label}</MenuItem>)}
        {count >= 3 && <SelectionDistributionItems session={session} snapshot={snapshot} commands={commands} />}
    </>;
}

function SelectionDistributionItems({ session, snapshot, commands }: SelectionActionProps) {
    return distributions.map(({ axis, label, Icon }) => <MenuItem key={axis} onSelect={() => commands.run(() => session.distribute(snapshot.selection, axis))}>
        <Icon size={14} aria-hidden="true" />{label}
    </MenuItem>);
}

function moveQuickActionFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const current = items.findIndex(item => item === event.target);
    if (current < 0) return;
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    event.preventDefault();
    items[(current + direction + items.length) % items.length].focus();
}

export function SelectionContextMenu({ context, label, onContextChange, restoreFocus, onReferenceComponent, copyToPage, onReplace, ...props }: SelectionActionProps & {
    context: CanvasContextTarget | null; label: string; onContextChange: (target: CanvasContextTarget | null) => void; restoreFocus: () => void;
    onReferenceComponent?: (id: string) => boolean;
    onReplace?: ReplaceSelection;
}) {
    const referenceOpened = useRef(false), dialogOpened = useRef(false), content = useRef<HTMLDivElement>(null), wasPicking = useRef(false);
    const candidates = context?.candidates, componentId = context?.componentId, picking = Boolean(candidates?.length);
    const open = context !== null && !props.disabled && (picking || props.commands.canPaste || selectionRoots(props.snapshot.document, props.snapshot.selection).length > 0);
    useEffect(() => { if (context && !open) onContextChange(null); }, [context, open, onContextChange]);
    useLayoutEffect(() => {
        if (wasPicking.current && !picking && open && content.current) {
            content.current.scrollTop = 0;
            content.current.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
        }
        wasPicking.current = picking;
    }, [picking, open]);
    const choose = (id: string) => props.commands.run(() => {
        if (!context || !findComponentById(props.session.getSnapshot().document, id)) { onContextChange(null); return; }
        props.session.select([id]);
        onContextChange({ x: context.x, y: context.y, componentId: id });
    });
    return <Menu open={open} onOpenChange={value => { if (!value) onContextChange(null); }}><MenuTrigger asChild>
        <button aria-label={label} tabIndex={-1} className="screen-context-anchor" style={context ? { left: context.x, top: context.y } : undefined} />
    </MenuTrigger><MenuContent ref={content} aria-label={picking ? '选择组件' : label} className={'screen-selection-menu screen-canvas-context-menu' + (picking ? ' screen-context-picker' : '')} side="right" align="start" collisionPadding={8} onCloseAutoFocus={event => {
        event.preventDefault();
        if (!referenceOpened.current && !dialogOpened.current) restoreFocus();
        referenceOpened.current = false;
        dialogOpened.current = false;
    }}>
        {candidates ? <>
            <div className="screen-context-picker-label" aria-hidden="true">选择组件</div>
            {candidates.map(({ id, title }) => {
                const component = findComponentById(props.snapshot.document, id);
                const Icon = component?.childrenList ? Folder : component?.groupList ? Layers : screenComponentIcon(component?.key || component?.chartConfig?.key);
                return <MenuItem key={id} title={title} onSelect={event => { event.preventDefault(); choose(id); }}>
                    <Icon size={14} aria-hidden="true" />
                    <span className="screen-context-picker-title">{title}</span>
                </MenuItem>;
            })}
        </> : <SelectionMenuItems {...props} createShared={props.createShared && (() => { dialogOpened.current = true; props.createShared?.(); })} copyToPage={copyToPage && (ids => { dialogOpened.current = true; copyToPage(ids, restoreFocus); })}
            replace={onReplace && (component => { dialogOpened.current = true; onReplace(component, restoreFocus); })}
            addToAgent={componentId && onReferenceComponent ? () => { referenceOpened.current = onReferenceComponent(componentId); } : undefined} />}
    </MenuContent></Menu>;
}

export function SelectionMenuItems({ session, snapshot, commands, disabled: inactive = false, copyOnSelect, saveCombination, addToAgent, copyToPage, replace, createShared, editShared }: SelectionActionProps & {
    copyOnSelect?: () => void; addToAgent?: () => void;
    replace?: (component: ScreenComponent) => void;
}) {
    if (inactive) return null;
    const roots = selectionRoots(snapshot.document, snapshot.selection);
    const hasSelection = roots.length > 0;
    const paste = commands.canPaste;
    if (!hasSelection && !paste) return null;

    const editable = hasSelection && !roots.some(isLocked);
    const replaceable = snapshot.selection.length === 1 && roots.length === 1 && !roots[0].component.sharedComponent && canReplaceComponent(roots[0].component) ? roots[0].component : undefined;
    const deletable = editable && !roots.some(({ component }) => containsLockedComponent(component));
    const allLocked = roots.every(item => record(item.component.status).lock === true), hidden = roots.some(item => record(item.component.status).hide);
    const editorHidden = roots.every(item => record(item.component.status).editorHide);
    const CanvasVisibilityIcon = editorHidden ? Monitor : MonitorOff;
    const grouping = canGroup(snapshot.document, snapshot.selection);
    const canShare = editable && (roots.length === 1 || grouping) && roots.every(item =>
        !item.ancestors.some(node => node.sharedComponent) && ![...walkComponents([item.component])].some(node => node.sharedComponent));
    const sharedInstance = roots.length === 1 && roots[0].component.sharedComponent ? roots[0].component : undefined;
    const ungrouping = editable && !roots.some(item => item.component.sharedComponent) && roots.some(item => item.component.groupList || item.component.childrenList);
    const moveOut = editable && roots.some(item => item.parent);
    const align = editable && !roots.some(item => isAutoLayoutChild(item) || item.position === 'fixed');
    const orders = editable ? availableLayerOrders(roots) : [];
    const alignmentLabel = roots.length === 1 ? '对齐画布' : roots.length === 2 ? '对齐' : '对齐与分布';
    return <>
        <div role="group" aria-label="常用操作" className="screen-selection-quick-actions" onKeyDown={moveQuickActionFocus}>
            {deletable && <MenuItem title="剪切 (Ctrl+X)" onSelect={commands.cut}><Scissors size={18} aria-hidden="true" />剪切</MenuItem>}
            {hasSelection && <MenuItem title={copyOnSelect ? '复制' : '复制 (Ctrl+C)'} onSelect={copyOnSelect || commands.copy}><Copy size={18} aria-hidden="true" />复制</MenuItem>}
            {paste && <MenuItem title="粘贴 (Ctrl+V)" onSelect={commands.paste}><ClipboardPaste size={18} aria-hidden="true" />粘贴</MenuItem>}
            {hasSelection && !copyOnSelect && <MenuItem title="创建副本 (Ctrl+D)" onSelect={commands.duplicate}><CopyPlus size={18} aria-hidden="true" />创建副本</MenuItem>}
            {deletable && <MenuItem title="删除 (Delete)" danger onSelect={commands.remove}><Trash2 size={18} aria-hidden="true" />删除</MenuItem>}
        </div>
        {hasSelection && copyToPage && <MenuItem onSelect={() => copyToPage(snapshot.selection)}><FileOutput size={14} aria-hidden="true" />复制到其他页面…</MenuItem>}
        {replace && replaceable && <MenuItem disabled={!editable} title={editable ? undefined : '请先解锁组件'} onSelect={() => replace(replaceable)}><Repeat2 size={14} aria-hidden="true" />替换组件…</MenuItem>}
        {paste && <><MenuSeparator /><MenuItem onSelect={commands.clearClipboard}>清空剪贴板</MenuItem></>}
        {addToAgent && <MenuItem onSelect={addToAgent}><MessageSquarePlus size={14} aria-hidden="true" />添加到 Agent 对话</MenuItem>}
        {hasSelection && saveCombination && <MenuItem onSelect={saveCombination}>保存组合</MenuItem>}
        {canShare && createShared && <MenuItem onSelect={createShared}>加入公共组件…</MenuItem>}
        {sharedInstance && editShared && <MenuItem onSelect={() => editShared(sharedInstance.id)}>编辑公共组件</MenuItem>}
        {(grouping || ungrouping || moveOut) && <>
            <MenuSeparator />
            {grouping && <MenuItem onSelect={() => commands.group()}><Group size={14} />组合<kbd>Ctrl+G</kbd></MenuItem>}
            {ungrouping && <MenuItem onSelect={commands.ungroup}><Ungroup size={14} />解组<kbd>Ctrl+Shift+G</kbd></MenuItem>}
            {grouping && <MenuItem onSelect={() => commands.group(true)}>创建容器</MenuItem>}
            {canWrap(snapshot.document, snapshot.selection) && <>
                <MenuItem onSelect={() => commands.group('flow')}>放入文档流容器</MenuItem>
                <MenuItem onSelect={() => commands.group('flex')}>放入 Flex 容器</MenuItem>
            </>}
            {moveOut && <MenuItem onSelect={commands.moveOut}>移出到画布</MenuItem>}
        </>}
        {(align || orders.length > 0) && <>
            <MenuSeparator />
            {align && <MenuSub>
                <MenuSubTrigger><AlignLeft size={14} />{alignmentLabel}</MenuSubTrigger>
                <MenuSubContent className="screen-selection-menu screen-selection-submenu">
                    <SelectionLayoutItems session={session} snapshot={snapshot} commands={commands} count={roots.length} />
                </MenuSubContent>
            </MenuSub>}
            {orders.length > 0 && <MenuSub>
                <MenuSubTrigger><Layers size={14} />排列层级</MenuSubTrigger>
                <MenuSubContent className="screen-selection-menu screen-selection-submenu">
                    {orders.map(item => <MenuItem key={item.value} onSelect={() => commands.run(() => session.reorder(snapshot.selection, item.value))}>{item.label}</MenuItem>)}
                </MenuSubContent>
            </MenuSub>}
        </>}
        {hasSelection && <>
            <MenuSeparator />
            <MenuItem onSelect={() => commands.lock(!allLocked)}>{allLocked ? '解锁选中对象' : '锁定选中对象'}</MenuItem>
            <MenuItem onSelect={() => commands.hide(!hidden)}>{hidden ? '显示选中对象' : '隐藏选中对象'}</MenuItem>
            <MenuItem onSelect={() => commands.run(() => session.setStatus(snapshot.selection, { editorHide: !editorHidden }))}>
                <CanvasVisibilityIcon size={14} aria-hidden="true" />{editorHidden ? '在画布中显示' : '仅在画布中隐藏'}
            </MenuItem>
        </>}
    </>;
}
export function SelectionActions({ session, snapshot, commands, disabled = false }: SelectionActionProps) {
    const selected = selectionRoots(snapshot.document, snapshot.selection), locked = selected.some(isLocked), allLocked = selected.length > 0 && selected.every(item => record(item.component.status).lock === true);
    const geometryDisabled = disabled || locked || selected.some(item => isAutoLayoutChild(item) || item.position === 'fixed');
    return <>
        <IconButton label="复制选中组件" disabled={disabled || !selected.length} variant="ghost" onClick={commands.copy}><Copy size={15} /></IconButton>
        <IconButton label="粘贴组件" disabled={disabled || !commands.canPaste} variant="ghost" onClick={commands.paste}><ClipboardPaste size={15} /></IconButton>
        <IconButton label="组合选中组件" disabled={disabled || !canGroup(snapshot.document, snapshot.selection)} variant="ghost" onClick={() => commands.group()}><Group size={15} /></IconButton>
        <IconButton label="解组" disabled={disabled || locked || !selected.some(item => item.component.groupList || item.component.childrenList)} variant="ghost" onClick={commands.ungroup}><Ungroup size={15} /></IconButton>
        <IconButton label="删除选中组件" disabled={disabled || !selected.length || locked || selected.some(({ component }) => containsLockedComponent(component))} variant="ghost" onClick={commands.remove}><Trash2 size={15} /></IconButton>
        <div className="screen-align-actions" role="group" aria-label="对齐和分布">
            <AlignmentButtons disabled={geometryDisabled || selected.length < 2} onAlign={key => commands.run(() => session.align(snapshot.selection, key))} />
            <DistributionButtons disabled={geometryDisabled || selected.length < 3} onDistribute={axis => commands.run(() => session.distribute(snapshot.selection, axis))} />
        </div>
        <IconButton label={allLocked ? '解锁选中组件' : '锁定选中组件'} aria-pressed={allLocked} disabled={disabled || !selected.length} variant="ghost" onClick={() => commands.lock(!allLocked)}>{allLocked ? <LockKeyhole size={15} /> : <LockKeyholeOpen size={15} />}</IconButton>
        <Menu><MenuTrigger asChild><IconButton label="更多编辑操作" disabled={disabled || (!selected.length && !commands.canPaste)} variant="ghost"><MoreHorizontal size={17} /></IconButton></MenuTrigger>
            <MenuContent className="screen-selection-menu"><SelectionMenuItems session={session} snapshot={snapshot} commands={commands} disabled={disabled} /></MenuContent>
        </Menu>
    </>;
}
