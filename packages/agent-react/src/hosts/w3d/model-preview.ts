import { Box3, InstancedMesh, Light, Line, LoadingManager, Mesh, Points, SkinnedMesh, Texture, type Material, type Scene } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// 只挂进当前渲染场景，不注册为组件，也不经过编辑器命令、历史或选择。
export async function showModelPreview(scene: Scene, bytes: ArrayBuffer, position: number[], signal: AbortSignal, redraw: () => void) {
    signal.throwIfAborted();
    const manager = new LoadingManager();
    manager.setURLModifier(url => {
        if (!/^(?:data:|blob:)/i.test(url)) throw Error('预览模型包含外部资源，请重新导出为独立 GLB');
        return url;
    });
    const { scene: root } = await new GLTFLoader(manager).parseAsync(bytes, '');
    const resources = new Set<{ dispose(): void }>();
    root.name = 'GLRich.BlenderPlacementPreview';
    root.traverse(node => {
        node.raycast = () => {};
        if (node instanceof Light) node.visible = false;
        if (!(node instanceof Mesh || node instanceof Line || node instanceof Points)) return;
        node.castShadow = false;
        node.receiveShadow = false;
        resources.add(node.geometry);
        if (node instanceof SkinnedMesh && node.skeleton) resources.add(node.skeleton);
        if (node instanceof InstancedMesh) resources.add(node);
        const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) {
            if (resources.has(material)) continue;
            resources.add(material);
            for (const value of Object.values(material)) if (value instanceof Texture) resources.add(value);
            material.transparent = true;
            material.opacity *= 0.48;
            material.depthWrite = false;
        }
    });
    const clear = () => {
        root.removeFromParent();
        for (const resource of resources) {
            resource.dispose();
            if (resource instanceof Texture) resource.image?.close?.();
        }
        resources.clear();
        redraw();
    };
    try {
        signal.throwIfAborted();
        const bounds = new Box3().setFromObject(root);
        if (bounds.isEmpty()) throw Error('模型没有可以预览的几何体');
        // 和 ModelLoader 的 ground-center 保持一致，锚点取包围盒底面中心。
        const { min, max } = bounds;
        root.position.set(position[0] - (min.x + max.x) / 2, position[1] - min.y, position[2] - (min.z + max.z) / 2);
        scene.add(root);
        // 静止画布按需渲染，临时层不会触发组件树更新。
        redraw();
        signal.addEventListener('abort', clear, { once: true });
    } catch (error) {
        clear();
        throw error;
    }
}
