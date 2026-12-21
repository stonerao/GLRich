import { Matrix4, Vector3 } from 'three';
const profile = { "sourceXPerZ": 0.11, "elevationDegrees": 6.8, "angularDiameterDegrees": 0.38, "energy": 0.58, "color": [1, 0.79, 0.6], "directGrade": { "entry": [1.35, 0.6, 0.1], "hall-south": [3.4, 1.85, 0.28] }, "windowZ": 211.54, "translucentPaneTint": [0.81, 0.83, 0.85], "air": { "apertureMin": [-60, 1.2], "apertureMax": [68, 31.3], "castStartZ": 224, "castEndZ": 32, "mapWidth": 768, "mapHeight": 192, "density": 0.00222, "maximum": 0.096 } };
const { apertureMin, apertureMax, castEndZ, castStartZ, maximum, density } = profile.air;
const slopeX = profile.sourceXPerZ;
const slopeY = Math.hypot(slopeX, 1) * Math.tan(profile.elevationDegrees * Math.PI / 180);
const f = (value) => value.toFixed(6);
export const sunriseScattering = /* glsl */ `
  uniform sampler2D sunriseOcclusion;
  uniform bool sunriseEnabled;
  uniform mat4 sunriseClipToWorld;
  uniform vec3 sunriseEye;

  vec3 sunriseAir(vec2 uv, float depth) {
    if (!sunriseEnabled) return vec3(0.0);
    #ifndef USE_REVERSED_DEPTH_BUFFER
      depth = depth * 2.0 - 1.0;
    #endif
    vec4 surface = sunriseClipToWorld * vec4(uv * 2.0 - 1.0, depth, 1.0);
    vec3 eyeToSurface = surface.xyz / surface.w - sunriseEye;
    float surfaceDistance = length(eyeToSurface);
    vec3 ray = eyeToSurface / max(surfaceDistance, 0.001);
    vec3 inverseRay = 1.0 / (ray + mix(vec3(-0.000001), vec3(0.000001), step(vec3(0.0), ray)));
    const vec3 low = vec3(${f(apertureMin[0])}, 0.12, ${f(castEndZ)});
    const vec3 high = vec3(${f(apertureMax[0])}, ${f(apertureMax[1])}, ${f(profile.windowZ - 0.16)});
    vec3 first = (low - sunriseEye) * inverseRay;
    vec3 last = (high - sunriseEye) * inverseRay;
    vec3 near = min(first, last);
    vec3 far = max(first, last);
    float start = max(0.0, max(near.x, max(near.y, near.z)));
    float end = min(surfaceDistance, min(far.x, min(far.y, far.z)));
    if (end <= start) return vec3(0.0);

    const vec2 toSun = vec2(${f(slopeX)}, ${f(slopeY)});
    const vec2 apertureMin = vec2(${apertureMin.map(f).join(', ')});
    const vec2 apertureSpan = vec2(${f(apertureMax[0] - apertureMin[0])}, ${f(apertureMax[1] - apertureMin[1])});
    const float windowZ = ${f(profile.windowZ)};
    const vec2 source = vec2(15.0, 20.5);
    float windowDistance = (windowZ - sunriseEye.z) / max(ray.z, 0.00001);
    float windowGlow = 0.0;
    if (ray.z > 0.0 && windowDistance > 0.0 && windowDistance < surfaceDistance + 0.55) {
      vec2 atWindow = (sunriseEye.xy + ray.xy * windowDistance - source) / vec2(18.0, 7.0);
      windowGlow = 0.14 * exp(-dot(atWindow, atWindow));
    }
    const float steps = 24.0;
    float stride = (end - start) / steps;
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float integral = 0.0;
    for (int i = 0; i < 24; i++) {
      vec3 p = sunriseEye + ray * (start + (float(i) + mix(0.18, 0.82, jitter)) * stride);
      vec2 aperture = (p.xy + toSun * (windowZ - p.z) - apertureMin) / apertureSpan;
      vec2 edge = min(aperture, 1.0 - aperture);
      if (min(edge.x, edge.y) <= 0.0) continue;
      vec2 encodedDepth = texture2D(sunriseOcclusion, aperture).rg;
      float blockerZ = ${f(castEndZ)} + dot(encodedDepth, vec2(65280.0, 255.0) / 65535.0) * ${f(castStartZ - castEndZ)};
      float light = smoothstep(-0.65, 0.85, p.z - blockerZ);
      vec2 windowPoint = p.xy + toSun * (windowZ - p.z);
      vec2 focus = (windowPoint - source - vec2(0.0, 2.7)) / vec2(23.0, 8.5);
      float densityWeight = mix(0.26, 1.0, exp(-dot(focus, focus)));
      float fade = densityWeight * smoothstep(0.0, 0.018, min(edge.x, edge.y)) * smoothstep(0.0, 5.0, windowZ - p.z)
        * smoothstep(${f(castEndZ)}, ${f(castEndZ + 30)}, p.z);
      integral += light * fade;
    }
    float forward = max(0.0, dot(ray, normalize(vec3(toSun, 1.0))));
    float scatter = min(${f(maximum)}, integral * stride * ${f(density)} * (0.42 + 0.58 * pow(forward, 4.0)));
    return vec3(1.0, 0.64, 0.37) * scatter + vec3(1.0, 0.59, 0.31) * windowGlow;
  }
`;
export function createSunriseVolume() {
    const uniforms = {
        sunriseOcclusion: { value: null },
        sunriseEnabled: { value: false },
        sunriseClipToWorld: { value: new Matrix4() },
        sunriseEye: { value: new Vector3() },
    };
    return {
        uniforms,
        set(texture, enabled) {
            uniforms.sunriseOcclusion.value = texture;
            uniforms.sunriseEnabled.value = enabled && texture !== null;
        },
        update(camera) {
            if (!uniforms.sunriseEnabled.value)
                return;
            uniforms.sunriseClipToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
            uniforms.sunriseEye.value.setFromMatrixPosition(camera.matrixWorld);
        },
    };
}
