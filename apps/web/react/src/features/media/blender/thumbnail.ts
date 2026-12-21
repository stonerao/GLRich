export async function createModelThumbnail(file: File, signal: AbortSignal): Promise<Blob> {
    const [THREE, { GLTFLoader }, { DRACOLoader }] = await Promise.all([
        import('three'), import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/DRACOLoader.js')
    ]);
    signal.throwIfAborted();
    const draco = new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL + 'draco/');
    let renderer: InstanceType<typeof THREE.WebGLRenderer> | undefined;
    let scenes: InstanceType<typeof THREE.Object3D>[] = [];
    try {
        const bytes = await file.arrayBuffer(); signal.throwIfAborted();
        const gltf = await new GLTFLoader().setDRACOLoader(draco).parseAsync(bytes, '');
        scenes = [...new Set([...gltf.scenes, gltf.scene])]; signal.throwIfAborted();
        const model = gltf.scene, bounds = new THREE.Box3().setFromObject(model);
        if (bounds.isEmpty()) throw Error('模型没有可预览的几何');
        const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
        const dimension = Math.max(size.x, size.y, size.z) || 1, distance = dimension * 2.5;
        const scene = new THREE.Scene(); scene.background = new THREE.Color('#1a1a1a'); scene.add(model);
        scene.add(new THREE.AmbientLight(0xffffff, 2));
        const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(2, 3, 4); scene.add(light);
        const camera = new THREE.PerspectiveCamera(45, 1, Math.max(dimension / 1000, 0.001), Math.max(distance * 20, 100));
        camera.position.copy(center).add(new THREE.Vector3(1, 0.8, 1).normalize().multiplyScalar(distance)); camera.lookAt(center);
        renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        renderer.setPixelRatio(1); renderer.setSize(512, 512, false); renderer.render(scene, camera);
        const image = await new Promise<Blob | null>(resolve => renderer!.domElement.toBlob(resolve, 'image/jpeg', 0.9));
        signal.throwIfAborted();
        if (!image) throw Error('缩略图生成失败');
        return image;
    } finally {
        const geometries = new Set<InstanceType<typeof THREE.BufferGeometry>>(), materials = new Set<InstanceType<typeof THREE.Material>>(), textures = new Set<InstanceType<typeof THREE.Texture>>();
        for (const scene of scenes) scene.traverse(object => {
            const mesh = object as InstanceType<typeof THREE.Mesh>;
            if (mesh.geometry) geometries.add(mesh.geometry);
            for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) materials.add(material);
        });
        for (const material of materials) {
            for (const value of Object.values(material)) if (value && typeof value === 'object' && (value as InstanceType<typeof THREE.Texture>).isTexture) textures.add(value as InstanceType<typeof THREE.Texture>);
            material.dispose();
        }
        geometries.forEach(value => value.dispose());
        textures.forEach(value => { const image = value.source?.data as { close?: () => void } | undefined; value.dispose(); image?.close?.(); });
        renderer?.dispose(); renderer?.forceContextLoss(); draco.dispose();
    }
}
