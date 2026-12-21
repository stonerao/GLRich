import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';

/**
 * 支持通过 Docker secret 文件传递的敏感配置。
 *
 * 应用只会读取白名单中的 `<变量名>_FILE`，避免任意环境变量被意外覆盖。
 */
const FILE_BACKED_VARIABLES = [
  'DB_PASSWORD',
  'JWT_SECRET',
  'TEMPLATE_ASSET_GRANT_SECRET',
  'DEFAULT_ADMIN_PASSWORD',
  // 按条目声明的 apiKeyEnvKey / 协议兜底使用：
  // 默认预置的 DeepSeek 模型声明从 DEEPSEEK_API_KEY 取 Key
  'DEEPSEEK_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'MAP_API_KEY',
  'LOCAL_DEV_AUTH_TOKEN',
  'COS_SECRET_ID',
  'COS_SECRET_KEY',
] as const;

/**
 * 按应用原有优先级加载本地环境文件，并在最后展开 secret 文件。
 * Docker 环境通常不存在这些文件，因此只会保留 Compose 注入的环境变量。
 */
export function loadApplicationEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): void {
  const nodeEnv = env.NODE_ENV || 'development';
  const envFiles = [
    `.env.${nodeEnv}.local`,
    '.env.local',
    `.env.${nodeEnv}`,
    '.env',
  ];

  for (const envFile of envFiles) {
    loadDotenv({
      path: resolve(process.cwd(), envFile),
      override: false,
      quiet: true,
      processEnv: env as Record<string, string>,
    });
  }

  loadRuntimeEnvFromFiles(env);
}

/**
 * 将 Docker Compose secrets 映射的文件内容加载到对应环境变量。
 */
export function loadRuntimeEnvFromFiles(
  env: NodeJS.ProcessEnv = process.env,
): void {
  for (const variableName of FILE_BACKED_VARIABLES) {
    if (env[variableName]) {
      continue;
    }

    const secretPath = env[`${variableName}_FILE`]?.trim();
    if (!secretPath) {
      continue;
    }

    let value: string;
    try {
      value = readFileSync(secretPath, 'utf8').replace(/[\r\n]+$/, '');
    } catch {
      throw new Error(`无法读取 ${variableName}_FILE 指向的 secret 文件`);
    }

    if (!value) {
      throw new Error(`${variableName}_FILE 指向的 secret 文件为空`);
    }

    env[variableName] = value;
  }
}
