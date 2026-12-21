import { BoxHelper, type Object3D } from 'three';
import type { Scene } from '@w3d/engine';
import { asRecord, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import { alarmNotificationSettings, type AlarmAction } from '../../core/alarms.js';
import type { RuntimeEventComponent } from '../events.js';
import type { ActiveAlarm, AlarmSnapshot } from './runtime.js';
import { alarmSeverityPriority } from './values.js';
import { createAlarmNotifications } from './notifications.js';

export interface AlarmNotice { key: string; alarmId: string; title: string; message: string; severity: string }
export interface AlarmFlash extends AlarmNotice { color: string; opacity: number; durationMs: number; blinkCount: number }
export interface AlarmEffectsSnapshot { toasts: AlarmNotice[]; modal: AlarmNotice | null; flash: AlarmFlash | null; errors: string[] }
interface LabelInstance { labelSprites?: Map<string, Object3D & { material?: { opacity: number } }> }
interface AlarmEffectEntry extends RuntimeEventComponent { source?: 'component' | 'manifest' }
export function createAlarmEffects(scene: Scene, project: () => W3DProject, entries: () => AlarmEffectEntry[], pulse: (now: number) => void, onProjectionChange: () => void) {
    let snapshot: AlarmEffectsSnapshot = { toasts: [], modal: null, flash: null, errors: [] }, disposed = false, active: ActiveAlarm[] = [], labelSignature = '[]', frameActive = false;
    const listeners = new Set<() => void>(), handled = new Set<string>(), notified = new Set<string>(), timers = new Map<string, ReturnType<typeof setTimeout>>(), boxes = new Map<string, { target: Object3D; helper: BoxHelper }>(), projections = new Map<string, { source: W3DComponent; signature: string; value: W3DComponent }>(), blinkLabels = new Map<Object3D, { signature: string; meta: Config }>(), notifications = createAlarmNotifications();
    const emit = () => { for (const listener of listeners) listener(); };
    const close = (key: string) => { clearTimeout(timers.get(key)); timers.delete(key); snapshot = { ...snapshot, toasts: snapshot.toasts.filter(item => item.key !== key), modal: snapshot.modal?.key === key ? null : snapshot.modal, flash: snapshot.flash?.key === key ? null : snapshot.flash }; emit(); };
    const frame = { update(now: number) { if (disposed || scene.options.isRendering === false) return; pulse(now); for (const item of boxes.values()) item.helper.update(); }, dispose() {} };
    const sorted = () => [...active].sort((a, b) => alarmSeverityPriority(b.severity) - alarmSeverityPriority(a.severity));
    const labelActions = (id: string) => { const targets = new Map<string, AlarmAction>(); for (const alarm of sorted()) for (const action of alarm.actionsSnapshot || []) if (action.type === 'highlight-label3d' && action.componentId === id && action.labelId && !targets.has(action.labelId)) targets.set(action.labelId, action); return targets; };
    return {
        sync(value: AlarmSnapshot) {
            if (disposed) return; active = value.activeAlarms; const ids = new Set(active.map(alarm => alarm.id)), currentKeys = new Set<string>(), errors: string[] = [];
            for (const alarm of active) {
                if (!notified.has(alarm.id)) { notified.add(alarm.id); try { notifications.show(alarm, alarmNotificationSettings(project().alarmRules)); } catch (reason) { errors.push(reason instanceof Error ? reason.message : '告警通知失败'); } }
                for (const [index, action] of (alarm.actionsSnapshot || []).entries()) {
                    const key = JSON.stringify([alarm.id, index, action, alarm.lastTriggeredAt]); currentKeys.add(key);
                    if (!['toast', 'modal', 'screen-flash'].includes(action.type) || handled.has(key)) continue;
                    handled.add(key); const notice: AlarmNotice = { key, alarmId: alarm.id, title: alarm.title || alarm.ruleName, message: alarm.message, severity: alarm.severity };
                    if (action.type === 'modal') snapshot = { ...snapshot, modal: notice };
                    else if (action.type === 'toast') { if (snapshot.toasts.length >= 4) close(snapshot.toasts[0].key); snapshot = { ...snapshot, toasts: [...snapshot.toasts, notice] }; timers.set(key, setTimeout(() => close(key), action.durationMs)); }
                    else { if (snapshot.flash) close(snapshot.flash.key); snapshot = { ...snapshot, flash: { ...notice, color: action.color!, opacity: action.opacity!, durationMs: action.durationMs!, blinkCount: action.blinkCount! } }; timers.set(key, setTimeout(() => close(key), action.durationMs)); }
                }
            }
            for (const key of handled) if (!currentKeys.has(key)) handled.delete(key);
            for (const id of notified) if (!ids.has(id)) notified.delete(id); notifications.retain(ids);
            for (const item of [...snapshot.toasts, ...(snapshot.modal ? [snapshot.modal] : []), ...(snapshot.flash ? [snapshot.flash] : [])]) if (!ids.has(item.alarmId)) close(item.key);
            const nextLabelSignature = JSON.stringify(sorted().flatMap(alarm => (alarm.actionsSnapshot || []).filter(action => action.type === 'highlight-label3d')));
            if (nextLabelSignature !== labelSignature) { labelSignature = nextLabelSignature; projections.clear(); onProjectionChange(); }
            const nextBoxes = new Set<string>();
            for (const alarm of active) if (!(alarm.actionsSnapshot || []).length && alarm.targetComponentId) { const entry = entries().find(item => item.source !== 'manifest' && item.document.id === alarm.targetComponentId); if (!entry) continue; nextBoxes.add(alarm.id); const target = entry.instance.componentScene, previous = boxes.get(alarm.id), color = { critical: '#ef4444', major: '#f97316', warning: '#f59e0b', info: '#3b82f6' }[alarm.severity] || '#ef4444'; if (!previous || previous.target !== target) { previous?.helper.removeFromParent(); previous?.helper.dispose(); const helper = new BoxHelper(target, color); helper.userData.__editorIgnoreRaycast = true; scene.scene.add(helper); boxes.set(alarm.id, { target, helper }); } else previous.helper.material.color.set(color); }
            for (const [id, item] of boxes) if (!nextBoxes.has(id)) { item.helper.removeFromParent(); item.helper.dispose(); boxes.delete(id); }
            const needFrame = boxes.size > 0 || active.some(alarm => (alarm.actionsSnapshot || []).some(action => action.type === 'highlight-model' && action.blink));
            if (frameActive !== needFrame) { frameActive = needFrame; if (needFrame) scene.setRuntimeService('react-alarm-effects', frame); else scene.removeRuntimeService('react-alarm-effects', frame); }
            snapshot = { ...snapshot, errors }; emit();
        },
        project(component: W3DComponent): W3DComponent {
            if (disposed || component.type !== 'Label3D') return component;
            const targets = labelActions(component.id); if (!targets.size) return component;
            const signature = JSON.stringify([...targets]), prior = projections.get(component.id); if (prior?.source === component && prior.signature === signature) return prior.value;
            const labels = (Array.isArray(component.config.labels) ? component.config.labels : []).map(value => { const row = asRecord(value), action = targets.get(String(row.id)); return action ? { ...row, config: { ...asRecord(row.config), textColor: action.color, backgroundColor: action.backgroundColor, borderColor: action.borderColor, borderWidth: Math.max(2, Number(asRecord(row.config).borderWidth ?? 2)), fontWeight: 'bold' } } : row; });
            const value = { ...component, config: { ...component.config, labels } }; projections.set(component.id, { source: component, signature, value }); return value;
        },
        sceneSynced() {
            if (disposed) return;
            const current = new Set<Object3D>();
            for (const entry of entries()) if (entry.source !== 'manifest' && entry.document.type === 'Label3D') for (const [id, action] of labelActions(entry.document.id)) { const object = (entry.instance as unknown as LabelInstance).labelSprites?.get(id); if (object && action.blink) { current.add(object); const signature = JSON.stringify(action), prior = blinkLabels.get(object); if (prior?.signature === signature && object.userData.alarmBlink === prior.meta) continue; const meta = { enabled: true, startedAt: performance.now() }; object.userData.alarmBlink = meta; blinkLabels.set(object, { signature, meta }); } }
            for (const [object, owned] of blinkLabels) if (!current.has(object)) { if (object.userData.alarmBlink === owned.meta) { delete object.userData.alarmBlink; const material = (object as Object3D & { material?: { opacity: number } }).material; if (material) material.opacity = 1; } blinkLabels.delete(object); }
        },
        close,
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        dispose() { disposed = true; for (const timer of timers.values()) clearTimeout(timer); timers.clear(); for (const item of boxes.values()) { item.helper.removeFromParent(); item.helper.dispose(); } boxes.clear(); if (frameActive) scene.removeRuntimeService('react-alarm-effects', frame); frameActive = false; for (const [object, owned] of blinkLabels) if (object.userData.alarmBlink === owned.meta) delete object.userData.alarmBlink; blinkLabels.clear(); notifications.dispose(); projections.clear(); active = []; handled.clear(); notified.clear(); snapshot = { toasts: [], modal: null, flash: null, errors: [] }; emit(); listeners.clear(); }
    };
}
