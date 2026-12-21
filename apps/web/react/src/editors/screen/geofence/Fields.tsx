import { useState } from 'react';
import { analysisTimestamp } from '@w3d/screen-core';
import { CommitTextField, NumericField, Select } from '@w3d/ui';

export function FenceReferenceField({ label, value, change }: { label: string; value: unknown; change: (value: unknown) => void }) {
    const [mode, setMode] = useState(typeof value === 'number' ? 'number' : 'text');
    return <div className="fence-editor-actions"><Select label={label + '类型'} value={mode} options={[{ value: 'text', label: '文本' }, { value: 'number', label: '数值' }]} onValueChange={mode => { setMode(mode); change(value === null || value === undefined || value === '' ? null : mode === 'text' ? String(value) : Number.isFinite(Number(value)) ? Number(value) : null); }} />{mode === 'number' ? <NumericField aria-label={label} nullable value={typeof value === 'number' ? value : null} onValueCommit={change} /> : <CommitTextField label={label} value={value} onValueCommit={change} />}</div>;
}
export function FenceTimestampField({ label, value, change }: { label: string; value: unknown; change: (value: unknown) => void }) {
    const [mode, setMode] = useState(typeof value === 'string' ? 'iso' : 'ms');
    return <div className="fence-editor-actions"><Select label={label + '格式'} value={mode} options={[{ value: 'ms', label: '毫秒时间戳' }, { value: 'iso', label: '带时区日期' }]} onValueChange={mode => { setMode(mode); const parsed = analysisTimestamp(value), at = parsed !== null && Number.isFinite(new Date(parsed).getTime()) ? parsed : null; change(mode === 'ms' ? at : at === null ? '' : new Date(at).toISOString()); }} />{mode === 'ms' ? <NumericField aria-label={label} nullable value={typeof value === 'number' ? value : null} onValueCommit={change} /> : <CommitTextField label={label} value={value} onValueCommit={change} />}</div>;
}
