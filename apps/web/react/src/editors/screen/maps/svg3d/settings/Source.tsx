import { useEffect, useMemo, useRef, useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { ChartSection, type EditOption } from '../../../charts/Fields';
import { parseMapContent } from '../core/parsers';
import { loadMapGeoJsonText, mapLocations, mapName } from '../mapList';

export function MapSource({ option, edit, pending }: { option: DataRecord; edit: EditOption; pending: (value: boolean) => void }) {
    const config = record(option.svgMap3D), source = String(config.svgSource || ''), identity = JSON.stringify([source, config.mapCode, config.svgName]);
    const [mode, setMode] = useState(config.mapCode || !source ? 'builtin' : 'custom'), [draft, setDraft] = useState<string | null>(null), [base, setBase] = useState(identity);
    const [filename, setFilename] = useState(''), [error, setError] = useState(''), [search, setSearch] = useState(''), [loading, setLoading] = useState(false), file = useRef<HTMLInputElement>(null);
    const request = useRef<AbortController | null>(null), latest = useRef(identity); latest.current = identity;
    const dirty = draft !== null && (draft !== source || Boolean(filename && filename !== config.svgName));
    const mapCode = String(config.mapCode || '');
    const locations = useMemo(() => mapLocations()
        .filter(item => !search || item.name.includes(search) || item.adcode.includes(search) || item.adcode === mapCode)
        .map(item => ({ value: item.adcode, label: item.name + ' · ' + item.adcode })), [search, mapCode]);
    useEffect(() => pending(dirty || loading), [dirty, loading, pending]);
    useEffect(() => () => request.current?.abort(), []);
    const begin = () => { request.current?.abort(); const next = new AbortController(); request.current = next; setLoading(true); setError(''); return next; };
    const finish = (next: AbortController) => { if (request.current === next) { request.current = null; setLoading(false); } };
    const chooseMap = async (mapCode: string) => {
        const next = begin(), before = identity;
        try {
            const text = await loadMapGeoJsonText(mapCode, next.signal); next.signal.throwIfAborted();
            if (latest.current !== before) throw Error('地图来源已变化，请重新选择地图');
            edit(value => { value.svgMap3D = { ...record(value.svgMap3D), svgSource: text, svgName: mapName(mapCode), mapCode }; });
        } catch (reason) { if (!next.signal.aborted) setError(reason instanceof Error ? reason.message : '本地地图读取失败'); }
        finally { finish(next); }
    };
    return <ChartSection title="地图来源"><FieldRow label="来源类型"><Select label="地图来源类型" value={mode} options={[{ value: 'builtin', label: '本地地图' }, { value: 'custom', label: 'SVG / GeoJSON / 地址' }]} onValueChange={value => { request.current?.abort(); request.current = null; setLoading(false); setMode(value); }} /></FieldRow>
        {mode === 'builtin' ? <><Input data-staged-draft-ignore aria-label="查找本地地图" placeholder="按名称或行政编码查找" value={search} onChange={event => setSearch(event.target.value)} /><FieldRow label="本地地图"><Select label="本地地图" value={mapCode} placeholder="选择本地地图" disabled={dirty} options={locations} onValueChange={code => { void chooseMap(code); }} /></FieldRow><p className="muted">请先在 public/geojson_datav 中放置对应的 GeoJSON 文件，或切换到自定义地图。</p></> : <><Textarea className="svg3d-source" aria-label="SVG 或 GeoJSON 地图来源" spellCheck={false} value={draft ?? source} placeholder="粘贴完整 SVG / GeoJSON，或填写资源地址" onChange={event => { if (draft === null) setBase(identity); setFilename(''); setDraft(event.target.value); }} />
            <input ref={file} type="file" accept=".svg,.json,.geojson,image/svg+xml,application/json" hidden onChange={event => {
                const selected = event.target.files?.[0]; if (!selected) return; const input = event.currentTarget, next = begin(), before = identity;
                void selected.text().then(value => { if (next.signal.aborted) return; if (latest.current !== before) throw Error('地图来源已变化，请重新读取文件'); setBase(before); setDraft(value); setFilename(selected.name); }).catch(reason => { if (!next.signal.aborted) setError(reason instanceof Error ? reason.message : '文件读取失败'); }).finally(() => { finish(next); input.value = ''; });
            }} />
            <div className="svg3d-actions"><Button size="sm" onClick={() => file.current?.click()}>读取本地地图文件</Button><Button size="sm" disabled={!dirty || loading} onClick={() => {
                try {
                    if (base !== identity) throw Error('地图来源已变化，请放弃暂存后重新编辑');
                    const value = (draft ?? '').trim(); if (!value) throw Error('地图内容不能为空');
                    if (/^(?:<|\{|\[)/u.test(value) && !parseMapContent(value)?.series.some(region => !region.isBorder)) throw Error('文件中没有有效地图区域');
                    edit(next => { next.svgMap3D = { ...record(next.svgMap3D), svgSource: value, svgName: filename || '自定义地图', mapCode: '' }; });
                    setDraft(null); setFilename(''); setError('');
                } catch (reason) { setError(reason instanceof Error ? reason.message : '地图内容无效'); }
            }}>应用地图来源</Button><Button size="sm" disabled={draft === null} onClick={() => { setDraft(null); setFilename(''); setError(''); }}>放弃来源输入</Button></div>
            {filename && <p className="muted">已读取：{filename}</p>}</>}
        {loading && <p role="status">正在读取地图…</p>}{dirty && <p className="muted">地图输入尚未应用，请先应用或放弃，再切换本地地图或确认修改。</p>}{error && <p role="alert" className="form-error">{error}</p>}
    </ChartSection>;
}
