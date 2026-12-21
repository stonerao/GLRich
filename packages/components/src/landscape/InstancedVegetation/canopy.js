export function bakeCanopy(parts, render, THREE, options = {}) {
    const scene = new THREE.Scene();
    scene.environment = render.scene.environment;
    scene.environmentIntensity = render.scene.environmentIntensity;
    const bakedMaterials = parts.map(({ geometry, material }) => {
        const bakedMaterial = Array.isArray(material) ? material.map(item => item.clone()) : material.clone();
        // r180 的 alphaToCoverage 会改写片元透明度，烘焙时同步预乘颜色，避免还原边缘时出现白边。
        for (const item of Array.isArray(bakedMaterial) ? bakedMaterial : [bakedMaterial]) item.premultipliedAlpha = true;
        scene.add(new THREE.Mesh(geometry, bakedMaterial));
        return bakedMaterial;
    });
    scene.add(new THREE.AmbientLight(0xe7f2ff, 0.3));
    scene.add(new THREE.HemisphereLight(0xe9f3ff, 0x87996c, 0.65));
    const sun = new THREE.DirectionalLight(0xfff6e9, 2.5);
    sun.position.set(40, 70, 20);
    scene.add(sun);

    const cameras = [];
    const bounds = new THREE.Box3();
    const vertex = new THREE.Vector3();
    const heightScale = (options.treeHeight || 16) / 16;
    for (let row = 0; row < 3; row++) {
        const elevation = THREE.MathUtils.degToRad(20 + row * 30);
        for (let column = 0; column < 4; column++) {
            const azimuth = (column * Math.PI) / 2;
            const camera = new THREE.OrthographicCamera(-20, 20, 24, -20, heightScale, 120 * heightScale);
            camera.position.set(
                Math.sin(azimuth) * Math.cos(elevation) * 60,
                Math.sin(elevation) * 60,
                Math.cos(azimuth) * Math.cos(elevation) * 60
            );
            camera.position.multiplyScalar(heightScale);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld();
            parts.forEach(({ geometry }) => {
                const positions = geometry.attributes.position;
                for (let i = 0; i < positions.count; i++) {
                    vertex
                        .fromBufferAttribute(positions, i)
                        .applyMatrix4(camera.matrixWorldInverse);
                    bounds.expandByPoint(vertex);
                }
            });
            cameras.push(camera);
        }
    }
    const left = bounds.min.x - 1;
    const right = bounds.max.x + 1;
    const bottom = bounds.min.y - 1;
    const top = bounds.max.y + 1;
    const geometry = new THREE.PlaneGeometry(right - left, top - bottom);
    geometry.translate((left + right) / 2, (bottom + top) / 2, 0);

    // 各视角共用树根锚点和投影范围，切换俯仰角时不会改变树的落地位置。
    const disposeBakedMaterials = () => bakedMaterials.flat().forEach(material => material.dispose());
    if (options.texture) {
        disposeBakedMaterials();
        return { geometry, width: right - left, texture: options.texture, dispose() { geometry.dispose(); } };
    }
    const tileSize = options.tileSize || 512;
    const target = new THREE.WebGLRenderTarget(tileSize * 4, tileSize * 3, {
        type: THREE.HalfFloatType,
        samples: options.samples ?? 2,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter
    });
    target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    const renderer = render.renderer;
    const previousTarget = renderer.getRenderTarget();
    const clearColor = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    try {
        renderer.autoClear = true;
        renderer.setClearColor(0x000000, 0);
        cameras.forEach((camera, index) => {
        Object.assign(camera, { left, right, bottom, top });
        camera.updateProjectionMatrix();
        target.viewport.set(
            (index % 4) * tileSize,
            Math.floor(index / 4) * tileSize,
            tileSize,
            tileSize
        );
        target.scissor.copy(target.viewport);
        target.scissorTest = true;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        });
    } catch (error) { target.dispose(); geometry.dispose(); throw error; }
    finally { renderer.setRenderTarget(previousTarget); renderer.setClearColor(clearColor, clearAlpha); renderer.autoClear = autoClear; disposeBakedMaterials(); }
    return { target, geometry, width: right - left, texture: target.texture, dispose() { target.dispose(); geometry.dispose(); } };
}

export function createCanopyMaterial(texture, THREE) {
    // 远景图已包含多重采样边缘，r180 再做 alphaToCoverage 会产生亮边。
    const material = new THREE.MeshBasicMaterial({
        map: texture,
        alphaTest: 0.18,
        side: THREE.DoubleSide
    });
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = `varying vec2 canopyCell;\n${shader.vertexShader}`;
        shader.fragmentShader = `varying vec2 canopyCell;\n${shader.fragmentShader}`;
        shader.vertexShader = shader.vertexShader.replace(
            '#include <project_vertex>',
            `
            vec4 root = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            vec3 direction = normalize(cameraPosition - root.xyz);
            float rotation = atan(instanceMatrix[2].x, instanceMatrix[2].z);
            float azimuth = atan(direction.x, direction.z) - rotation;
            float column = mod(floor(azimuth / 1.570796327 + 0.5), 4.0);
            float elevation = degrees(asin(clamp(direction.y, -1.0, 1.0)));
            canopyCell = vec2(column, clamp(floor((elevation - 20.0) / 30.0 + 0.5), 0.0, 2.0));
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            float treeScale = length(instanceMatrix[0].xyz);
            vec4 mvPosition = viewMatrix * vec4(root.xyz + (right * position.x + up * position.y) * treeScale, 1.0);
            gl_Position = projectionMatrix * mvPosition;`
        );
        // 在线性空间还原透明边缘颜色，保留实例色和雾效，避免缩小后出现黑边。
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `
            vec2 canopyUv = (clamp(vMapUv, vec2(0.002), vec2(0.998)) + canopyCell) / vec2(4.0, 3.0);
            vec4 canopyColor = texture2D(map, canopyUv);
            canopyColor.rgb /= max(canopyColor.a, 0.01);
            diffuseColor *= canopyColor;`
        );
    };
    material.customProgramCacheKey = () => 'daylight-canopy-multiview-v1';
    return material;
}
