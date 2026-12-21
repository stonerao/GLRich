import path from 'node:path';

export interface W3DRuntimePaths {
  publicRoot: string;
  runtimeRoot: string;
  runtimeSourceRoot: string;
  logRoot: string;
  exportRoot: string;
}

function resolveRoot(value: string | undefined, fallback: string, cwd: string) {
  const configured = value?.trim();
  return path.resolve(cwd, configured || fallback);
}

/**
 * 所有可写/可挂载目录的唯一解析入口。默认落到 service 目录自身
 * （services/editor-backend/{public,runtime,logs,exports}）；
 * 生产/外部挂载通过 W3D_*_ROOT 注入，不需要修改业务模块。
 */
export function getW3DRuntimePaths(
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd(),
): W3DRuntimePaths {
  const runtimeSource = env.W3D_RUNTIME_SOURCE_ROOT?.trim() || env.GLRICH_RUNTIME_DIST_DIR?.trim() || '';
  return Object.freeze({
    publicRoot: resolveRoot(env.W3D_PUBLIC_ROOT || env.EDITOR_PUBLIC_DIR, path.join(cwd, 'public'), cwd),
    runtimeRoot: resolveRoot(env.W3D_RUNTIME_ROOT || env.GLRICH_BASE_RUNTIME_DIR, path.join(cwd, 'runtime'), cwd),
    runtimeSourceRoot: runtimeSource ? path.resolve(cwd, runtimeSource) : '',
    logRoot: resolveRoot(env.W3D_LOG_ROOT || env.APP_LOG_DIR, path.join(cwd, 'logs'), cwd),
    exportRoot: resolveRoot(env.W3D_EXPORT_ROOT, path.join(cwd, 'exports'), cwd),
  });
}
