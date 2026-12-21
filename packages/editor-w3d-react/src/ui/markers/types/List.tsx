import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { Button, Checkbox, Input, Select } from '@w3d/ui';
import { sortedMarkerPoints, type MarkerPoint } from './data.js';

export interface MarkerListState { keyword: string; sort: string; size: number; page: number; located: number }
export function MarkerPointList({ points, selected, checked, onChecked, locateRequest, onSelect, state, onState }: { points: MarkerPoint[]; selected?: string; checked: string[]; onChecked(ids: string[]): void; locateRequest: { id: string; sequence: number } | null; onSelect(id: string): void; state: MarkerListState; onState: Dispatch<SetStateAction<MarkerListState>> }) {
    const { keyword, sort, size, page } = state;
    const update = (patch: Partial<MarkerListState>) => onState(previous => ({ ...previous, ...patch }));
    const rows = sortedMarkerPoints(points, keyword, sort), total = Math.max(1, Math.ceil(rows.length / size)), currentPage = Math.min(page, total);
    useEffect(() => { if (page > total) onState(previous => ({ ...previous, page: total })); }, [page, total, onState]);
    const locate = () => { const index = rows.findIndex(row => row.id === selected); if (index >= 0) update({ page: Math.floor(index / size) + 1 }); };
    useEffect(() => {
        if (!locateRequest || state.located === locateRequest.sequence) return;
        const index = rows.findIndex(row => row.id === locateRequest.id);
        onState(previous => ({ ...previous, located: locateRequest.sequence, ...(index >= 0 ? { page: Math.floor(index / size) + 1 } : {}) }));
    }, [locateRequest, rows, size, state.located, onState]);
    const pageRows = rows.slice((currentPage - 1) * size, currentPage * size);
    const checkPage = (active: boolean) => { const ids = new Set(pageRows.map(row => row.id)); onChecked(active ? [...new Set([...checked, ...ids])] : checked.filter(id => !ids.has(id))); };
    return <section className="w3dr-marker-point-list" aria-label="点位列表">
        <Input aria-label="筛选点位" placeholder="名称 / ID / 类型" value={keyword} onChange={event => update({ keyword: event.target.value, page: 1 })} />
        <div className="w3dr-marker-sort"><Select label="点位排序" value={sort} options={ [{ value: 'name_asc', label: '名称升序' }, { value: 'name_desc', label: '名称降序' }, { value: 'id_asc', label: 'ID 升序' }, { value: 'id_desc', label: 'ID 降序' }] } onValueChange={sort => update({ sort, page: 1 })} /><Select label="点位每页条数" value={String(size)} options={[50, 100, 200].map(value => ({ value: String(value), label: String(value) }))} onValueChange={value => update({ size: Number(value), page: 1 })} /></div>
        <div className="w3dr-device-actions"><Button size="sm" disabled={currentPage <= 1} onClick={() => update({ page: currentPage - 1 })}>上一页点位</Button><span>{currentPage} / {total}</span><Button size="sm" disabled={currentPage >= total} onClick={() => update({ page: currentPage + 1 })}>下一页点位</Button><Button size="sm" onClick={locate}>定位当前点位</Button></div>
        <div className="w3dr-device-actions"><Button size="sm" onClick={() => checkPage(true)}>本页全选</Button><Button size="sm" onClick={() => checkPage(false)}>取消本页</Button><Button size="sm" onClick={() => onChecked([])}>清空勾选</Button></div><p>筛选结果 {rows.length} 条 · 已勾选 {checked.length} 条</p>
        <div className="w3dr-marker-list">{pageRows.map(row => <div className="w3dr-marker-check-row" key={row.id}><Checkbox aria-label={'勾选点位 ' + row.id} checked={checked.includes(row.id)} onCheckedChange={value => onChecked(value === true ? [...new Set([...checked, row.id])] : checked.filter(id => id !== row.id))} /><Button className="w3dr-marker-row" aria-pressed={selected === row.id} onClick={() => onSelect(row.id)}><strong>{row.name}</strong><span>{row.id} · {row.typeId}</span></Button></div>)}</div>
        {!rows.length && <p>暂无匹配点位。</p>}
    </section>;
}
