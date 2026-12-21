import { useState, type ReactNode } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { EmptyState, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { DatasetGrid, DatasetPager } from './Grid';
import { JsonTree } from './JsonTree';
import { namesOf, pageSize } from './values';

export function DatasetView({ rows, sourceRows, primaryKey, origins, disabled, change, blueprintContent }: {
    rows: DataRecord[]; sourceRows: DataRecord[]; primaryKey: string; origins: Map<string, string[]>;
    disabled?: boolean; change: (rows: DataRecord[]) => void;
    blueprintContent: ReactNode;
}) {
    const [jsonPage, setJsonPage] = useState(1);
    const fields = [...new Set([primaryKey, ...namesOf(rows), ...namesOf(sourceRows)])];
    const page = Math.min(jsonPage, Math.max(1, Math.ceil(rows.length / pageSize)));
    const start = (page - 1) * pageSize;
    const sourceKeys = new Set(sourceRows.map(item => item[primaryKey]));
    return <Tabs defaultValue="table">
        <TabsList aria-label="结果显示格式">
            <TabsTrigger value="table">表格</TabsTrigger>
            <TabsTrigger value="json">JSON</TabsTrigger>
            <TabsTrigger value="blueprint">数据蓝图</TabsTrigger>
        </TabsList>
        <TabsContent value="table">
            <DatasetGrid rows={rows} sourceRows={sourceRows} fields={fields} primaryKey={primaryKey}
                origins={origins} disabled={disabled} change={change} />
        </TabsContent>
        <TabsContent value="json">
            {!rows.length && <EmptyState title="当前没有记录" />}
            {rows.slice(start, start + pageSize).map((row, i) => <details className="access-json-node" key={start + i}>
                <summary>第 {start + i + 1} 行 · <code>{String(row[primaryKey] ?? '')}</code></summary>
                <div className="access-json-children">{fields.map(field => <JsonTree key={field} name={field}
                    disabled={disabled || (field === primaryKey && sourceKeys.has(row[primaryKey]))} value={row[field]}
                    change={value => change(rows.map((item, at) => start + i === at ? { ...item, [field]: value } : item))} />)}</div>
            </details>)}
            <DatasetPager page={page} total={rows.length} setPage={setJsonPage} />
        </TabsContent>
        <TabsContent value="blueprint">
            <p className="muted">拆分运行结果中的字段</p>
            {blueprintContent}
        </TabsContent>
    </Tabs>;
}
