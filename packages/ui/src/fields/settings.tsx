import type { CSSProperties, ReactNode } from 'react';
import { Accordion } from '../primitives/accordion.js';
import { cx } from '../utils.js';

export interface SettingItemProps {
    name?: ReactNode;
    width?: number;
    children: ReactNode;
    className?: string;
}

export function SettingItem({ name, width, children, className }: SettingItemProps) {
    return <div className={cx('mogl-setting-item', className)} style={{ width }}>{children}{name != null && <span className="mogl-setting-caption">{name}</span>}</div>;
}

export interface SettingItemBoxProps {
    name?: ReactNode;
    nameExtra?: ReactNode;
    alone?: boolean;
    itemRightStyle?: CSSProperties;
    children: ReactNode;
    className?: string;
}

export function SettingItemBox({ name, nameExtra, alone = false, itemRightStyle, children, className }: SettingItemBoxProps) {
    return <div className={cx('mogl-setting-box', className)}>
        {(name != null || nameExtra != null) && <div className="mogl-setting-box-label">{name}{nameExtra}</div>}
        <div className="mogl-setting-box-content" style={{ gridTemplateColumns: alone ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', ...itemRightStyle }}>{children}</div>
    </div>;
}

export interface CollapseItemProps {
    name: ReactNode;
    expanded?: boolean;
    open?: boolean;
    onOpenChange?(open: boolean): void;
    header?: ReactNode;
    disabled?: boolean;
    children: ReactNode;
    className?: string;
}

export function CollapseItem({ name, expanded = false, open, onOpenChange, header, disabled, children, className }: CollapseItemProps) {
    return <Accordion className={className} items={[{ key: 'section', label: name, content: children, headerExtra: header, disabled }]}
        value={open === undefined ? undefined : open ? ['section'] : []} defaultOpen={expanded ? ['section'] : []}
        onValueChange={keys => onOpenChange?.(keys.includes('section'))} />;
}
