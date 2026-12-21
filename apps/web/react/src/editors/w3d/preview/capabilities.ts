import { componentsOfType } from '../../../features/agent/industrial/objects';

const sceneTools = ['get_page_state', 'list_actions', 'get_scene_summary', 'list_objects', 'get_object', 'get_view_objects', 'focus_object', 'select_object', 'zoom_camera', 'orbit_object', 'frame_objects', 'restore_camera', 'set_object_visibility', 'isolate_objects', 'restore_visibility', 'set_fullscreen'];
export function standaloneSceneTools(scene: Parameters<typeof componentsOfType>[0]) {
    const tools = [...sceneTools];
    if (!scene) return tools;
    if (componentsOfType(scene, 'WeatherLighting').length === 1) tools.push('set_render_mode');
    const walk = componentsOfType(scene, 'FirstPersonControls').filter(component => component.config?.walk?.enabled);
    if (walk.length) tools.push('exit_walk');
    if (walk.length === 1 && walk[0].getWalkState().ready) tools.push('set_collision_debug');
    return tools;
}
