import type { ComponentProps, ReactNode } from 'react';
import { Panel, PanelHeader } from './panel.js';
import { cx } from '../utils.js';

export function TableFrame({ label = '数据列表', title, actions, children, className, ...props }: Omit<ComponentProps<'section'>, 'title'> & {
    label?: string; title?: ReactNode; actions?: ReactNode;
}) {
    return <Panel aria-label={label} className={cx('mogl-table-frame', className)} {...props}>
        {(title || actions) && <PanelHeader title={title} actions={actions} />}
        <div className="mogl-table-frame-body">{children}</div>
    </Panel>;
}

export function Toolbar({ label = '工具栏', start, end, children, className, ...props }: ComponentProps<'header'> & {
    label?: string; start?: ReactNode; end?: ReactNode;
}) {
    return <header role="toolbar" aria-label={label} className={cx('mogl-toolbar', className)} {...props}>
        <div className="mogl-toolbar-start">{start}{children}</div>
        <div className="mogl-toolbar-end">{end}</div>
    </header>;
}
