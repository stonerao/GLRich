import { useId, useState } from 'react';
import { Button, Checkbox, FieldRow, Input } from '@w3d/ui';
import { readPath, writePath, type DataRecord } from '@w3d/screen-core';
import type { EditOption } from '../Fields';

export function StringListField({ label, values, onChange, suggestions = [], allowedOnly = false, placeholder = '字段名' }: { label: string; values: string[]; onChange: (values: string[]) => void; suggestions?: string[]; allowedOnly?: boolean; placeholder?: string }) {
    const [next, setNext] = useState(''), id = useId();
    return <div className="chart-analysis-string-list"><FieldRow label={label}><Input aria-label={label + ' 新字段'} list={id} value={next} onChange={event => setNext(event.target.value)} placeholder={placeholder} /></FieldRow>
        <datalist id={id}>{suggestions.map(value => <option key={value} value={value} />)}</datalist>
        {values.map((value, index) => <div key={index} className="chart-analysis-field-item"><span>{value}</span><Button variant="ghost" disabled={!index} aria-label={label + ' 上移 ' + value} onClick={() => { const list = [...values]; [list[index - 1], list[index]] = [list[index], list[index - 1]]; onChange(list); }}>↑</Button><Button variant="ghost" aria-label={label + ' 删除 ' + value} onClick={() => onChange(values.filter((_, i) => i !== index))}>×</Button></div>)}
        <Button disabled={!next.trim() || values.includes(next.trim()) || allowedOnly && !suggestions.includes(next.trim())} onClick={() => { onChange([...values, next.trim()]); setNext(''); }}>添加{label}</Button>
    </div>;
}
export function OptionStringList({ label, path, option, edit, suggestions }: { label: string; path: string; option: DataRecord; edit: EditOption; suggestions?: string[] }) {
    const value = readPath(option, path.split('.'));
    return <StringListField label={label} values={Array.isArray(value) ? value as string[] : []} onChange={values => edit(draft => writePath(draft, path.split('.'), values))} suggestions={suggestions} />;
}
export function FieldChecklist({ label, value, options, onChange }: { label: string; value: string[]; options: { value: string; label: string; disabled?: boolean }[]; onChange: (value: string[]) => void }) {
    return <fieldset className="chart-analysis-fieldset"><legend>{label}</legend>{options.map(item => <label key={item.value}><Checkbox aria-label={label + ' ' + item.label} checked={value.includes(item.value)} disabled={item.disabled}
        onCheckedChange={checked => onChange(checked === true ? [...value, item.value] : value.filter(field => field !== item.value))} /><span>{item.label}</span></label>)}</fieldset>;
}
