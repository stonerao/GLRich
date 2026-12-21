import { useState } from 'react';
import { walkComponents, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import { FieldRow, Select, ValueField } from '@w3d/ui';
import { DraftCode } from '../../DraftCode';
import { setupCustomCodeEditor } from './context';
import { customCodeTemplates } from './templates';

export function CustomCodeSettings({ config, document, label, disabled, pending, change }: { config: DataRecord; document: ScreenDocument; label: string; disabled: boolean; pending: (id: string, value: boolean) => void; change: (patch: DataRecord) => void }) {
    const [targetId, setTargetId] = useState(''), [sceneId, setSceneId] = useState('');
    const components = [...walkComponents(document.componentList)], options = components.map(item => ({ value: item.id, label: String(item.chartConfig?.title || item.key || item.id) + ' · ' + item.id }));
    const scenes = components.filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor').map(item => ({ value: item.id, label: String(item.chartConfig?.title || item.id) + ' · ' + item.id }));
    const target = components.find(item => item.id === targetId), scene = scenes.find(item => item.value === sceneId);
    return <section className="blueprint-fields" aria-label="自定义代码动作配置">
        <FieldRow label="模板目标组件"><Select label="模板目标组件" options={options} value={targetId} placeholder="选择需要引用的组件" disabled={disabled} onValueChange={setTargetId} /></FieldRow>
        <FieldRow label="模板三维组件"><Select label="模板三维组件" options={scenes} value={sceneId} placeholder="选择三维场景组件" disabled={disabled || !scenes.length} onValueChange={setSceneId} /></FieldRow>
        <DraftCode label={label + '函数'} language="javascript" value={config.code} templates={customCodeTemplates(target?.id || '', scene?.value || '')} editorSetup={setupCustomCodeEditor} disabled={disabled} pending={pending} change={code => change({ code })} allowExpand
            ai={{ block: 'blueprintAction', references: { component: target?.id, scene: scene?.value } }} />
        <FieldRow label="异步函数标记"><ValueField definition={{ label: '异步函数标记', kind: 'boolean' }} value={config.async ?? false} disabled={disabled} onValueCommit={async => change({ async })} /></FieldRow>
    </section>;
}
