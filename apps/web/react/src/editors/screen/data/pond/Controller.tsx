import { useEffect, useRef, useState } from 'react';
import { findComponentById, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { GlobalRequestFields } from '../GlobalFields';
import { canChangeSourceMode } from '../mode';
import { focusInvalidParameter } from '../parameters/Table';
import { RequestPreviewPanel } from '../preview/Panel';
import { usePageControlContext, useSharedRequestPlanner } from '../provider';
import { requestVariableOptions } from '../RequestVariables';
import { resolvePondRequest, sourceMode } from '../request';
import { responseDataset } from '../response';
import type { DataResponse } from '../runtime';
import { PondManager } from './Manager';
import { pondResultCurrent, prepareGlobalRequests } from './model';

function ControllerDialog({ component, session, close }: { component: ScreenComponent; session: ScreenSession; close: () => void }) {
    const context = usePageControlContext(), scope = context?.scope, plan = useSharedRequestPlanner();
    const [owner] = useState(() => ({ session, id: component.id, scope, token: readToken() }));
    const [base, setBase] = useState(() => ({ component, global: session.getSnapshot().document.requestGlobalConfig }));
    const [config, setConfig] = useState(() => structuredClone(record(base.global))), [selected, setSelected] = useState(String(record(component.request).requestDataPondId || ''));
    const [confirming, setConfirming] = useState<string | null>(null), [error, setError] = useState(''), [saved, setSaved] = useState(false), [loading, setLoading] = useState(false);
    const [result, setResult] = useState<{ response: DataResponse; dataset: unknown; version?: number; events?: number } | null>(null);
    const fields = useRef<HTMLDivElement>(null), active = useRef<AbortController | null>(null), sequence = useRef(0), latest = useRef({ session, id: component.id, scope });
    latest.current = { session, id: component.id, scope };
    useEffect(() => () => { sequence.current++; active.current?.abort(); active.current = null; }, [session, component.id, scope]);
    const cancel = () => { sequence.current++; active.current?.abort(); active.current = null; setLoading(false); setError(''); setResult(null); };
    const finish = () => { cancel(); close(); };
    const signature = JSON.stringify([config, selected]);
    const unchanged = signature === JSON.stringify([base.global, String(record(base.component.request).requestDataPondId || '')]);
    const visible = result && pondResultCurrent(session.getSnapshot().document, base.component, base.global) && scope?.variables.getSnapshot().version === result.version && scope?.events.getSnapshot().version === result.events;
    const valid = () => {
        if (session !== owner.session || component.id !== owner.id || scope !== owner.scope || readToken() !== owner.token) throw Error('编辑环境已变化，请重新打开公共接口配置');
        if (focusInvalidParameter(fields.current)) throw Error('请补全请求参数的名称和值');
    };
    const send = async () => {
        try {
            valid();
            const prepared = prepareGlobalRequests(session, base.global, config, { component: base.component, id: selected });
            const document = structuredClone(prepared.document); prepared.update(document);
            const target = findComponentById(document, component.id)!, request = plan(target, document);
            if (session.getSnapshot().document !== prepared.document) throw Error('页面在准备请求时已改变，请重新打开公共接口配置');
            session.execute({ label: '配置并绑定公共接口' }, prepared.update);
            const committed = session.getSnapshot().document, current = findComponentById(committed, component.id)!;
            setBase({ component: current, global: committed.requestGlobalConfig }); setSaved(true);
            const run = ++sequence.current, controller = new AbortController(); active.current?.abort(); active.current = controller;
            setLoading(true); setError(''); setResult(null);
            const version = scope?.variables.getSnapshot().version, events = scope?.events.getSnapshot().version;
            try {
                const response = await request(controller.signal);
                if (sequence.current !== run || controller.signal.aborted) return;
                if (latest.current.session !== owner.session || latest.current.id !== owner.id || latest.current.scope !== owner.scope || readToken() !== owner.token || !pondResultCurrent(session.getSnapshot().document, current, committed.requestGlobalConfig) || scope?.variables.getSnapshot().version !== version || scope?.events.getSnapshot().version !== events) throw Error('请求期间的编辑环境或数据配置已变化，请重新发送');
                setResult({ response, dataset: responseDataset(current, resolvePondRequest(record(current.request), record(committed.requestGlobalConfig)), response), version, events });
            } catch (reason) { if (sequence.current === run && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : '发送请求失败'); }
            finally { if (sequence.current === run) { active.current = null; setLoading(false); } }
        } catch (reason) { setError(reason instanceof Error ? reason.message : '公共接口配置失败'); }
    };
    const start = () => {
        try {
            valid(); prepareGlobalRequests(session, base.global, config, { component: base.component, id: selected }); setError('');
            if (JSON.stringify(config) !== JSON.stringify(base.global)) setConfirming(signature); else void send();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '公共接口配置失败'); }
    };
    const change = (patch: DataRecord) => { cancel(); setConfig(value => ({ ...value, ...patch })); };
    return <Dialog open onOpenChange={open => { if (!open) finish(); }}><DialogContent title="公共接口配置" description="选择或编辑共用接口，保存后更新页面草稿并发送请求。工程保存后持久化。" className="screen-request-dialog">
        <div className="screen-request-body" ref={fields}><fieldset className="screen-template-bindings" disabled={loading}>
            <details><summary>全局请求默认值</summary><GlobalRequestFields config={config} change={change} variables={requestVariableOptions(session.getSnapshot().document.editCanvasConfig)} /></details>
            <PondManager config={config} change={change} document={session.getSnapshot().document} variables={requestVariableOptions(session.getSnapshot().document.editCanvasConfig)} selection={selected} onSelect={id => { cancel(); setSelected(id); }} beforeSelect={() => {
                if (focusInvalidParameter(fields.current)) { setError('请补全请求参数的名称和值'); return false; } return true;
            }} />
        </fieldset>
            {saved && <p className="muted" role="status">{unchanged ? '已更新编辑草稿，工程保存后持久化。取消发送会释放本次请求订阅。' : '当前修改将在保存并发送后更新页面草稿。'}</p>}
            <h3>本次请求结果</h3><RequestPreviewPanel preview={{ result: visible ? result!.response : null, dataset: visible ? result!.dataset : undefined, error: error || (result && !visible ? '预览上下文已变化，请重新发送或重新打开配置' : ''), loading, cancel }} />
        </div>
        <div className="screen-request-actions"><Button variant="secondary" onClick={finish}>{saved ? '关闭' : '取消'}</Button><Button disabled={loading} onClick={start}>保存并发送请求</Button></div>
        <Dialog open={confirming !== null} onOpenChange={open => { if (!open) setConfirming(null); }}><DialogContent title="确认公共接口修改" description="共用配置将影响当前页面的关联组件，确认后同时更新当前组件绑定并发送请求。">
            <div className="screen-request-actions"><Button variant="secondary" onClick={() => setConfirming(null)}>返回编辑</Button><Button onClick={() => {
                if (confirming !== signature) { setError('内容已变化，请重新确认保存'); setConfirming(null); return; }
                setConfirming(null); void send();
            }}>确认保存并发送</Button></div>
        </DialogContent></Dialog>
    </DialogContent></Dialog>;
}

export function PondControllerSettings({ component, session, disabled }: { component: ScreenComponent; session: ScreenSession; disabled?: boolean }) {
    const scope = usePageControlContext()?.scope, token = readToken();
    const [target, setTarget] = useState<{ session: ScreenSession; id: string; scope: typeof scope; token: typeof token } | null>(null);
    const open = target?.session === session && target.id === component.id && target.scope === scope && target.token === token;
    return <><Button variant="secondary" disabled={disabled || !canChangeSourceMode(component, 2, sourceMode(component.request))} onClick={() => setTarget({ session, id: component.id, scope, token })}>公共接口配置</Button>{open && <ControllerDialog key={component.id} component={component} session={session} close={() => setTarget(null)} />}</>;
}
