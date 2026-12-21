const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

function localDevAuthToken() {
    const backendRoot = path.resolve(__dirname, '../../services/editor-backend');
    const environment = process.env.NODE_ENV || 'development';
    const config = { ...process.env };
    for (const name of [`.env.${environment}.local`, '.env.local', `.env.${environment}`, '.env']) {
        const file = path.join(backendRoot, name);
        if (!existsSync(file)) continue;
        const values = parseEnv(readFileSync(file, 'utf8'));
        config.LOCAL_DEV_AUTH_TOKEN ??= values.LOCAL_DEV_AUTH_TOKEN;
        config.LOCAL_DEV_AUTH_TOKEN_FILE ??= values.LOCAL_DEV_AUTH_TOKEN_FILE;
    }
    const secretFile = config.LOCAL_DEV_AUTH_TOKEN_FILE?.trim();
    const token = (config.LOCAL_DEV_AUTH_TOKEN || (secretFile && readFileSync(path.resolve(backendRoot, secretFile), 'utf8')))?.trim();
    if (!token) throw new Error('请配置后端 LOCAL_DEV_AUTH_TOKEN 或 LOCAL_DEV_AUTH_TOKEN_FILE');
    return token;
}

module.exports = { localDevAuthToken };
