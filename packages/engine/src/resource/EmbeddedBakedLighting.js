import { SRGBColorSpace } from 'three';

export function embeddedBakedLighting(parser, anisotropy) {
    const name = 'W3D_baked_lighting';
    return {
        name,
        async afterRoot(gltf) {
            const extension = parser.json.extensions?.[name];
            if (!extension) return;

            const atlas = new Map();
            const entries = Object.entries(extension.atlases);
            async function load(index) {
                const texture = await parser.getDependency('texture', index);
                texture.channel = 1;
                texture.colorSpace = SRGBColorSpace;
                texture.anisotropy = anisotropy;
                return texture;
            }

            const loaded = new Set();
            try {
                for (let i = 0; i < entries.length; i += 2) {
                    const batch = entries.slice(i, i + 2);
                    const maps = await Promise.allSettled(batch.flatMap(([, { diffuse, radiance }]) => [load(diffuse), load(radiance)]));
                    for (const map of maps) if (map.status === 'fulfilled') loaded.add(map.value);
                    const failed = maps.find(map => map.status === 'rejected');
                    if (failed?.status === 'rejected') throw failed.reason;
                    batch.forEach(([id, { scale }], index) => {
                        const diffuse = maps[index * 2];
                        const radiance = maps[index * 2 + 1];
                        if (diffuse.status === 'fulfilled' && radiance.status === 'fulfilled') {
                            atlas.set(id, { diffuse: diffuse.value, radiance: radiance.value, scale });
                        }
                    });
                }
            } catch (error) {
                for (const texture of loaded) texture.dispose();
                throw error;
            }
            gltf.userData.embeddedBakedLighting = atlas;
        },
    };
}
