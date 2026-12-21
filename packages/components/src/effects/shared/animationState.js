/** @typedef {{mode:'internal'|'external',timeSeconds:number,externalTimeSeconds:number|null,paused:boolean}} AnimationState */

/** @param {AnimationState} state */
export function validateAnimationState(state) {
    const finiteTime = value => Number.isFinite(value) && value >= 0;
    if (!state || !finiteTime(state.timeSeconds) || typeof state.paused !== 'boolean'
        || (state.mode === 'internal' ? state.externalTimeSeconds !== null
            : state.mode !== 'external' || !finiteTime(state.externalTimeSeconds))) {
        throw new Error('装饰时钟快照的时间、模式或暂停状态无效');
    }
    return state;
}
