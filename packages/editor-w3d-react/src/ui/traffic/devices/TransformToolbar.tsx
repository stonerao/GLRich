import { useEffect, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import type { W3DRuntime } from '../../../runtime/scene.js';
import type { TrafficTransformMode } from '../../../runtime/traffic.js';

const modes = [{ value: 'translate', label: '移动', key: 'w' }, { value: 'rotate', label: '旋转', key: 'e' }, { value: 'scale', label: '缩放', key: 'r' }] as const;
export function TrafficTransformToolbar({ runtime, name }: { runtime: W3DRuntime; name: string }) {
    const [mode, setMode] = useState<TrafficTransformMode>('translate');
    const toolbar = useRef<HTMLDivElement>(null);
    useEffect(() => { runtime.setTrafficTransformMode(mode); }, [runtime, mode]);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"],[role="combobox"]'))) return;
            if (event.key === 'Escape') { runtime.cancelTrafficTransform(); return; }
            const next = modes.find(item => item.key === event.key.toLowerCase());
            if (next) { event.preventDefault(); setMode(next.value); }
        };
        const viewport = toolbar.current?.closest<HTMLElement>('.w3dr-viewport');
        viewport?.addEventListener('keydown', onKey);
        return () => viewport?.removeEventListener('keydown', onKey);
    }, [runtime]);
    return <div ref={toolbar} className="w3dr-traffic-transform" aria-label="设备画布变换"><span>{name}</span>{modes.map(item => <Button key={item.value} size="sm" aria-pressed={mode === item.value} onClick={() => setMode(item.value)}>{item.label} ({item.key.toUpperCase()})</Button>)}</div>;
}
