import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import type { AgentCustomComponentReference } from '../../api/agent/types';
import { readToken } from '../../api/client';
import { customFramework } from '../../editors/screen/custom/framework';
import { DraftGuard } from '../data/access/DraftGuard';
import { useAction } from '../data/useResource';
import { customAccountRequest, updateCustomComponent } from './api';
import { CustomCodeEditor } from './CodeEditor';
import { ManifestFields } from './ManifestFields';
import { GenerationPanel, useComponentGeneration } from './Generation';
import { CustomPreview, type CustomPreviewHandle } from './Preview';
import { PropertyDefaults } from './PropertyDefaults';
import { canEditCustom, type CustomAuthority } from './permissions';
import { hashCustomSource, hashCustomState, parseManifest, type CustomComponent, type CustomSource } from './source';
import { useAgent, useAgentHost } from '../agent/Provider';
import type { AgentSnapshot } from '@w3d/agent-react/core/types';
import { customEditorHost } from './agent/host';
import { useLibraryPending } from './pending';

const noSubscription = () => () => undefined, idleAgent = () => null;

const agentPrompts: Record<AgentCustomComponentReference['mode'], string> = {
    generate: '请根据我的描述生成自定义组件代码，保留为待审核草稿。',
    repair: '请修复当前自定义组件，结合预览错误生成待审核代码草稿。',
    'migrate-react': '请把当前历史组件迁移到 React，保留数据、交互、样式和能力声明，列出需要人工核对的行为，生成待审核草稿。',
};

export function CustomEditor({ component, authority, close, discardNavigation = close, changed, openRelated }: { component: CustomComponent; authority: CustomAuthority; close: () => void; discardNavigation?: () => void; changed: (value: CustomComponent) => void; openRelated?: (id: string) => void }) {
    const [base, setBase] = useState(component), [actor] = useState(readToken), [draft, setDraft] = useState(component), [manifestText, setManifestText] = useState(JSON.stringify(component.manifest, null, 2)), [manifestPending, setManifestPending] = useState(false), [tab, setTab] = useState(() => customFramework(component) === 'react' && canEditCustom(authority, component) ? 'ai' : 'script');
    const [previewCode, setPreviewCode] = useState<Pick<CustomSource, 'template' | 'script' | 'style'>>(component), [notice, setNotice] = useState(''), [discard, setDiscard] = useState(false), previewRef = useRef<CustomPreviewHandle>(null), action = useAction();
    const generation = useComponentGeneration(actor), [agentGenerated, setAgentGenerated] = useState(false);
    const client = useAgent()?.client, agentState = useSyncExternalStore<AgentSnapshot | null>(client?.subscribe || noSubscription, client?.getSnapshot || idleAgent), [agentPortal, setAgentPortal] = useState<HTMLDivElement | null>(null), [previewError, setPreviewError] = useState(''), mode = useRef<AgentCustomComponentReference['mode']>('generate');
    const [migrationDraft, setMigrationDraft] = useState<CustomComponent | null>(null), preparing = useRef(false);
    const agentBusy = Boolean(agentState?.submitting || agentState?.executing || agentState?.restoring || agentState?.applyingArtifact);
    const busy = action.busy || agentBusy || generation.busy, dirty = JSON.stringify(draft) !== JSON.stringify(base) || manifestPending;
    const pendingChanges = dirty || Boolean(generation.prompt), editable = canEditCustom(authority, base), disabled = !editable || busy, react = customFramework(draft) === 'react';
    const { template, script, style } = draft, previewSource = { template: previewCode.template, script: previewCode.script, style: previewCode.style, manifest: draft.manifest };
    const previewCurrent = template === previewCode.template && script === previewCode.script && style === previewCode.style;
    useEffect(() => {
        if (previewCurrent) return;
        const timer = window.setTimeout(() => setPreviewCode({ template, script, style }), 350);
        return () => window.clearTimeout(timer);
    }, [template, script, style, previewCurrent]);
    useLibraryPending(pendingChanges, busy);
    const requestClose = () => { if (!busy) { if (pendingChanges) setDiscard(true); else close(); } };
    const changeManifest = (manifest: CustomSource['manifest']) => {
        setDraft(before => ({ ...before, manifest }));
        setManifestText(JSON.stringify(manifest, null, 2));
    };
    const source = (): CustomSource => { if (manifestPending) throw Error('请先应用或放弃 Manifest JSON 输入'); return { template: draft.template, script: draft.script, style: draft.style, manifest: draft.manifest }; };
    useAgentHost(customEditorHost({
        id: component.id, actor, current: () => Boolean(agentPortal?.isConnected), editable: () => editable && !action.busy && !generation.busy,
        source, savedSource: () => base,
        saved: saved => {
            setBase(saved); setDraft(before => ({ ...saved, name: before.name, description: before.description }));
            setManifestText(JSON.stringify(saved.manifest, null, 2)); setManifestPending(false); setPreviewCode(saved);
            setNotice('Agent 代码已保存为组件库草稿。发布与画布实例同步需明确操作。'); changed(saved);
        },
        migrated: created => { mode.current = 'generate'; setMigrationDraft(created); changed(created); },
    }, { name: base.name, mode: () => mode.current, previewError: () => previewCurrent ? previewError : '', portalContainer: agentPortal }));
    const prepareAgent = async (value: AgentCustomComponentReference['mode']) => {
        if (!client || preparing.current) return;
        preparing.current = true;
        const previous = mode.current;
        mode.current = value; action.setError('');
        try { await client.prepareCustomComponent(agentPrompts[value]); }
        catch (reason) { mode.current = previous; action.setError(reason instanceof Error ? reason.message : '无法打开 Agent'); }
        finally { preparing.current = false; }
    };
    const generate = () => {
        if (disabled || manifestPending) return;
        generation.generate(next => {
            setDraft(before => ({ ...before, ...next }));
            setManifestText(JSON.stringify(next.manifest, null, 2));
            setPreviewCode(next);
            setAgentGenerated(true);
            setNotice('');
        }, source(), previewCurrent ? previewError : '');
    };
    const save = () => { void action.run(async () => {
        if (!canEditCustom(authority, base) || actor !== readToken()) throw Error('身份或权限已变化，请重新打开组件');
        const code = source(); if (!draft.name.trim()) throw Error('请输入组件名称'); setNotice('');
        const [expectedSourceHash, expectedStateHash] = await Promise.all([hashCustomSource(base), hashCustomState(base)]);
        let previewImage: string | undefined, previewNotice = '';
        if (previewCurrent) {
            try { previewImage = await previewRef.current?.capture(); }
            catch (reason) { previewNotice = reason instanceof Error ? reason.message : '截图未生成，保留已有缩略图。'; }
        } else previewNotice = '预览尚未刷新，保留已有缩略图。';
        const saved = await customAccountRequest(actor, () => updateCustomComponent(base.id, {
            ...code, name: draft.name.trim(), description: draft.description || '', ...(previewImage ? { previewImage } : {}),
            expectedSourceHash, expectedStateHash, agentGenerated,
        }));
        return { saved, previewNotice };
    }, ({ saved, previewNotice }) => {
        setBase(saved); setDraft(saved); setManifestText(JSON.stringify(saved.manifest, null, 2)); setManifestPending(false);
        setAgentGenerated(false);
        changed(saved);
        setNotice([saved.publishedAt ? '草稿已保存，画布组件库保留上一发布版本。' : '草稿已保存。', previewNotice].filter(Boolean).join(' '));
    }); };
    return <><DraftGuard dirty={pendingChanges} busy={busy} discard={discardNavigation} /><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent className="custom-library-editor-dialog" title={editable ? '编辑自定义组件' : '查看自定义组件'} description="保存为组件库草稿，发布后才更新画布组件库中的可用版本。">
        <div className="custom-library-editor-heading"><FormField label="组件名称">{props => <Input {...props} aria-label="编辑组件名称" value={draft.name} maxLength={120} disabled={disabled} onChange={event => setDraft(before => ({ ...before, name: event.target.value }))} />}</FormField><FormField label="描述">{props => <Input {...props} value={draft.description || ''} disabled={disabled} onChange={event => setDraft(before => ({ ...before, description: event.target.value }))} />}</FormField><span className="muted">v{base.version} · {base.status === 'published' ? '已发布' : '草稿'}</span></div>
        <div className="custom-editor-agent-actions">
            {!react && <Button disabled={disabled || !client} onClick={() => { void prepareAgent('generate'); }}>用 Agent 生成组件</Button>}
            <Button disabled={disabled || !client} onClick={() => { void prepareAgent('repair'); }}>用 Agent 修复组件</Button>
            {customFramework(draft) === 'vue' && <Button disabled={disabled || !client} onClick={() => { void prepareAgent('migrate-react'); }}>用 Agent 迁移到 React</Button>}
        </div>
        {migrationDraft && <div className="custom-editor-agent-actions"><p role="status">已创建草稿「{migrationDraft.name}」。{dirty ? '处理当前编辑后可打开。' : ''}</p>
            {openRelated && <Button size="sm" disabled={disabled || dirty} onClick={() => { if (actor === readToken()) openRelated(migrationDraft.id); }}>打开 React 草稿</Button>}</div>}
        <div className="custom-library-editor-columns"><div className="custom-library-source"><Tabs className="custom-library-source-tabs" value={tab === 'ai' && (!react || !editable) ? 'script' : tab} onValueChange={setTab}><TabsList aria-label="组件编辑方式">{react && editable && <TabsTrigger value="ai">AI 提示词</TabsTrigger>}<TabsTrigger value="template">Template</TabsTrigger><TabsTrigger value="script">Script</TabsTrigger><TabsTrigger value="style">Style</TabsTrigger><TabsTrigger value="manifest">能力声明</TabsTrigger></TabsList>
            {react && editable && <TabsContent value="ai"><GenerationPanel generation={generation} disabled={disabled || manifestPending} hasSource submit={generate} />{manifestPending && <p className="muted">请先处理能力声明中尚未应用的 JSON。</p>}</TabsContent>}
            {(['template', 'script', 'style'] as const).map(key => <TabsContent value={key} key={key}><CustomCodeEditor label={'组件库' + key + '编辑器'} language={key === 'template' ? 'html' : key === 'script' ? 'javascript' : 'css'} fileExtension={key === 'script' && draft.manifest.framework === 'react' ? 'tsx' : undefined} value={draft[key]} disabled={disabled} change={value => setDraft(before => ({ ...before, [key]: value }))} /></TabsContent>)}
            <TabsContent value="manifest"><fieldset disabled={disabled || manifestPending} className="custom-manifest-atomic"><ManifestFields value={draft.manifest} change={changeManifest} /></fieldset><section className="custom-manifest-json"><h3>Manifest JSON</h3><Textarea aria-label="组件库 Manifest JSON" rows={10} value={manifestText} disabled={disabled} onChange={event => { setManifestText(event.target.value); setManifestPending(true); }} />{manifestPending && <div className="custom-library-actions"><Button disabled={disabled} onClick={() => { setManifestText(JSON.stringify(draft.manifest, null, 2)); setManifestPending(false); action.setError(''); }}>放弃 Manifest 输入</Button><Button disabled={disabled} onClick={() => { try { changeManifest(parseManifest(manifestText)); setManifestPending(false); action.setError(''); } catch (reason) { action.setError(reason instanceof Error ? reason.message : 'Manifest 无效'); } }}>应用 Manifest 输入</Button></div>}</section></TabsContent>
        </Tabs></div><div className="custom-library-preview-column"><CustomPreview source={previewSource} name={draft.name} ref={previewRef} onError={setPreviewError} /><PropertyDefaults manifest={draft.manifest} disabled={disabled || manifestPending} change={changeManifest} /></div></div>
        {action.error && <p role="alert" className="form-error">{action.error}</p>}{notice && <p role="status" className="muted">{notice}</p>}<footer className="custom-library-actions custom-library-editor-footer"><Button disabled={busy} onClick={requestClose}>关闭</Button><Button variant="primary" disabled={disabled || !dirty || manifestPending} onClick={save}>{action.busy ? '正在保存…' : '保存组件草稿'}</Button></footer><div ref={setAgentPortal} className="custom-editor-agent-portal" />
    </DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃组件草稿？" description="关闭会丢弃尚未保存的源码和配置。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃并关闭</Button></div></DialogContent></Dialog>}</>;
}
