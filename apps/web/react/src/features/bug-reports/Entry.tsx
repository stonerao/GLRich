import { useEffect, useState } from 'react';
import { Bug } from 'lucide-react';
import { Button } from '@w3d/ui';
import { CreateBug } from './Create';
import { changedEvent, projectCommandEvent } from './model';
export function BugReportEntry({ route, allowed }: { route: string; allowed: boolean }) {
    const [open, setOpen] = useState(false), [notice, setNotice] = useState('');
    useEffect(() => { if (!allowed) return; const handler = (event: Event) => { const detail = (event as CustomEvent<{ action: string; handled?: boolean }>).detail; if (detail?.action === 'bug:submit') { detail.handled = true; setNotice(''); setOpen(true); } }; window.addEventListener(projectCommandEvent, handler); return () => window.removeEventListener(projectCommandEvent, handler); }, [allowed]);
    return <><Button variant="ghost" disabled={!allowed} onClick={() => { setNotice(''); setOpen(true); }}><Bug size={15} />Bug 提交</Button>{notice && <small role="status">{notice}</small>}{open && allowed && <CreateBug route={route} allowed={allowed} close={() => setOpen(false)} complete={() => { setNotice('Bug 已提交'); window.dispatchEvent(new Event(changedEvent)); }} />}</>;
}
