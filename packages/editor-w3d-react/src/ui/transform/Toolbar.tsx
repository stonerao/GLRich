import { useEffect, useRef } from 'react';
import { Button } from '@w3d/ui';
import type { ComponentTransformMode } from '../../runtime/transform.js';

const modes = [{ value: 'translate', label: '移动', key: 'w' }, { value: 'rotate', label: '旋转', key: 'e' }, { value: 'scale', label: '缩放', key: 'r' }] as const;
export function ComponentTransformToolbar({ mode, disabled, onMode, onCancel }: { mode: ComponentTransformMode; disabled: boolean; onMode(value: ComponentTransformMode): void; onCancel(): void }) {
    const toolbar = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const keydown = (event: KeyboardEvent) => {
            if (disabled || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"],[role="combobox"]')) return;
            if (event.key === 'Escape') { event.preventDefault(); onCancel(); return; }
            const next = modes.find(item => item.key === event.key.toLowerCase());
            if (next) { event.preventDefault(); onMode(next.value); }
        };
        const viewport = toolbar.current?.closest<HTMLElement>('.w3dr-viewport'); viewport?.addEventListener('keydown', keydown);
        return () => viewport?.removeEventListener('keydown', keydown);
    }, [disabled, onMode, onCancel]);
    return <div ref={toolbar} className="w3dr-component-transform" aria-label="组件画布变换">{modes.map(item => <Button key={item.value} size="sm" aria-pressed={mode === item.value} disabled={disabled} onClick={() => onMode(item.value)}>{item.label} ({item.key.toUpperCase()})</Button>)}</div>;
}
