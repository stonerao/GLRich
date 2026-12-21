export function getInteractionContext(scene) {
    const renderer = scene?.renderer;
    return {
        domElement: renderer?.getDomElement?.() || renderer?.instance?.domElement || renderer?.domElement,
        camera: scene?.camera?.instance || scene?.camera
    };
}
