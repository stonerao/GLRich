import { createPageAssetScope as createScope } from '@w3d/agent-react/assets/access';
import { readToken } from '../client';

export { assetFontFamily, type AssetIdentity, type PageAssetScope } from '@w3d/agent-react/assets/access';
export function createPageAssetScope(options: Partial<Parameters<typeof createScope>[0]> = {}) {
    return createScope({ ...options, getToken: options.getToken ?? readToken });
}
