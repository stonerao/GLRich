import type { DataDraftRequest, DataDraftResult } from '@w3d/contracts/schemas';
import { fetchDatabaseTables, fetchFileTables, type AccessDefinition, type AccessParameter, type DbSource, type FileSource } from '../../../api/data-access';
import { createNode, inputPorts, legacyPipeline, readPipeline, updateNodes } from '../access/pipeline/document';
import type { PipelineNode } from '../access/pipeline/types';
import { accessDraftName, importedAccessFields, importedAccessParameters, pipelineConnections } from './access';
import type { DraftReview } from './Dialog';
import { httpDraftReview, readHttpDraft } from './http';

type PipelinePlan = Extract<DataDraftResult, { kind: 'pipeline' }>;
type Catalog = NonNullable<DataDraftRequest['context']>;

function existingSources(model: AccessDefinition) {
    const blueprint = model.blueprintData;
    const document = blueprint?.pipeline ? readPipeline(blueprint.pipeline) : legacyPipeline(blueprint?.pipelineDesigner);
    return document.nodes.filter(node => node.type === 'source').map((node, index) => ({
        node, name: node.label?.trim() || node.tableName || '来源 ' + (index + 1),
    }));
}

export async function pipelineDraftContext(model: AccessDefinition, databases: DbSource[], files: FileSource[], input: string, signal: AbortSignal): Promise<Catalog> {
    const connections = pipelineConnections(databases, files);
    const current = existingSources(model);
    const selected = new Set([model.dbCode, model.fileSourceId, ...current.flatMap(({ node }) => [node.dbCode, node.fileSourceId])]);
    const mentioned = connections.filter(item => input.toLowerCase().includes(item.name.toLowerCase()) || selected.has(item.key));
    const candidates = [...new Set([...mentioned, ...connections.slice(0, 3)])].slice(0, 12);
    const tables = await Promise.all(candidates.map(async ({ name, type, key }) => {
        try {
            const tables = type === 'db' ? await fetchDatabaseTables(key, signal) : (await fetchFileTables(key, signal)).map(table => table.tableName);
            return { name, type, tables: tables.slice(0, 150) };
        } catch (reason) {
            if (mentioned.some(item => item.key === key)) throw reason;
            return { name, type, tables: [] };
        }
    }));
    return { connections: tables.filter(item => item.tables.length > 0), sources: current.slice(0, 16).map(({ node, name }) => ({
        name, type: node.sourceType || 'db', fields: (node.outputFields || []).map(field => field.alias || field.name).filter(Boolean).slice(0, 100),
    })), parameters: (model.inputParams || []).map(item => item.name).filter(Boolean).slice(0, 100) };
}

export function accessPipelineDraft(model: AccessDefinition, result: PipelinePlan, catalog: Catalog | undefined, databases: DbSource[], files: FileSource[]): DraftReview<Partial<AccessDefinition>> {
    const nodes = new Map<string, PipelineNode>(), usedIds = new Set<string>();
    const parameters = new Map((model.inputParams || []).map(parameter => [parameter.name, parameter]));
    const connectionKeys = pipelineConnections(databases, files), existing = existingSources(model);
    const details: string[] = [];
    const add = (label: string, node: PipelineNode) => {
        if (nodes.has(label) || usedIds.has(node.id)) throw Error('草稿重复引用了来源或步骤「' + label + '」。');
        nodes.set(label, { ...node, label });
        usedIds.add(node.id);
    };
    const id = (label: string) => {
        const node = nodes.get(label);
        if (!node) throw Error('草稿引用了未定义的来源或步骤「' + label + '」。');
        return node.id;
    };
    const field = (value: string) => {
        const source = [...nodes].filter(([label, node]) => node.type === 'source' && value.startsWith(label + '.'))
            .sort(([a], [b]) => b.length - a.length)[0];
        return source ? source[1].id + value.slice(source[0].length) : value;
    };
    const appendParameter = (parameter: AccessParameter) => {
        const previous = parameters.get(parameter.name);
        if (previous && previous.type.toUpperCase() !== parameter.type.toUpperCase()) throw Error('参数「' + parameter.name + '」的类型冲突。');
        parameters.set(parameter.name, previous || parameter);
    };
    result.parameters?.forEach(appendParameter);
    for (const source of result.sources) {
        const node = createNode('source', { ...model, dbCode: '', fileSourceId: '', tableName: '', physicalTableName: '' });
        if (source.type === 'existing') {
            const matches = existing.filter(item => item.name === source.ref);
            if (matches.length !== 1) throw Error('请在编辑器中为来源「' + source.ref + '」设置唯一名称。');
            add(source.label, matches[0].node);
            details.push(`${source.label} · 复用 ${source.ref}`);
        } else if (source.type === 'http') {
            const { imported } = readHttpDraft(source.document);
            importedAccessParameters(imported).forEach(appendParameter);
            add(source.label, { ...node, sourceType: 'http', httpConfig: imported.http, outputFields: importedAccessFields(imported) });
            details.push(`${source.label} · ${httpDraftReview(imported).join(' · ')}`);
        } else if (source.type === 'webhook') {
            const { responsePath, primaryKey, fields } = source;
            if (primaryKey && fields?.length && !fields.some(item => item.name === primaryKey)) throw Error('Webhook 主键需要是声明的字段。');
            add(source.label, { ...node, sourceType: 'webhook', httpConfig: undefined, webhookConfig: { responsePath, primaryKey },
                outputFields: fields?.map(item => ({ name: item.name, type: item.type || 'string' })) });
            details.push(`${source.label} · Webhook · ${responsePath || '完整推送'} · ${fields?.map(item => item.name).join('、') || '保留原始字段'}`);
        } else {
            const connection = connectionKeys.find(item => item.name === source.source);
            if (!connection || !catalog?.connections?.some(item => item.name === source.source && item.tables.includes(source.table))) {
                throw Error('当前授权来源中未找到「' + source.source + ' / ' + source.table + '」。');
            }
            add(source.label, { ...node, sourceType: connection.type, httpConfig: undefined, tableName: source.table,
                ...(connection.type === 'db' ? { dbCode: connection.key } : { fileSourceId: connection.key, physicalTableName: source.table }) });
            details.push(`${source.label} · ${source.source} / ${source.table}`);
        }
    }
    for (const step of result.steps || []) {
        const node = createNode(step.type, model);
        switch (step.type) {
            case 'join':
                add(step.label, { ...node, ...step, left: id(step.left), right: id(step.right), conditions: step.conditions.map(item => ({ ...item, leftField: field(item.leftField), rightField: field(item.rightField) })) });
                break;
            case 'union':
                add(step.label, { ...node, ...step, inputs: step.inputs.map(id) });
                break;
            case 'filter':
                add(step.label, { ...node, ...step, input: id(step.input), conditions: step.conditions.map(item => {
                    if (item.valueParam && !parameters.has(item.valueParam)) throw Error('筛选引用了未声明的参数「' + item.valueParam + '」。');
                    if (!item.valueParam && item.value === undefined && item.operator !== 'not-empty') throw Error('请提供筛选字段「' + item.field + '」的条件值。');
                    return { ...item, field: field(item.field) };
                }) });
                break;
            case 'map':
                add(step.label, { ...node, ...step, input: id(step.input), fields: step.fields.map(item => ({ ...item, source: field(item.source) })) });
                break;
            case 'sortLimit':
                add(step.label, { ...node, ...step, input: id(step.input), sortBy: step.sortBy && field(step.sortBy) });
                break;
            case 'aggregate':
                add(step.label, { ...node, ...step, input: id(step.input), groupFields: step.groupFields.map(field), metrics: step.metrics.map(item => ({ ...item, source: field(item.source) })) });
                break;
        }
        details.push(`${step.label} · ${step.type}`);
    }
    const outputNode = id(result.output), all = [...nodes.values()], byId = new Map(all.map(node => [node.id, node]));
    const reachable = new Set<string>();
    const visit = (nodeId: string) => { if (!reachable.has(nodeId)) { reachable.add(nodeId); inputPorts(byId.get(nodeId)!).forEach(port => visit(port.source)); } };
    visit(outputNode);
    if (reachable.size !== all.length) throw Error('有来源或步骤未连接到最终输出，请补充处理关系后重新生成。');
    const { outputStructure: _output, pipelineDesigner: _legacy, pipelineLayout: _layout, ...blueprintData } = model.blueprintData || {};
    const pipeline = updateNodes({ version: 1, rowLimit: 5000, nodes: [], outputNode }, all);
    return { patch: { ...accessDraftName(model, result.name), inputParams: [...parameters.values()], outputFields: [], resultType: 'list',
        blueprintData: { ...blueprintData, pipeline } },
        summary: ['替换当前管道和输出配置。', ...details, '输出：' + result.output],
        code: result.steps?.length ? JSON.stringify(result.steps, null, 2) : undefined };
}
