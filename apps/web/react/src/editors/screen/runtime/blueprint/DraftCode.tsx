import { useEffect, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import { CodeEditor, type CodeEditorHandle, type CodeEditorSetup } from '../../../../shared/code-editor';
import type { CodeAIOptions } from '../../../../shared/code-editor/ai';
import { CodePopup } from './CodePopup';
import { CodeTemplates, type CodeTemplate } from './CodeTemplates';

export function DraftCode({
    label,
    value,
    language = 'json',
    shape = 'object',
    defaultValue,
    disabled,
    change,
    pending,
    templates,
    editorSetup,
    allowExpand = false,
    ai
}: {
    label: string;
    value: unknown;
    language?: 'json' | 'javascript';
    shape?: 'object' | 'array';
    defaultValue?: string;
    disabled: boolean;
    change: (value: unknown) => void;
    pending: (id: string, value: boolean) => void;
    templates?: CodeTemplate[];
    editorSetup?: CodeEditorSetup;
    allowExpand?: boolean;
    ai?: CodeAIOptions;
}) {
    const committed =
        language === 'json' ? JSON.stringify(value ?? (shape === 'array' ? [] : {}), null, 2) : String(value || '');
    const [base, setBase] = useState(committed),
        [text, setText] = useState(committed),
        [error, setError] = useState('');
    const editor = useRef<CodeEditorHandle>(null);
    const dirty = text !== base;
    useEffect(() => {
        if (!dirty) {
            setBase(committed);
            setText(committed);
        }
    }, [committed, dirty]);
    useEffect(() => {
        pending(label, dirty);
        return () => pending(label, false);
    }, [label, dirty, pending]);
    const apply = () => {
        try {
            if (committed !== base) throw Error('配置在编辑期间已改变，请先还原后重新编辑');
            const next: unknown = language === 'json' ? JSON.parse(text) : text;
            if (
                language === 'json' &&
                (!next || typeof next !== 'object' || Array.isArray(next) !== (shape === 'array'))
            )
                throw Error(shape === 'array' ? '需要 JSON 数组' : '需要 JSON 对象');
            if (language === 'javascript' && text.trim()) new Function('return (' + text + ')');
            change(next);
            setError('');
            setBase(text);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '配置无效');
        }
    };
    const code = <>
        <CodeEditor
            ref={editor}
            language={language}
            label={label}
            value={text}
            onChange={setText}
            disabled={disabled}
            height="280px"
            editorOptions={{ fontSize: 12, lineNumbers: 'on', wordWrap: 'on',
                ...(allowExpand && { scrollbar: { horizontal: 'hidden', verticalScrollbarSize: 8 } }) }}
            setup={editorSetup}
            ai={ai}
        />
        {dirty && (
            <div className="blueprint-code-actions">
                <span className="muted">修改尚未应用</span>
                <Button size="sm" variant="secondary" disabled={disabled} onClick={() => {
                    setBase(committed);
                    setText(committed);
                    setError('');
                }}>还原配置</Button>
                <Button size="sm" disabled={disabled} onClick={apply}>更新配置</Button>
            </div>
        )}
        {error && <p role="alert" className="form-error">{error}</p>}
    </>;
    return (
        <section className="blueprint-code">
            {templates && <CodeTemplates templates={templates} text={text} revision={committed} disabled={disabled} replace={code => { setText(code); setError(''); }} />}
            {defaultValue !== undefined && (
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => {
                        setText(defaultValue);
                        setError('');
                    }}
                >
                    恢复默认模板
                </Button>
            )}
            {allowExpand ? <CodePopup label={label} focusEditor={() => editor.current?.focus()}>{code}</CodePopup> : code}
        </section>
    );
}
