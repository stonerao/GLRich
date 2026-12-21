import { useEffect, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import { storedAlarmRules, type Config, type W3DSession } from '../../core/index.js';
import { alarmValueText, readAlarmRules } from '../../runtime/alarms/values.js';
import type { W3DRuntime } from '../../runtime/scene.js';

export function AlarmRuleTest({ rule, session, runtime }: { rule: Config; session: W3DSession; runtime: W3DRuntime | null }) {
    const controller = useRef<AbortController | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
    useEffect(() => { setBusy(false); setMessage(''); setError(''); return () => { controller.current?.abort(); controller.current = null; }; }, [rule, runtime, session]);
    const test = async () => {
        if (!runtime || controller.current) return; const owned = new AbortController(); controller.current = owned; setBusy(true); setError(''); setMessage('');
        try { if (!storedAlarmRules(session.getSnapshot().document.alarmRules).includes(rule)) throw new Error('规则已变化，请重新打开后测试'); const payload = await runtime.getAlarmSources().preview(readAlarmRules([rule])[0], owned.signal); owned.signal.throwIfAborted(); if (!storedAlarmRules(session.getSnapshot().document.alarmRules).includes(rule)) throw new Error('取数期间规则已变化，未触发旧规则'); const alarm = runtime.getAlarms().testRule(String(rule.id), payload); setMessage('已强制触发已保存规则，当前值：' + (alarm.currentValue === null ? 'null' : alarmValueText(alarm.currentValue))); }
        catch (reason) { if (!owned.signal.aborted) setError(reason instanceof Error ? reason.message : '测试规则失败'); }
        finally { if (controller.current === owned) { controller.current = null; setBusy(false); } }
    };
    return <span className="w3dr-alarm-test"><Button size="sm" disabled={!runtime || busy} title="读取来源并强制触发已保存规则的动作，不判断阈值，不保存草稿" onClick={() => { void test(); }}>{busy ? '测试中…' : '测试规则'}</Button>{busy && <Button size="sm" variant="ghost" onClick={() => { controller.current?.abort(); controller.current = null; setBusy(false); }}>取消测试</Button>}{message && <span role="status" className="w3dr-property-message">{message}</span>}{error && <span role="alert" className="w3dr-error">{error}</span>}</span>;
}
