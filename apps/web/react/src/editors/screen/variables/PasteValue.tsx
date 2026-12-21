import { useState } from 'react';
import { Button, Checkbox, Textarea } from '@w3d/ui';
import { parseVariableValueText, type VariableType } from '@w3d/variables';

type ParsedValue = ReturnType<typeof parseVariableValueText>;

export function PasteVariableValue({ label, type, creating, disabled, close, apply }: {
    label: string; type: VariableType; creating: boolean; disabled?: boolean; close: () => void; apply: (parsed: ParsedValue) => void;
}) {
    const [text, setText] = useState(''), [infer, setInfer] = useState(false);
    const [parsed, setParsed] = useState<ParsedValue | null>(null), [error, setError] = useState('');
    const clearResult = () => { setParsed(null); setError(''); };

    return <section className="page-variable-parse" aria-label={'解析' + label}>
        <Textarea aria-label={label + '原始数据'} placeholder={type === 'string' || infer ? '粘贴 JSON 或文本' : '粘贴 JSON 数据'} rows={4}
            value={text} disabled={disabled} onChange={event => { setText(event.target.value); clearResult(); }} />
        {creating && <label className="page-variable-infer"><Checkbox checked={infer} disabled={disabled}
            onCheckedChange={checked => { setInfer(checked === true); clearResult(); }} />自动识别类型</label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {parsed && <div className="page-variable-preview" aria-label={label + '解析预览'}>
            <p role="status">{parsed.type === type ? `类型 ${type}` : `建议类型 ${parsed.type}，另一项将重置为该类型的默认值。`}</p>
            <pre>{JSON.stringify(parsed.value, null, 2)}</pre>
        </div>}
        <div className="page-variable-parse-actions">
            <Button size="sm" variant="ghost" onClick={close}>取消粘贴</Button>
            <Button size="sm" disabled={disabled || text.length === 0} onClick={() => {
                clearResult();
                try { setParsed(parseVariableValueText(text, infer ? undefined : type)); }
                catch (reason) { setError(reason instanceof Error ? reason.message : '数据解析失败'); }
            }}>解析数据</Button>
            {parsed && <Button size="sm" variant="primary" disabled={disabled} onClick={() => apply(parsed)}>填入{label}</Button>}
        </div>
    </section>;
}
