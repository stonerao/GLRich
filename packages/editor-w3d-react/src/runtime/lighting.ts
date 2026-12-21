import { AmbientLight, DirectionalLight, HemisphereLight, PointLight, SpotLight, type Light } from 'three';
import type { Scene } from '@w3d/engine';
import { asRecord, type Config } from '../core/index.js';

const factories = {
    ambient: () => new AmbientLight(),
    directional: () => new DirectionalLight(),
    hemisphere: () => new HemisphereLight(),
    point: () => new PointLight(),
    spot: () => new SpotLight()
};
type LightType = keyof typeof factories;
interface Entry { type: LightType; light: Light; alias: string }
const vector = (value: unknown, fallback: number[]) => Array.isArray(value) ? value : value && typeof value === 'object' ? [asRecord(value).x, asRecord(value).y, asRecord(value).z] : fallback;

export function createLighting(scene: Scene) {
    const entries = new Map<string, Entry>();
    const release = (entry: Entry) => {
        entry.light.removeFromParent();
        if (entry.light instanceof DirectionalLight || entry.light instanceof SpotLight) entry.light.target.removeFromParent();
        entry.light.dispose();
        scene.light.ownedLights.delete(entry.light);
        for (const [key, value] of scene.light.lights) if (value === entry.light) scene.light.lights.delete(key);
    };
    return {
        update(value: unknown) {
            // 数组用索引标识运行实例，同类型灯光不能被 type 键合并；不修改作者数组或 ID。
            const configs: [string, Config][] = Array.isArray(value) ? value.map((item, index) => [String(index), asRecord(item)]) : Object.entries(asRecord(value)).filter(([type]) => Object.hasOwn(factories, type)).map(([type, item]) => [type, { ...asRecord(item), type }]);
            const next = new Set(configs.map(([key]) => key));
            for (const [key, entry] of entries) if (!next.has(key)) { release(entry); entries.delete(key); }
            for (const [key, config] of configs) {
                const type = String(config.type);
                if (!Object.hasOwn(factories, type)) throw new Error('尚未支持的灯光类型：' + type);
                const kind = type as LightType;
                let entry = entries.get(key);
                if (entry && entry.type !== kind) { release(entry); entries.delete(key); entry = undefined; }
                if (!entry) {
                    const light = factories[kind]();
                    entry = { type: kind, light, alias: '__react_scene_light__' + key }; entries.set(key, entry);
                    scene.scene.add(light); scene.light.ownedLights.add(light);
                    scene.light.lights.set(entry.alias, light);
                    if (light instanceof DirectionalLight || light instanceof SpotLight) scene.scene.add(light.target);
                }
                const light = entry.light;
                scene.light.lights.set(type, light);
                light.name = String(config.name ?? entry.alias);
                light.visible = config.enabled !== false;
                light.color.set(String(config.color ?? config.skyColor ?? '#ffffff'));
                light.intensity = Number(config.intensity ?? (kind === 'ambient' ? .5 : 1));
                const position = vector(config.position, kind === 'directional' ? [100, 100, 100] : [0, 100, 0]);
                light.position.set(Number(position[0]), Number(position[1]), Number(position[2]));
                if (light instanceof HemisphereLight) light.groundColor.set(String(config.groundColor ?? '#444444'));
                if (light instanceof PointLight || light instanceof SpotLight) { light.distance = Number(config.distance ?? 0); light.decay = Number(config.decay ?? 2); }
                if (light instanceof DirectionalLight || light instanceof SpotLight) {
                    const target = vector(config.target, [0, 0, 0]);
                    light.target.position.set(Number(target[0]), Number(target[1]), Number(target[2]));
                }
                if (light instanceof SpotLight) { light.angle = Number(config.angle ?? Math.PI / 3); light.penumbra = Number(config.penumbra ?? 0); }
                if (light instanceof DirectionalLight || light instanceof PointLight || light instanceof SpotLight) {
                    light.castShadow = config.castShadow === true;
                    const size = Number(config.shadowMapSize ?? 2048);
                    if (light.shadow.mapSize.x !== size || light.shadow.mapSize.y !== size) {
                        light.shadow.dispose(); light.shadow.map = null; light.shadow.mapPass = null;
                        light.shadow.mapSize.set(size, size);
                    }
                    light.shadow.camera.near = .5; light.shadow.camera.far = 500;
                    if (light instanceof DirectionalLight) { light.shadow.camera.left = -100; light.shadow.camera.right = 100; light.shadow.camera.top = 100; light.shadow.camera.bottom = -100; }
                    light.shadow.camera.updateProjectionMatrix(); light.shadow.needsUpdate = true;
                }
            }
            scene.renderer.instance.shadowMap.needsUpdate = true;
        },
        dispose() { entries.forEach(release); entries.clear(); }
    };
}
