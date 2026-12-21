export type VideoWallCommand = { action: 'inspect' } | { action: 'assign'; cameraRef: string; slot: number } | { action: 'replace'; cameraRefs: string[] };
export interface VideoWallStatus { count: number; slots: (string | number | null)[]; currentChannel: unknown }
export function createVideoWallRegistry() {
    const walls = new Map<string, { sceneId: string; execute: (command: VideoWallCommand) => VideoWallStatus }>();
    return {
        register(id: string, sceneId: string, execute: (command: VideoWallCommand) => VideoWallStatus) {
            const entry = { sceneId, execute }; walls.set(id, entry);
            return () => { if (walls.get(id) === entry) walls.delete(id); };
        },
        request(id: string, sceneId: string, command: VideoWallCommand) {
            const wall = walls.get(id);
            if (!wall || wall.sceneId !== sceneId) throw Error('未找到已绑定的目标视频墙');
            return wall.execute(command);
        },
        dispose() { walls.clear(); }
    };
}
