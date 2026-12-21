import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from 'lucide-react';
import { readToken } from '../../api/client';
import { fetchAccesses } from '../../api/data-access';
import { fetchModels, modelKinds } from '../../api/models';
import { datasetName, type Dataset } from './dataset';
import { useResource } from './useResource';
import { CategoryBrowser, type CategoryColumns, type CategoryManagement } from './categories/Browser';

export { datasetName, type Dataset } from './dataset';

const datasetTypes = new Map([
    ['db', '数据库表'], ['file', '文件表'], ['http', 'HTTP 请求'], ['sql', 'SQL'], ['pipeline', '数据管道'],
    ...modelKinds.map(({ code, description }): [string, string] => ['model:' + code, description])
]);
function datasetTypeKey(item: Dataset) {
    if (item.kind === 'model') return 'model:' + item.value.modelType;
    return item.value.mode === 'sql' || item.value.mode === 'pipeline' ? item.value.mode : item.value.sourceType;
}

const typeOptions = [{ value: 'all', label: '全部类型' }, ...Array.from(datasetTypes, ([value, label]) => ({ value, label }))];
const statusOptions = [{ value: 'all', label: '全部状态' }, { value: '1', label: '已启用' }, { value: '0', label: '已禁用' }];
const pageSizeOptions = [10, 20, 30, 50].map(size => ({ value: String(size), label: `${size} 条 / 页` }));
const nameOrder = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
const sortColumns = [{ field: 'name', label: '数据集名称' }, { field: 'type', label: '类型' }, { field: 'status', label: '状态' }] as const;
type SortField = typeof sortColumns[number]['field'];
type Sort = { field: SortField; direction: 'ascending' | 'descending' };

function datasetType(item: Dataset) {
    return datasetTypes.get(datasetTypeKey(item)) ?? (item.kind === 'model' ? item.value.modelType : item.value.sourceType);
}

function compareDatasets(left: Dataset, right: Dataset, field: SortField) {
    if (field === 'status') return Number(left.value.status === 1) - Number(right.value.status === 1);
    const label = field === 'name' ? datasetName : datasetType;
    return nameOrder.compare(label(left), label(right));
}

export function DatasetDirectory({ enabledOnly = false, actions, renderName, renderAction, modelSourceId, fileSourceId, revision = 0, management }: {
    enabledOnly?: boolean; actions?: ReactNode; renderName?: (item: Dataset) => ReactNode;
    renderAction: (item: Dataset, ambiguous: boolean, transferActions?: ReactNode) => ReactNode;
    modelSourceId?: string; fileSourceId?: string; revision?: number; management?: CategoryManagement;
}) {
    const actor = readToken();
    const [search, setSearch] = useState(''), [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [type, setType] = useState('all'), [status, setStatus] = useState('all');
    const [sort, setSort] = useState<Sort>();
    const tableScroll = useRef<HTMLDivElement>(null);
    const term = search.trim(), keyword = term.toLowerCase();
    const statusFilter = enabledOnly ? 1 : status === 'all' ? undefined : Number(status);
    const modelType = type.startsWith('model:') ? type.slice('model:'.length) : undefined;
    const accesses = useResource(JSON.stringify([actor, fileSourceId, revision]), signal =>
        fetchAccesses(fileSourceId ? { sourceType: 'file', fileSourceId } : undefined, signal), !modelSourceId || Boolean(fileSourceId));
    const models = useResource(JSON.stringify([actor, modelSourceId, type, statusFilter, revision]), async signal => {
        const query = { datasourceId: modelSourceId, modelType, status: statusFilter, pageSize: 100 };
        const first = await fetchModels({ ...query, pageNum: 1 }, signal);
        const records = [...first.records];
        // 汇总所有匹配的模型后，与接入一起排序和分页。
        for (let pageNum = 2; (pageNum - 1) * query.pageSize < first.total; pageNum++) {
            const next = await fetchModels({ ...query, pageNum }, signal);
            records.push(...next.records);
        }
        return records;
    }, type === 'all' || Boolean(modelType));
    const codes = new Set<string>(), duplicates = new Set<string>();
    const matching: Dataset[] = [];
    const matchesSearch = (name: string, code?: string) =>
        name.toLowerCase().includes(keyword) || Boolean(code?.toLowerCase().includes(keyword));
    for (const item of accesses.data ?? []) {
        if (codes.has(item.accessCode)) duplicates.add(item.accessCode);
        codes.add(item.accessCode);
        const dataset = { kind: 'access' as const, value: item };
        if ((type === 'all' || type === datasetTypeKey(dataset)) &&
            (statusFilter === undefined || statusFilter === Number(item.status === 1)) &&
            matchesSearch(datasetName(dataset), item.accessCode)) matching.push(dataset);
    }
    for (const value of models.data ?? []) {
        if (matchesSearch(value.modelName, value.modelCode)) matching.push({ kind: 'model', value });
    }
    if (sort) {
        const direction = sort.direction === 'ascending' ? 1 : -1;
        matching.sort((left, right) => direction * compareDatasets(left, right, sort.field));
    }
    const loading = accesses.loading || models.loading;
    const ready = !loading && !accesses.error && !models.error;
    const filtered = Boolean(term) || type !== 'all' || status !== 'all';
    useEffect(() => { tableScroll.current?.scrollTo({ top: 0 }); }, [search, type, status, sort, page, pageSize]);
    const changeSort = (field: SortField) => {
        setSort(current => {
            if (current?.field !== field) return { field, direction: 'ascending' };
            return current.direction === 'ascending' ? { field, direction: 'descending' } : undefined;
        });
        setPage(1);
    };
    function results(rows: Dataset[], columns: CategoryColumns) {
        const total = rows.length, pages = Math.max(1, Math.ceil(total / pageSize)), current = Math.min(page, pages);
        const start = (current - 1) * pageSize, items = rows.slice(start, start + pageSize);
        return <>
        {accesses.error && <p className="form-error" role="alert">接入读取失败 {accesses.error} <Button size="sm" onClick={accesses.reload}>重试</Button></p>}
        {models.error && <p className="form-error" role="alert">模型读取失败 {models.error} <Button size="sm" onClick={models.reload}>重试</Button></p>}
        {loading && <Spinner showLabel label="读取数据集" />}
        {!loading && items.length > 0 ? <div className="access-table-scroll" ref={tableScroll}><table className="project-table"><thead><tr>
            {columns.selectPage && <th scope="col" className="dataset-category-check">{columns.selectPage(items)}</th>}
            {sortColumns.filter(column => !enabledOnly || column.field !== 'status').map(({ field, label }) => {
                const direction = sort?.field === field ? sort.direction : undefined;
                const SortIcon = direction === 'ascending' ? ArrowUp : direction === 'descending' ? ArrowDown : ChevronsUpDown;
                return <th key={field} scope="col" aria-sort={direction}>
                    <Button size="sm" variant="ghost" className="dataset-sort-button" aria-label={`按${label}排序`} onClick={() => changeSort(field)}>
                        {label}<SortIcon size={14} aria-hidden="true" />
                    </Button>
                </th>;
            })}<th scope="col">分类路径</th><th scope="col">操作</th>
        </tr></thead><tbody>{items.map(item => <tr key={item.kind + ':' + item.value.id} {...columns.rowProps?.(item)}>
            {columns.select && <td>{columns.select(item)}</td>}
            <td>{renderName ? renderName(item) : datasetName(item)}<small className="access-code">{item.kind === 'model' ? item.value.modelCode : item.value.accessCode}</small></td>
            <td>{datasetType(item)}</td>{!enabledOnly && <td>{item.value.status === 1 ? '已启用' : '已禁用'}</td>}
            <td title={columns.path(item)}>{columns.path(item)}</td>
            <td>{renderAction(item, item.kind === 'access' && duplicates.has(item.value.accessCode), columns.transferActions?.(item))}</td>
        </tr>)}</tbody></table></div> : ready && <EmptyState title={filtered ? '没有匹配的数据集' : enabledOnly ? '没有可绑定的数据集' : '暂无数据集'} />}
        <footer className="workspace-list-pagination"><span role="status">{ready && '共 ' + total + ' 个数据集'}</span>
            <div>
                <Select label="每页数据集条数" value={String(pageSize)} options={pageSizeOptions} onValueChange={value => { setPageSize(Number(value)); setPage(1); }} />
                {pages > 1 && <><Button size="sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>上一页</Button>
                    <span>第 {current} 页</span><Button size="sm" disabled={!ready || current >= pages} onClick={() => setPage(current + 1)}>下一页</Button></>}
            </div>
        </footer>
        </>;
    }
    return <CategoryBrowser items={matching} management={management} ready={ready} changePage={() => {
        setPage(1);
        tableScroll.current?.scrollTo({ top: 0 });
    }} toolbar={deleteAction =>
        <div className="workspace-list-toolbar access-filter-bar dataset-directory-toolbar">
            <div className="search-field"><Search size={15} /><Input aria-label="搜索数据集" placeholder="搜索数据集名称或编码…" data-staged-draft-ignore
                value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></div>
            <Select label="筛选数据集类型" value={type} options={typeOptions} onValueChange={value => { setType(value); setPage(1); }} />
            {!enabledOnly && <Select label="筛选数据集状态" value={status} options={statusOptions} onValueChange={value => { setStatus(value); setPage(1); }} />}
            {(deleteAction || actions) && <div className="workspace-list-actions">{deleteAction}{actions}</div>}
        </div>
    }>{results}</CategoryBrowser>;
}
