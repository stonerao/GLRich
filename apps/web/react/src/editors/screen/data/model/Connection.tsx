import { useEffect, useMemo } from 'react';
import { datasetRows, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import { useRequestPreview } from '../preview/useRequestPreview';

export function ModelConnectionTest({ component, config, disabled, onFields }: {
    component: ScreenComponent;
    config: DataRecord;
    disabled?: boolean;
    onFields: (fields: DataRecord[]) => void;
}) {
    const preview = useRequestPreview({
        ...component,
        filter: '',
        request: {
            ...record(component.request),
            requestDataType: 3,
            dataTransformConfig: undefined,
            dataModelConfig: { ...config, completeResult: false, useCache: false, pagination: { page: 1, pageSize: 10, countTotal: false } }
        }
    });
    const fields = useMemo(() => {
        const outer = record(preview.result?.response), response = Object.hasOwn(outer, 'data') ? record(outer.data) : outer, dataset = record(preview.result?.data);
        const columns = Array.isArray(response.columns) ? response.columns : [];
        if (columns.length) return columns.map(record).map(column => ({
            ...column,
            fieldName: String(column.field ?? column.fieldName ?? ''),
            fieldAlias: /^c\d+$/i.test(String(column.alias || '')) ? String(column.field ?? column.fieldName ?? '') : String(column.alias ?? column.fieldAlias ?? column.field ?? ''),
            dataType: column.dataType ?? column.fieldType
        })).filter(field => field.fieldName);
        return (Array.isArray(dataset.dimensions) ? dataset.dimensions : []).map(value => ({ fieldName: value && typeof value === 'object' ? String(record(value).name ?? record(value).key ?? '') : String(value ?? '') })).filter(field => field.fieldName);
    }, [preview.result]);
    useEffect(() => {
        if (fields.length) onFields(fields);
    }, [fields, onFields]);
    const rows = datasetRows(preview.result?.data, true).rows.slice(0, 10);
    return (
        <section className="screen-request-section" aria-label="模型连接测试">
            <div className="screen-template-actions">
                <Button variant="secondary" disabled={disabled || preview.loading || !config.modelId} onClick={() => { void preview.send(); }}>测试模型连接</Button>
                {preview.loading && <Button variant="ghost" onClick={preview.cancel}>取消模型测试</Button>}
            </div>
            <p className="muted">使用当前参数、筛选和排序，最多预览 10 行。</p>
            {preview.loading && <p role="status">正在测试模型连接…</p>}
            {preview.error && <p role="alert" className="form-error">{preview.error}</p>}
            {preview.result && !preview.error && <>
                <p role="status">模型连接正常 · {rows.length} 行 · {fields.length} 列</p>
                <div className="screen-model-connection-preview">
                    <table className="screen-mapping-table" aria-label="模型测试数据">
                        <thead><tr>{fields.map(field => <th scope="col" key={field.fieldName}>{String('fieldAlias' in field ? field.fieldAlias : field.fieldName)}</th>)}</tr></thead>
                        <tbody>{rows.map((row, index) => <tr key={index}>{fields.map(field => {
                            const value = row[field.fieldName];
                            return <td key={field.fieldName}>{value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value)}</td>;
                        })}</tr>)}</tbody>
                    </table>
                    {!rows.length && <p className="muted">当前查询没有数据。</p>}
                </div>
            </>}
        </section>
    );
}
