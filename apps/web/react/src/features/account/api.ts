import { readToken, requestData } from '../../api/client';
import { encryptPasswords } from '../../api/password';
export interface UserProfile { id: string; username: string; nickname?: string; email?: string; avatar?: string }
export const fetchProfile = (signal?: AbortSignal) => requestData<UserProfile>('/user/current', { signal });
export async function changeOwnPassword(oldPassword: string, newPassword: string, actor: string) {
    const { encrypted, keyId } = await encryptPasswords([oldPassword, newPassword]);
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开修改密码');
    return requestData('/user/changePassword', { method: 'POST', data: { oldPassword: encrypted[0], newPassword: encrypted[1], keyId } });
}
