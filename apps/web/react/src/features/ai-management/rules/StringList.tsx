import { useState } from 'react';
import { Button, Input } from '@w3d/ui';
export function StringList({ label, value, disabled, change }: { label: string; value: string[]; disabled?: boolean; change: (value: string[]) => void }) {
    const [text, setText] = useState('');
    const add = () => { const next = text.trim(); if (next) { change([...value, next]); setText(''); } };
    return <div className="ai-rule-string-list"><div className="ai-rule-tags">{value.map((item, index) => <span key={index}>{item}<Button size="sm" disabled={disabled} aria-label={'移除' + label + ' ' + (index + 1)} onClick={() => change(value.filter((_, n) => n !== index))}>×</Button></span>)}</div>{!disabled && <div className="ai-rule-add-line"><Input aria-label={'新增' + label} value={text} onChange={event => setText(event.target.value)} onBlur={add} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} /><Button onClick={add} disabled={!text.trim()}>添加{label}</Button></div>}</div>;
}
