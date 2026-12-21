import { useState } from 'react';
import { Button, Checkbox, FieldRow, Input, Select } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import type { RegionOption } from './data.js';

export function GeojsonRegions({ regions, activeId, meta, selectedLabels, disabled, onActive, onFocus, onSelect, onLabels }: { regions: RegionOption[]; activeId: string; meta: Config | null; selectedLabels: string[]; disabled: boolean; onActive(id: string): void; onFocus(): void; onSelect(): void; onLabels(ids: string[]): void }) {
    const [query, setQuery] = useState(''), keyword = query.trim().toLowerCase(), filtered = regions.filter(row => (row.name + ' ' + row.id).toLowerCase().includes(keyword)), rows = filtered.slice(0, 300), visible = selectedLabels.includes(activeId);
    const toggle = (id: string, checked: boolean) => onLabels(checked ? [...selectedLabels, id] : selectedLabels.filter(value => value !== id));
    return <><section className="w3dr-geojson-section" aria-label="区域预览"><h3>区域预览</h3>{!regions.length ? <p className="w3dr-property-message">当前尚未解析出区域。请检查 GeoJSON 数据格式或切换到模拟数据。</p> : <>
        <FieldRow label="区域"><Select label="预览区域" value={activeId} options={regions.map(row => ({ value: row.id, label: row.name + ' (' + row.id + ')' }))} onValueChange={onActive} /></FieldRow>
        <dl className="w3dr-geojson-stats"><div><dt>名称</dt><dd>{String(meta?.name ?? '-')}</dd></div><div><dt>当前值</dt><dd>{String(meta?.value ?? '-')}</dd></div></dl>
        <div className="w3dr-geojson-actions"><Button size="sm" disabled={!activeId} onClick={onFocus}>聚焦当前区域</Button><Button size="sm" disabled={disabled || !activeId} onClick={onSelect}>选中当前区域</Button></div><pre className="w3dr-geojson-meta" aria-label="当前区域元数据">{meta ? JSON.stringify(meta, null, 2) : '暂无区域信息'}</pre></>}
    </section><section className="w3dr-geojson-section" aria-label="标签显示"><h3>标签显示</h3><p className="w3dr-property-message">已显示标签 {selectedLabels.length}</p><div className="w3dr-geojson-actions"><Button size="sm" disabled={disabled || !activeId} onClick={() => toggle(activeId, true)}>显示当前区域</Button><Button size="sm" disabled={disabled || !activeId || !visible} onClick={() => toggle(activeId, false)}>隐藏当前区域</Button><Button size="sm" disabled={disabled || !selectedLabels.length} onClick={() => onLabels([])}>清空标签</Button></div>
        <Input aria-label="搜索标签区域" type="search" placeholder="搜索区域名称 / ID" value={query} onChange={event => setQuery(event.target.value)} />
        {!regions.length ? <p className="w3dr-property-message">加载 GeoJSON 后可选择要显示的标签。</p> : <div className="w3dr-geojson-labels" role="group" aria-label="区域标签列表">{rows.map(row => <label key={row.id}><Checkbox aria-label={'显示区域标签 ' + row.id} disabled={disabled} checked={selectedLabels.includes(row.id)} onCheckedChange={value => toggle(row.id, value === true)} /><span>{row.name}<small>{row.id}</small></span></label>)}{!rows.length && <p className="w3dr-property-message">没有匹配的区域</p>}</div>}
        {filtered.length > rows.length && <p className="w3dr-property-message">已显示前 300 条，剩余 {filtered.length - rows.length} 条请通过搜索定位。</p>}
    </section></>;
}
