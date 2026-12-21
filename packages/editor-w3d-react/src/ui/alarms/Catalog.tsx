import { useEffect, useState } from 'react';
import { Button, FieldRow, Select } from '@w3d/ui';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { DataAccessCatalogItem } from '../../runtime/data/preview.js';
import { keepAlarmOption } from './data.js';

export function AlarmAccessCatalog({ runtime, value, onChange }: { runtime: W3DRuntime | null; value: string; onChange(value: string): void }) {
    const [attempt, refresh] = useState(0), [rows, setRows] = useState<DataAccessCatalogItem[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState('');
    useEffect(() => { if (!runtime) return; const controller = new AbortController(); setRows([]); setLoading(true); setError(''); void runtime.getAlarmSources().listDataAccess(controller.signal).then(value => { if (!controller.signal.aborted) { setRows(value); setLoading(false); } }).catch(reason => { if (!controller.signal.aborted) { setError(reason instanceof Error ? reason.message : '目录加载失败'); setLoading(false); } }); return () => controller.abort(); }, [runtime, attempt]);
    return <><FieldRow label="接入目录"><Select label="告警数据接入目录" disabled={!runtime || loading} value={value ? 'access:' + value : 'none'} options={[{ value: 'none', label: loading ? '正在加载…' : '请选择数据接入' }, ...keepAlarmOption(rows.map(row => ({ value: row.accessCode, label: `${row.accessName}（${row.accessCode}）` })), value).map(row => ({ ...row, value: 'access:' + row.value }))]} onValueChange={value => onChange(value === 'none' ? '' : value.slice(7))} /></FieldRow>{error && <p className="w3dr-error" role="alert">{error}</p>}{!loading && !error && runtime && !rows.length && <p className="w3dr-property-message">没有可用的数据接入，可填写已有编码。</p>}<Button size="sm" variant="ghost" disabled={!runtime} onClick={() => refresh(value => value + 1)}>刷新接入目录</Button></>;
}
