import type { DataRecord } from '@w3d/screen-core';
import reactSource from './generated/react-runtime.js?raw';
import echartsSource from 'echarts/dist/echarts.min.js?raw';
import { driverSource } from './driver';
import { customCaptureSource, previewLogSource } from './capture';
import { customFramework } from './framework';

export const escapeInlineScript = (value: string) => value.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
export const runtimeJson = (value: unknown) => escapeInlineScript(JSON.stringify(value) ?? 'null');
export { isCustomComponent } from './identity';
export async function customFrameDocument(option: DataRecord, channel: string, initial: DataRecord, preview = false) {
    const { manifest, script, template } = option;
    const framework = customFramework({ manifest, script, template });
    let legacy = '';
    if (framework === 'vue') {
        const [vue, helpers] = await Promise.all([import('vue/dist/vue.global.prod.js?raw'), import('./legacy')]);
        legacy = helpers.customComponentCookieGuardSource + '\n' + vue.default + '\n' + helpers.customComponentVueRuntimeSource.replaceAll('parent.postMessage(', '__glrichSend(');
    }
    const capture = customCaptureSource + (preview ? previewLogSource : '');
    const factory = framework === 'react' ? await import('./compile').then(module => module.compileReactComponentInfo(option.script)) : null;
    const useUi = Boolean(factory?.imports.includes('@w3d/ui'));
    const ui = useUi ? await Promise.all([import('./generated/ui-runtime.js?raw'), import('@w3d/ui/styles.css?inline')]) : null;
    const input = { template: option.template ?? '<div></div>', style: option.style ?? '', manifest: option.manifest ?? {}, script: framework === 'vue' ? option.script ?? '' : '', initial, useUi };
    const guard = `const channel=${runtimeJson(channel)};const __glrichSend=payload=>parent.postMessage({...payload,channel},'*');window.__glrichSend=__glrichSend;window.addEventListener('error',e=>__glrichSend({type:'glrich-custom-error',message:String(e.error?.message||e.message)}));window.addEventListener('unhandledrejection',e=>{e.preventDefault();__glrichSend({type:'glrich-custom-error',message:String(e.reason?.message||e.reason)})});window.fetch=()=>Promise.reject(Error('网络访问不可用'));window.XMLHttpRequest=function(){throw Error('网络访问不可用')};`;
    const factorySource = factory ? `window.__glrichFactory=function(React,ctx,echarts,ui){const h=React.createElement;const {useState,useEffect,useLayoutEffect,useRef,useMemo,useCallback,useReducer,useSyncExternalStore}=React;const glrich=ctx;${factory.code}};` : '';
    const uiStyles = ui ? '<style>' + ui[1].default.replace(/<\/style/gi, '<\\/style') + '</style>' : '';
    return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'' + (framework === 'vue' ? ' \'unsafe-eval\'' : '') + '; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; media-src \'none\'; object-src \'none\'; frame-src \'none\'; base-uri \'none\'; form-action \'none\'"><style>html,body,#root{width:100%;height:100%;margin:0;overflow:hidden}body{background:transparent;font-family:Inter,Arial,sans-serif}</style>' + uiStyles + '</head><body><div id="root"' + (useUi ? ' class="mogl-portal"' : '') + '></div>' +
        [guard, framework === 'react' ? reactSource : legacy, ui?.[0].default || '', echartsSource, factorySource, capture, 'const input=' + runtimeJson(input) + ';const framework=' + runtimeJson(framework) + ';' + driverSource].map(source => '<script>' + escapeInlineScript(source) + '</script>').join('') + '</body></html>';
}
