export function applyToneBakeShader(shader, material) {
    if (!material.bakeMap) return;

    shader.uniforms.bakeMap = { value: material.bakeMap };
    shader.uniforms.bakeScale = { value: material.bakeScale };
    shader.uniforms.bakeSaturation = { value: material.bakeSaturation };
    shader.uniforms.bakeStrength = { value: material.bakeStrength };
    const uv = material.bakeMap.channel ? `uv${material.bakeMap.channel}` : 'uv';
    const declaration = material.bakeMap.channel ? `#ifndef USE_UV${material.bakeMap.channel}\nattribute vec2 ${uv};\n#endif` : '';
    shader.vertexShader = /* glsl */`
        ${declaration}
        varying vec2 vBakeUv;
        ${shader.vertexShader}
    `.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vBakeUv = ${uv};`
    );
    shader.fragmentShader = /* glsl */`
        uniform sampler2D bakeMap;
        uniform float bakeScale;
        uniform float bakeSaturation;
        uniform float bakeStrength;
        varying vec2 vBakeUv;
        ${shader.fragmentShader}
    `.replace(
        '#include <opaque_fragment>',
        /* glsl */`
        // 幂运算仅作用于明暗，保留少量烘焙色彩，并给深阴影留出细节。
        vec3 bakeSample = texture2D(bakeMap, vBakeUv).rgb;
        float bakeLuminance = dot(bakeSample, vec3(0.2126, 0.7152, 0.0722));
        float bakeLighting = pow(bakeLuminance, bakeScale);
        vec3 bakeTint = mix(vec3(1.0), bakeSample / max(bakeLuminance, 0.001), bakeSaturation);
        outgoingLight *= mix(vec3(1.0), bakeLighting * bakeTint, bakeStrength);
        #include <opaque_fragment>
        `
    );
}
