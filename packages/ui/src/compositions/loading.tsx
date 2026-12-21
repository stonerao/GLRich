import type { ComponentProps, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Spinner } from '../primitives/input.js';
import { cx } from '../utils.js';
import { useOverlayAppearance, usePortalContainer } from '../provider.js';

export function LoadingOverlay({ visible = false, message = '', progress = null, fullscreen = false, className, children, indicator, style, ...props }: ComponentProps<'div'> & { visible?: boolean; message?: string; progress?: number | null; fullscreen?: boolean; indicator?: ReactNode }) {
    const container = usePortalContainer(), appearance = useOverlayAppearance();
    if (!visible) return null;
    const value = progress === null ? null : Math.max(0, Math.min(1, progress));
    const content = <div {...props} style={fullscreen ? { ...appearance, ...style } : style} className={cx('mogl-loading-overlay', className)} data-fullscreen={fullscreen || undefined}><div className="mogl-loading-content" role="status" aria-label={message || '加载中'}><span aria-hidden="true">{indicator || <Spinner />}</span>{message && <span aria-hidden="true">{message}</span>}{value !== null && <><progress aria-label={message ? message + '进度' : '加载进度'} value={value} max={1} /><span>{Math.round(value * 100)}%</span></>}{children}</div></div>;
    return fullscreen ? typeof document === 'undefined' ? null : createPortal(content, container || document.body) : content;
}
