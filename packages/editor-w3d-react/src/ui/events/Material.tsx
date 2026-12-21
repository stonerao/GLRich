import { Button, Checkbox, ColorField, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import { readMethodObject, setMethodParameter } from './methodValues.js';
import { defaultMaterialValue, materialInputValue, materialProperties as schema, normalizeMaterialValue } from './materialValues.js';

export function EventMaterial({ parameters, onChange }: { parameters: unknown; onChange(parameters: Config[]): void }) {
    const parsed = readMethodObject(parameters, 'materialProps');
    const save = (value: Config) => onChange(setMethodParameter(parameters, 'materialProps', value));
    if (!parsed.value) return <section aria-label="材质属性表达式"><FieldRow label="材质属性表达式"><Textarea spellCheck={false} aria-label="材质属性表达式" value={parsed.expression} onChange={event => onChange(setMethodParameter(parameters, 'materialProps', event.target.value))} /></FieldRow><Button onClick={() => save({})}>使用属性配置</Button></section>;
    const properties = parsed.value, available = Object.keys(schema).filter(key => !Object.hasOwn(properties, key));
    const update = (key: string, value: unknown) => save({ ...properties, [key]: normalizeMaterialValue(key, value) });
    return <section aria-label="方法材质属性">
        {Object.entries(properties).map(([key, value]) => {
            const definition = schema[key];
            const inputValue = materialInputValue(key, value);
            const label = definition?.label || key;
            const options = [{ value: key, label }, ...available.map(value => ({ value, label: schema[value].label }))];
            return <div className="w3dr-event-parameter" key={key}>
                <Select label={`材质属性 ${label}`} value={key} options={options} onValueChange={next => { const result = { ...properties }; delete result[key]; result[next] = defaultMaterialValue(next); save(result); }} />
                {definition?.type === 'boolean' ? <label><Checkbox aria-label={label} checked={inputValue === true} onCheckedChange={checked => update(key, checked === true)} />{label}</label>
                    : definition?.type === 'number' ? <div className="w3dr-event-material-number">
                        <Input type="range" aria-label={`${label}滑块`} value={Number(inputValue)} min={definition.min} max={definition.max} step={definition.step} onChange={event => update(key, event.target.value)} />
                        <Input type="number" aria-label={label} value={Number(inputValue)} min={definition.min} max={definition.max} step={definition.step} onChange={event => update(key, event.target.value)} />
                    </div>
                    : definition?.type === 'color' ? <ColorField label={label} value={String(inputValue)} onValueChange={value => update(key, value)} />
                    : definition?.type === 'select' ? <Select label={label} value={String(inputValue)} options={[...(definition.options || [])]} onValueChange={value => update(key, value)} />
                    : <Input aria-label={label} value={typeof value === 'string' ? value : JSON.stringify(value)} onChange={event => update(key, event.target.value)} />}
                <Button size="sm" onClick={() => { const result = { ...properties }; delete result[key]; save(result); }}>删除材质属性 {label}</Button>
            </div>;
        })}
        <Button disabled={!available.length} onClick={() => { const key = available[0]; if (key) update(key, defaultMaterialValue(key)); }}>添加材质属性</Button>
    </section>;
}
