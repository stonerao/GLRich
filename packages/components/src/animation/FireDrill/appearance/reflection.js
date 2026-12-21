import { HalfFloatType, Matrix4, PerspectiveCamera, Plane, Quaternion, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { withRendererState } from '@w3d/core';

export function createFloorReflection(renderer) {
    const target = new WebGLRenderTarget(1, 1, {
        type: renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : undefined,
    });
    const reflected = new PerspectiveCamera();
    const plane = new Plane(new Vector3(0, 1, 0));
    const lastProjection = new Matrix4();
    const drawSize = new Vector2(), forward = new Vector3(), point = new Vector3();
    const cameraAtCapture = new Vector3(Infinity, 0, 0), lastOrientation = new Quaternion();
    const viewProjection = { value: new Matrix4() };
    const view = { value: new Vector3() };
    const texel = { value: new Vector2() };
    let lastCapture = -Infinity;

    return {
        render(scene, camera, strength, time) {
            const { x, y, z } = camera.position;
            camera.getWorldDirection(forward);
            const entry = z > 130 && (y < 9.7 || forward.z > 0.35);
            const hall = y > 9.96 && z < 173 && !entry;
            if (!camera.isPerspectiveCamera || !strength || (!entry && !hall) || x < -65 || x > 74 || y > 24 || y < 0.25 || z < -251) {
                view.value.z = 0;
                return;
            }
            const elevation = entry ? 0 : (z < -91 || z > 122 ? 9.9 : 9.72);
            renderer.getDrawingBufferSize(drawSize);
            const ratio = Math.min(0.42, 900 / Math.max(drawSize.x, drawSize.y));
            const width = Math.max(1, Math.floor(drawSize.x * ratio)), height = Math.max(1, Math.floor(drawSize.y * ratio));
            const resized = width !== target.width || height !== target.height;
            const valid = view.value.z > 0 && elevation === view.value.y && !resized;
            if (valid) {
                view.value.z = strength;
                const unchanged = camera.position.distanceToSquared(cameraAtCapture) < 0.000004
                    && camera.quaternion.angleTo(lastOrientation) < 0.0015 && lastProjection.equals(camera.projectionMatrix);
                if (time - lastCapture < (unchanged ? 470 : 90)) return;
            }
            if (resized) {
                target.setSize(width, height);
                texel.value.set(1 / width, 1 / height);
            }
            reflected.copy(camera, false);
            reflected.position.y = 2 * elevation - y;
            reflected.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(plane.normal);
            reflected.lookAt(point.copy(reflected.position).add(forward.reflect(plane.normal)));
            reflected.updateMatrixWorld();
            plane.constant = -elevation - 0.025;
            view.value.z = 0;
            withRendererState(renderer, () => {
                renderer.clippingPlanes = [...renderer.clippingPlanes, plane];
                renderer.setRenderTarget(target);
                renderer.setScissorTest(false);
                renderer.clear();
                renderer.render(scene, reflected);
            });
            viewProjection.value.multiplyMatrices(reflected.projectionMatrix, reflected.matrixWorldInverse);
            view.value.set(entry ? 1 : 2, elevation, strength);
            cameraAtCapture.copy(camera.position);
            lastOrientation.copy(camera.quaternion);
            lastProjection.copy(camera.projectionMatrix);
            lastCapture = time;
        },
        apply(shader) {
            shader.uniforms.stationFloorReflection = { value: target.texture };
            shader.uniforms.stationReflectionProjection = viewProjection;
            shader.uniforms.stationReflectionView = view;
            shader.uniforms.stationReflectionTexel = texel;
            shader.uniforms.stationReflectionCamera = { value: cameraAtCapture };
            shader.fragmentShader = `
                uniform sampler2D stationFloorReflection;
                uniform mat4 stationReflectionProjection;
                uniform vec3 stationReflectionView;
                uniform vec2 stationReflectionTexel;
                uniform vec3 stationReflectionCamera;
            ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
                bool reflectionFloor = (entrance && stationReflectionView.x == 1.0) || (hall && stationReflectionView.x == 2.0);
                if (stationReflectionView.z > 0.0 && reflectionFloor && floorMask > 0.0
                    && abs(p.y - stationReflectionView.y) < 0.24 && distance(cameraPosition, stationReflectionCamera) < 1.3) {
                    vec4 projected = stationReflectionProjection * vec4(p.x, stationReflectionView.y, p.z, 1.0);
                    vec2 uv = projected.xy / projected.w * 0.5 + 0.5;
                    float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
                    if (projected.w > 0.0 && edge > 0.0) {
                        float blur = entrance ? mix(1.3, 3.0, roughnessFactor) : mix(1.8, 5.0, roughnessFactor);
                        vec2 stepSize = stationReflectionTexel * blur;
                        vec3 planar = texture2D(stationFloorReflection, uv).rgb * 0.46;
                        planar += texture2D(stationFloorReflection, uv + vec2(stepSize.x, 0.0)).rgb * 0.135;
                        planar += texture2D(stationFloorReflection, uv - vec2(stepSize.x, 0.0)).rgb * 0.135;
                        planar += texture2D(stationFloorReflection, uv + vec2(0.0, stepSize.y)).rgb * 0.135;
                        planar += texture2D(stationFloorReflection, uv - vec2(0.0, stepSize.y)).rgb * 0.135;
                        float grazing = pow(1.0 - abs(normalize(cameraPosition - p).y), 4.0);
                        float reflectivity = entrance ? 0.18 + 0.30 * grazing : 0.07 + 0.20 * grazing;
                        float weight = clamp(reflectivity * stationReflectionView.z, 0.0, 0.75) * floorMask * smoothstep(0.0, 0.024, edge);
                        outgoingLight = mix(outgoingLight, planar * mix(vec3(0.67), granite, 0.36), weight);
                    }
                }
                #include <opaque_fragment>
            `);
        },
        dispose() { target.dispose(); },
    };
}
