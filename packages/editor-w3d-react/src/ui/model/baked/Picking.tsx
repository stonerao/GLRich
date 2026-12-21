import { useEffect } from 'react';
import { Button } from '@w3d/ui';
import type { W3DRuntime } from '../../../runtime/scene.js';

export function BakedMeshPicking({ componentId, runtime, onPick, onClose, onError, cancelLabel = '取消烘焙吸管' }: { componentId: string; runtime: W3DRuntime | null; onPick(name: string): void; onClose(): void; onError(message: string): void; cancelLabel?: string }) {
    useEffect(() => {
        let active = true, cancel: (() => void) | undefined;
        try { if (!runtime) throw new Error('模型尚未就绪'); cancel = runtime.pickModelTarget(componentId, target => { if (active) onPick(target.meshName); }); }
        catch (reason) { onError(reason instanceof Error ? reason.message : '模型拾取失败'); onClose(); }
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', key);
        return () => { active = false; cancel?.(); window.removeEventListener('keydown', key); };
    }, [componentId, runtime]);
    return <div className="w3dr-traffic-picking" role="status"><span>请在画布点击模型，定位对应 Mesh。</span><Button onClick={onClose}>{cancelLabel}</Button></div>;
}
