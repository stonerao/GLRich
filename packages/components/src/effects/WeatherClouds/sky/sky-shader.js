export const skyVertexShader = /* glsl */`
    varying vec3 skyDirection;
    void main() {
        skyDirection = mat3(modelMatrix) * position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * skyDirection, 1.0);
        // 天空固定在最远深度，只填充静态场景未覆盖的像素。
        gl_Position = clip.xyww;
    }
`;

export const skyFragmentShader = /* glsl */`
    uniform sampler2D cloudFrom;
    uniform sampler2D cloudTo;
    uniform float cloudBlend;
    uniform vec3 sunDirection;
    uniform vec3 zenithColor;
    uniform vec3 horizonColor;
    uniform vec3 groundColor;
    varying vec3 skyDirection;

    void main() {
        vec3 direction = normalize(skyDirection);
        float elevation = max(direction.y, 0.0);
        vec3 color = mix(horizonColor, zenithColor, pow(elevation, 0.45));
        float sunAlignment = max(dot(direction, sunDirection), 0.0);
        color += vec3(1.0, 0.84, 0.64) * (
            pow(sunAlignment, 16.0) * 0.08 + pow(sunAlignment, 160.0) * 0.18
        );
        color += vec3(18.0, 16.5, 14.0) * smoothstep(0.99994, 0.999975, sunAlignment);
        vec2 uv = vec2(atan(direction.z, direction.x) / 6.28318530718 + 0.5, pow(elevation, 0.4));
        vec4 cloud = mix(texture2D(cloudFrom, uv), texture2D(cloudTo, uv), cloudBlend);
        color = color * cloud.a + cloud.rgb;
        color = mix(groundColor, color, smoothstep(-0.12, 0.015, direction.y));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;
