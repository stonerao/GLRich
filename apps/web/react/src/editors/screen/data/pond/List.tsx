import { record, type DataRecord } from '@w3d/screen-core';
import { Button, EmptyState } from '@w3d/ui';

export function PondList({ items, selected, select, create, remove }: { items: DataRecord[]; selected: string; select: (id: string) => void; create?: () => void; remove?: (item: DataRecord) => void }) {
    return <section className="screen-pond-list" aria-label="公共接口列表">
        {create && <Button size="sm" variant="secondary" onClick={create}>新建公共接口</Button>}
        {!items.length && <EmptyState title="暂无公共接口" description="创建共用请求后，可绑定到多个组件。" />}
        <ul>{items.map(item => {
            const id = String(item.dataPondId), name = String(item.dataPondName || id);
            return <li key={id}><Button variant="ghost" className="screen-pond-item" aria-label={'选择公共接口 ' + name} aria-pressed={selected === id} onClick={() => select(id)}>
                <strong>{name}</strong><small>{String(record(item.dataPondRequestConfig).requestUrl || '查看接口配置')}</small>
            </Button>{remove && <Button size="sm" variant="ghost" aria-label={'移除公共接口 ' + name} onClick={() => remove(item)}>移除</Button>}</li>;
        })}</ul>
    </section>;
}
