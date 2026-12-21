import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react';
import type * as Monaco from 'monaco-editor/esm/vs/editor/editor.api';
import { Spinner, Textarea } from '@w3d/ui';
import { loadCodeEditor } from './runtime';
import { CodeAI, type CodeAIOptions, type CodeEditSnapshot } from './ai';
import './style.css';

export interface CodeEditorHandle {
    insertText: (text: string) => void;
    closeDiagnostic: () => void;
    focus: () => void;
}
export type CodeEditorSetup = (monaco: typeof Monaco, model: Monaco.editor.ITextModel, editor: Monaco.editor.IStandaloneCodeEditor) => { dispose: () => void } | void;
export interface CodeEditorProps {
    value?: string;
    onChange: (value: string) => void;
    onBlur?: (value: string) => void;
    language?: string;
    fileExtension?: string;
    preComment?: string;
    label: string;
    disabled?: boolean;
    width?: CSSProperties['width'];
    height?: CSSProperties['height'];
    editorOptions?: Monaco.editor.IStandaloneEditorConstructionOptions;
    setup?: CodeEditorSetup;
    ai?: CodeAIOptions;
    ref?: Ref<CodeEditorHandle>;
}

function initialValue(value: string, comment: string) {
    return comment && !value.startsWith(comment + '\n') ? comment + '\n' + value : value;
}

export function CodeEditor({ value = '', onChange, onBlur, language = 'typescript', fileExtension, preComment = '', label, disabled, width = '100%', height = '90vh', editorOptions, setup, ai, ref }: CodeEditorProps) {
    const host = useRef<HTMLDivElement>(null), editor = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
    const fallback = useRef<HTMLTextAreaElement>(null);
    const latest = useRef({ value, onChange, onBlur, preComment, label, disabled, editorOptions, setup }); latest.current = { value, onChange, onBlur, preComment, label, disabled, editorOptions, setup };
    const updating = useRef(false), [loading, setLoading] = useState(true), [error, setError] = useState('');
    useImperativeHandle(ref, () => ({
        closeDiagnostic() { editor.current?.trigger('mogl', 'closeMarkersNavigation', undefined); },
        focus() { if (editor.current) editor.current.focus(); else fallback.current?.focus({ preventScroll: true }); },
        insertText(text) {
        const instance = editor.current, selection = instance?.getSelection();
        if (!selection || instance!.getRawOptions().readOnly || latest.current.disabled || latest.current.editorOptions?.readOnly) return;
        instance!.pushUndoStop(); instance!.executeEdits('insert-variable', [{ range: selection, text, forceMoveMarkers: true }]); instance!.pushUndoStop(); instance!.focus();
    } }), []);
    useEffect(() => {
        let disposed = false, instance: Monaco.editor.IStandaloneCodeEditor | null = null, model: Monaco.editor.ITextModel | null = null;
        const resources: { dispose: () => void }[] = [];
        const release = () => {
            resources.splice(0).forEach(resource => resource.dispose());
            instance?.dispose(); model?.dispose(); if (editor.current === instance) editor.current = null; instance = null; model = null;
        };
        setLoading(true); setError('');
        void loadCodeEditor(language).then(monaco => {
            if (disposed || !host.current) return;
            const current = latest.current;
            model = monaco.editor.createModel(initialValue(current.value, current.preComment), language, monaco.Uri.parse('inmemory://mogl-code/' + crypto.randomUUID() + '.' + (fileExtension || language)));
            instance = monaco.editor.create(host.current, { minimap: { enabled: false }, roundedSelection: true, multiCursorModifier: 'ctrlCmd', scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
                lineNumbers: 'off', tabSize: 2, fontSize: 16, autoIndent: 'advanced', automaticLayout: true, wordWrap: 'on', scrollBeyondLastLine: false, fixedOverflowWidgets: true,
                ...current.editorOptions, model, ariaLabel: current.label, readOnly: Boolean(current.disabled || current.editorOptions?.readOnly) }); editor.current = instance;
            const themeHost = host.current.closest('[data-mogl-theme]'), applyTheme = () => monaco.editor.setTheme(latest.current.editorOptions?.theme || (themeHost?.getAttribute('data-mogl-theme') === 'light' ? 'vs' : 'vs-dark'));
            applyTheme(); const observer = new MutationObserver(applyTheme); if (themeHost) observer.observe(themeHost, { attributes: true, attributeFilter: ['data-mogl-theme'] });
            resources.push({ dispose: () => observer.disconnect() }, instance.onDidChangeModelContent(() => { if (!updating.current) latest.current.onChange(instance!.getValue()); }), instance.onDidBlurEditorText(() => latest.current.onBlur?.(instance!.getValue())));
            const registration = current.setup?.(monaco, model, instance);
            if (registration) resources.push(registration);
            setLoading(false);
        }).catch(reason => { release(); if (!disposed) { setError(reason instanceof Error ? reason.message : '代码编辑器加载失败'); setLoading(false); } });
        return () => { disposed = true; release(); };
    }, [language, fileExtension, setup]);
    useEffect(() => {
        const instance = editor.current;
        if (instance && instance.getValue() !== value) {
            const text = initialValue(value, preComment);
            if (instance.getValue() !== text) { updating.current = true; try { instance.setValue(text); } finally { updating.current = false; } }
        }
    }, [value, preComment, loading]);
    useEffect(() => { editor.current?.updateOptions({ ...editorOptions, ariaLabel: label, readOnly: Boolean(disabled || editorOptions?.readOnly) }); }, [editorOptions, disabled, label, loading]);
    const capture = (): CodeEditSnapshot | null => {
        const instance = editor.current, model = instance?.getModel(), selection = instance?.getSelection();
        if (!model || !selection) return null;
        return { source: model.getValue(), uri: model.uri.toString(), version: model.getVersionId(),
            start: model.getOffsetAt(selection.getStartPosition()), end: model.getOffsetAt(selection.getEndPosition()), cursor: model.getOffsetAt(selection.getPosition()) };
    };
    return <>{ai && <CodeAI options={ai} disabled={Boolean(loading || error || disabled || editorOptions?.readOnly)} capture={capture} apply={(snapshot, suggestion) => {
        const instance = editor.current, model = instance?.getModel();
        if (!instance || !model || model.uri.toString() !== snapshot.uri || model.getVersionId() !== snapshot.version || latest.current.disabled || latest.current.editorOptions?.readOnly) return false;
        const start = model.getPositionAt(suggestion.start), end = model.getPositionAt(suggestion.end);
        instance.pushUndoStop();
        const applied = instance.executeEdits('ai-code-edit', [{ range: { startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column }, text: suggestion.replacement }]);
        instance.pushUndoStop();
        return applied;
    }} />}<div className="mogl-code-editor" style={{ width, height }}>
        {loading && <div className="mogl-code-editor-loading"><Spinner label="加载代码编辑器" /></div>}
        <div ref={host} className="mogl-code-editor-host" hidden={Boolean(error)} />
        {error && <><p role="alert" className="form-error">{error}</p><Textarea ref={fallback} aria-label={label} value={value} disabled={disabled || editorOptions?.readOnly} onChange={event => onChange(event.target.value)} onBlur={event => onBlur?.(event.target.value)} /></>}
    </div></>;
}
