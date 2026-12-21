import { sceneComponentType } from '../../monitor/scene-adapter';
export interface SceneTrackingControl {
    type: 'tracking';
    ref: string;
    owner: string;
    action: 'follow' | 'release';
    entityRef?: string;
}
export interface SceneTrackingTarget { ref: string; entityRef: string }
/** 使用 SDK 临时跟随，解绑或销毁时只释放自己持有的运行控制。 */
export function createSceneTrackingHandler() {
    const leases = new Map<any, { owner: string; target: SceneTrackingTarget }>();
    function release(component: any, owner: string) {
        component.releaseRuntimeFollow(owner);
        leases.delete(component);
    }
    function retain(owner: string, target: SceneTrackingTarget | null) {
        let released = false;
        for (const [component, lease] of leases)
            if (lease.owner === owner && (!target || lease.target.ref !== target.ref || lease.target.entityRef !== target.entityRef)) {
                release(component, owner);
                released = true;
            }
        return released;
    }
    return {
        owner: (component: any) => component.getRuntimeFollowState?.().owner || null,
        sync(components: any[]) { for (const [component, lease] of leases)
            if (!components.includes(component))
                release(component, lease.owner); },
        dispose() { for (const [component, lease] of leases)
            release(component, lease.owner); },
        retain,
        execute(component: any, control: SceneTrackingControl) {
            if (sceneComponentType(component) !== 'RealtimeEntityTracker' || typeof component.beginRuntimeFollow !== 'function')
                throw new Error('目标 SDK 不支持临时实体跟随');
            const current = component.getRuntimeFollowState();
            if (current.owner && current.owner !== control.owner)
                throw new Error('跟随由其它控制器占用，请先释放');
            if (control.action === 'release') {
                release(component, control.owner);
                return null;
            }
            if (control.action !== 'follow' || !control.entityRef || !component.getEntity(control.entityRef))
                throw new Error('请选择已有跟踪实体');
            const target = { ref: control.ref, entityRef: control.entityRef };
            retain(control.owner, target);
            const result = component.beginRuntimeFollow(control.owner, control.entityRef);
            if (result === false || result?.success === false)
                throw new Error(result?.message || '实体跟随失败');
            leases.set(component, { owner: control.owner, target });
            return null;
        },
    };
}
