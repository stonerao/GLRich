import { marked, type Tokens } from 'marked';
import { parseDocument, visit } from 'yaml';
import { methods, openApiOperations } from './openapi';
import { asEntry, str, type Entry } from './schema';

export const documentLimit = 1024 * 1024;
const fence = String.fromCharCode(96).repeat(3);

function structured(text: string): unknown {
    if (text.startsWith('{')) {
        try { return JSON.parse(text) as unknown; }
        catch { throw Error('接口文档的 JSON 格式不正确。'); }
    }
    const doc = parseDocument(text, { uniqueKeys: true });
    if (doc.errors.length) throw Error('接口文档的 YAML 格式不正确，请检查缩进和重复键。');
    visit(doc, { Alias() { throw Error('请展开 YAML 别名后再导入。'); } });
    return doc.toJS({ maxAliasCount: 0 }) as unknown;
}

const isOpenApi = (text: string) => /^\s*\{/.test(text) || /^\s*(openapi|swagger)\s*:/mi.test(text);

export function looksLikeApiDocument(input: string) {
    const text = input.replace(/[\x60*]/g, '');
    return isOpenApi(text) || /^\s*(?:\\?#{1,6}[ \t]|(?:接口名称|接口标题|请求方法|请求方式|Method)[ \t]*[:：])/mi.test(text)
        || /^[ \t]*(?:GET|POST|PUT|PATCH|DELETE)[ \t]+(?:https?:\/\/|\/)[^\s<>]+[ \t]*\r?$/mi.test(text);
}

const jsonExample = (text: string, label: string) => {
    try { return JSON.parse(text) as unknown; }
    catch { throw Error(label + '需要是有效的 JSON。'); }
};

function literal(text: string) {
    if (!text || ['-', '—', '无'].includes(text)) return undefined;
    try { return JSON.parse(text) as unknown; }
    catch { return text; }
}

function schemaType(value: string) {
    const format = value.toLowerCase();
    if (['int', 'int32', 'int64', 'long', 'integer', '整数'].includes(format)) return { type: 'integer' };
    if (['float', 'double', 'decimal', 'number', '数字'].includes(format)) return { type: 'number' };
    if (['bool', 'boolean', '布尔'].includes(format)) return { type: 'boolean' };
    if (['object', 'json', '对象'].includes(format)) return { type: 'object' };
    if (['array', '数组'].includes(format)) return { type: 'array' };
    if (['file', 'binary', '文件'].includes(format)) return { type: 'string', format: 'binary' };
    if (['date', 'date-time', 'datetime'].includes(format)) return { type: 'string', format: format === 'date' ? 'date' : 'date-time' };
    return { type: 'string' };
}

function tableLocation(text: string) {
    if (/请求头|headers?/i.test(text)) return 'header';
    if (/路径参数|path/i.test(text)) return 'path';
    if (/cookie/i.test(text)) return 'cookie';
    if (/表单|form[- ]?data|x-www-form-urlencoded/i.test(text)) return 'formData';
    if (/请求体|request body|^body$/i.test(text)) return 'body';
    if (/查询参数|请求参数|query/i.test(text)) return 'query';
    return '';
}

function markdownDefinition(text: string) {
    const tokens = marked.lexer(text);
    for (const token of tokens) {
        if (token.type === 'code' && isOpenApi(token.text) && /^(?:yaml|yml|json)?$/i.test(token.lang || '')) {
            const candidate = asEntry(structured(token.text.trim()));
            if (candidate.openapi || candidate.swagger) return candidate;
        }
    }
    const plain = text.replace(/[\x60*]/g, '');
    const declaration = /\b(GET|POST|PUT|PATCH|DELETE)[\t ]+(https?:\/\/[^\s<>]+|\/[^\s<>]*)/i.exec(plain);
    const method = (declaration?.[1] ?? /(?:请求方法|请求方式|Method)\s*[:：]\s*([A-Z]+)/i.exec(plain)?.[1])?.toUpperCase();
    const path = declaration?.[2] ?? /(?:接口地址|请求地址|请求路径|端点|URL|Path)\s*[:：]\s*(https?:\/\/[^\s<>]+|\/[^\s<>]*)/i.exec(plain)?.[1];
    if (!method || !methods.includes(method) || !path) throw Error('请在 Markdown 中写明请求方法和地址，例如 GET https://example.com/api/devices。');
    const absolute = /^(https?:\/\/[^/?#]+)([/?][^#]*)?$/i.exec(path);
    const url = absolute?.[1] ?? /(?:服务地址|基础地址|Base URL)\s*[:：]\s*(https?:\/\/[^\s<>]+)/i.exec(plain)?.[1];
    const endpoint = absolute ? (absolute[2]?.startsWith('/') ? absolute[2] : '/' + (absolute[2] || '')) : path;
    const parameters: Entry[] = [];
    const title = tokens.find(token => token.type === 'heading') as Tokens.Heading | undefined;
    const response: Entry = { description: '成功' };
    const summary = str(title?.text) || /(?:接口名称|接口标题)\s*[:：]\s*([^\r\n]+)/i.exec(plain)?.[1]?.trim();
    const operation: Entry = { parameters, summary, responses: { '200': response } };
    const responsePath = /(?:响应数据路径|响应路径|Response Path)\s*[:：]\s*([^\s]+)/i.exec(plain)?.[1];
    if (responsePath) operation['x-response-path'] = responsePath;
    const responseProperties: [string, Entry][] = [];
    const bodyProperties: [string, Entry][] = [], requiredBodyFields: string[] = [];
    let section = '';
    for (const token of tokens) {
        if (token.type === 'heading') section = token.text;
        if (token.type === 'code' && /^(?:json)?$/i.test(token.lang || '') && /^[[{]/.test(token.text.trim())) {
            if (/响应|返回|response/i.test(section) && !/错误|失败|[45]\d{2}/.test(section)) {
                response.content = { 'application/json': { example: jsonExample(token.text, '响应示例') } };
            } else if (/请求体|请求示例|request body/i.test(section)) {
                operation.requestBody = { required: true, content: { 'application/json': { example: jsonExample(token.text, '请求示例') } } };
            }
        }
        if (token.type !== 'table') continue;
        const { header, rows } = token as Tokens.Table;
        const columns = header.map(cell => cell.text.replace(/[\x60\s]/g, '').toLowerCase());
        const locate = (...labels: string[]) => columns.findIndex(name => labels.includes(name));
        const nameAt = locate('名称', '参数', '字段', '参数名', '字段名', 'name', 'field');
        const sectionLocation = tableLocation(section);
        const locationAt = locate('位置', 'in');
        const responseFields = /响应字段|返回字段|response fields/i.test(section);
        if (nameAt < 0 || (!sectionLocation && locationAt < 0 && !responseFields)) continue;
        for (const cells of rows) {
            const pick = (index: number) => cells[index]?.text.replace(/^\x60|\x60$/g, '').trim() || '';
            const name = pick(nameAt);
            const location = tableLocation(pick(locationAt)) || sectionLocation;
            if (name && responseFields) {
                responseProperties.push([name, { ...schemaType(pick(locate('类型', 'type'))) }]);
                continue;
            }
            if (!name || !location) continue;
            const schema = { ...schemaType(pick(locate('类型', 'type'))), default: literal(pick(locate('默认值', 'default'))) };
            const required = location === 'path' || /^(是|必填|true|yes|1|y)$/i.test(pick(locate('必填', '必须', 'required')));
            const description = pick(locate('说明', '描述', 'description'));
            if (location === 'body') {
                bodyProperties.push([name, { ...schema, description }]);
                if (required) requiredBodyFields.push(name);
                continue;
            }
            if (location === 'formData' && (schema.format === 'binary' || /multipart/i.test(section)))
                operation.consumes = ['multipart/form-data'];
            parameters.push({
                name, in: location, schema, required, description,
            });
        }
    }
    if (bodyProperties.length) {
        const request = asEntry(operation.requestBody);
        const media = asEntry(asEntry(request.content)['application/json']);
        const schema = { type: 'object', properties: Object.fromEntries(bodyProperties), required: requiredBodyFields };
        operation.requestBody = { ...request, required: request.required === true || requiredBodyFields.length > 0,
            content: { 'application/json': { ...media, schema } } };
    }
    if (responseProperties.length) {
        const media = asEntry(asEntry(response.content)['application/json']);
        const parts = str(responsePath).replace(/^\$\.?/, '').replace(/\[\]/g, '').split('.').filter(Boolean);
        const schema = parts.reduceRight<Entry>((child, name) => ({ type: 'object', properties: { [name]: child } }),
            { type: 'object', properties: Object.fromEntries(responseProperties) });
        response.content = { 'application/json': { ...media, schema } };
    }
    return { openapi: '3.0.3', ...(url ? { servers: [{ url }] } : {}), paths: { [endpoint]: { [method.toLowerCase()]: operation } } };
}

export function parseApiDocument(input: string) {
    let text = input.replace(/^\uFEFF/, '').trim();
    if (!text) throw Error('请粘贴或选择接口文档。');
    if (new TextEncoder().encode(text).length > documentLimit) throw Error('接口文档大小不能超过 1 MB。');
    if (/^\\#{1,6}\s/.test(text) && /^\\?#{1,6}.*\\\r?$/m.test(text)) {
        // 某些富文本编辑器会把 Markdown 标记和段落一起转义。
        text = text.replace(/\\(?=\r?$)/gm, '').replace(/^\\(?=#)/gm, '')
            .replace(/\\(?=\x60)/g, '').replace(/https?\\:\/\//gi, match => match.replace('\\', ''))
            .replace(/^(?:&#x20;|&nbsp;)+/gm, spaces => spaces.replace(/&#x20;|&nbsp;/g, ' '));
    }
    return openApiOperations(isOpenApi(text) && !text.includes(fence) ? structured(text) : markdownDefinition(text));
}

export const markdownExample = [
    '# 设备列表',
    '',
    'GET https://example.com/api/devices/{siteId}',
    '',
    '响应数据路径：data.items',
    '',
    '## 路径参数',
    '',
    '| 名称 | 类型 | 必填 | 默认值 | 说明 |',
    '| --- | --- | --- | --- | --- |',
    '| siteId | string | 是 | north | 园区编号 |',
    '',
    '## 查询参数',
    '',
    '| 名称 | 类型 | 必填 | 默认值 | 说明 |',
    '| --- | --- | --- | --- | --- |',
    '| page | integer | 否 | 1 | 页码 |',
    '',
    '## 响应示例',
    '',
    fence + 'json',
    '{ "data": { "items": [{ "deviceId": "D001", "name": "一号泵", "power": 42.5 }] } }',
    fence,
].join('\n');
