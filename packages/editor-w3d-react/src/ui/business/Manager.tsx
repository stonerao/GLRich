import { useId, useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input, Select, Tabs, TabsList, TabsTrigger, TabsContent, Textarea } from '@w3d/ui';
import { createAluminaBusinessRuntime } from '@w3d/industrial/alumina';
import { industrialBusinessRuntimeSchema } from '@w3d/contracts/schemas';
import { validateBusinessRuntime, type BusinessRuntimeConfig, type W3DSession } from '../../core/index.js';
import { businessError, businessScenarios, businessSections, businessSectionText, prepareBusinessDraft, type BusinessSection } from './model.js';

export function BusinessManager({ session, onClose, returnFocus }: { session: W3DSession; onClose(): void; returnFocus?: HTMLElement | null }) {
    const id = useId();
    const [baseline, setBaseline] = useState(() => session.getSnapshot().document.businessRuntime ?? null);
    const [draft, setDraft] = useState<BusinessRuntimeConfig | null>(() => baseline ? structuredClone(baseline) as BusinessRuntimeConfig : null);
    const [text, setText] = useState(() => draft ? businessSectionText(draft) : null);
    const [error, setError] = useState(''), [notice, setNotice] = useState('');
    const reset = (config: BusinessRuntimeConfig) => { setDraft(config); setText(businessSectionText(config)); };
    const initialize = () => { reset(industrialBusinessRuntimeSchema.parse(createAluminaBusinessRuntime())); setError(''); setNotice('已载入默认配置。检查并应用后，再保存项目。'); };
    const run = (apply: boolean) => {
        if (!draft || !text) return;
        try {
            const value = prepareBusinessDraft(draft, text);
            if (apply) {
                session.execute({ type: 'update_business_runtime', config: value, expected: baseline });
                const config = session.getSnapshot().document.businessRuntime as BusinessRuntimeConfig;
                setBaseline(config); reset(structuredClone(config)); setNotice('已应用。请保存项目；已有业务会话仍保留原配置。');
            } else {
                const config = validateBusinessRuntime(value);
                setNotice(`配置有效：${config.objects.length} 个对象、${config.routes.length} 条路线。`);
            }
            setError('');
        } catch (reason) { setError(businessError(reason)); setNotice(''); }
    };
    const update = (patch: Partial<BusinessRuntimeConfig>) => { if (draft) setDraft({ ...draft, ...patch }); };
    const duration = (domain: 'operations' | 'production', value: number) => { if (draft) update({ timeDomains: { ...draft.timeDomains, [domain]: { ...draft.timeDomains[domain], durationSeconds: value } } }); };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="业务与时间" description="配置场景的运行时间、对象、路线与业务规则。应用后会重建编辑态演示，保存项目后生效于新业务会话。" className="w3dr-business-dialog" onInteractOutside={event => event.preventDefault()} onCloseAutoFocus={event => { if (returnFocus?.isConnected) { event.preventDefault(); returnFocus.focus(); } }}>
        <div className="w3dr-business-manager" onKeyDown={event => { if (event.ctrlKey && event.key === 'Enter') { event.preventDefault(); run(true); } }}>
            {draft && text ? <>
                <div className="w3dr-business-summary" aria-label="配置规模"><span>{draft.objects.length} 个对象</span><span>{draft.routes.length} 条路线</span><span>{draft.processes.length} 个工序</span><span>{draft.enabled ? '启用业务运行' : '业务运行已停用'}</span></div>
                <Tabs defaultValue="general"><TabsList aria-label="业务配置分类"><TabsTrigger value="general">时间与情景</TabsTrigger>{businessSections.map(section => <TabsTrigger key={section.key} value={section.key}>{section.label}</TabsTrigger>)}</TabsList>
                    <TabsContent value="general" className="w3dr-business-form">
                        <label className="w3dr-project-setting-toggle"><Checkbox checked={draft.enabled} onCheckedChange={value => update({ enabled: value === true })} />启用业务与时间运行</label>
                        <FieldRow label="配置版本"><Input aria-label="配置版本" value={draft.configVersion ?? ''} onChange={event => update({ configVersion: event.target.value.trim() })} /></FieldRow>
                        <FieldRow label="业务时区"><Input aria-label="业务时区" value={draft.businessTimeZone} placeholder="Asia/Shanghai" onChange={event => update({ businessTimeZone: event.target.value.trim() })} /></FieldRow>
                        <div className="w3dr-business-columns"><FieldRow label="运行时长（秒）"><Input type="number" min={1} aria-label="运行时长（秒）" value={draft.timeDomains.operations.durationSeconds} onChange={event => duration('operations', Number(event.target.value))} /></FieldRow><FieldRow label="讲解时长（秒）"><Input type="number" min={1} aria-label="讲解时长（秒）" value={draft.timeDomains.production.durationSeconds} onChange={event => duration('production', Number(event.target.value))} /></FieldRow></div>
                        <fieldset className="w3dr-business-rates"><legend>可用运行倍速</legend>{([1, 5, 20] as const).map(rate => <label key={rate} className="w3dr-project-setting-toggle"><Checkbox checked={draft.timeDomains.operations.rates.includes(rate)} onCheckedChange={checked => update({ timeDomains: { ...draft.timeDomains, operations: { ...draft.timeDomains.operations, rates: checked === true ? [...draft.timeDomains.operations.rates, rate] : draft.timeDomains.operations.rates.filter(value => value !== rate) } } })} />{rate} 倍</label>)}</fieldset>
                        <div className="w3dr-business-columns"><FieldRow label="默认运行情景"><Select label="默认运行情景" value={draft.defaults.operationsScenario} options={[{ value: 'normal', label: '日常运行' }, { value: 'incident', label: '异常演示' }]} onValueChange={value => update({ defaults: { ...draft.defaults, operationsScenario: value as BusinessRuntimeConfig['defaults']['operationsScenario'] } })} /></FieldRow><FieldRow label="默认工序情景"><Select label="默认工序情景" value={draft.defaults.businessScenario} options={businessScenarios} onValueChange={value => update({ defaults: { ...draft.defaults, businessScenario: value as BusinessRuntimeConfig['defaults']['businessScenario'] } })} /></FieldRow></div>
                    </TabsContent>
                    {businessSections.map(section => <TabsContent key={section.key} value={section.key} className="w3dr-business-form"><p id={id + '-help-' + section.key} className="w3dr-property-message">{section.description}</p><label htmlFor={id + '-' + section.key}>{section.label}配置</label><Textarea id={id + '-' + section.key} aria-describedby={id + '-help-' + section.key} spellCheck={false} wrap="off" value={text[section.key]} onChange={event => setText({ ...text, [section.key as BusinessSection]: event.target.value })} /></TabsContent>)}
                </Tabs>
                {error ? <p role="alert" className="w3dr-error">{error}</p> : notice && <p role="status" className="w3dr-property-message">{notice}</p>}
                <div className="w3dr-dialog-actions"><Button onClick={() => run(false)}>检查配置</Button><Button variant="primary" onClick={() => run(true)}>应用到当前项目</Button></div>
            </> : <><p className="w3dr-property-message">当前项目未配置业务运行。载入的铝厂默认配置来自已核对的源项目；模型、素材与组件引用仍需在场景中绑定。</p><Button variant="primary" onClick={initialize}>载入铝厂业务配置</Button></>}
        </div>
    </DialogContent></Dialog>;
}
