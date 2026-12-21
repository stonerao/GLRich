import { Button, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { asRecord, type Config } from '../../core/index.js';
import { hasLegacyParameters } from './references.js';
import { EventFieldInsertion } from './FieldInsertion.js';
import { methodParameterHints, nextMethodParameter } from './methodValues.js';

export function EventParameters({ value, definitions = [], onChange }: { value: unknown; definitions?: Config[]; onChange(value: Config[]): void }) {
    const parameters = (Array.isArray(value) ? value : []).map(asRecord), legacy = hasLegacyParameters(parameters);
    return <section aria-label="方法参数">
        {parameters.map((parameter, index) => {
            const prefix = `参数 ${index + 1} `;
            const update = (patch: Config) => onChange(parameters.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
            const hints = methodParameterHints(parameter, definitions);
            const text = (key: string, label: string, multiline = false, placeholder?: string) => <FieldRow label={label}>{multiline
                ? <Textarea spellCheck={false} aria-label={prefix + label} placeholder={placeholder} rows={2} value={typeof parameter[key] === 'string' ? parameter[key] : JSON.stringify(parameter[key] ?? '')} onChange={event => update({ [key]: event.target.value })} />
                : <Input aria-label={prefix + label} placeholder={placeholder} value={String(parameter[key] ?? '')} onChange={event => update({ [key]: event.target.value })} />}</FieldRow>;
            const source = String(parameter.source || '');
            return <div className="w3dr-event-parameter" key={index}>
                {legacy ? <>
                    <FieldRow label="参数来源"><Select label={prefix + '来源'} value={source} options={[['static', '固定值'], ['url', 'URL 参数'], ['localStorage', '本地存储'], ['sessionStorage', '会话存储'], ['event', '事件参数']].map(([value, label]) => ({ value, label }))} onValueChange={source => update({ source })} /></FieldRow>
                    {source === 'static' && <><FieldRow label="数据类型"><Select label={prefix + '类型'} value={String(parameter.type || 'string')} options={['string', 'number', 'boolean', 'object', 'array'].map(value => ({ value, label: value }))} onValueChange={type => update({ type })} /></FieldRow>{text('value', '固定值', true)}</>}
                    {['url', 'localStorage', 'sessionStorage'].includes(source) && text('key', '键名')}
                    {source === 'event' && <FieldRow label="参数索引"><Input aria-label={prefix + '索引'} type="number" min={0} step={1} value={String(parameter.index ?? 0)} onChange={event => update({ index: Number(event.target.value) })} /></FieldRow>}
                    {text('defaultValue', '默认值')}
                </> : <>{text('key', '名称', false, hints.name)}<EventFieldInsertion label={prefix + '事件字段'} onInsert={value => update({ value })} />{text('value', '表达式', true, hints.value)}</>}
                <Button size="sm" onClick={() => onChange(parameters.filter((_, row) => row !== index))}>删除参数 {index + 1}</Button>
            </div>;
        })}
        <Button onClick={() => onChange([...parameters, legacy ? { source: 'static', type: 'string', value: '' } : nextMethodParameter(parameters, definitions)])}>添加参数</Button>
    </section>;
}
