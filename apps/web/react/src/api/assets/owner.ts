import { useEffect, useRef, useState } from 'react';
import { readToken } from '../client';

export const assetIdentityChanged = '登录身份已变化，请重新打开资源库并核对已提交操作';

export function useAssetOwner() {
    const [actor] = useState(readToken), [valid, setValid] = useState(true);
    const invalid = useRef(false), mounted = useRef(false);
    const check = () => {
        if (!invalid.current && readToken() === actor) return;
        invalid.current = true;
        if (mounted.current) setValid(false);
        throw Error(assetIdentityChanged);
    };
    useEffect(() => {
        mounted.current = true;
        const sync = () => {
            if (readToken() !== actor) {
                invalid.current = true;
                setValid(false);
            }
        };
        sync();
        window.addEventListener('storage', sync);
        window.addEventListener('focus', sync);
        document.addEventListener('visibilitychange', sync);
        return () => {
            mounted.current = false;
            window.removeEventListener('storage', sync);
            window.removeEventListener('focus', sync);
            document.removeEventListener('visibilitychange', sync);
        };
    }, [actor]);
    return { valid: valid && readToken() === actor, check };
}
