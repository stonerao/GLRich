import { readToken, requestData } from '../../../api/client';
import { createRemotePageSession, type RemoteSendResult } from './session';

export function createProjectRemote(options: {
    projectId: string;
    token: string;
    apiBaseUrl: string;
    pages: () => { id?: string; pageUid: string; pageName: string }[];
    currentPage: () => string;
    navigate: (uid: string) => void;
}) {
    const isCurrent = () => readToken() === options.token;
    return createRemotePageSession({
        ...options,
        kind: 'project',
        isCurrent,
        send: async (payload, signal) => {
            if (!isCurrent()) throw Error('登录身份已变化，请重新打开预览');
            const result = await requestData<RemoteSendResult>('/remote-control/send', {
                baseURL: options.apiBaseUrl,
                method: 'POST',
                headers: { Authorization: 'Bearer ' + options.token },
                data: payload,
                signal
            });
            if (!isCurrent()) throw Error('登录身份已变化，请重新打开预览');
            return result;
        }
    });
}
