import { useEffect, useRef, useState } from 'react';
import { Button, FieldRow, Input } from '@w3d/ui';
import type { Config } from '../../core/index.js';

export function LocalDataFile({ source, update }: { source: Config; update(patch: Config): void }) {
    const generation = useRef(0), latest = useRef(source), input = useRef<HTMLInputElement>(null), [loading, setLoading] = useState(false), [error, setError] = useState('');
    latest.current = source;
    useEffect(() => () => { generation.current++; }, []);
    const load = async (file: File) => {
        const owned = ++generation.current, current = () => generation.current === owned && latest.current.localDataContent === source.localDataContent && latest.current.localDataFormat === source.localDataFormat; setLoading(true); setError('');
        try { const content = await file.text(); if (!current()) return; const name = file.name.toLowerCase(), format = name.endsWith('.json') ? 'json' : name.endsWith('.csv') ? 'csv' : name.endsWith('.txt') ? 'text' : source.localDataFormat; update({ localFileName: file.name, localDataContent: content, localDataFormat: format }); }
        catch (reason) { if (current()) setError(reason instanceof Error ? reason.message : '读取本地文件失败'); }
        finally { if (generation.current === owned) setLoading(false); }
    };
    return <><FieldRow label="本地文件"><div><Button size="sm" onClick={() => input.current?.click()}>选择文件</Button><Input ref={input} hidden aria-label="选择组件本地数据文件" type="file" accept=".json,.csv,.txt,application/json,text/csv,text/plain" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void load(file); }} /></div></FieldRow><p role="status" className="w3dr-property-message">{loading ? '正在读取本地文件…' : '当前文件：' + String(source.localFileName || '未选择文件')}；内容只进入当前来源草稿。</p>{error && <p role="alert" className="w3dr-error">读取本地文件失败：{error}</p>}</>;
}
