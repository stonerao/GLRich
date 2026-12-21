import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@w3d/ui';
import { ChevronRight } from 'lucide-react';

export function SettingsPreview({ className = '', meta, children }: { className?: string; meta?: ReactNode; children: ReactNode }) {
    const id = useId(), [expanded, setExpanded] = useState(false);
    return <section className={`screen-settings-preview ${className}`} aria-label="实时预览" data-expanded={expanded || undefined}>
        <div className="screen-settings-preview-heading">
            <h3>实时预览</h3>
            <Button className="screen-settings-preview-toggle" variant="ghost" size="sm" aria-controls={id} aria-expanded={expanded}
                onClick={() => setExpanded(value => !value)}><ChevronRight size={14} aria-hidden="true" />实时预览</Button>
            {meta && <span className="muted">{meta}</span>}
        </div>
        <div id={id} className="screen-settings-preview-body">{children}</div>
    </section>;
}

export function ScaledPreview({ width, height, background, children }: { width: number; height: number; background: string; children: ReactNode }) {
    const host = useRef<HTMLDivElement>(null), [size, setSize] = useState({ width: 0, height: 0 });
    useLayoutEffect(() => {
        const element = host.current;
        if (!element) return;
        const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
        const observer = new ResizeObserver(measure); observer.observe(element); measure();
        return () => observer.disconnect();
    }, []);
    const scale = Math.min(size.width / width, size.height / height);
    return <div className="chart-style-preview-surface" ref={host} style={{ aspectRatio: width / height, backgroundColor: background }}>
        <div className="chart-style-preview-native" style={{ '--screen-scale': scale, '--screen-scale-y': scale, width, height, left: (size.width - width * scale) / 2, top: (size.height - height * scale) / 2, transform: `scale(${scale})` } as CSSProperties}>{children}</div>
    </div>;
}
