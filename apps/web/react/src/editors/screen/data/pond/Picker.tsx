import { useState } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { PondList } from './List';
import { PondSummary } from './Summary';
import { pondItems } from './model';

function PickerDialog({ global, selected, choose, close }: { global: DataRecord; selected: string; choose: (id: string) => void; close: () => void }) {
    const [current, setCurrent] = useState(selected), items = pondItems(global), item = items.find(item => item.dataPondId === current);
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="选择公共接口" description="选择页面共用请求，确认后返回当前数据草稿。" className="screen-request-dialog">
        <div className="screen-request-body screen-pond-layout"><PondList items={items} selected={current} select={setCurrent} />{item && <PondSummary key={current} item={item} global={global} />}</div>
        <div className="screen-request-actions"><Button variant="secondary" onClick={close}>取消选择</Button><Button disabled={!item} onClick={() => { choose(current); close(); }}>使用此公共接口</Button></div>
    </DialogContent></Dialog>;
}

export function PondPicker({ global, selected, choose }: { global: DataRecord; selected: string; choose: (id: string) => void }) {
    const [open, setOpen] = useState(false);
    return <><Button size="sm" variant="secondary" onClick={() => setOpen(true)}>浏览公共接口</Button>{open && <PickerDialog global={global} selected={selected} choose={choose} close={() => setOpen(false)} />}</>;
}
