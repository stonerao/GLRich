import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Spinner } from '@w3d/ui';
import { Color, FrontSide, MeshBasicMaterial, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { mountW3DScene, type W3DRuntime, type W3DRuntimeOptions } from '../../runtime/scene.js';
import type { W3DProject } from '../../core/index.js';

export interface ModelPreviewHandle { capture(): Promise<Blob | null> }
export interface ModelInfo extends Record<string, unknown> { fileName: string; fileSize: number; fileType: string; vertices?: number; triangles?: number }
interface ModelPreviewProps { file: File; onLoaded(info: ModelInfo): void; onThumbnail(blob: Blob): void; onError(message: string): void; runtimeOptions?: W3DRuntimeOptions; ref?: Ref<ModelPreviewHandle> }
function previewMaterials(root: Object3D) {
    const cache = new Map<Material, MeshBasicMaterial>(), bindings: { mesh: Mesh; original: Material | Material[]; replacement: Material | Material[] }[] = [];
    const basic = (material: Material) => {
        const previous = cache.get(material); if (previous) return previous;
        const source = material as Material & { color?: Color; map?: Texture | null; wireframe?: boolean };
        const result = new MeshBasicMaterial({ color: source.color?.clone() || new Color('#bfc7d5'), map: source.map || null,
            transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest, side: source.side ?? FrontSide, wireframe: source.wireframe, fog: false });
        cache.set(material, result); return result;
    };
    root.traverse(object => {
        const mesh = object as Mesh; if (!mesh.isMesh || !mesh.material) return;
        const original = mesh.material, replacement = Array.isArray(original) ? original.map(basic) : basic(original);
        bindings.push({ mesh, original, replacement }); mesh.material = replacement;
    });
    return () => {
        // 材质副本借用原贴图；先恢复原引用，再由 SDK 释放模型资源。
        for (const { mesh, original, replacement } of bindings) if (mesh.material === replacement) mesh.material = original;
        cache.forEach(material => material.dispose()); cache.clear(); bindings.length = 0;
    };
}
export function ModelPreview({ file, onLoaded, onThumbnail, onError, runtimeOptions, ref }: ModelPreviewProps) {
    const container = useRef<HTMLDivElement>(null), runtime = useRef<W3DRuntime | null>(null), capture = useRef<() => Promise<Blob | null>>(async () => null);
    const callbacks = useRef({ onLoaded, onThumbnail, onError }); callbacks.current = { onLoaded, onThumbnail, onError };
    const [state, setState] = useState({ loading: true, error: '', info: null as ModelInfo | null });
    const dracoDecoderPath = runtimeOptions?.dracoDecoderPath;
    useImperativeHandle(ref, () => ({ capture: () => capture.current() }), []);
    useEffect(() => {
        const element = container.current; if (!element) return;
        const url = URL.createObjectURL(file); let active = true, restore = () => {};
        setState({ loading: true, error: '', info: null });
        const project: W3DProject = { schemaVersion: 1, name: '模型预览', scene: {
            renderer: { alpha: false, antialias: true, preserveDrawingBuffer: true }, camera: { fov: 45, far: 1000000 },
            controls: { minDistance: 0.1 }, background: { type: 'color', color: '#1a1a1a' },
            helpers: { grid: { enabled: true, size: 10, divisions: 10, color: '#333333', hideInPreview: false } }
        }, components: [{ id: '__preview_model__', name: '__preview_model__', type: 'ModelLoader', visible: true, previewVisible: true, locked: false,
            config: { url, format: file.name.split('.').pop()?.toLowerCase(), scale: 1, position: [0, 0, 0], castShadow: true, receiveShadow: true, animations: true, autoPlayAnimation: false } }] };
        const current = mountW3DScene(element, project, { readOnly: true, eventsEnabled: false, dracoDecoderPath }); runtime.current = current;
        const screenshot = async () => {
            if (!active) return null;
            await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
            if (!active) return null;
            const scene = current.getScene(); if (!scene) return null;
            scene.controls.instance.update(); scene.camera.instance.updateProjectionMatrix(); scene.renderOnce();
            const canvas = scene.renderer.getDomElement(); if (!canvas) return null;
            const target = document.createElement('canvas'); target.width = 512; target.height = 512;
            const context = target.getContext('2d'); if (!context) throw new Error('无法生成预览缩略图');
            const scale = 512 / Math.max(canvas.width, canvas.height), width = canvas.width * scale, height = canvas.height * scale;
            context.fillStyle = '#1a1a1a'; context.fillRect(0, 0, 512, 512); context.drawImage(canvas, (512 - width) / 2, (512 - height) / 2, width, height);
            return new Promise<Blob | null>(resolve => target.toBlob(blob => resolve(active ? blob : null), 'image/jpeg', 0.9));
        };
        capture.current = screenshot;
        void current.ready.then(async () => {
            if (!active) return;
            const scene = current.getScene(); if (!scene) return;
            const model = scene.componentManager.get('__preview_model__') as unknown as { componentScene: Object3D; getBounds(): { center: number[]; maxDim: number } | null; getGeometryStats(): { vertices?: number; triangles?: number } | null };
            restore = previewMaterials(model.componentScene);
            const bounds = model.getBounds();
            if (bounds) {
                const [x, y, z] = bounds.center, distance = Math.abs((bounds.maxDim || 1) / 2 / Math.tan(Math.PI / 8)) * 2.5;
                scene.camera.updateConfig({ position: [x + distance, y + distance, z + distance], lookAt: [x, y, z] });
                scene.controls.updateConfig({ target: { x, y, z } });
            }
            const info: ModelInfo = { fileName: file.name, fileSize: file.size, fileType: (file.name.split('.').pop() || '').toUpperCase(), ...model.getGeometryStats() };
            setState({ loading: false, error: '', info }); callbacks.current.onLoaded(info);
            const thumbnail = await screenshot(); if (!active) return;
            if (!thumbnail) throw new Error('预览缩略图生成失败');
            callbacks.current.onThumbnail(thumbnail);
        }).catch((reason: unknown) => { if (active) { const error = reason instanceof Error ? reason.message : '模型预览失败'; setState({ loading: false, error, info: null }); callbacks.current.onError(error); } });
        return () => { active = false; capture.current = async () => null; restore(); current.dispose(); URL.revokeObjectURL(url); if (runtime.current === current) runtime.current = null; };
    }, [file, dracoDecoderPath]);
    return <div className="w3dr-asset-preview" aria-label="模型预览" aria-busy={state.loading}><div className="w3dr-asset-preview-canvas" ref={container} />{state.loading && <div className="w3dr-asset-preview-overlay"><Spinner label="加载模型预览" /></div>}{state.error && <p role="alert" className="w3dr-error">{state.error}</p>}{state.info && <div className="w3dr-asset-preview-info">顶点 {state.info.vertices ?? '—'} · 三角面 {state.info.triangles ?? '—'} · 拖动调整预览视角</div>}</div>;
}
