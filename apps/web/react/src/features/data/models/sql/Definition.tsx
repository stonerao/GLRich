import { useEffect, useRef, useState } from 'react';
import { Button, EmptyState, Spinner } from '@w3d/ui';
import { fetchModelTableFields, fetchModelTables, parseModelSql, validateModelSql, type ModelSource } from '../../../../api/models';
import { readToken } from '../../../../api/client';
import { useResource } from '../../useResource';
import { DataDraftButton } from '../../ai-draft/Dialog';
import { modelDraftTables, modelSqlDraft } from '../../ai-draft/model';
import { parameterValues, sourceKey, type ModelDraft } from '../draft';
import { fieldReadKey, type FieldRead } from '../field-read';
import { ParameterDefinitions } from '../Parameters';
import { SchemaFilter, useModelSchema } from '../SchemaFilter';
import { quoteSqlIdentifier, quoteSqlName, SqlEditor, type SqlEditorHandle } from './Editor';

export function SqlDefinition({ model, source, actor, change, applyFields, onPendingChange, disabled, readOnly, preview, sessionToken }: { model: ModelDraft; source?: ModelSource; actor?: { id: string } | null; change: (value: Partial<ModelDraft>) => void; applyFields: (result: FieldRead) => void; onPendingChange: (pending: boolean) => void; disabled?: boolean; readOnly?: boolean; preview: () => void; sessionToken: string }) {
    const schemaFilter = useModelSchema(model, source, actor, readOnly), listKey = JSON.stringify([sourceKey(model), schemaFilter.schema]);
    const tables = useResource(listKey, signal => fetchModelTables(model, signal, schemaFilter.schema || undefined), Boolean(model.datasourceId && !readOnly));
    const [selection, setSelection] = useState({ key: '', table: '' }), selected = selection.key === listKey ? selection.table : '';
    const fields = useResource(sourceKey(model) + ':' + selected, signal => fetchModelTableFields(model, selected, signal), Boolean(model.datasourceId && selected && !readOnly));
    const editor = useRef<SqlEditorHandle>(null), controller = useRef<AbortController | null>(null), key = fieldReadKey(model, 'sql');
    const [state, setState] = useState({ key: '', busy: false, error: '', message: '' });
    useEffect(() => () => { const pending = controller.current; controller.current = null; pending?.abort(); if (pending) onPendingChange(false); }, [key, onPendingChange]);
    const operation = async (parse: boolean) => {
        if (disabled || readOnly) return;
        if (readToken() !== sessionToken) { setState({ key, busy: false, error: '登录状态已变化，请重新打开模型', message: '' }); return; }
        controller.current?.abort(); const owned = new AbortController(), fieldsBefore = JSON.stringify(model.fields); controller.current = owned; onPendingChange(true);
        setState({ key, busy: true, error: '', message: '' });
        try {
            if (parse) {
                const columns = await parseModelSql(model, parameterValues(model.sqlParameters), owned.signal);
                if (owned.signal.aborted) return;
                if (readToken() !== sessionToken) throw Error('登录状态已变化，请重新读取字段');
                applyFields({ kind: 'sql', key, fieldsBefore, columns }); setState({ key, busy: false, error: '', message: '' });
            } else {
                await validateModelSql(model, parameterValues(model.sqlParameters), owned.signal);
                if (!owned.signal.aborted) { if (readToken() !== sessionToken) throw Error('登录状态已变化，请重新校验'); setState({ key, busy: false, error: '', message: 'SQL 校验通过。' }); }
            }
        } catch (reason) { if (!owned.signal.aborted) setState({ key, busy: false, error: reason instanceof Error ? reason.message : 'SQL 操作失败', message: '' }); }
        finally { if (controller.current === owned) { controller.current = null; onPendingChange(false); } }
    };
    const busy = state.key === key && state.busy, sql = model.sqlStatement ?? model.sqlContent ?? '';
    const cancel = () => { const pending = controller.current; controller.current = null; pending?.abort(); onPendingChange(false); setState({ key, busy: false, error: '', message: '已取消 SQL 操作。' }); };
    return <><section className="model-editor-section"><div className="section-heading"><div><h2>SQL 查询</h2><p className="muted">只读 SELECT / WITH 查询，Ctrl + Enter 打开数据预览。</p></div><div className="model-inline-actions">
        {!readOnly && <DataDraftButton mode="sql" identity={JSON.stringify([key, listKey, model.fields])}
            disabled={disabled || busy || tables.loading || !model.datasourceId} context={async (signal, input) => ({
                dialect: ['file', 'access'].includes(source?.sourceType || '') ? 'mysql' : source?.datasourceType || model.datasourceType,
                tables: await modelDraftTables(model, tables.data ?? [], [selected], input, signal),
                parameters: model.sqlParameters.map(parameter => parameter.name).filter(Boolean).slice(0, 100),
            })} prepare={result => {
                if (result.kind !== 'sql') throw Error('AI 未返回 SQL 草稿');
                return modelSqlDraft(model, result);
            }} apply={change} />}
        <Button disabled={busy || !model.datasourceId || !sql.trim() || disabled} onClick={() => { void operation(false); }}>校验 SQL</Button>
        <Button disabled={busy || !model.datasourceId || !sql.trim() || disabled} onClick={() => { void operation(true); }}>{busy && <Spinner />}解析字段</Button>{busy && <Button onClick={cancel}>取消读取</Button>}</div></div>
        <div className="model-sql-layout"><aside className="model-sql-schema" aria-label="SQL 来源表与字段"><h3>{readOnly ? '模型已声明字段' : '来源数据表'}</h3>
            {readOnly && <><p className="muted">显示模型已保存的 SQL 和声明字段。</p><ul>{model.fields.map(field => <li key={field.fieldName}>{field.fieldAlias || field.fieldName}</li>)}</ul></>}
            <SchemaFilter state={schemaFilter} disabled={disabled} />
            {tables.loading ? <Spinner label="读取来源数据表" /> : tables.error ? <EmptyState title="数据表读取失败" description={tables.error} action={<Button onClick={tables.reload}>重试</Button>} /> :
                <ul>{tables.data?.map(table => <li key={table}><Button size="sm" variant={selected === table ? 'secondary' : 'ghost'} onClick={() => setSelection({ key: listKey, table })}>{table}</Button><Button size="sm" variant="ghost" disabled={disabled} aria-label={'插入表名 ' + table} onClick={() => editor.current?.insert(quoteSqlName(table, source?.datasourceType || model.datasourceType))}>插入</Button></li>)}</ul>}
            {selected && <><h3>{selected} 的字段</h3>{fields.loading ? <Spinner label="读取 SQL 来源字段" /> : fields.error ? <p className="form-error" role="alert">{fields.error}</p> : <ul>{fields.data?.map(field => <li key={field.fieldName}><Button size="sm" variant="ghost" disabled={disabled} onClick={() => editor.current?.insert(quoteSqlIdentifier(field.fieldName, source?.datasourceType || model.datasourceType))}>{field.fieldName}<small>{field.dataType}</small></Button></li>)}</ul>}</>}
        </aside><SqlEditor ref={editor} value={sql} change={sqlStatement => change({ sqlStatement, sqlContent: sqlStatement })} disabled={disabled} source={source} tables={tables.data || []} columns={{ table: selected, fields: fields.data || [] }} run={preview} /></div>
        {state.key === key && state.error && <p role="alert" className="form-error">{state.error}</p>}{state.key === key && state.message && <p role="status" className="muted">{state.message}</p>}
    </section><ParameterDefinitions parameters={model.sqlParameters} change={sqlParameters => change({ sqlParameters })} disabled={disabled} /></>;
}
