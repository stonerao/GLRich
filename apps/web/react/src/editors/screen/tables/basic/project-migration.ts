import { basicSavedLegacyRender, inferBasicLegacyRender, setBasicSavedLegacyRender } from './legacy-render-migration.ts';
import { inferBasicLegacyRowRule, isBasicRowControlContainer, readBasicRowRule, setBasicRowRule, type BasicRowRuleKind } from './row-rule.ts';
import { basicSavedLegacySort, inferBasicLegacySort, setBasicSavedLegacySort } from './legacy-sort-migration.ts';
import { decimalIdentity } from './json-number.ts';

type JsonObject = Record<string, unknown>;
type JsonContext = { source?: string };
type ExtendedJson = typeof JSON & { rawJSON?: (value: string) => unknown; isRawJSON?: (value: unknown) => boolean };
type Location = (string | number)[];
interface ColumnReference { column: number[]; field: string }
export interface TableMigrationIssue extends ColumnReference { reason: string }
export interface TableMigrationEntry {
    component: string | null; location: Location; mode: string; dynamic: boolean; hasDataFilterScript: boolean; dynamicSource: boolean;
    planned: ColumnReference[]; retained: TableMigrationIssue[]; manual: TableMigrationIssue[];
}
export interface TableMigrationPage { location: Location; page: string | null; tables: TableMigrationEntry[]; error?: string; empty?: boolean }
export interface TableProjectMigrationReport {
    summary: { pages: number; emptyPages: number; unreadablePages: number; tables: number; planned: number; retained: number; manual: number; dynamicTables: number; preservedNumbers: number; duplicateKeys: number };
    pages: TableMigrationPage[];
    limitations: string[];
    losslessAvailable: boolean;
}

const json = JSON as ExtendedJson;
const parseWithSource = JSON.parse as unknown as (text: string, reviver: (key: string, value: unknown, context?: JsonContext) => unknown) => unknown;
const object = (value: unknown): JsonObject => value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const callbackFields = ['render', 'renderExpand', 'renderFilter', 'renderFilterIcon', 'renderFilterMenu', 'renderSorter', 'renderSorterIcon', 'cellProps', 'sorter', 'filter', 'rowSpan', 'colSpan', 'expandable', 'disabled'];
const ordinaryModes = new Set(['records', 'detail', 'quality']);

function hasLosslessJson() {
    let source = false;
    parseWithSource('1', (_key, value, context) => { source = context?.source === '1'; return value; });
    return typeof json.rawJSON === 'function' && typeof json.isRawJSON === 'function' && source;
}

// JSON.parse 会丢弃重复键；在原文中识别它们后拒绝生成转换副本。
function duplicateKeys(text: string) {
    const stack: ({ kind: 'object'; keys: Set<string>; expectKey: boolean } | { kind: 'array' })[] = [];
    let duplicates = 0;
    for (let index = 0; index < text.length; index++) {
        const char = text[index], current = stack.at(-1);
        if (char === '"') {
            const start = index++;
            for (; index < text.length; index++) {
                if (text[index] === '\\') index++;
                else if (text[index] === '"') break;
            }
            if (current?.kind === 'object' && current.expectKey) {
                const key = JSON.parse(text.slice(start, index + 1)) as string;
                if (current.keys.has(key)) duplicates++; else current.keys.add(key);
                current.expectKey = false;
            }
        } else if (char === '{') stack.push({ kind: 'object', keys: new Set(), expectKey: true });
        else if (char === '[') stack.push({ kind: 'array' });
        else if (char === '}' || char === ']') stack.pop();
        else if (char === ',' && current?.kind === 'object') current.expectKey = true;
    }
    return duplicates;
}

interface Precision { preserved: number; duplicateKeys: number; available: boolean }
function parseLossless(text: string, precision: Precision) {
    const result = parseWithSource(text, (_key, value, context) => {
        if (typeof value !== 'number' || !context?.source || !precision.available) return value;
        const encoded = JSON.stringify(value);
        // 保留无法无损往返的数字原文，避免大数舍入或溢出后变为 null。
        if (Object.is(value, -0) || !Number.isFinite(value) || decimalIdentity(context.source) !== decimalIdentity(encoded)) {
            precision.preserved++;
            return json.rawJSON!(context.source);
        }
        return value;
    });
    precision.duplicateKeys += duplicateKeys(text);
    return result;
}
const primitive = (value: unknown, precision: Precision) => precision.available && json.isRawJSON!(value) ? Number(object(value).rawJSON) : value;

function serializedColumnCallbacks(columns: unknown[], parent: number[] = []): ColumnReference[] {
    return columns.flatMap((value, index) => {
        const column = object(value), position = [...parent, index];
        const serialized = (item: unknown, field: string) => typeof item === 'string' && item.trim() !== '' && !(item === 'default' && ['sorter', 'sorter.compare', 'filter'].includes(field));
        return [
            ...callbackFields.filter(field => serialized(column[field], field)).map(field => ({ column: position, field })),
            ...(serialized(object(column.sorter).compare, 'sorter.compare') ? [{ column: position, field: 'sorter.compare' }] : []),
            ...array(column.options).flatMap((option, optionIndex) => serialized(object(option).onSelect, 'onSelect') ? [{ column: position, field: `options[${optionIndex}].onSelect` }] : []),
            ...serializedColumnCallbacks(array(column.children), position)
        ];
    });
}

function columnsWithPaths(columns: unknown[], precision: Precision) {
    const entries: { location: number[]; column: JsonObject; group: boolean; key: string | null }[] = [], counts = new Map<string, number>();
    let leafIndex = 0;
    const visit = (items: unknown[], parent: number[] = []) => items.forEach((value, index) => {
        const column = object(value), location = [...parent, index], children = array(column.children);
        if (children.length) { entries.push({ location, column, group: true, key: null }); visit(children, location); return; }
        const rawKey = primitive(column.key ?? column.name ?? leafIndex, precision);
        const key = typeof value === 'string' ? value : column.type === 'selection' || column.type === 'expand' ? `__n_${column.type}__` : ['string', 'number', 'boolean'].includes(typeof rawKey) ? String(rawKey) : null;
        leafIndex++;
        if (key !== null) counts.set(key, (counts.get(key) || 0) + 1);
        entries.push({ location, column, group: false, key });
    });
    visit(columns);
    return { entries: new Map(entries.map(entry => [JSON.stringify(entry.location), entry])), counts };
}

function migrateTable(component: JsonObject, location: Location, precision: Precision): TableMigrationEntry {
    const option = object(component.option), dataset = object(option.dataset), columns = array(dataset.dimensions);
    const rawMode = primitive(option.analysisMode || 'legacy', precision), mode = ['string', 'number', 'boolean'].includes(typeof rawMode) ? String(rawMode) : 'unknown';
    const hasDataFilterScript = typeof component.filter === 'string' && component.filter.trim() !== '';
    const requestMode = primitive(object(component.request).requestDataType ?? 0, precision), dynamicSource = !['string', 'number'].includes(typeof requestMode) || Number(requestMode) !== 0, dynamic = hasDataFilterScript || dynamicSource;
    const { entries, counts } = columnsWithPaths(columns, precision), planned: ColumnReference[] = [], retained: TableMigrationIssue[] = [], manual: TableMigrationIssue[] = [];
    for (const entry of serializedColumnCallbacks(columns)) {
        const reference = { column: entry.column, field: entry.field }, match = entries.get(JSON.stringify(entry.column));
        const ruleKind: BasicRowRuleKind | null = match?.column.type === 'selection' && entry.field === 'disabled' ? 'selection' : match?.column.type === 'expand' && entry.field === 'expandable' ? 'expand' : null;
        if (['sorter', 'sorter.compare'].includes(entry.field) && match && !match.group && !['selection', 'expand'].includes(String(match.column.type))) {
            if (ordinaryModes.has(mode)) { manual.push({ ...reference, reason: 'non-ordinary-table' }); continue; }
            const key = match.key;
            if (key === null) { manual.push({ ...reference, reason: 'invalid-field-key' }); continue; }
            if (counts.get(key) !== 1) { manual.push({ ...reference, reason: 'duplicate-field' }); continue; }
            const configured = object(option.columnSort), sortMode = configured[key];
            if (Object.hasOwn(configured, key) && sortMode !== 'source') {
                const recognized = sortMode === 'default' || sortMode === 'disabled';
                (recognized ? retained : manual).push({ ...reference, reason: recognized ? 'existing-column-sort' : 'unknown-column-sort' }); continue;
            }
            if (Object.hasOwn(object(option.columnMigratedSort), key)) {
                const recognized = Boolean(basicSavedLegacySort(option.columnMigratedSort, key));
                (recognized ? retained : manual).push({ ...reference, reason: recognized ? 'existing-sort-migration' : 'unknown-sort-migration' }); continue;
            }
            if (dynamic) { manual.push({ ...reference, reason: 'dynamic-source-or-script' }); continue; }
            const source = entry.field === 'sorter' ? match.column.sorter : object(match.column.sorter).compare, rule = inferBasicLegacySort(source);
            if (!rule) { manual.push({ ...reference, reason: 'unrecognized-sort' }); continue; }
            setBasicSavedLegacySort(option, key, rule); planned.push(reference); continue;
        }
        if (ruleKind && match && !match.group) {
            if (ordinaryModes.has(mode)) { manual.push({ ...reference, reason: 'non-ordinary-table' }); continue; }
            if (match.key === null || counts.get(match.key) !== 1) { manual.push({ ...reference, reason: 'duplicate-field' }); continue; }
            if (!isBasicRowControlContainer(option.rowControl)) { manual.push({ ...reference, reason: 'unknown-row-control' }); continue; }
            if (Object.hasOwn(object(option.rowControl), ruleKind)) {
                const recognized = Boolean(readBasicRowRule(option.rowControl, ruleKind));
                (recognized ? retained : manual).push({ ...reference, reason: recognized ? 'existing-row-control' : 'unknown-row-control' }); continue;
            }
            if (dynamic) { manual.push({ ...reference, reason: 'dynamic-source-or-script' }); continue; }
            const rule = inferBasicLegacyRowRule(match.column[entry.field]);
            if (!rule) { manual.push({ ...reference, reason: 'unrecognized-row-control' }); continue; }
            setBasicRowRule(option, ruleKind, rule); planned.push(reference); continue;
        }
        if (entry.field !== 'render' || !match || match.group || ['selection', 'expand'].includes(match.column.type as string)) { manual.push({ ...reference, reason: 'unsupported-callback' }); continue; }
        const key = match.key;
        if (key === null) { manual.push({ ...reference, reason: 'invalid-field-key' }); continue; }
        if (ordinaryModes.has(mode)) { manual.push({ ...reference, reason: 'non-ordinary-table' }); continue; }
        if (counts.get(key) !== 1) { manual.push({ ...reference, reason: 'duplicate-field' }); continue; }
        if (Object.hasOwn(object(option.columnPresentation), key)) {
            const kind = object(object(option.columnPresentation)[key]).kind, recognized = ['text', 'number', 'badge', 'action'].includes(kind as string);
            (recognized ? retained : manual).push({ ...reference, reason: recognized ? 'existing-presentation' : 'unknown-presentation' }); continue;
        }
        if (Object.hasOwn(object(option.columnMigratedRender), key)) {
            const recognized = Boolean(basicSavedLegacyRender(option.columnMigratedRender, key));
            (recognized ? retained : manual).push({ ...reference, reason: recognized ? 'existing-migration' : 'unknown-migration' }); continue;
        }
        if (dynamic) { manual.push({ ...reference, reason: 'dynamic-source-or-script' }); continue; }
        const rule = inferBasicLegacyRender(match.column.render);
        if (!rule) { manual.push({ ...reference, reason: 'unrecognized-render' }); continue; }
        setBasicSavedLegacyRender(option, key, rule); planned.push(reference);
    }
    return { component: typeof component.id === 'string' && component.id ? component.id : null, location, mode, dynamic, hasDataFilterScript, dynamicSource, planned, retained, manual };
}

function migratePage(page: unknown, location: Location, precision: Precision): TableMigrationPage {
    const value = object(page), identity = { location, page: typeof value.pageUid === 'string' && value.pageUid ? value.pageUid : typeof value.id === 'string' && value.id ? value.id : null };
    let document = Object.hasOwn(value, 'componentList') ? value : value.contentJson;
    const serialized = typeof document === 'string';
    if (typeof document === 'string') {
        if (!document.trim()) return { ...identity, empty: true, tables: [] };
        const duplicates = precision.duplicateKeys;
        try { document = parseLossless(document, precision); } catch { return { ...identity, error: '页面内容不是有效 JSON', tables: [] }; }
        if (precision.duplicateKeys > duplicates) return { ...identity, error: '页面含重复 JSON 字段，无法安全转换', tables: [] };
    }
    const pageDocument = object(document);
    if (!document || typeof document !== 'object' || Array.isArray(document) || !Array.isArray(pageDocument.componentList)) return { ...identity, error: '页面缺少有效组件列表', tables: [] };
    const tables: TableMigrationEntry[] = [];
    const visit = (components: unknown, ancestry: Location = []) => array(components).forEach((value, index) => {
        const component = object(value), chart = object(component.chartConfig), key = component.key || chart.key || chart.chartKey, current = [...ancestry, index];
        if (key === 'TablesBasic' || key === 'VTablesBasic') tables.push(migrateTable(component, current, precision));
        visit(component.groupList, [...current, 'groupList']); visit(component.childrenList, [...current, 'childrenList']);
    });
    visit(pageDocument.componentList);
    if (serialized && tables.some(table => table.planned.length)) value.contentJson = JSON.stringify(document);
    return { ...identity, tables };
}

export function prepareBasicTableProjectMigration(text: string, includeOutput = true): { report: TableProjectMigrationReport; output: string | null } {
    const precision: Precision = { preserved: 0, duplicateKeys: 0, available: hasLosslessJson() };
    const source = text.replace(/^\uFEFF/, ''), input = parseLossless(source, precision), root = object(input), project = object(root.project || root), config = object(project.config || root.config), pages: { value: unknown; location: Location }[] = [];
    if (Array.isArray(root.componentList) || Object.hasOwn(root, 'contentJson')) pages.push({ value: root, location: [] });
    if (Array.isArray(root.pages)) root.pages.forEach((value, index) => pages.push({ value, location: ['pages', index] }));
    const configPath = root.project && project.config ? ['project', 'config'] : ['config'];
    if (Array.isArray(config.pages)) config.pages.forEach((value, index) => pages.push({ value, location: [...configPath, 'pages', index] }));
    if (!pages.length) throw Error('文件不是可识别的页面或项目 JSON：缺少页面列表');
    const results = pages.map(page => migratePage(page.value, page.location, precision)), tables = results.flatMap(page => page.tables);
    const report: TableProjectMigrationReport = {
        summary: { pages: results.length, emptyPages: results.filter(page => page.empty).length, unreadablePages: results.filter(page => page.error).length, tables: tables.length,
            planned: tables.reduce((count, table) => count + table.planned.length, 0), retained: tables.reduce((count, table) => count + table.retained.length, 0),
            manual: tables.reduce((count, table) => count + table.manual.length, 0), dynamicTables: tables.filter(table => table.dynamic).length,
            preservedNumbers: precision.preserved, duplicateKeys: precision.duplicateKeys },
        pages: results.filter(page => page.error || page.empty || page.tables.length),
        limitations: ['只转换静态来源中可确定的列显示、同字段相减排序及行选择、展开条件；不执行回调，原代码仍保留在转换副本中。', '固定节点和各分支都可识别的列显示按 Vue h、NTag 和 NText 约定转换，请核对显示；未知组件、动态属性和事件需要人工核对。', '动态请求、数据处理脚本、未知配置、重复字段及其他回调需要人工核对。', '页面事件、外部脚本和其他环境可能生成或修改列；无法证明静态文件之外不存在旧代码。', '仅处理输入的 JSON 页面，不读取数据库、发布快照或外部资源。项目根 pages 与 config.pages 分别检查。', '无法无损序列化的数字以原始 JSON 数字文本保留；运行时缺少该能力或文件含重复字段时只允许预检。'],
        losslessAvailable: precision.available
    };
    return { report, output: includeOutput && precision.available && !precision.duplicateKeys && !report.summary.unreadablePages ? JSON.stringify(input, null, 2) + '\n' : null };
}
