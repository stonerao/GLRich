import { useOptionSettingsAI } from '../ai-settings/useOptionSettingsAI';
import { customInstanceFields } from '../ai-settings/fields';
import { lazy, Suspense, useState } from 'react';
import { findComponentById, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FieldRow, Select, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import { MapFields, TypedValue } from '../data/Fields';
import { ChartFields } from '../charts/Fields';
import { color, number } from '../charts/schema';
import { ScaledPreview, SettingsPreview } from '../charts/ScaledPreview';
import { useComponentPreview } from '../data/provider';
import type { ScreenInspectorProps } from '../types';
import { readToken } from '../../../api/client';
import { CustomComponentRenderer } from './Renderer';
import { CustomPropertyFields } from './Properties';
import { commitCustomOptions } from './commit';
import { CustomMigrationDialog } from './MigrationDialog';
import { legacyCustomInstance } from './migration';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import './style.css';

const CustomLibraryDialog = lazy(() => import('../../../features/custom-components/Library').then(module => ({ default: module.CustomLibraryDialog })));

function CustomDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState(() => structuredClone(component.option)), [tab, setTab] = useState('data'), [raw, setRaw] = useState<Record<string, string>>({}), [error, setError] = useState('');
    const markDraftInput = useStagedDraftRegistration(Object.keys(raw).length > 0 || JSON.stringify(option) !== JSON.stringify(base.option), close);
    const edit = (update: (value: DataRecord) => void) => { setOption(before => { const next = structuredClone(before); update(next); return next; }); setError(''); }, preview = useComponentPreview({ ...component, option }), manifest = record(option.manifest);
    const source = (key: string, label: string, json = false) => <section className="custom-section"><h3>{label}</h3><Textarea aria-label={label} rows={key === 'script' ? 16 : 8} value={raw[key] ?? (json ? JSON.stringify(option[key], null, 2) : String(option[key] ?? ''))} onChange={event => setRaw(before => ({ ...before, [key]: event.target.value }))} />{Object.hasOwn(raw, key) && <div className="custom-actions"><Button onClick={() => setRaw(before => { const next = { ...before }; delete next[key]; return next; })}>放弃{label}</Button><Button onClick={() => { try { const value: unknown = json ? JSON.parse(raw[key]) : raw[key]; if (key === 'manifest' && (!value || typeof value !== 'object' || Array.isArray(value))) throw Error('Manifest 必须为对象'); edit(draft => { draft[key] = value; }); setRaw(before => { const next = { ...before }; delete next[key]; return next; }); } catch (reason) { setError(reason instanceof Error ? reason.message : '配置无效'); } }}>应用{label}到预览</Button></div>}</section>;
    const ai = useOptionSettingsAI({ component, session, disabled, area: '自定义组件 · ' + tab, option, update: setOption, staticData: true, extraFields: customInstanceFields, blockedReason: Object.keys(raw).length ? '请先应用或取消当前 JSON 或源码编辑。' : undefined });
    return <DialogContent className="custom-settings-dialog" title="自定义组件设置" headerActions={ai.action} onInputCapture={markDraftInput} description="修改当前画布实例的数据、外观与源码，确认后可整体撤销。">{ai.panel}<fieldset disabled={disabled}><div className="custom-settings-columns screen-settings-preview-layout"><SettingsPreview className="custom-preview"><div className="custom-scaled-preview" style={{ aspectRatio: component.attr.w / component.attr.h }}><ScaledPreview width={component.attr.w} height={component.attr.h} background="#101923"><CustomComponentRenderer component={preview.component} editing previewing /></ScaledPreview></div><p className="muted">预览内的取值、事件和变量操作只作用于预览。</p><p className="muted">组件：{String(option.componentName || '未命名')} · ID：{String(option.componentId || '未关联组件库')}</p></SettingsPreview>
        <Tabs className="custom-editor" value={tab} onValueChange={setTab}><TabsList aria-label="自定义组件设置"><TabsTrigger value="data">数据与属性</TabsTrigger><TabsTrigger value="style">外观</TabsTrigger><TabsTrigger value="source">实例源码</TabsTrigger><TabsTrigger value="manifest">能力声明</TabsTrigger></TabsList><div className="custom-settings-fields">
            <TabsContent value="data"><section className="custom-section"><h3>静态数据</h3>{option.dataset && typeof option.dataset === 'object' && !Array.isArray(option.dataset) ? <MapFields label="数据字段" value={option.dataset} change={dataset => edit(draft => { draft.dataset = dataset; })} /> : <TypedValue label="静态数据" value={option.dataset} change={dataset => edit(draft => { draft.dataset = dataset; })} />}<Button onClick={() => edit(draft => { draft.dataset = {}; })}>重置静态数据</Button></section>{source('dataset', '静态数据 JSON', true)}<CustomPropertyFields option={option} edit={edit} /></TabsContent>
            <TabsContent value="style"><ChartFields option={option} edit={edit} fields={[color('backgroundColor', '背景色', 'transparent'), number('borderWidth', '边框宽度', 0, 0, 20), color('borderColor', '边框颜色', '#ffffff'), number('borderRadius', '边框圆角', 0, 0, 100), number('paddingX', '水平内边距', 0, 0, 100), number('paddingY', '垂直内边距', 0, 0, 100)]} /></TabsContent>
            <TabsContent value="source"><p className="muted">修改只保存到当前实例。React 支持 JSX / TSX 和 react、echarts、@w3d/ui 静态导入；TSX 仅转换语法，不做类型检查。已有 Vue 内容保留兼容。平台图片可通过 await ctx.resolveImage(图片地址) 读取。</p><FieldRow label="运行方式"><Select label="自定义组件运行方式" value={String(manifest.framework || 'auto')} options={[{ value: 'auto', label: '识别历史内容' }, { value: 'react', label: 'React' }, { value: 'vue', label: '历史 Vue 内容' }]} onValueChange={value => edit(draft => { const next = { ...record(draft.manifest) }; if (value === 'auto') delete next.framework; else next.framework = value; draft.manifest = next; })} /></FieldRow>{source('template', '模板')}{source('script', '脚本')}{source('style', '组件样式')}</TabsContent>
            <TabsContent value="manifest"><p className="muted">事件、视觉通道和属性来自当前能力声明。</p>{source('manifest', 'Manifest JSON', true)}</TabsContent>
        </div></Tabs></div></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<div className="custom-dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => { try { if (Object.keys(raw).length) throw Error('请先应用或放弃未完成的输入'); commitCustomOptions(session, base, option, actor); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : '修改组件失败'); } }}>确认修改</Button></div></DialogContent>;
}
export function CustomComponentInspector(props: ScreenInspectorProps) {
    const [open, setOpen] = useState(false), [library, setLibrary] = useState(false), [migration, setMigration] = useState<ScreenComponent>();
    const componentId = String(props.component.option.componentId || '');
    const openMigration = () => setMigration(findComponentById(props.session.getSnapshot().document, props.component.id));
    return <>
        <Button disabled={props.disabled} onClick={() => setOpen(true)}>打开自定义组件设置</Button>
        <Button disabled={props.disabled || !componentId} onClick={() => setLibrary(true)}>编辑组件库源码</Button>
        {legacyCustomInstance(props.component) && <Button disabled={props.disabled} onClick={openMigration}>替换为 React 组件</Button>}
        <Dialog open={open} onOpenChange={setOpen}>{open && <CustomDialog {...props} close={() => setOpen(false)} />}</Dialog>
        {migration?.id === props.component.id && <CustomMigrationDialog base={migration} session={props.session} disabled={props.disabled} close={() => setMigration(undefined)} />}
        {library && <Suspense fallback={<p className="muted">加载组件库…</p>}><CustomLibraryDialog session={props.session} initialEditId={componentId} close={() => setLibrary(false)} /></Suspense>}
    </>;
}
