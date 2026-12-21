import { useRef, useState } from 'react';
import { projectDataSources, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, CommitTextField, FieldRow, NumericField, Select, Switch } from '@w3d/ui';
import { AccessParameterFields } from './access/Fields';
import { AccessBlueprintFields } from './access/BlueprintFields';
import { requestSourceOptions, sourceMode } from './request';
import { canChangeSourceMode, datasetBindingPatch, sourceModePatch } from './mode';
import { ModelFields } from './model/Fields';
import { DatasetDirectory, datasetName, type Dataset } from '../../../features/data/DatasetDirectory';
import type { ApiRequestParameter } from '../../../features/data/models/api-import/request-parameters';
import { readToken } from '../../../api/client';
import { clearDataModel } from './model/selection';
import { CodeEditor, type CodeEditorHandle } from '../../../shared/code-editor';
import { RequestVariables, type RequestVariable } from './RequestVariables';
import { DeclaredParameterFields } from './parameters/DeclaredFields';
import { RequestParameterTable } from './parameters/Table';
import { declaredRequestParameters, readDeclaredValues, readRequestJson, writeDeclaredValues } from './parameters/declared';
import { PondPicker } from './pond/Picker';
import { pondItems } from './pond/model';
import { httpDefaults } from './http-defaults';

export { TypedValue } from './TypedValue';
export { MapFields } from './parameters/Map';

type Edit = (patch: DataRecord) => void;

export function PollingFields({ value, change, global = false }: { value: DataRecord; change: Edit; global?: boolean }) {
    const inherited = value.requestInterval === undefined || value.requestInterval === null;
    const inheritLabel = sourceMode(value) === 2 ? '使用公共接口刷新' : '使用全局刷新';
    return <>
        {!global && <FieldRow label={inheritLabel}><Switch aria-label={inheritLabel} checked={inherited} onCheckedChange={checked => change({ requestInterval: checked ? undefined : 0 })} /></FieldRow>}
        {(global || !inherited) && <>
            <FieldRow label="刷新间隔"><NumericField aria-label="刷新间隔" min={0} value={Number(value.requestInterval || 0)} onValueCommit={requestInterval => change({ requestInterval })} /></FieldRow>
            <FieldRow label="间隔单位"><Select label="间隔单位" value={String(value.requestIntervalUnit || 'second')} options={[{ value: 'second', label: '秒' }, { value: 'minute', label: '分' }, { value: 'hour', label: '时' }, { value: 'day', label: '天' }]}
                onValueChange={requestIntervalUnit => change({ requestIntervalUnit })} /></FieldRow>
            <p className="muted">间隔为 0 时仅在进入页面、配置改变或手动刷新时请求。页面隐藏时暂停刷新。</p>
        </>}
    </>;
}

export function HttpFields({ request, change, variables, origin }: { request: DataRecord; change: Edit; variables?: RequestVariable[]; origin?: unknown }) {
    const params = record(request.requestParams), body = record(params.Body), bodyType = String(request.requestParamsBodyType || 'none');
    const bodyEditor = useRef<CodeEditorHandle>(null);
    const editParams = (key: string, value: unknown) => change({ requestParams: { ...params, [key]: value } });
    const editBody = (value: unknown) => editParams('Body', { ...body, [bodyType]: value });
    const parameters = declaredRequestParameters(request);
    const values = parameters.length ? readDeclaredValues(request, parameters) : {};
    const group = (location: ApiRequestParameter['location']) => {
        const items = parameters.filter(parameter => parameter.location === location);
        return items.length ? { parameters: items, values, change: (key: string, value: unknown) =>
            change({ requestParams: writeDeclaredValues(request, { [key]: value }) }) } : undefined;
    };
    const path = group('path'), cookie = group('cookie');
    const json = bodyType === 'json' ? group('json') ?? group('body') : undefined;
    const bodyError = json && typeof body.json === 'string' && body.json.trim() !== '' && readRequestJson(body.json) === undefined;
    const codeEditor = ['json', 'xml'].includes(bodyType) && <section className="screen-request-section"><div className="screen-request-body-tools"><h3>{bodyType.toUpperCase()}</h3>
        {variables && <RequestVariables label={bodyType.toUpperCase() + '请求体'} variables={variables} insert={name => bodyEditor.current?.insertText(bodyType === 'json' ? JSON.stringify('{{' + name + '}}') : '{{' + name + '}}')} />}
    </div><CodeEditor key={bodyType} ref={bodyEditor} label={bodyType + '请求体'} language={bodyType} height={200} value={String(body[bodyType] || '')} onChange={editBody} />
        <p className="muted">{bodyType === 'json' ? '在光标处插入带引号的变量引用，替换所选文本。' : '在光标处插入变量引用，替换所选文本。'}</p>
    </section>;
    return <>
        <FieldRow label="请求方式"><Select label="请求方式" value={String(request.requestHttpType || 'get')} options={['get', 'post', 'put', 'patch', 'delete'].map(value => ({ value, label: value.toUpperCase() }))} onValueChange={requestHttpType => change({ requestHttpType })} /></FieldRow>
        <FieldRow label="接口地址"><div className="screen-request-variable-field"><CommitTextField label="接口地址" value={request.requestUrl} placeholder="https://example.com/data" onValueCommit={requestUrl => change({ requestUrl: requestUrl.trim() })} />
            {variables && <RequestVariables label="接口地址" variables={variables} insert={name => change({ requestUrl: String(request.requestUrl || '') + '{{' + name + '}}' })} />}
        </div></FieldRow>
        {Boolean(origin) && <p className="muted">接口前缀 <code>{String(origin)}</code></p>}
        {path && <section className="screen-request-section"><h3>路径参数</h3><DeclaredParameterFields {...path} variables={variables} /></section>}
        <section className="screen-request-section"><h3>查询参数</h3><RequestParameterTable label="查询参数" value={params.Params} variables={variables} change={value => editParams('Params', value)} declared={group('query')} /></section>
        <section className="screen-request-section"><h3>请求头</h3><RequestParameterTable label="请求头" value={params.Header} variables={variables} change={value => editParams('Header', value)} declared={group('header')} /></section>
        {cookie && <section className="screen-request-section"><h3>Cookie 参数</h3><DeclaredParameterFields {...cookie} /></section>}
        <FieldRow label="请求内容"><Select label="请求内容" value={String(request.requestContentType || 0)} options={[{ value: '0', label: '普通请求' }, { value: '1', label: 'SQL 请求' }]}
            onValueChange={value => change({ requestContentType: Number(value) })} /></FieldRow>
        {request.requestContentType === 1 ? String(request.requestHttpType || 'get') === 'get' ? <p className="muted" role="status">SQL 类型不支持 GET 请求，请选择其它请求方式。</p> : <FieldRow label="SQL"><CodeEditor label="请求 SQL" language="sql" height={200} value={String(record(request.requestSQLContent).sql || '')}
            onChange={sql => change({ requestSQLContent: { ...record(request.requestSQLContent), sql } })} /></FieldRow> : <>
            <FieldRow label="请求体"><Select label="请求体类型" value={bodyType} options={['none', 'json', 'xml', 'form-data', 'x-www-form-urlencoded'].map(value => ({ value, label: value === 'none' ? '无请求体' : value }))}
                onValueChange={requestParamsBodyType => change({ requestParamsBodyType })} /></FieldRow>
            {json ? <section className="screen-request-section"><h3>JSON 请求体</h3>
                <DeclaredParameterFields {...json} disabled={bodyError} />
                {bodyError && <p className="form-error" role="alert">请修正 JSON 请求体后编辑字段。</p>}
                <details><summary>编辑原始 JSON</summary>{codeEditor}</details>
            </section> : codeEditor}
            {['form-data', 'x-www-form-urlencoded'].includes(bodyType) && <RequestParameterTable key={bodyType} label="请求体字段" value={body[bodyType]} variables={variables} change={editBody} declared={group('form')} />}
        </>}
    </>;
}

export function RequestFields({ request, change, global, allowPond = true, component, variables }: { request: DataRecord; change: Edit; global: DataRecord; allowPond?: boolean; component?: ScreenComponent; variables?: RequestVariable[] }) {
    const mode = sourceMode(request), model = record(request.dataModelConfig);
    const supportsNewSource = canChangeSourceMode(component, 1, 0);
    const [picker, setPicker] = useState(false), token = readToken();
    const catalogMode = mode === 3 || mode === 4;
    const access = record(request.dataAccessConfig);
    const pondLeaf = mode === 2 ? record(pondItems(global).find(item => item.dataPondId === request.requestDataPondId)?.dataPondRequestConfig) : undefined;
    const sharedLeaf = mode === 5 ? projectDataSources(global).find(item => item.id === request.projectDataSourceId)?.request : pondLeaf;
    const sharedAccess = record(sharedLeaf?.dataAccessConfig);
    const choosePond = (requestDataPondId: string) => {
        if (requestDataPondId !== request.requestDataPondId) change({ requestDataPondId, accessBlueprintOutput: undefined });
    };
    const boundName = mode === 3 ? model.modelName || model.modelId : access.accessName || access.accessCode || request.requestDataAccessCode;
    const choose = (item: Dataset) => {
        if (readToken() !== token) return;
        change(datasetBindingPatch(request, item, component));
        setPicker(false);
    };
    return <>
        <FieldRow label="数据来源"><Select label="数据来源" value={String(catalogMode ? 4 : mode)} options={requestSourceOptions.filter(item => allowPond || !['2', '5', '0'].includes(item.value)).map(item => ({ ...item, disabled: !canChangeSourceMode(component, item.value === '4' && catalogMode ? mode : Number(item.value), mode) }))}
            onValueChange={value => { if (value === '4') setPicker(true); else change(sourceModePatch(request, Number(value), component)); }} /></FieldRow>
        {(component?.key || component?.chartConfig?.key) === 'KLine' && <p className="muted">更改组件来源配置或静态内容后，来源周期会恢复为未声明。公共接口内容或上游数据周期改变后，请在样式设置中重新确认。</p>}
        {!supportsNewSource && <p className="muted" role="status">当前组件可绑定项目接口，响应字段可在「数据整理」中选择。</p>}
        {catalogMode && <FieldRow label="绑定数据集"><Button variant="secondary" onClick={() => setPicker(true)}>{String(boundName || '选择数据集')}</Button></FieldRow>}
        {picker && <Dialog open onOpenChange={setPicker}><DialogContent title="选择数据集" className="screen-request-dialog">
            <div className="screen-request-body screen-dataset-picker"><DatasetDirectory enabledOnly renderAction={(item, ambiguous) => {
                const next = item.kind === 'model' ? 3 : 4;
                const selected = mode === next && (item.kind === 'model' ? model.modelId === item.value.id : (access.accessCode || request.requestDataAccessCode) === item.value.accessCode);
                return <Button size="sm" variant={selected ? 'secondary' : 'ghost'} disabled={ambiguous || !canChangeSourceMode(component, next, mode)}
                    aria-label={'选择数据集 ' + datasetName(item)} onClick={() => choose(item)}>{ambiguous ? '编码重复' : selected ? '已选择' : '选择'}</Button>;
            }} /></div>
        </DialogContent></Dialog>}
        {mode === 5 && <FieldRow label="项目接口"><Select label="选择项目接口" placeholder="选择项目接口" value={String(request.projectDataSourceId || '')}
            options={projectDataSources(global).map(source => ({ value: source.id, label: source.name }))}
            onValueChange={projectDataSourceId => change({ projectDataSourceId, accessBlueprintOutput: undefined })} /></FieldRow>}
        {mode === 5 && !projectDataSources(global).length && <p className="muted">先在左侧「数据」中新建项目接口，再到这里选择。</p>}
        {mode === 1 && <HttpFields request={request} change={change} variables={variables} origin={httpDefaults(request, global).origin} />}
        {mode === 2 && <><FieldRow label="公共接口"><Select label="选择公共接口" value={String(request.requestDataPondId || '')} placeholder="选择公共接口" options={(Array.isArray(global.requestDataPond) ? global.requestDataPond : []).map(record).map(item => ({ value: String(item.dataPondId), label: String(item.dataPondName || item.dataPondId) }))}
            onValueChange={choosePond} /></FieldRow><PondPicker global={global} selected={String(request.requestDataPondId || '')} choose={choosePond} /></>}
        {sourceMode(sharedLeaf) === 4 && <AccessBlueprintFields
            code={String(sharedAccess.accessCode || sharedLeaf?.requestDataAccessCode || '')}
            access={sharedAccess} inheritedLabel={mode === 5 ? '跟随项目接口设置' : '跟随公共接口设置'}
            selection={request.accessBlueprintOutput} change={accessBlueprintOutput => change({ accessBlueprintOutput })} />}
        {mode === 3 && <>
            <ModelFields directory={false} config={model} component={component} change={dataModelConfig => change({ dataModelConfig })} clear={allowPond && component ? () => change({ ...sourceModePatch(request, 0, component), dataModelConfig: clearDataModel(model), inactiveDataModelConfig: undefined }) : undefined} />
        </>}
        {mode === 4 && <AccessParameterFields request={request} change={change} component={component} />}
        {mode !== 0 && mode !== 5 && allowPond && <PollingFields value={request} change={change} />}
    </>;
}
