import { customFrameCapture } from '../custom/captureHost';
import { captureEmbeddedScene, type SceneRuntimeLookup } from './scene';
import { canvasCapture } from './canvasCapture';
import { normalizeExportColors } from './colors';
import { normalizeExportShadows } from './shadows';
import { normalizeExportGradients } from './gradients';
import { captureEmbeddedFrame } from './frame';
import { applyExportWatermark } from './watermark';

function visible(element: HTMLElement) {
    const style = getComputedStyle(element);
    return style.visibility !== 'hidden' && style.display !== 'none' && element.getClientRects().length > 0;
}

function assertReadableImage(source: CanvasImageSource) {
    const probe = document.createElement('canvas');
    probe.width = 1; probe.height = 1;
    const context = probe.getContext('2d');
    if (!context) throw new Error('浏览器无法读取画布内容');
    try {
        context.drawImage(source, 0, 0, 1, 1);
        context.getImageData(0, 0, 1, 1);
    } catch {
        throw new Error('页面中有无法读取的跨域图片、视频或画布，请检查资源的跨域设置');
    }
}

function assertCapturable(root: HTMLElement) {
    if ([...root.querySelectorAll<HTMLElement>('.embedded-inline-editor')].some(visible)) throw new Error('请先退出三维内联编辑再导出画布图片');
    for (const scene of root.querySelectorAll<HTMLElement>('.embedded-scene')) {
        if (!visible(scene)) continue;
        if (scene.dataset.sceneExportState === 'paused') throw new Error('请先关闭独立三维编辑窗口再导出画布图片');
        if (scene.dataset.sceneExportState === 'error') throw new Error('三维场景加载失败，无法导出画布图片');
        if (scene.dataset.sceneExportState === 'loading' || scene.dataset.sceneExportState === 'ready' && !scene.querySelector('.w3dr-scene canvas')) throw new Error('三维场景尚未就绪，请稍后重试');
    }
    for (const map of root.querySelectorAll<HTMLElement>('.screen-svg3d')) {
        if (!visible(map)) continue;
        if (map.querySelector('.screen-svg3d-error')) throw new Error('三维地图加载失败，无法导出画布图片');
        const canvas = map.querySelector<HTMLCanvasElement>('.screen-svg3d-surface > canvas');
        if (map.dataset.mapReady !== 'true' || !canvas || !canvasCapture(canvas)) throw new Error('三维地图尚未就绪，请稍后重试');
    }
    for (const earth of root.querySelectorAll<HTMLElement>('.screen-three-earth')) {
        if (!visible(earth)) continue;
        if (earth.querySelector('.screen-three-earth-error')) throw new Error('三维地球加载失败，无法导出画布图片');
        const canvas = earth.querySelector<HTMLCanvasElement>('.screen-three-earth-surface > canvas');
        if (earth.dataset.earthReady !== 'true' || !canvas || !canvas.width || !canvas.height) throw new Error('三维地球尚未就绪，请稍后重试');
    }
    for (const chart of root.querySelectorAll<HTMLElement>('[data-gl-export-state]')) {
        if (!visible(chart)) continue;
        const frame = chart.querySelector<HTMLElement>('.screen-chart-frame');
        if (chart.dataset.glExportState === 'error' || frame?.dataset.chartState === 'error') throw new Error('三维图表加载失败，无法导出画布图片');
        if (chart.dataset.glExportState !== 'empty' && (chart.dataset.glExportState !== 'ready' || frame?.dataset.chartState !== 'ready' || !frame.querySelector('canvas'))) throw new Error('三维图表尚未就绪，请稍后重试');
    }
    for (const image of root.querySelectorAll('img')) {
        if (!visible(image)) continue;
        if (!image.complete || !image.naturalWidth) throw new Error('页面图片尚未加载完成或加载失败，请检查资源后重试');
        assertReadableImage(image);
    }
    for (const canvas of root.querySelectorAll('canvas')) {
        if (!visible(canvas) || !canvas.width || !canvas.height) continue;
        if (canvas.closest('.embedded-scene .w3dr-scene') || canvasCapture(canvas)) continue;
        assertReadableImage(canvas);
    }
    for (const video of root.querySelectorAll('video')) {
        if (!visible(video)) continue;
        if (video.readyState < 2) throw new Error('页面视频尚未准备好，请稍后重试');
        assertReadableImage(video);
    }
}

export async function capturePageImage(root: HTMLElement, width: number, height: number, lookup?: SceneRuntimeLookup, options: { watermark?: boolean; maxEdge?: number } = {}) {
    if (root.dataset.childLayout === 'flow') { width = root.offsetWidth; height = root.offsetHeight; }
    const host = root.closest('.screen-canvas-host');
    const fixed = host?.querySelector<HTMLElement>(':scope > .screen-fixed-sticky > .screen-fixed-layer');
    const overlay = fixed?.childElementCount ? { width: fixed.offsetWidth, height: fixed.offsetHeight } : undefined;
    const scale = options.maxEdge ? Math.min(1, options.maxEdge / Math.max(width, height)) : 1;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new Error('画布宽高无效，无法导出图片');
    assertCapturable(root);
    if (fixed && overlay) assertCapturable(fixed);
    const captureElements = <T extends Element>(selector: string) =>
        [...root.querySelectorAll<T>(selector), ...(fixed && overlay ? fixed.querySelectorAll<T>(selector) : [])];
    const earthSnapshots = captureElements<HTMLElement>('.screen-three-earth').filter(visible).map(earth => {
        const canvas = earth.querySelector<HTMLCanvasElement>('.screen-three-earth-surface > canvas');
        return { earth, canvas, width: canvas?.width, height: canvas?.height };
    });
    const earthsCurrent = () => earthSnapshots.every(({ earth, canvas, width, height }) => earth.isConnected && visible(earth) && earth.dataset.earthReady === 'true' && canvas?.isConnected && earth.querySelector('.screen-three-earth-surface > canvas') === canvas && canvas.width === width && canvas.height === height);
    const charts = captureElements<HTMLElement>('[data-gl-export-state]').filter(visible).map(chart => ({
        chart, state: chart.dataset.glExportState, frame: chart.querySelector<HTMLElement>('.screen-chart-frame'),
        canvases: [...chart.querySelectorAll('canvas')].map(canvas => ({ canvas, width: canvas.width, height: canvas.height }))
    }));
    const chartsCurrent = () => charts.every(({ chart, state, frame, canvases }) => {
        const current = [...chart.querySelectorAll('canvas')];
        return chart.isConnected && visible(chart) && chart.dataset.glExportState === state && chart.querySelector('.screen-chart-frame') === frame && (!frame || frame.dataset.chartState === 'ready') &&
            current.length === canvases.length && canvases.every(({ canvas, width, height }, index) => current[index] === canvas && canvas.width === width && canvas.height === height);
    });
    const parents = captureElements<HTMLElement>('.screen-custom-component, .screen-iframe');
    if (parents.some(parent => parent.classList.contains('screen-custom-component') && visible(parent) && ![...parent.children].some(child => child instanceof HTMLIFrameElement))) throw new Error('自定义组件尚未就绪，请稍后重试');
    const frames = captureElements<HTMLIFrameElement>('iframe').filter(visible).map(frame => {
        const capture = customFrameCapture(frame), parent = frame.parentElement, parentIndex = parent ? parents.indexOf(parent) : -1;
        if (!parent || parentIndex < 0 || !capture && !parent.classList.contains('screen-iframe')) throw new Error('当前画布包含不支持的嵌入页面，无法导出完整画布图片');
        return { frame, capture, parentIndex, childIndex: [...parent.childNodes].indexOf(frame), embedded: !capture };
    });
    const snapshots: { frame: HTMLIFrameElement; image: string; current: () => boolean; dispose?: () => void; parentIndex: number; childIndex: number; embedded: boolean }[] = [];
    try {
        for (const item of frames) snapshots.push(item.capture
            ? { ...item, image: await item.capture(), current: () => item.frame.isConnected && customFrameCapture(item.frame) === item.capture }
            : { ...item, ...await captureEmbeddedFrame(item.frame, assertCapturable) });
        const sceneParents = captureElements<HTMLElement>('.embedded-scene .w3dr-scene');
        const sceneSnapshots = captureElements<HTMLCanvasElement>('.embedded-scene .w3dr-scene canvas').filter(visible).map(canvas => {
            const parent = canvas.parentElement, parentIndex = parent ? sceneParents.indexOf(parent) : -1;
            if (!parent || parentIndex < 0) throw Error('三维场景尚未就绪，请稍后重试');
            return { canvas, parentIndex, childIndex: [...parent.childNodes].indexOf(canvas), ...captureEmbeddedScene(canvas, lookup) };
        });
        const mapParents = captureElements<HTMLElement>('.screen-svg3d-surface');
        const mapSnapshots = captureElements<HTMLCanvasElement>('.screen-svg3d-surface > canvas').filter(visible).map(canvas => {
            const parent = canvas.parentElement, parentIndex = parent ? mapParents.indexOf(parent) : -1, capture = canvasCapture(canvas);
            if (!parent || parentIndex < 0 || !capture) throw Error('三维地图尚未就绪，请稍后重试');
            return { canvas, capture, parentIndex, childIndex: [...parent.childNodes].indexOf(canvas), ...capture() };
        });
        const snapshotError = () => {
            const changed = snapshots.find(item => !item.current());
            return changed ? changed.embedded ? '嵌入网页在导出期间发生变化，请重试' : '自定义组件在导出期间发生变化，请重试' : '';
        };
        const scenesCurrent = () => sceneSnapshots.every(item => item.current());
        const mapsCurrent = () => mapSnapshots.every(item => canvasCapture(item.canvas) === item.capture && item.current());
        const frameError = snapshotError();
        if (frameError) throw new Error(frameError);
        if (!scenesCurrent()) throw new Error('三维场景在导出期间发生变化，请重试');
        if (!mapsCurrent()) throw new Error('三维地图在导出期间发生变化，请重试');
        if (!earthsCurrent()) throw new Error('三维地球在导出期间发生变化，请重试');
        if (!chartsCurrent()) throw new Error('三维图表在导出期间发生变化，请重试');
        const capturedCanvases = new Set([...sceneSnapshots, ...mapSnapshots].map(item => item.canvas));
        const { default: html2canvas } = await import('html2canvas');
        const canvas = await html2canvas(root, {
            width, height, scale, backgroundColor: null, useCORS: true, allowTaint: false, logging: false,
            ignoreElements: element => element.tagName === 'IFRAME' || capturedCanvases.has(element as HTMLCanvasElement),
            onclone: async (document, cloned) => {
                cloned.style.transform = 'none'; cloned.style.overflow = 'hidden'; cloned.style.setProperty('--screen-scale', '1');
                const stage = cloned.parentElement, host = cloned.closest<HTMLElement>('.screen-canvas-host');
                if (stage?.classList.contains('screen-stage')) { stage.style.width = width + 'px'; stage.style.height = height + 'px'; }
                if (host) { host.style.overflow = 'visible'; host.scrollLeft = 0; host.scrollTop = 0; }
                // 截图始终在长页原点合成固定层，保留视口高宽供右边和底部锚点使用。
                if (overlay) {
                    const layer = host?.querySelector<HTMLElement>(':scope > .screen-fixed-sticky > .screen-fixed-layer');
                    if (!layer) throw Error('固定浮层在截图期间发生变化，请重试');
                    cloned.append(layer);
                    Object.assign(layer.style, { top: '0', left: '0', width: overlay.width + 'px', height: overlay.height + 'px', zIndex: '100001', overflow: 'hidden' });
                }
                const style = document.createElement('style');
                style.textContent = '.screen-canvas :is(.screen-selection, .screen-marquee, .screen-guide, .screen-layout-guide) { display: none !important; } .screen-canvas .screen-component[data-selected] { outline: none !important; } .screen-canvas .screen-component[data-drop-target]::after { display: none !important; }';
                document.head.append(style);
                const clonedParents = [...cloned.querySelectorAll<HTMLElement>('.screen-custom-component, .screen-iframe')];
                const images = snapshots.map(({ frame, image, parentIndex, childIndex, embedded }) => {
                    const parent = clonedParents[parentIndex];
                    if (!parent) throw Error(embedded ? '嵌入网页在导出期间发生变化，请重试' : '自定义组件在导出期间发生变化，请重试');
                    const element = document.createElement('img');
                    element.className = frame.className; element.style.cssText = frame.style.cssText; element.src = image;
                    if (embedded) Object.assign(element.style, { width: '100%', height: '100%', display: 'block', border: '0' });
                    parent.insertBefore(element, parent.childNodes[childIndex] || null);
                    return element.decode();
                });
                const clonedSceneParents = [...cloned.querySelectorAll<HTMLElement>('.embedded-scene .w3dr-scene')];
                for (const { canvas, image, parentIndex, childIndex } of sceneSnapshots) {
                    const parent = clonedSceneParents[parentIndex];
                    if (!parent) throw Error('三维场景在导出期间发生变化，请重试');
                    const element = document.createElement('img');
                    element.className = canvas.className; element.style.cssText = canvas.style.cssText; element.style.display = getComputedStyle(canvas).display; element.src = image;
                    parent.insertBefore(element, parent.childNodes[childIndex] || null);
                    images.push(element.decode());
                }
                const clonedMapParents = [...cloned.querySelectorAll<HTMLElement>('.screen-svg3d-surface')];
                for (const { canvas, image, parentIndex, childIndex } of mapSnapshots) {
                    const parent = clonedMapParents[parentIndex];
                    if (!parent) throw Error('三维地图在导出期间发生变化，请重试');
                    const element = document.createElement('img');
                    element.className = canvas.className; element.style.cssText = canvas.style.cssText; element.style.display = getComputedStyle(canvas).display; element.src = image;
                    parent.insertBefore(element, parent.childNodes[childIndex] || null);
                    images.push(element.decode());
                }
                await Promise.all(images);
                await normalizeExportGradients(document, cloned);
                normalizeExportColors(document, cloned);
                await normalizeExportShadows(document, cloned);
            }
        });
        if (canvas.width !== Math.floor(width * scale) || canvas.height !== Math.floor(height * scale)) throw new Error('画布图片尺寸不正确，请调整画布尺寸后重试');
        const changedFrame = snapshotError();
        if (changedFrame) throw new Error(changedFrame);
        if (!scenesCurrent()) throw new Error('三维场景在导出期间发生变化，请重试');
        if (!mapsCurrent()) throw new Error('三维地图在导出期间发生变化，请重试');
        if (!earthsCurrent()) throw new Error('三维地球在导出期间发生变化，请重试');
        if (!chartsCurrent()) throw new Error('三维图表在导出期间发生变化，请重试');
        if (options.watermark) applyExportWatermark(canvas);
        return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('生成画布图片失败')), 'image/png'));
    } finally { for (const snapshot of snapshots) snapshot.dispose?.(); }
}

