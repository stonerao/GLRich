import { useState } from 'react';
import { findComponentById } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import type { EditOption } from '../../charts/Fields';
import { FieldChecklist } from '../../charts/analysis/fields-ui';
import { usePageNavigation } from './Context';
import { navigationButtonLabel, navigationButtons } from './configuration';
import { ButtonNavigationSettings } from './ButtonSettings';
import { PageNavigationSettings } from './PageSettings';

export const navigationManagedFields = (key?: string) => key === 'InputsNavigation' ? ['buttonComponentIds', 'buttonMappings', 'activeComponentId', 'autoPlayInterval'] : key === 'PageNav' ? ['selectedPageIds', 'selectedFolderIds'] : [];
export function NavigationSettings({ component, session, disabled }: ScreenInspectorProps) {
    const navigation = usePageNavigation(), [error, setError] = useState(''), option = component.option, kind = component.key || component.chartConfig?.key, selectedIds = (key: string) => Array.isArray(option[key]) ? option[key].map(String) : [];
    const update: EditOption = change => {
        try {
            session.execute({ label: '修改页面导航配置' }, document => {
                const target = findComponentById(document, component.id); if (!target) throw new Error('导航组件已不存在');
                const before = JSON.stringify([target.option.buttonComponentIds, target.option.activeComponentId]);
                change(target.option);
                if (kind === 'InputsNavigation' && before !== JSON.stringify([target.option.buttonComponentIds, target.option.activeComponentId])) {
                    const ids = Array.isArray(target.option.buttonComponentIds) ? target.option.buttonComponentIds.map(String) : []; if (!ids.includes(String(target.option.activeComponentId || ''))) target.option.activeComponentId = '';
                    for (const id of ids) { const button = findComponentById(document, id); if (button) button.option = { ...button.option, active: id === target.option.activeComponentId, toggleOnClick: false }; }
                }
            }); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '导航配置修改失败'); }
    };
    const checklist = (field: string, label: string, options: { value: string; label: string }[]) => {
        const values = selectedIds(field), items = [...options, ...values.filter(value => !options.some(item => item.value === value)).map(value => ({ value, label: '已失效的引用：' + value }))];
        return <FieldChecklist label={label} value={values} options={items.map(item => ({ ...item, disabled }))} onChange={value => update(draft => { draft[field] = value; })} />;
    };
    const pages = navigation?.project.pages || [], folders = navigation?.project.pageFolders || [];
    if (kind === 'PageNav') return <fieldset disabled={disabled}><PageNavigationSettings option={option} edit={update}>
        {option.sourceMode === 'manualPages' && checklist('selectedPageIds', '页面范围', pages.map(page => ({ value: page.id, label: page.pageName })))}
        {option.sourceMode === 'folders' && checklist('selectedFolderIds', '文件夹范围', folders.map(folder => ({ value: folder.id, label: folder.name })))}
        {!navigation && <p className="muted">请在项目编辑器中选择页面与文件夹。</p>}</PageNavigationSettings>{error && <p className="form-error" role="alert">{error}</p>}</fieldset>;
    if (kind !== 'InputsNavigation') return null;
    const buttons = navigationButtons(session.getSnapshot().document.componentList, component);
    return <fieldset disabled={disabled}><ButtonNavigationSettings option={option} edit={update} buttons={buttons} pages={pages}>
        {checklist('buttonComponentIds', '关联按钮', buttons.map(button => ({ value: button.id, label: navigationButtonLabel(button) })))}
    </ButtonNavigationSettings>{error && <p className="form-error" role="alert">{error}</p>}</fieldset>;
}
