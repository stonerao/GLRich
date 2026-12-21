import { useSyncExternalStore, type CSSProperties } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { AlarmEffectsSnapshot } from '../../runtime/alarms/effects.js';

const empty: AlarmEffectsSnapshot = { toasts: [], modal: null, flash: null, errors: [] }, idle = () => () => {};
export function AlarmEffectsLayer({ runtime }: { runtime: W3DRuntime | null }) {
    const manager = runtime?.getAlarmEffects(), state = useSyncExternalStore(manager?.subscribe || idle, manager?.getSnapshot || (() => empty));
    return <>{state.flash && <div key={state.flash.key} className="w3dr-alarm-flash" aria-hidden="true" style={{ backgroundColor: state.flash.color, '--alarm-opacity': state.flash.opacity, animationDuration: state.flash.durationMs / state.flash.blinkCount + 'ms', animationIterationCount: state.flash.blinkCount } as CSSProperties} />}
        <div className="w3dr-alarm-notices" data-runtime-control aria-label="告警提示消息">{state.toasts.map(notice => <div role="alert" className="w3dr-alarm-toast" key={notice.key}><strong>{notice.title}</strong><p>{notice.message}</p><Button size="sm" variant="ghost" aria-label={'关闭告警消息 ' + notice.title} onClick={() => manager?.close(notice.key)}>关闭</Button></div>)}</div>
        {state.errors.length > 0 && <div className="w3dr-alarm-notices" data-runtime-control>{state.errors.map(message => <p className="w3dr-error" role="alert" key={message}>{message}</p>)}</div>}
        <Dialog open={Boolean(state.modal)} onOpenChange={open => { if (!open && state.modal) manager?.close(state.modal.key); }}><DialogContent title={state.modal?.title || '告警提示'} description={state.modal?.message || '告警已触发'}><div className="w3dr-dialog-actions"><Button onClick={() => { if (state.modal) manager?.close(state.modal.key); }}>我知道了</Button></div></DialogContent></Dialog>
    </>;
}
