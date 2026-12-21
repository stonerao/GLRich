import { useEffect, type RefObject } from 'react';
import { findComponentById, record, walkComponents, type ScreenComponent } from '@w3d/screen-core';
import { usePageControlContext } from '../../data/provider';

const subscribeType = 'glrich:frame-datasets:subscribe';
const updateType = 'glrich:frame-datasets:update';
const selectButtonType = 'glrich:frame-button:select';
const tones = { warning: '#FFD088', normal: '#78E1BB' };

function readDataset(target: ScreenComponent, value: unknown) {
    const kind = target.key || target.chartConfig?.key;
    if (kind === 'TextCommon' || kind === 'TextParagraph') {
        const text = typeof value === 'string' ? value : record(value).text;
        const tone = record(value).tone;
        if (typeof text !== 'string' || text.length > 2000) return;
        const color = tone === 'warning' || tone === 'normal' ? tones[tone] : undefined;
        return { dataset: text, color };
    }
    if (kind !== 'BarCommon' && kind !== 'LineCommon' && kind !== 'TablesBasic') return;
    const dataset = record(target.option.dataset), dimensions = dataset.dimensions;
    if (!Array.isArray(dimensions) || !Array.isArray(value) || value.length > 300) return;
    const columns = dimensions.map(column => typeof column === 'string' ? column : record(column).key);
    if (!columns.length || !columns.every(column => typeof column === 'string')) return;
    if (!value.every(row => Array.isArray(row) && row.length === columns.length && row.every(cell =>
        cell === null || typeof cell === 'boolean' ||
        typeof cell === 'number' && Number.isFinite(cell) ||
        typeof cell === 'string' && cell.length <= 500
    ))) return;
    const source = value.map(row => Object.fromEntries(columns.map((key, index) => [key, row[index]])));
    return { dataset: { ...dataset, source, sourceHeader: false } };
}

export function useFrameDatasets(
    frameRef: RefObject<HTMLIFrameElement | null>,
    url: string, bindings: unknown, buttonGroup: unknown, active: boolean
) {
    const context = usePageControlContext();
    const scope = context?.scope, document = context?.originalDocument;
    useEffect(() => {
        const frame = frameRef.current;
        if (!frame || !url || !scope || !document || !active) return;
        const targets = Object.entries(record(bindings)).flatMap(([field, id]) => {
            const target = typeof id === 'string' && findComponentById(document, id);
            return target ? [{ field, target }] : [];
        });
        const buttons = new Map<string, string>();
        if (typeof buttonGroup === 'string' && buttonGroup) {
            for (const button of walkComponents(document.componentList)) {
                const { frameButtonGroup, frameButton } = button.option;
                if ((button.key || button.chartConfig?.key) === 'InputsButton' && frameButtonGroup === buttonGroup && typeof frameButton === 'string') {
                    buttons.set(button.id, frameButton);
                }
            }
        }
        if (!targets.length && !buttons.size) return;
        const origin = new URL(url, window.location.href).origin;
        const owner = scope.overlays.createOwner();
        let channel = '', expiry: number | undefined;
        let connected = false, pendingButton: string | undefined;
        const stopExpiry = () => window.clearTimeout(expiry);
        const subscribe = () => {
            stopExpiry();
            connected = false;
            owner.restore();
            channel = window.crypto.getRandomValues(new Uint32Array(4)).join('-');
            frame.contentWindow?.postMessage({ type: subscribeType, channel }, origin);
        };
        const selectButton = (button: string) => frame.contentWindow?.postMessage({ type: selectButtonType, channel, button }, origin);
        const unwatchButtons = buttons.size ? scope.events.onEvent(({ componentId, trigger }) => {
            if (trigger !== 'click') return;
            const button = buttons.get(componentId);
            if (button === undefined) return;
            if (connected) selectButton(button);
            else pendingButton = button;
        }) : undefined;
        const receive = (event: MessageEvent) => {
            if (event.origin !== origin || event.source !== frame.contentWindow) return;
            const data = record(event.data);
            if (data.type !== updateType || data.channel !== channel) return;
            const values = record(data.datasets);
            owner.batch(() => {
                for (const { field, target } of targets) {
                    if (!Object.hasOwn(values, field)) continue;
                    const update = readDataset(target, values[field]);
                    if (!update) continue;
                    owner.set(target.id, 'option', 'dataset', update.dataset);
                    if (update.color) owner.set(target.id, 'option', 'fontColor', update.color);
                    else owner.release(target.id, 'option', 'fontColor');
                }
                if (typeof data.selectedButton === 'string') {
                    for (const [id, button] of buttons) owner.set(id, 'option', 'active', data.selectedButton === button);
                }
            });
            connected = true;
            if (pendingButton !== undefined) {
                selectButton(pendingButton);
                pendingButton = undefined;
            }
            stopExpiry();
            expiry = window.setTimeout(() => {
                connected = false;
                owner.restore();
            }, 8000);
        };
        frame.addEventListener('load', subscribe);
        window.addEventListener('message', receive);
        subscribe();
        return () => {
            stopExpiry();
            frame.removeEventListener('load', subscribe);
            window.removeEventListener('message', receive);
            unwatchButtons?.();
            owner.dispose();
        };
    }, [frameRef, url, bindings, buttonGroup, active, scope, document]);
}
