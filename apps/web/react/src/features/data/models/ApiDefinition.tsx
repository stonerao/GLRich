import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, Switch, Textarea } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { previewApiResponse, previewModel } from '../../../api/models';
import type { HttpConfig, HttpPair } from '../../../api/data-access';
import { HttpFields } from '../access/HttpFields';
import { DataDraftButton } from '../ai-draft/Dialog';
import { httpDraftReview, readHttpDraft } from '../ai-draft/http';
import { parameterValues, type ModelDraft } from './draft';
import { apiSampleFields, fieldReadKey, type FieldRead } from './field-read';
import { ParameterDefinitions } from './Parameters';
import { ApiImportDialog } from './api-import/Dialog';
import type { ApiOperation, ImportedApi } from './api-import/openapi';
import '../access/styles.css';

function legacyPairs(value: unknown): HttpPair[] {
    return (Array.isArray(value) ? value : []).map(item => { const entry = record(item); return { ...entry, key: String(entry.name || ''), value: String(entry.value ?? ''), enabled: entry.enabled !== false, encoding: String(entry.encoding || 'none') }; });
}
function saveLegacyPairs(items: HttpPair[] | undefined, original: unknown) {
    const previous = Array.isArray(original) ? original.map(record) : [];
    return (items || []).map((item, index) => ({ ...(previous.find(entry => entry.name === item.key) || previous[index] || {}), name: item.key, value: item.value, enabled: item.enabled !== false, ...(item.encoding ? { encoding: item.encoding } : {}) }));
}
function legacyHttp(config: DataRecord): HttpConfig {
    const types: Record<string, string> = { 'form-data': 'multipart', 'x-www-form-urlencoded': 'form-urlencoded', xml: 'raw', json: 'json', none: 'none' };
    return { method: String(config.httpMethod || 'GET'), url: String(config.apiUrl || ''), headers: legacyPairs(config.headers), queryParams: legacyPairs(config.params),
        bodyType: types[String(config.bodyType || 'none')] || 'none', bodyText: String(config.bodyContent || ''), bodyParams: legacyPairs(config.bodyParams), responsePath: String(config.dataPath || ''), timeoutMs: Number(config.timeoutMs || 10000) };
}
function saveLegacy(config: DataRecord, next: HttpConfig): DataRecord {
    const types: Record<string, string> = { multipart: 'form-data', 'form-urlencoded': 'x-www-form-urlencoded', raw: 'xml', json: 'json', none: 'none' };
    return { ...config, httpMethod: next.method, apiUrl: next.url, headers: saveLegacyPairs(next.headers, config.headers), params: saveLegacyPairs(next.queryParams, config.params),
        bodyType: types[next.bodyType || 'none'], bodyContent: next.bodyText, bodyParams: saveLegacyPairs(next.bodyParams, config.bodyParams), dataPath: next.responsePath, timeoutMs: next.timeoutMs };
}

export function ApiDefinition({ model, change, applyFields, onPendingChange, disabled, readOnly, sessionToken }: { model: ModelDraft; change: (value: Partial<ModelDraft>) => void; applyFields: (result: FieldRead) => void; onPendingChange: (pending: boolean) => void; disabled?: boolean; readOnly?: boolean; sessionToken: string }) {
    const config = model.modelConfig, modern = record(config.httpConfig), legacy = !Object.keys(modern).length && Boolean(config.apiUrl), key = fieldReadKey(model, 'api'), controller = useRef<AbortController | null>(null);
    const [state, setState] = useState({ key: '', busy: false, error: '' });
    const [sampleMode, setSampleMode] = useState(false), [sample, setSample] = useState('');
    const [importOpen, setImportOpen] = useState(false);
    const [tested, setTested] = useState<{ key: string; text: string } | null>(null);
    useEffect(() => () => { const pending = controller.current; controller.current = null; pending?.abort(); if (pending) onPendingChange(false); }, [key, onPendingChange]);
    const http: HttpConfig = legacy ? legacyHttp(config) : { method: 'GET', url: '', ...modern, sourceId: model.datasourceId } as HttpConfig;
    const { responsePath, ...requestConfig } = http;
    const responseKey = JSON.stringify([model.datasourceId, requestConfig, model.sqlParameters]);
    const responseText = sampleMode ? sample : tested?.key === responseKey ? tested.text : '';
    const run = async (mode: 'response' | 'fields') => {
        if (disabled || readOnly) return;
        if (readToken() !== sessionToken) { setState({ key, busy: false, error: '登录状态已变化，请重新打开模型' }); return; }
        controller.current?.abort(); const owned = new AbortController(), fieldsBefore = JSON.stringify(model.fields); controller.current = owned; onPendingChange(true); setState({ key, busy: true, error: '' });
        try {
            const parameters = parameterValues(model.sqlParameters);
            const result = mode === 'response' ?
                await previewApiResponse(model, parameters, owned.signal) :
                { names: (await previewModel({ ...model, fields: [] }, parameters, 20, owned.signal)).dataset.dimensions };
            if (owned.signal.aborted) return;
            if (readToken() !== sessionToken) throw Error('登录状态已变化，请重新读取字段');
            if ('response' in result) setTested({ key: responseKey, text: JSON.stringify(result.response ?? null, null, 2) });
            else applyFields({ kind: 'api', key, fieldsBefore, names: result.names });
            setState({ key, busy: false, error: '' });
        } catch (reason) { if (!owned.signal.aborted) setState({ key, busy: false, error: reason instanceof Error ? reason.message : '读取字段失败' }); }
        finally { if (controller.current === owned) { controller.current = null; onPendingChange(false); } }
    };
    const busy = state.key === key && state.busy;
    const canRequest = !disabled && !busy && Boolean(model.datasourceId && http.url) && !sampleMode;
    const generateFields = () => {
        try {
            if (readToken() !== sessionToken) throw Error('登录状态已变化，请重新打开模型');
            const names = apiSampleFields(responseText, responsePath || '');
            applyFields({ kind: 'api', key, fieldsBefore: JSON.stringify(model.fields), names });
            setState({ key, busy: false, error: '' });
        } catch (reason) { setState({ key, busy: false, error: reason instanceof Error ? reason.message : '无法生成字段' }); }
    };
    const cancel = () => { const pending = controller.current; controller.current = null; pending?.abort(); onPendingChange(false); setState({ key, busy: false, error: '' }); };
    const applyImport = (imported: ImportedApi, operation: ApiOperation) => {
        if (disabled || busy || readToken() !== sessionToken) {
            setImportOpen(false);
            setState({ key, busy: false, error: '模型编辑状态已变化，请重新打开后导入。' });
            return;
        }
        const previousFields = new Map(model.fields.map(field => [field.sourceField || field.fieldName, field]));
        const fields = imported.fields.length ? imported.fields.map(field => {
            const old = previousFields.get(field.sourceField || field.fieldName);
            return { ...field, fieldAlias: old?.fieldAlias || field.fieldAlias, visible: old?.visible ?? field.visible };
        }) : model.fields;
        change({
            modelName: model.modelName.trim() ? model.modelName : operation.title.slice(0, 100),
            modelConfig: { ...config, httpConfig: { ...imported.http, timeoutMs: http.timeoutMs, sourceId: model.datasourceId } },
            sqlParameters: imported.parameters,
            fields,
        });
        setSample(imported.sample === undefined ? '' : JSON.stringify(imported.sample, null, 2));
        setSampleMode(false);
        setTested(null);
        setState({ key: '', busy: false, error: '' });
        setImportOpen(false);
    };
    if (readOnly) return <section className="model-editor-section"><h2>API 请求配置</h2><p className="muted">共享模型隐藏请求配置；可以在数据预览中查询已保存的模型。</p></section>;
    const pipelineParams = new URLSearchParams({ sourceType: 'http', mode: 'pipeline' });
    if (model.datasourceId && !legacy) pipelineParams.set('httpSourceId', model.datasourceId);
    return <><div className="access-actions">
        {!config.cliApiEndpoint && <Button size="sm" disabled={disabled || busy} onClick={() => setImportOpen(true)}>导入接口文档</Button>}
        {!config.cliApiEndpoint && <DataDraftButton mode="http" identity={key} disabled={disabled || busy}
            prepare={result => {
                if (result.kind !== 'http') throw Error('AI 未返回 HTTP 配置');
                const patch = readHttpDraft(result.document, http.url);
                return { patch, summary: httpDraftReview(patch.imported), code: JSON.stringify(patch.imported.http, null, 2) };
            }} apply={({ imported, operation }) => applyImport(imported, operation)} />}
        <Button asChild size="sm"><Link to={'/glrich/dataaccess/new?' + pipelineParams}>使用多源接入</Link></Button>
    </div><HttpFields value={http} disabled={disabled} lockedSource legacyEncoding={legacy} change={next => change({ modelConfig: legacy ? saveLegacy(config, next) : { ...config, httpConfig: { ...next, sourceId: model.datasourceId } } })} />
        <ParameterDefinitions parameters={model.sqlParameters} disabled={disabled} change={sqlParameters => change({ sqlParameters })} title="模型参数" hint="请求中使用 {{params.参数名}}；运行预览或页面查询时可以传入参数。" />
        <section className="model-editor-section"><div className="section-heading"><h2>响应与字段</h2><div className="model-inline-actions">
            <Button disabled={!canRequest} onClick={() => { setTested(null); void run('response'); }}>测试 API</Button>
            <Button disabled={!canRequest} onClick={() => { void run('fields'); }}>读取响应字段</Button>
            {busy && <Button onClick={cancel}>取消读取</Button>}</div></div>
            <FieldRow label="使用响应样例"><Switch aria-label="使用响应样例" checked={sampleMode} disabled={disabled || busy} onCheckedChange={setSampleMode} /></FieldRow>
            <Textarea aria-label="API 响应内容" rows={7} value={responseText} readOnly={!sampleMode} disabled={disabled || busy}
                placeholder={sampleMode ? '粘贴 JSON，用于生成字段' : '测试 API 后显示响应内容'}
                onChange={event => setSample(event.target.value)} />
            <div className="dialog-actions"><Button disabled={disabled || busy || !responseText.trim()} onClick={generateFields}>从响应生成字段</Button></div>
            {state.key === key && state.error && <p role="alert" className="form-error">{state.error}</p>}</section>
        {importOpen && <ApiImportDialog close={() => setImportOpen(false)} apply={applyImport}
            replacing={Boolean(http.url || model.fields.length || model.sqlParameters.length)} />}
    </>;
}
