export function filterEscalatorMarkings(root) {
    const materials = new Map(), markings = [];
    root.traverse(mesh => {
        const original = mesh.material;
        if (!mesh.isMesh || !original?.isMeshStandardMaterial || original.name !== 'Escalator safety') return;
        let material = materials.get(original);
        if (!material) {
            material = original.clone();
            material.customProgramCacheKey = () => original.customProgramCacheKey() + ':station-escalator-markings';
            material.onBeforeCompile = (shader, renderer) => {
                original.onBeforeCompile(shader, renderer);
                shader.vertexShader = 'varying float stationTreadRun;\n' + shader.vertexShader.replace(
                    '#include <begin_vertex>', '#include <begin_vertex>\nstationTreadRun = position.x;');
                shader.fragmentShader = 'varying float stationTreadRun;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
                    #include <map_fragment>
                    // 28 mm 黄线落入亚像素时逐渐降低它与踏板的色差。
                    float marking = 1.0 - smoothstep(0.028, 0.095, fwidth(stationTreadRun));
                    diffuseColor.rgb = mix(vec3(0.16, 0.155, 0.135), diffuseColor.rgb, mix(0.16, 1.0, marking));
                `);
            };
            materials.set(original, material);
        }
        mesh.material = material;
        markings.push({ mesh, original, material });
    });
    return () => {
        for (const { mesh, original, material } of markings) if (mesh.material === material) mesh.material = original;
        for (const material of materials.values()) material.dispose();
    };
}
