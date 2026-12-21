import { findComponent, type ScreenComponent } from '@w3d/screen-core';
import type { ScreenRendererDefinition } from './types';

type ComponentDefaults = Pick<ScreenRendererDefinition, 'option' | 'attr' | 'preview' | 'createOption' | 'createDefaults'>;
export function createScreenComponent(key: string, id: string, entry: ComponentDefaults): ScreenComponent {
    const metadata = findComponent(key)?.metadata;
    if (!metadata) throw new Error('组件元数据不存在：' + key);
    if (metadata.disabled) throw new Error('该组件已停用');
    const defaults = entry.createDefaults?.();
    return {
        id, key, isGroup: false, layer: 0,
        chartConfig: structuredClone(metadata),
        attr: { x: 80, y: 80, w: 560, h: 320, zIndex: 1, offsetX: 0, offsetY: 0, ...entry.attr, ...defaults?.attr },
        option: defaults?.option || (entry.createOption ? entry.createOption() : structuredClone(entry.option)),
        ...(defaults?.containerConfig ? { isContainer: true, childrenList: [], containerConfig: key === 'FlexContainer' ?
            { ...defaults.containerConfig, layoutEngine: 'css' } : defaults.containerConfig } : {}),
        status: { lock: false, hide: false, editorHide: false },
        styles: { opacity: 1, filterShow: false, rotateZ: 0, rotateX: 0, rotateY: 0, skewX: 0, skewY: 0, blendMode: 'normal', animations: [] },
        preview: { overFlowHidden: false, ...entry.preview, ...defaults?.preview },
        responsive: { enabled: false, xMode: 'scale', yMode: 'scale', keepAspectRatio: false },
        request: { requestDataType: 0, requestUrl: '', requestHttpType: 'get',
            requestParams: { Header: {}, Params: {}, Body: { 'form-data': {}, 'x-www-form-urlencoded': {}, json: '', xml: '' } } },
        theme: { enabled: false }, events: { baseEvent: {}, advancedEvents: {} }
    };
}
