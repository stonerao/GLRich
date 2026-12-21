import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent } from '@w3d/ui';
import type { SharedComponentSummary } from '@w3d/screen-core';
import type { Project } from '../../../api/projects';
import { buildPageTree, pageOptions } from '../pages/tree';

export type AddToPages = (componentId: string, pageUids: string[], onError: (message: string) => void) => Promise<boolean>;

export function AddToPagesDialog({ item, project, currentPageUid, disabled, add, close }: {
    item: SharedComponentSummary; project: Project; currentPageUid: string; disabled: boolean;
    add: AddToPages; close: (added: boolean) => void;
}) {
    const [selected, setSelected] = useState<string[]>([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const options = pageOptions(buildPageTree(project.pageFolders ?? [], project.pages ?? [], ''));
    const used = new Set(item.usage.map(use => use.pageUid));
    const available = options.map(option => option.value).filter(uid => !used.has(uid));
    const targets = available.filter(uid => selected.includes(uid));
    const allSelected = available.length > 0 && targets.length === available.length;
    const submit = async () => {
        setBusy(true);
        setError('');
        const added = await add(item.id, targets, setError);
        setBusy(false);
        if (added) close(true);
    };
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(false); }}>
        <DialogContent title={`添加「${item.name}」到页面`} description="选择此公共组件要引用到的项目页面。" showClose={!busy}>
            <label className="screen-shared-page-option">
                <Checkbox checked={allSelected || (targets.length ? 'indeterminate' : false)} disabled={disabled || !available.length}
                    onCheckedChange={checked => setSelected(checked === true ? available : [])} />
                全选可添加页面
            </label>
            <div className="screen-shared-page-options" role="group" aria-label="项目页面">
                {options.map(({ value, label }) => <label key={value} className="screen-shared-page-option">
                    <Checkbox checked={used.has(value) || selected.includes(value)} disabled={disabled || used.has(value)}
                        onCheckedChange={checked => setSelected(previous => checked === true ? [...previous, value] : previous.filter(uid => uid !== value))} />
                    <span>{label}</span>{value === currentPageUid && <small>当前页</small>}{used.has(value) && <small>已添加</small>}
                </label>)}
            </div>
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="screen-layer-dialog-actions"><Button variant="ghost" disabled={busy} onClick={() => close(false)}>取消</Button>
                <Button variant="primary" disabled={disabled || busy || !targets.length} onClick={() => { void submit(); }}>
                    {busy ? '正在添加…' : targets.length ? `添加到 ${targets.length} 个页面` : '添加'}
                </Button></div>
        </DialogContent>
    </Dialog>;
}
