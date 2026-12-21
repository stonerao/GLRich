import { loadStationTextures } from './bake.js';
import { createStationDisplay } from './display.js';
import { createFloorReflection } from './reflection.js';
import { createFloorFinish, createWallFinish } from './surfaces.js';
import { filterEscalatorMarkings } from './escalator.js';

export async function mountStationAppearance(owner, ceiling) {
    const scene = owner.scene;
    const renderer = scene.renderer.instance;
    const model = scene.get(owner.config.stationModelName);
    if (!model?.getModel) return null;
    const textures = await loadStationTextures(owner.mountSignal);
    if (owner.mountSignal?.aborted) {
        textures.dispose();
        return null;
    }
    const effect = createFloorReflection(renderer);
    const roof = textures.lighting.applyCeiling(ceiling);
    let floor, disposeWall, disposeEscalator, currentModel;
    const syncModel = () => {
        const root = model.getModel();
        if (!root || root === currentModel) return;
        currentModel = root;
        floor?.dispose();
        disposeWall?.();
        disposeEscalator?.();
        root.updateWorldMatrix(true, true);
        floor = createFloorFinish(root, textures.lighting, textures.stone, effect);
        disposeWall = createWallFinish(root, textures.wall);
        disposeEscalator = filterEscalatorMarkings(root);
    };
    syncModel();
    model.on('loadComplete', syncModel);
    const service = scene.getRuntimeService('render');
    const display = service && !service.pipeline
        ? createStationDisplay(renderer, scene.scene, scene.camera.instance, effect, textures.lighting,
            () => owner.config, scene.renderer.options.antialias !== false)
        : null;
    const detach = display && service.registerPipeline(owner, { ...display, enabled: () => owner.visible !== false });
    return {
        status() {
            return { floorSurfaces: floor?.count ?? 0, mainPipeline: Boolean(display), antialias: display?.antialiasStatus() };
        },
        update() {
            if (display || owner.visible === false) return;
            textures.lighting.setEnabled(owner.config.bakedLighting);
            effect.render(scene.scene, scene.camera.instance, owner.config.reflectionStrength, performance.now());
        },
        dispose() {
            model.off('loadComplete', syncModel);
            detach?.();
            display?.dispose();
            floor?.dispose();
            disposeWall?.();
            disposeEscalator?.();
            roof();
            effect.dispose();
            textures.dispose();
        },
    };
}
