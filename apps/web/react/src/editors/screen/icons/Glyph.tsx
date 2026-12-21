import { createElement, useEffect, useRef, useState } from 'react';
import { loadIcon, type IconifyIconHTMLElement } from 'iconify-icon';
import './styles.css';

export function IconGlyph({
    icon,
    color,
    size,
    rotate = 0,
    playing = false,
    label
}: {
    icon: string;
    color: string;
    size: number;
    rotate?: number;
    playing?: boolean;
    label?: string;
}) {
    const host = useRef<IconifyIconHTMLElement>(null),
        initialized = useRef(new WeakSet<SVGSVGElement>());
    const [status, setStatus] = useState({ icon: '', error: '', ready: false });
    useEffect(() => {
        let active = true;
        if (icon)
            void loadIcon(icon).then(
                () => {
                    if (active) setStatus({ icon, error: '', ready: true });
                },
                () => {
                    if (active) setStatus({ icon, error: '图标不可用：' + icon, ready: false });
                }
            );
        return () => {
            active = false;
        };
    }, [icon]);
    useEffect(() => {
        const shadow = host.current?.shadowRoot;
        if (!shadow) return;
        const sync = () => {
            for (const svg of shadow.querySelectorAll('svg')) {
                if (!initialized.current.has(svg)) {
                    if (!playing) {
                        svg.pauseAnimations();
                        svg.setCurrentTime(1.5);
                    }
                    initialized.current.add(svg);
                }
                if (playing) svg.unpauseAnimations();
                else svg.pauseAnimations();
                for (const animation of svg.getAnimations?.({ subtree: true }) || []) {
                    if (playing) animation.play();
                    else animation.pause();
                }
            }
        };
        const observer = new MutationObserver(sync);
        observer.observe(shadow, { childList: true, subtree: true });
        sync();
        return () => {
            observer.disconnect();
            for (const svg of shadow.querySelectorAll('svg')) {
                svg.pauseAnimations();
                for (const animation of svg.getAnimations?.({ subtree: true }) || [])
                    animation.pause();
            }
        };
    }, [icon, playing]);
    const error = status.icon === icon ? status.error : '',
        ready = status.icon === icon && status.ready;
    return (
        <span
            className="screen-icon-glyph"
            role={label ? 'img' : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
            title={error || icon}
            style={{ width: size, height: size, color }}
        >
            {icon &&
                createElement('iconify-icon', {
                    ref: host,
                    icon,
                    mode: 'svg',
                    width: size,
                    rotate: rotate + 'deg',
                    style: { color }
                })}
            {error ? (
                <span className="screen-icon-failed" role="status">
                    ?
                </span>
            ) : icon && !ready ? (
                <span className="screen-icon-loading" />
            ) : null}
        </span>
    );
}
