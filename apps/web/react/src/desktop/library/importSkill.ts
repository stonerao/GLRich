import { unzipSync } from 'fflate';
import { parse } from 'yaml';

const allowed = /\.(md|txt|csv|json|ya?ml|toml|xml|html|css|js|ts|py|sh|ps1)$/i;
const limit = 1400000;
export async function importSkill(selection: File[]) {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const archive = selection.length === 1 && /\.zip$/i.test(selection[0].name);
    if (selection.length > 512 || selection.reduce((sum, file) => sum + file.size, 0) > 8388608) throw new Error('请选择不超过 8 MB 的技能包');
    const texts = new Map<string, string>();
    let size = 0;
    function include(name: string, bytes: number) {
        if (/[\\:]/.test(name) || name.startsWith('/') || name.split('/').includes('..')) throw new Error('技能包包含无效路径');
        if (!allowed.test(name) || name.split('/').some(part => part.startsWith('.'))) return false;
        if ((size += bytes) > limit || bytes > 200000) throw new Error('技能文本总量须小于 1.4 MB，单个文件不超过 200 KB');
        return true;
    }
    if (archive) {
        const files = unzipSync(new Uint8Array(await selection[0].arrayBuffer()), { filter: entry => include(entry.name, entry.originalSize) });
        for (const [name, bytes] of Object.entries(files)) texts.set(name, decoder.decode(bytes));
    } else {
        for (const file of selection) {
            const name = file.webkitRelativePath || file.name;
            if (include(name, file.size)) texts.set(name, decoder.decode(await file.arrayBuffer()));
        }
    }
    const entries = [...texts.keys()].filter(name => /(^|\/)SKILL\.md$/.test(name));
    if (entries.length !== 1) throw new Error('请选择只含一个 SKILL.md 入口的文件夹或 ZIP');
    const prefix = entries[0].slice(0, -8);
    const files = Object.fromEntries([...texts].filter(([name]) => name.startsWith(prefix)).map(([name, text]) => [name.slice(prefix.length), text]));
    const header = /^---\s*\r?\n([\s\S]+?)\r?\n---(?:\r?\n|$)/.exec(files['SKILL.md']);
    const meta = header ? parse(header[1], { maxAliasCount: 0 }) : null;
    if (!meta || typeof meta.name !== 'string' || typeof meta.description !== 'string') throw new Error('SKILL.md 的 YAML 头部应包含 name 和 description');
    return { files, name: meta.name as string, description: meta.description.replace(/\s+/g, ' ') as string,
        version: String(meta.version ?? meta.metadata?.version ?? '1.0'), module: String(meta.module || '通用'),
        source: archive ? selection[0].name : prefix.split('/')[0] || 'SKILL.md', tools: String(meta['allowed-tools'] || meta.dependencies || '未声明') };
}
