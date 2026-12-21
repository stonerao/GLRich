import type { AxiosRequestConfig } from 'axios';
import { requestData } from './client';
export async function encryptPasswords(values: string[], config: AxiosRequestConfig = {}) {
    const [key, { default: JSEncrypt }] = await Promise.all([
        requestData<{ publicKey: string; keyId?: string }>('/auth/getPublicKey', { ...config, params: { _t: Date.now() } }),
        import('jsencrypt')
    ]);
    const cipher = new JSEncrypt();
    cipher.setPublicKey(key.publicKey);
    const encrypted = values.map(value => { const result = cipher.encrypt(value); if (!result) throw Error('密码加密失败，请重试'); return result; });
    return { encrypted, keyId: key.keyId };
}
export async function encryptPassword(password: string, config?: AxiosRequestConfig) { const result = await encryptPasswords([password], config); return { encrypted: result.encrypted[0], keyId: result.keyId }; }
