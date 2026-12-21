import type { ReactNode } from 'react';
import { CommitTextField, FieldRow, NumericField, Select } from '@w3d/ui';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import type { ProjectPage } from '../../../../api/projects';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { toggle } from '../../charts/schema';
import { navigationButtonLabel, setNavigationMappingMode, setNavigationMappingUrl } from './configuration';

export function ButtonNavigationSettings({ option, edit, buttons, pages, children }: { option: DataRecord; edit: EditOption; buttons: ScreenComponent[]; pages: ProjectPage[]; children: ReactNode }) {
    const selected = (Array.isArray(option.buttonComponentIds) ? option.buttonComponentIds : []).map(id => buttons.find(button => button.id === id)).filter((button): button is ScreenComponent => Boolean(button));
    const mappings = Array.isArray(option.buttonMappings) ? option.buttonMappings : [], active = String(option.activeComponentId || '');
    const choices = [{ value: '', label: '未选择' }, ...selected.map((button, index) => ({ value: button.id, label: navigationButtonLabel(button, index) }))];
    if (active && !choices.some(item => item.value === active)) choices.push({ value: active, label: '已失效的按钮 · ' + active });
    return <><ChartSection title="导航配置">{children}<FieldRow label="默认选中"><Select label="默认选中按钮" value={active} options={choices} onValueChange={value => edit(draft => { draft.activeComponentId = value; })} /></FieldRow>
        <ChartFields option={option} edit={edit} fields={[toggle('autoPlay', '自动轮播', false)]} />
        {Boolean(option.autoPlay) && <FieldRow label="轮播间隔（秒）"><NumericField aria-label="导航轮播间隔" value={Number(option.autoPlayInterval || 5000) / 1000} min={1} max={60} step={1} nullable onValueCommit={value => edit(draft => { draft.autoPlayInterval = (value ?? 5) * 1000; })} /></FieldRow>}
    </ChartSection>{selected.length > 0 && <ChartSection title="页面地址映射"><p className="muted">为每个按钮选择页面或输入自定义地址。</p>{selected.map((button, index) => {
        const id = button.id, label = navigationButtonLabel(button, index), current = record(mappings.find(item => record(item).componentId === id)), url = String(current.url || '');
        const options = [{ value: '', label: '无跳转' }, ...pages.map(page => ({ value: page.pageUid || page.id, label: page.pageName || page.id }))];
        if (url && !options.some(item => item.value === url)) options.push({ value: url, label: '自定义 · ' + url });
        return <details key={id}><summary>{label}</summary><FieldRow label="目标页面"><Select label={label + ' 目标页面'} value={url} options={options} onValueChange={value => edit(draft => setNavigationMappingUrl(draft, id, value))} /></FieldRow>
            <FieldRow label="自定义地址"><CommitTextField label={label + ' 自定义地址'} value={url} onValueCommit={value => edit(draft => setNavigationMappingUrl(draft, id, String(value)))} /></FieldRow>
            <FieldRow label="跳转方式"><Select label={label + ' 打开方式'} value={String(current.openMode || 'current')} options={[{ value: 'current', label: '当前窗口' }, { value: 'new', label: '新窗口' }]} onValueChange={value => edit(draft => setNavigationMappingMode(draft, id, value))} /></FieldRow>
        </details>;
    })}</ChartSection>}<details><summary>使用说明</summary><p className="muted">先在画布放置按钮，再关联按钮并设置默认选中。配置页面地址后，点击按钮切换选中状态并跳转。</p></details></>;
}
