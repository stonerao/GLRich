import { useCallback, useRef, useState } from 'react';
import { ApiError, readToken } from '../../../api/client';
import { useAction } from '../../data/useResource';

export function useShareMutation() {
    const action = useAction(),
        token = useRef(readToken()),
        [uncertain, setUncertain] = useState(false);
    const recover = useCallback(() => setUncertain(false), []);
    const run = <T,>(operation: () => Promise<T>, complete?: (value: T) => void) =>
        action.run(async () => {
            if (uncertain) throw Error('请先刷新列表核对操作结果');
            if (readToken() !== token.current) throw Error('登录身份已变化，请重新打开分享管理');
            let value: T;
            try {
                value = await operation();
            } catch (reason) {
                if (reason instanceof ApiError && (reason.status === 0 || reason.status >= 500)) setUncertain(true);
                throw reason;
            }
            if (readToken() !== token.current) throw Error('登录身份已变化，请重新读取操作结果');
            return value;
        }, complete);
    return { ...action, run, uncertain, recover, disabled: action.busy || uncertain };
}
