import { FieldRow, Select } from '@w3d/ui';
import { findComponentById, record, writePath, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { ChartFields, ChartSection } from '../../../charts/Fields';
import { color, number, select } from '../../../charts/schema';
import { usePageControlContext } from '../../../data/provider';
import { tableComponent } from '../../defaults';
import { GuardedInput, sameEditSnapshot } from '../GuardedInput';
import { headerEditSnapshot, missingEditSnapshot, type OptionEdit } from '../column-edit';
import { legacyHeader, setLegacyHeader } from './headers';

export function LegacySettings({ component, session, edit, pending }: { component: ScreenComponent; session: ScreenSession; edit: OptionEdit; pending?(field: string, active: boolean): void }) {
    const option = component.option, context = usePageControlContext(), global = context?.document.requestGlobalConfig ?? session.getSnapshot().document.requestGlobalConfig;
    const dimensions = record(option.dataset).dimensions, pageSize = record(option.pagination).pageSize;
    const rendered = headerEditSnapshot(component, global);
    const live = () => {
        const document = session.getSnapshot().document, saved = findComponentById(document, component.id);
        if (!saved || (saved.key || saved.chartConfig?.key) !== 'TablesBasic') return null;
        const current = tableComponent(saved);
        return { component: current, snapshot: headerEditSnapshot(current, document.requestGlobalConfig) };
    };
    const pageSizes = [2, 5, 10, 15, 30].map(value => ({ value: String(value), label: String(value) }));
    if (pageSize !== null && pageSize !== undefined && !pageSizes.some(item => item.value === String(pageSize))) pageSizes.push({ value: String(pageSize), label: '当前：' + String(pageSize) });
    const visible: [string, string][] = [['on', '显示'], ['off', '不显示']], divisions: [string, string][] = [['off', '显示'], ['on', '不显示']];
    return <ChartSection title="表格设置">
        <ChartFields option={option} edit={edit} fields={[
            select('align', '对齐方式', [['left', '靠左'], ['center', '居中'], ['right', '靠右']]),
            { ...number('pagination.page', '默认页码', 1), nullable: true }
        ]} />
        <FieldRow label="每页条数"><Select label="每页条数" value={String(pageSize ?? '')} placeholder="请选择" options={pageSizes} onValueChange={value => edit(draft => writePath(draft, ['pagination', 'pageSize'], Number(value)))} /></FieldRow>
        <FieldRow label="表头名称"><GuardedInput label="表头名称" value={legacyHeader(option)} rendered={rendered} current={() => live()?.snapshot || missingEditSnapshot}
            disabled={!Array.isArray(dimensions) || !dimensions.length} pending={active => pending?.('header', active)} placeholder="按英文逗号分隔" commit={(value, expected) => {
                const state = live();
                if (!state?.snapshot.available) return { message: '当前表格没有可编辑的表头，输入已保留。', retry: true };
                if (!sameEditSnapshot(expected, state.snapshot)) return { message: '表头或数据来源已变化，请核对当前值。', retry: true };
                if (legacyHeader(state.component.option) === value) return null;
                return edit(draft => setLegacyHeader(draft, value)) === false ? { message: '当前页面未接受修改，请检查页面状态后重试。', retry: true } : null;
            }} /></FieldRow>
        <ChartFields option={option} edit={edit} fields={[
            select('style.border', '显示边框', visible), select('style.bottomBordered', '底部边框', visible),
            select('style.singleLine', '列分割线', divisions), select('style.singleColumn', '行分割线', divisions),
            select('style.striped', '斑马条纹', visible), { ...number('style.fontSize', '字体大小', 16, 12), nullable: true },
            { ...number('style.borderWidth', '边框宽度', 0, 0), nullable: true }, { ...color('style.borderColor', '边框颜色', 'black'), solidOnly: true },
            select('style.borderStyle', '边框样式', [['solid', '实线边框'], ['dashed', '虚线边框'], ['dotted', '点状边框'], ['double', '双线边框']]),
            select('inputShow', '表格搜索', [['none', '停用'], ['flex', '启用']])
        ]} />
        <p className="muted">表头按静态顶层顺序修改；分组内字段和远程列标题可在字段与列布局中设置。搜索与分页针对当前已加载记录。</p>
    </ChartSection>;
}
