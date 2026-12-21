import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { apiRequestParameterKey, type ApiRequestParameter } from '../../../../features/data/models/api-import/request-parameters';
import { declaredRequestParameters, readDeclaredValues, readRequestJson } from '../parameters/declared';
import { requestSourceOptions, resolvePondRequest, sourceMode } from '../request';
import { requestSummaryRows } from '../Summary';
import { parameterText } from './model';

function ParameterTable({ value, label, parameters, values }: { value: unknown; label: string; parameters: ApiRequestParameter[]; values: DataRecord }) {
    const nameKey = (name: string) => parameters[0]?.location === 'header' ? name.toLowerCase() : name;
    const names = new Set(parameters.map(parameter => nameKey(parameter.name)));
    const rows = [
        ...parameters.map(parameter => [parameter.name, values[apiRequestParameterKey(parameter)]] as const),
        ...Object.entries(record(value)).filter(([name]) => !names.has(nameKey(name))),
    ];
    return <table className="screen-mapping-table" aria-label={label}><thead><tr><th>key</th><th>value</th></tr></thead><tbody>
        {rows.map(([key, value]) => <tr key={key}><th scope="row">{key}</th><td>{value === undefined ? '' : parameterText(value)}</td></tr>)}
        {!rows.length && <tr><td colSpan={2}>暂无参数</td></tr>}
    </tbody></table>;
}

export function PondSummary({ item, global }: { item: DataRecord; global: DataRecord }) {
    const [tab, setTab] = useState('Header');
    let request: DataRecord, rows: string[][];
    try { request = resolvePondRequest({ requestDataType: 2, requestDataPondId: item.dataPondId }, global); rows = requestSummaryRows(request, global); }
    catch (reason) { return <p role="alert" className="form-error">{reason instanceof Error ? reason.message : '公共接口配置无效'}</p>; }
    const params = record(request.requestParams), body = record(params.Body), bodyType = String(request.requestParamsBodyType || 'none');
    const definitions = declaredRequestParameters(request);
    const values = definitions.length ? readDeclaredValues(request, definitions) : {};
    const group = (location: ApiRequestParameter['location']) => definitions.filter(parameter => parameter.location === location);
    const path = group('path'), json = group('json');
    return <section className="screen-request-summary" aria-label="公共接口摘要"><h3>{String(item.dataPondName || item.dataPondId)}</h3>
        <p className="muted">{requestSourceOptions.find(item => Number(item.value) === (sourceMode(request) === 3 ? 4 : sourceMode(request)))?.label || '未知数据来源'}</p>
        <dl>{rows.map(([label, value]) => <div key={label}><dt>{label === '组件间隔' ? '接口间隔' : label === '组件接口地址' ? '接口地址' : label}</dt><dd>{value}</dd></div>)}</dl>
        {sourceMode(request) === 1 ? Number(request.requestContentType) === 1 ? <><h4>SQL</h4><pre className="screen-request-preview" aria-label="公共接口 SQL">{String(record(request.requestSQLContent).sql || '')}</pre></> :
            <Tabs value={tab === 'Path' && !path.length ? 'Header' : tab} onValueChange={setTab}><TabsList aria-label="公共接口参数">{path.length > 0 && <TabsTrigger value="Path">Path</TabsTrigger>}<TabsTrigger value="Header">Header</TabsTrigger><TabsTrigger value="Params">Params</TabsTrigger><TabsTrigger value="Body">Body</TabsTrigger></TabsList>
                {path.length > 0 && <TabsContent value="Path"><ParameterTable value={params.Path} label="公共接口路径参数" parameters={path} values={values} /></TabsContent>}
                <TabsContent value="Header"><ParameterTable value={params.Header} label="公共接口请求头" parameters={group('header')} values={values} /></TabsContent>
                <TabsContent value="Params"><ParameterTable value={params.Params} label="公共接口查询参数" parameters={group('query')} values={values} /></TabsContent>
                <TabsContent value="Body">{bodyType === 'none' ? <p className="muted">该接口没有 Body 体</p> : bodyType === 'json' && json.length ?
                    <ParameterTable value={readRequestJson(body.json)} label="公共接口请求体字段" parameters={json} values={values} /> : ['json', 'xml'].includes(bodyType) ?
                        <pre className="screen-request-preview" aria-label={'公共接口 ' + bodyType.toUpperCase() + ' 请求体'}>{String(body[bodyType] ?? '')}</pre> :
                        <ParameterTable value={body[bodyType]} label="公共接口请求体字段" parameters={group('form')} values={values} />}</TabsContent>
            </Tabs> : <pre className="screen-request-preview" aria-label="公共接口来源配置">{JSON.stringify(request, null, 2)}</pre>}
        <p className="muted">按当前配置展示，变量在发送请求时解析。</p>
    </section>;
}
