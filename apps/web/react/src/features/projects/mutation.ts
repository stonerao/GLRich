import { ApiError } from '../../api/client';

export function projectMutationUncertain(reason: unknown) {
    // 兼容接口将任意异常包装为 2xx 业务错误，无法据此判断写入是否发生。
    return !(reason instanceof ApiError) || reason.status < 400 || reason.status === 408 || reason.status >= 500;
}
