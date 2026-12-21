import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger, MenuTrigger, usePortalContainer, useToast } from '@w3d/ui';
import { Boxes, CirclePlus, Copy, FileSearch, Scan, Target, Trash2 } from 'lucide-react';
import { copyText } from '../../../../shared/clipboard';
import { pathLabel, type FieldPath } from './branches';

export type CanvasActionTarget = { x: number; y: number; origin?: HTMLElement };
export type NodeActionTarget = CanvasActionTarget & { id: string; origin: HTMLElement };

export function BlueprintContextMenu({ target, label, close, children, modal = false }: {
    target: CanvasActionTarget; label: string; close: () => void; children: ReactNode; modal?: boolean;
}) {
    const portal = usePortalContainer();
    const focusOrigin = () => target.origin?.focus({ preventScroll: true });
    return <Menu open modal={modal} onOpenChange={open => { if (!open) close(); }}>
        {createPortal(<MenuTrigger asChild><button type="button" tabIndex={-1} aria-hidden="true" className="result-blueprint-menu-anchor"
            style={{ left: target.x, top: target.y }} /></MenuTrigger>, portal ?? document.body)}
        <MenuContent aria-label={label} align="start" sideOffset={0} collisionPadding={8}
            onEscapeKeyDown={focusOrigin}
            onCloseAutoFocus={event => {
                event.preventDefault();
                if (modal && document.activeElement === document.body) focusOrigin();
            }}>
            {children}
        </MenuContent>
    </Menu>;
}

export function CanvasMenu({ target, showAdd, canAdd, choices, create, fit, close }: {
    target: CanvasActionTarget; showAdd: boolean; canAdd: boolean; choices: ReactNode;
    create?: () => void; fit: () => void; close: () => void;
}) {
    return <BlueprintContextMenu target={target} label="画布操作" close={close} modal>
        {showAdd && <MenuSub>
            <MenuSubTrigger disabled={!canAdd} onPointerLeave={event => {
                // 直接移入 Portal 子菜单时，保留当前焦点，避免主菜单抢回焦点并关闭子菜单。
                if (event.relatedTarget instanceof Element && event.relatedTarget.closest('.result-blueprint-node-types')) event.preventDefault();
            }}><CirclePlus size={15} />添加节点</MenuSubTrigger>
            <MenuSubContent className="result-blueprint-node-types" sideOffset={6} alignOffset={-4}>{choices}</MenuSubContent>
        </MenuSub>}
        {create && <MenuItem onSelect={create}><Boxes size={15} />添加蓝图</MenuItem>}
        {(showAdd || create) && <MenuSeparator />}
        <MenuItem onSelect={fit}><Scan size={15} />适配视图</MenuItem>
    </BlueprintContextMenu>;
}

export function NodeMenu({ target, path, disabled, close, inspect, remove, publish, published }: {
    target: NodeActionTarget; path: FieldPath; disabled?: boolean;
    close: () => void; inspect: () => void; remove: () => void;
    publish?: () => void; published?: boolean;
}) {
    const feedback = useToast();
    const label = pathLabel(path);
    const focusOrigin = () => target.origin.focus({ preventScroll: true });
    const copy = async () => {
        focusOrigin();
        try {
            await copyText(label);
            feedback.success('字段路径已复制');
        } catch {
            feedback.error('未能复制字段路径');
        }
    };
    return <BlueprintContextMenu target={target} label="节点操作" close={close}>
        <MenuItem onSelect={() => { focusOrigin(); inspect(); }}><FileSearch size={15} />查看详情</MenuItem>
        <MenuItem onSelect={() => { void copy(); }}><Copy size={15} />复制字段路径</MenuItem>
        {publish && <MenuItem disabled={disabled || published} onSelect={publish}><Target size={15} />
            {published ? '已设为数据集输出' : '设为数据集输出'}
        </MenuItem>}
        {path.length > 0 && <><MenuSeparator /><MenuItem danger disabled={disabled} onSelect={remove}><Trash2 size={15} />删除分支</MenuItem></>}
    </BlueprintContextMenu>;
}

export function NodeDetails({ target, path, value, jsonText, loaded, close }: {
    target: NodeActionTarget; path: FieldPath; value: unknown; jsonText: boolean; loaded: boolean; close: () => void;
}) {
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title="节点详情" description={pathLabel(path)} className="result-blueprint-details"
            onCloseAutoFocus={event => {
                if (!target.origin.isConnected) return;
                event.preventDefault();
                target.origin.focus({ preventScroll: true });
            }}>
            {jsonText && <p className="muted">JSON 文本解析结果</p>}
            {loaded && value !== undefined ? <pre className="access-result-json" tabIndex={0} aria-label="节点值">{JSON.stringify(value, null, 2)}</pre>
                : <p className="muted">{loaded ? '字段缺失' : '运行后查看值'}</p>}
        </DialogContent>
    </Dialog>;
}
