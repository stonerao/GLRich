export function isRuntimePublicPath(pathname: string): boolean;
export function selectRuntimeAssets<T, F extends { path: string }>(
  payload: T,
  manifest: { assetBase?: string; files: F[]; optionalAssets?: Record<string, F[]> },
  normalizePath?: (path: string) => string,
): { payload: T; files: F[] };
