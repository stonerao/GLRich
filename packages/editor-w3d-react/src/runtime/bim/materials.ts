import type { Color, Material, Mesh } from 'three';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import type { BimVisualStyle } from './meta.js';

type ColoredMaterial = Material & { color?: Color; emissive?: Color; emissiveIntensity?: number };
export interface AlarmModelStyle { color: string; intensity: number; blink: boolean }
interface OwnedMaterial { original: Material | Material[]; render: Material | Material[]; clones: ColoredMaterial[]; signature: string; pulse: boolean }
export function createBimMaterials(instance: ModelLoader) {
    const owned = new Map<Mesh, OwnedMaterial>();
    const changed = () => { instance.markPerformanceMaterialsDirty(true); instance.syncPerformanceBatchMatrices(true); };
    const release = (mesh: Mesh, record: OwnedMaterial) => { if (mesh.material === record.render) mesh.material = record.original; for (const material of record.clones) material.dispose(); owned.delete(mesh); };
    return {
        apply(styles: Map<string, BimVisualStyle>, highlighted: Set<string>, actions: Map<string, AlarmModelStyle> = new Map()) {
            if (!owned.size && !styles.size && !highlighted.size && !actions.size) return;
            const meshes = instance.getMeshListSnapshot() as Mesh[]; let dirty = false;
            const present = owned.size ? new Set(meshes) : null;
            for (const [mesh, record] of owned) if (!present?.has(mesh) || mesh.material !== record.render || !styles.has(mesh.name) && !highlighted.has(mesh.name) && !actions.has(mesh.name)) { release(mesh, record); dirty = true; }
            for (const mesh of meshes) {
                const style = styles.get(mesh.name), action = actions.get(mesh.name), manual = highlighted.has(mesh.name); if ((!style && !action && !manual) || !mesh.material) continue;
                let record = owned.get(mesh);
                if (!record) { const original = mesh.material, clones = (Array.isArray(original) ? original : [original]).map(material => material.clone()); record = { original, render: Array.isArray(original) ? clones : clones[0], clones, signature: '', pulse: false }; mesh.material = record.render; owned.set(mesh, record); }
                const signature = JSON.stringify([style, action, manual]); if (signature === record.signature) continue; record.signature = signature; record.pulse = Boolean(action?.blink && !manual);
                const original = record.original;
                record.clones.forEach((material, index) => {
                    material.copy((Array.isArray(original) ? original[index] : original) as ColoredMaterial);
                    if (style) { material.color?.set(style.color); material.emissive?.set(style.emissive); if (material.emissiveIntensity !== undefined) material.emissiveIntensity = style.emissiveIntensity; material.transparent = style.transparent; material.opacity = style.opacity; }
                    if (action) { if (material.emissive) { material.emissive.set(action.color); material.emissiveIntensity = action.intensity; } else material.color?.set(action.color); if (action.blink) { material.transparent = true; material.opacity = 0.55; } }
                    if (manual) { if (material.emissive) { material.emissive.set('#ffff00'); material.emissiveIntensity = 0.3; } else material.color?.set('#ffff00'); }
                    material.needsUpdate = true;
                }); dirty = true;
            }
            if (dirty && meshes.length) changed();
        },
        pulse(now: number) { let dirty = false; for (const record of owned.values()) if (record.pulse) { for (const material of record.clones) material.opacity = 0.45 + (Math.sin(now / 1000 * 7) + 1) * 0.25; dirty = true; } if (dirty) changed(); },
        stats: () => ({ meshes: owned.size, materials: [...owned.values()].reduce((sum, record) => sum + record.clones.length, 0) }),
        dispose() { const meshes = instance.getMeshListSnapshot() as Mesh[], dirty = [...owned.keys()].some(mesh => meshes.includes(mesh)); for (const [mesh, record] of [...owned]) release(mesh, record); if (dirty && meshes.length) changed(); }
    };
}
