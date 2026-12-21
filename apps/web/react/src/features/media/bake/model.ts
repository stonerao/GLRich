export interface BakeParams {
    process_mode: 'UV_BAKE' | 'UV_ONLY' | 'BAKE_ONLY'; uv_channel: number; max_face_count: number; bake_type: string;
    ao_strength: number; shadow_strength: number; quality_profile: string; samples: number; margin: number; texture_size: number;
    texture_format: string; texture_binding_mode: string; texture_output_mode: string; texture_apply_to_model: boolean;
    output_format: string; render_device: string; ambient_intensity: number; pass_direct: boolean; pass_indirect: boolean; pass_color: boolean;
}
export interface BakeLight { type: string; energy: number; angle: number; r: number; g: number; b: number }
export interface DynamicSky {
    enabled: boolean; brightness: number; shadow_saturation: number; sky_color: string; horizon_color: string;
    cloud_color: string; sun_color: string; cloud_opacity: number; cloud_density: number; sun_value: number; soft_hard: number;
    sun_direction_x: number; sun_direction_y: number; sun_direction_z: number;
}
export interface BakeSettings { params: BakeParams; lights: BakeLight[]; sky: DynamicSky; overrideLights: boolean; hdr: File | null; meshes: string[] }
export const defaultParams = (): BakeParams => ({ process_mode: 'UV_BAKE', uv_channel: 2, max_face_count: 20000, bake_type: 'COMBINED', ao_strength: 1, shadow_strength: 1, quality_profile: 'BALANCED', samples: 512, margin: 16, texture_size: 1024, texture_format: 'PNG', texture_binding_mode: 'EXTERNAL', texture_output_mode: 'EXTERNAL', texture_apply_to_model: false, output_format: 'glb', render_device: 'GPU', ambient_intensity: 0.15, pass_direct: false, pass_indirect: false, pass_color: true });
export const defaultSky = (): DynamicSky => ({ enabled: false, brightness: 1, shadow_saturation: 1, sky_color: '#6fd6ff', horizon_color: '#f5d1d1', cloud_color: '#ffffff', sun_color: '#ffffff', cloud_opacity: 1, cloud_density: 0.267, sun_value: 1, soft_hard: 1, sun_direction_x: 0, sun_direction_y: 0, sun_direction_z: 1 });
export const defaultLights = (): BakeLight[] => [{ type: 'SUN', energy: 5, angle: 45, r: 1, g: 1, b: 1 }];

function color(value: string, fallback: string) {
    const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    return [1, 3, 5].map(index => (parseInt(hex.slice(index, index + 2), 16) / 255).toFixed(3)).join(',') + ',1.0';
}
export function bakeForm(file: File, settings: BakeSettings) {
    const form = new FormData(), { params, sky, lights, hdr, meshes, overrideLights } = settings;
    form.append('file', file);
    if (hdr && !sky.enabled) form.append('hdr_file', hdr);
    for (const [key, value] of Object.entries(params)) form.append(key, typeof value === 'boolean' ? value ? '1' : '0' : String(value));
    form.append('selected_meshes_json', JSON.stringify(meshes));
    form.append('lights_json', overrideLights && !sky.enabled ? JSON.stringify(lights.map(light => ({ type: light.type, energy: light.energy, angle: light.angle, color: `${light.r},${light.g},${light.b}` }))) : '');
    form.append('use_dynamic_sky', sky.enabled ? '1' : '0');
    for (const key of ['brightness', 'shadow_saturation', 'cloud_opacity', 'cloud_density', 'sun_value', 'soft_hard'] as const) form.append('dynamic_sky_' + key, String(sky[key]));
    for (const [key, fallback] of [['sky_color', '#6fd6ff'], ['horizon_color', '#f5d1d1'], ['cloud_color', '#ffffff'], ['sun_color', '#ffffff']] as const) form.append('dynamic_sky_' + key, color(sky[key], fallback));
    form.append('dynamic_sky_sun_direction', [sky.sun_direction_x, sky.sun_direction_y, sky.sun_direction_z].map(value => Number(value || 0).toFixed(6)).join(','));
    return form;
}
export interface BakeView { cameraPosition: number[]; cameraTarget: number[]; cameraFov: number; cameraUp: number[]; cameraRight: number[]; cameraUpWorld: number[]; cameraBackward: number[]; viewportWidth: number; viewportHeight: number; modelCenter: number[]; modelMaxDimension: number }
export function addPreviewView(form: FormData, view: BakeView | null) {
    if (!view) { form.append('preview_width', '1280'); form.append('preview_height', '720'); return; }
    const width = Math.max(Math.round(view.viewportWidth || 1280), 1), height = Math.max(Math.round(view.viewportHeight || 720), 1), scale = Math.min(1, 1600 / width, 1200 / height);
    for (const [key, value] of [['camera_position', view.cameraPosition], ['camera_target', view.cameraTarget], ['camera_up', view.cameraUp], ['camera_right', view.cameraRight], ['camera_up_world', view.cameraUpWorld], ['camera_backward', view.cameraBackward], ['preview_model_center', view.modelCenter]] as const) form.append(key, value.join(','));
    form.append('camera_fov', String(view.cameraFov)); form.append('preview_model_size', String(view.modelMaxDimension));
    form.append('preview_width', String(Math.max(Math.round(width * scale), 640))); form.append('preview_height', String(Math.max(Math.round(height * scale), 360)));
}
