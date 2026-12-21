import type { ChatTools } from '@w3d/agent-react/chat/View';
import type { AssetParams, ReferenceAssetRequest } from '@w3d/agent-react/composer/assets';
import { requestEnvelope, readToken } from '../../api/client';
import * as chat from '../../api/agent/chat';
import { desktopAgentAvailable, desktopBuiltinsAvailable, desktopCommandsAvailable, desktopExtensionsAvailable, desktopModelingAvailable, desktopTabs, workspaceHref } from '../../desktop/tabs';
import { WindowActivity } from '../../desktop/extensions/WindowActivity';
import { extensionRequest, type Connection } from '../../desktop/extensions/api';

export const requestReferenceAssets: ReferenceAssetRequest = async <T>(path: string, params: AssetParams, signal: AbortSignal) =>
    await requestEnvelope(path, { baseURL: '', params, signal }) as unknown as T;
export const chatSession = { identity: readToken, api: chat };

export function chatTools(): ChatTools {
    return {
        desktop: desktopAgentAvailable(),
        commands: desktopCommandsAvailable(),
        WindowActivity: desktopBuiltinsAvailable() ? WindowActivity : undefined,
        openExtensions: desktopExtensionsAvailable() ? conversationId => {
            if (conversationId) sessionStorage.setItem('glrich.desktop.extension-conversation', conversationId);
            else sessionStorage.removeItem('glrich.desktop.extension-conversation');
            desktopTabs()?.open(workspaceHref('/glrich/desktop/extensions'), '插件扩展');
        } : undefined,
        list: desktopModelingAvailable() ? signal => extensionRequest<Connection[]>('', 'GET', undefined, signal) : undefined,
        enable: id => extensionRequest<Connection[]>('/' + id + '/enable', 'POST', { enabled: true })
    };
}
