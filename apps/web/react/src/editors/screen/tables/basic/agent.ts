import { record, type ScreenComponent } from '@w3d/screen-core';
import { legacyFieldValue } from '@w3d/screen-core/data';
import { tableData } from '../model';
import { tableColumnTitle } from './cell-render';
import { basicColumnLayout } from './column-layout';
import { basicColumnTitle } from './column-titles';
import { basicHeaderRows } from './columns';

export function resolveBasicColumn(component: ScreenComponent, reference: string, dataColumnOnly = false) {
    const query = reference.trim().toLocaleLowerCase();
    if (!query) throw new Error('请指定表格列名称');
    const data = tableData(component, [], legacyFieldValue), configured = record(component.option.dataset).dimensions, titles = record(component.option.columnTitles);
    const headers = basicHeaderRows(Array.isArray(configured) ? configured : [], data.columns, data.dimensionMetadata).flat();
    const columns = data.columns.map((column, index) => {
        const dimension = basicColumnLayout(column.key, data.dimensionMetadata[index], component.option.columnLayout), cell = headers.find(item => item.kind === 'leaf' && item.index === index);
        const title = basicColumnTitle(column.key, column.title, titles), overridden = Object.hasOwn(titles, column.key) && typeof titles[column.key] === 'string';
        return { ...column, title: tableColumnTitle(dimension, title, overridden, cell?.topLevel ?? true, component.option.align).text };
    });
    const matches = (exact: boolean) => columns.filter(column => [column.key, column.title].some(value => {
        const text = String(value).trim().toLocaleLowerCase();
        return exact ? text === query : text.includes(query);
    }));
    const exact = matches(true), found = exact.length ? exact : matches(false);
    if (found.length !== 1) throw new Error(found.length
        ? '匹配到多个表格列，请明确名称：' + found.map(column => `${column.title}（${column.key}）`).join('、')
        : '未找到表格列，请确认当前数据或字段映射已加载');
    if (dataColumnOnly && ['selection', 'expand'].includes(String(data.dimensionMetadata[columns.indexOf(found[0])].type))) throw new Error('选择列和展开列不能设置单元格显示方式');
    return found[0].key;
}
