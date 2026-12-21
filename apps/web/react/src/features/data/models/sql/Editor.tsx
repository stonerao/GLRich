import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type * as Monaco from 'monaco-editor/esm/vs/editor/editor.api';
import { loadCodeEditor } from '../../../../shared/code-editor/runtime';
import { Spinner, Textarea } from '@w3d/ui';
import type { ModelSource, TableField } from '../../../../api/models';
import { quoteSqlIdentifier, quoteSqlName } from './identifiers';

export interface SqlEditorHandle { insert: (value: string) => void }
export { quoteSqlIdentifier, quoteSqlName } from './identifiers';
export function SqlEditor({ value, change, disabled, source, tables, columns, run, ref }: {
    value: string; change: (value: string) => void; disabled?: boolean; source?: ModelSource; tables: string[];
    columns: { table: string; fields: TableField[] }; run?: () => void; ref?: Ref<SqlEditorHandle>;
}) {
    const host = useRef<HTMLDivElement>(null), editor = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null), latest = useRef({ value, change, source, tables, columns, run, disabled });
    latest.current = { value, change, source, tables, columns, run, disabled };
    const [loading, setLoading] = useState(true), [error, setError] = useState('');
    useImperativeHandle(ref, () => ({ insert(text) {
        const instance = editor.current, selection = instance?.getSelection();
        if (latest.current.disabled || !selection) return;
        instance!.executeEdits('model-metadata', [{ range: selection, text, forceMoveMarkers: true }]); instance!.focus();
    } }), []);
    useEffect(() => {
        let disposed = false, instance: Monaco.editor.IStandaloneCodeEditor | null = null, model: Monaco.editor.ITextModel | null = null;
        const resources: { dispose: () => void }[] = [];
        void loadCodeEditor('sql').then(monaco => {
            if (disposed || !host.current) return;
            const uri = monaco.Uri.parse('inmemory://mogl-model/' + crypto.randomUUID() + '.sql');
            model = monaco.editor.createModel(latest.current.value, 'sql', uri);
            instance = monaco.editor.create(host.current, { model, readOnly: latest.current.disabled, minimap: { enabled: false }, automaticLayout: true, fontSize: 13, tabSize: 2,
                scrollBeyondLastLine: false, ariaLabel: '模型 SQL 编辑器', wordWrap: 'on', fixedOverflowWidgets: true }); editor.current = instance;
            const themeHost = host.current.closest('[data-mogl-theme]'), applyTheme = () => monaco.editor.setTheme(themeHost?.getAttribute('data-mogl-theme') === 'light' ? 'vs' : 'vs-dark');
            applyTheme(); const observer = new MutationObserver(applyTheme); if (themeHost) observer.observe(themeHost, { attributes: true, attributeFilter: ['data-mogl-theme'] });
            resources.push({ dispose: () => observer.disconnect() }, instance.onDidChangeModelContent(() => latest.current.change(instance!.getValue())));
            // addAction 自动绑定当前 editorId，避免全局快捷键串用，并在卸载时释放。
            resources.push(instance.addAction({ id: 'mogl-model-run', label: '执行 SQL', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter], keybindingContext: 'editorTextFocus', run: () => latest.current.run?.() }));
            resources.push(monaco.languages.registerCompletionItemProvider('sql', { triggerCharacters: ['.', ' '], provideCompletionItems(current, position) {
                if (current.uri.toString() !== uri.toString()) return { suggestions: [] };
                const word = current.getWordUntilPosition(position), range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn), context = latest.current;
                const suggestions: Monaco.languages.CompletionItem[] = ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'LEFT JOIN', 'INNER JOIN', 'AS', 'SUM', 'AVG', 'COUNT', 'MIN', 'MAX', 'CASE', 'WHEN', 'THEN', 'END', 'IS NULL', 'COALESCE'].map(label => ({ label, kind: monaco.languages.CompletionItemKind.Keyword, insertText: label, range }));
                suggestions.push(...context.tables.map(table => ({ label: table, kind: monaco.languages.CompletionItemKind.Struct, detail: '数据表', insertText: quoteSqlName(table, context.source?.datasourceType), range })));
                suggestions.push(...context.columns.fields.map(field => ({ label: field.fieldName, detail: (field.dataType || '') + ' · ' + (field.fieldComment || context.columns.table), kind: monaco.languages.CompletionItemKind.Field, insertText: quoteSqlIdentifier(field.fieldName, context.source?.datasourceType), range })));
                return { suggestions };
            } })); setLoading(false);
        }).catch(reason => { if (!disposed) { setLoading(false); setError(reason instanceof Error ? reason.message : 'SQL 编辑器加载失败'); } });
        return () => { disposed = true; resources.forEach(resource => resource.dispose()); instance?.dispose(); model?.dispose(); if (editor.current === instance) editor.current = null; };
    }, []);
    useEffect(() => { const instance = editor.current; if (instance && instance.getValue() !== value) instance.setValue(value); }, [value, loading]);
    useEffect(() => { editor.current?.updateOptions({ readOnly: disabled }); }, [disabled, loading]);
    return <div className="model-sql-code">{loading && <div className="model-code-loading"><Spinner label="加载 SQL 编辑器" /></div>}
        {error ? <><p role="alert" className="form-error">{error}</p><Textarea aria-label="模型 SQL 文本" value={value} disabled={disabled} rows={16} onChange={event => change(event.target.value)} /></> : <div ref={host} className="model-monaco" />}
    </div>;
}
