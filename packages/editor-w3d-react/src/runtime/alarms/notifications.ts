import type { AlarmNotificationSettings } from '../../core/alarms.js';
import type { ActiveAlarm } from './runtime.js';

export function createAlarmNotifications() {
    const notifications = new Map<string, Notification>(), sounds = new Set<AudioContext>();
    return {
        show(alarm: ActiveAlarm, settings: AlarmNotificationSettings) {
            if (settings.browserEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                const notification = new Notification(alarm.title || alarm.ruleName, { body: alarm.message, tag: alarm.ruleId }); notifications.get(alarm.id)?.close(); notifications.set(alarm.id, notification); notification.onclose = () => { if (notifications.get(alarm.id) === notification) notifications.delete(alarm.id); };
            }
            if (settings.soundEnabled) {
                const Audio = globalThis.AudioContext || (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (!Audio) return;
                const context = new Audio(), oscillator = context.createOscillator(), gain = context.createGain(), duration = settings.soundDurationMs / 1000;
                sounds.add(context); oscillator.type = 'sine'; oscillator.frequency.value = settings.soundFrequency;
                gain.gain.setValueAtTime(0.0001, context.currentTime); gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
                oscillator.connect(gain); gain.connect(context.destination); oscillator.onended = () => { sounds.delete(context); void context.close().catch(() => {}); }; oscillator.start(); oscillator.stop(context.currentTime + duration);
            }
        },
        retain(ids: Set<string>) { for (const [id, notification] of notifications) if (!ids.has(id)) { notification.close(); notifications.delete(id); } },
        dispose() { for (const notification of notifications.values()) notification.close(); notifications.clear(); for (const sound of sounds) void sound.close().catch(() => {}); sounds.clear(); }
    };
}
