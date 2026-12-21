import type { Scene } from '@w3d/engine';
import type { Object3D } from 'three';
import type { W3DProject } from '../../core/index.js';

export function collectSceneObjectStats(scene: Object3D) {
    let objectCount = 0, meshCount = 0, lightCount = 0;
    scene.traverse(object => { objectCount++; if ('isMesh' in object && object.isMesh) meshCount++; if ('isLight' in object && object.isLight) lightCount++; });
    return { objectCount, meshCount, lightCount };
}
export function canvasDiagnostics(scene: Scene, project: W3DProject, selectedId: string | null, fps: number | null, activeAlarmCount: number) {
    const info = scene.renderer.instance.info, readiness = scene.getRuntimeService('readiness').getSnapshot(), selected = project.components.find(item => item.id === selectedId);
    return { render: { fps, drawCalls: info.render.calls, triangles: info.render.triangles, points: info.render.points, lines: info.render.lines,
        geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length || 0, ...collectSceneObjectStats(scene.scene) },
        scene: { initialized: scene.isInitialized, loading: !readiness.renderReady && !readiness.error, error: String(readiness.error || ''), componentCount: project.components.length,
            selectedComponentId: selected?.id || '', selectedComponentName: selected?.name || '', activeAlarmCount }, updatedAt: new Date().toISOString() };
}
export type CanvasDiagnostics = ReturnType<typeof canvasDiagnostics>;
