import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, FieldRow } from '@w3d/ui';
import { asRecord, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';

interface WalkInstance extends RuntimeEvents { getWalkState(): Config; prepareFromRef(): Promise<unknown>; resumePrepared(): Promise<unknown>; pausePrepared(): unknown; exitPrepared(): unknown; setWalkDebug(value: boolean): unknown }
type WalkAction = 'prepareFromRef' | 'resumePrepared' | 'pausePrepared' | 'exitPrepared';
const events = ['walkStateChanged'] as const, read = (instance: WalkInstance | null): Config => instance?.getWalkState() || {};
const labels: Record<string, string> = { idle: '未进入漫游', loading: '正在加载碰撞数据', selecting: '等待选择安全地面', paused: '已准备，漫游暂停', walking: '漫游中，鼠标已锁定' };
export function WalkEditor({ component, session, runtime }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null }) {
    const { instance, data: state } = useRuntimeState<WalkInstance, Config>(runtime, component.name, events, read), [error, setError] = useState(''), [busy, setBusy] = useState(false), ticket = useRef(0), mounted = useRef(false), owner = useRef(instance); owner.current = instance;
    useEffect(() => { mounted.current = true; setBusy(false); setError(''); return () => { mounted.current = false; ticket.current++; }; }, [instance]);
    const current = (cleanup = false) => {
        const target = session.getSnapshot().document.components.find(item => item.id === component.id);
        if (!target || !instance || runtime?.getScene()?.componentManager.get(target.name) !== instance as unknown) throw new Error('漫游组件尚未就绪');
        if (target.locked && !cleanup) throw new Error('请先解锁漫游组件');
        return instance;
    };
    const run = async (action: WalkAction) => {
        const turn = ++ticket.current; setError(''); setBusy(true);
        try { const target = current(action === 'pausePrepared' || action === 'exitPrepared'); await target[action](); }
        catch (reason) { if (mounted.current && turn === ticket.current && owner.current === instance) setError(reason instanceof Error ? reason.message : '漫游操作失败'); }
        finally { if (mounted.current && turn === ticket.current && owner.current === instance) setBusy(false); }
    };
    const configure = (enabled: boolean) => { try { session.execute({ type: 'update_component', id: component.id, config: { enabled: false, walk: { enabled } } }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '漫游配置保存失败'); } };
    const enabled = asRecord(component.config.walk).enabled === true;
    const phase = enabled ? String(state.phase) : '';
    return <section className="w3dr-walk-editor" aria-label="第一人称漫游准备"><FieldRow label="胶囊体碰撞模式"><Checkbox aria-label="地面准备与胶囊体碰撞模式" checked={enabled} disabled={component.locked || busy} onCheckedChange={value => configure(value === true)} /></FieldRow>
        <p className="w3dr-property-message">先加载碰撞资源，再点击厂区道路或地面选择起点。鼠标解锁后暂停，退出恢复原相机；WASD／方向键移动，Shift 疾跑。</p><p role="status" className="w3dr-walk-status">{enabled ? labels[phase] || '等待组件' : '碰撞漫游未启用'}</p>
        {Boolean(error || state.error) && <p role="alert" className="w3dr-error">{error || String(state.error)}</p>}
        <div className="w3dr-walk-actions"><Button size="sm" disabled={component.locked || !enabled || busy || !instance} onClick={() => void run('prepareFromRef')}>{phase === 'loading' ? '准备中…' : '准备并选地面'}</Button><Button size="sm" disabled={component.locked || busy || phase !== 'paused'} onClick={() => void run('resumePrepared')}>继续漫游</Button><Button size="sm" disabled={phase !== 'walking'} onClick={() => void run('pausePrepared')}>暂停</Button><Button size="sm" disabled={!enabled || !state.active && phase !== 'loading'} onClick={() => void run('exitPrepared')}>退出并恢复相机</Button></div>
        <FieldRow label="显示碰撞白模"><Checkbox aria-label="显示碰撞白模" disabled={!enabled || component.locked || !state.ready} checked={enabled && state.debug === true} onCheckedChange={value => { try { current().setWalkDebug(value === true); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '设置碰撞白模失败'); } }} /></FieldRow>
        {phase === 'selecting' && <p className="w3dr-property-message">请点击三维画面中的地面；拖动和陡坡不会选为起点。</p>}{phase === 'paused' && <p className="w3dr-property-message">点击“继续漫游”取得鼠标控制。Escape 或切出窗口会暂停当前位置。</p>}
    </section>;
}
