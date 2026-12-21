import { parseApiDocument } from '../models/api-import/document';
import { buildApiImport, type ImportedApi } from '../models/api-import/openapi';

export function readHttpDraft(document: string, previousUrl?: string) {
    const operations = parseApiDocument(document);
    if (operations.length !== 1) throw Error('请指定要生成配置的接口，每个 HTTP 来源使用一个接口。');
    const operation = operations[0];
    const imported = buildApiImport(operation, operation.baseUrl);
    const previousOrigin = previousUrl && URL.canParse(previousUrl) ? new URL(previousUrl).origin : null;
    if (previousOrigin !== new URL(imported.http.url).origin) {
        const headers = imported.http.headers?.filter(pair => !pair.secret);
        const queryParams = imported.http.queryParams?.filter(pair => !pair.secret);
        if (headers?.length !== imported.http.headers?.length || queryParams?.length !== imported.http.queryParams?.length) {
            imported.warnings.push('请核对目标地址后，在编辑器中添加认证参数。');
        }
        imported.http = { ...imported.http, headers, queryParams };
    }
    return { operation, imported };
}

export function httpDraftReview(imported: ImportedApi) {
    return [
        imported.http.method + ' ' + imported.http.url,
        '响应路径：' + (imported.http.responsePath || '完整响应'),
        '参数：' + (imported.parameters.map(parameter => parameter.name).join('、') || '无'),
        '字段：' + (imported.fields.map(field => field.fieldName).join('、') || '待读取'),
        ...imported.warnings,
    ];
}
