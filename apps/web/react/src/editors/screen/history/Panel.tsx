import { useRef, useState } from 'react';
import { History } from 'lucide-react';
import { Button, Dialog, DialogContent, DialogTrigger, Tooltip } from '@w3d/ui';
import type { ScreenSession } from '@w3d/screen-core';
import './style.css';

const originLabels = { user: '手动', agent: 'Agent', system: '系统' };

export function HistoryPanel({ session, run }: { session: ScreenSession; run: (action: () => unknown) => void }) {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const history = session.historyState();
    return <Dialog modal={false} open={open} onOpenChange={setOpen}>
        <Tooltip content={`最多只保留 ${history.limit} 条记录`}><span className="screen-history-trigger-wrap"><DialogTrigger asChild>
            <Button ref={trigger} size="sm" variant="ghost" className="screen-history-trigger" disabled={!history.applied.length}>
                <History size={13} />历史记录
            </Button>
        </DialogTrigger></span></Tooltip>
        <DialogContent title="历史记录" description={`展示当前已生效的操作，最多保留 ${history.limit} 条。`} className="screen-history-panel"
            onCloseAutoFocus={event => {
                if (trigger.current?.disabled) {
                    event.preventDefault();
                    trigger.current.closest('.screen-workspace')?.querySelector<HTMLElement>('.screen-canvas-host')?.focus({ preventScroll: true });
                }
            }}
            onKeyDown={event => {
                const key = event.key.toLowerCase();
                if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
                    event.preventDefault();
                    event.stopPropagation();
                    run(() => key === 'y' || event.shiftKey ? session.redo() : session.undo());
                }
            }}>
            <ol className="screen-history-list" aria-label="已生效的操作" aria-live="polite">
                {history.applied.toReversed().map((entry, index) => <li key={history.applied.length - index}>
                    <History size={14} aria-hidden="true" />
                    <div><strong>{entry.label}</strong>{entry.subjects.length > 0 && <span className="screen-history-subjects">{entry.subjects.join('、')}</span>}</div>
                    <span className="screen-history-origin">{originLabels[entry.origin ?? 'user']}</span>
                </li>)}
            </ol>
            {!history.applied.length && <p className="screen-history-empty">当前操作已全部撤销</p>}
        </DialogContent>
    </Dialog>;
}
