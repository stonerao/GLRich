import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../../services/editor-backend/.env', import.meta.url);
const template = readFileSync(new URL('.env.example', target), 'utf8');
const config = template.replace(/^(DB_PASSWORD|JWT_SECRET|DEFAULT_ADMIN_PASSWORD)=$/gm,
    (_, name) => name + '=' + randomBytes(name === 'DEFAULT_ADMIN_PASSWORD' ? 12 : 32).toString('hex'));
writeFileSync(target, config, { flag: 'wx', mode: 0o600 });
process.stdout.write('已在 services/editor-backend/.env 生成独立凭据，请在本地查看管理员初始密码。\n');
