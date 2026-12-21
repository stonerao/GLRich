const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { workspaceRoot } = require('../../workspace/package-paths.cjs');
const { assertConfigurationFields } = require('./fields.cjs');

function readCatalog({ sourceRoot, schema, ts }) {
    const source = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'definition.json'), 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'renderers.react.json'), 'utf8'));
    const categories = source.categories;
    const categoryKeys = new Set(categories.map(category => category.keyName));
    if (source.schemaVersion !== 1 || categoryKeys.size !== categories.length || !categories.length) {
        throw new Error('Invalid component category/schema definition');
    }
    const keys = new Set();
    const semanticKinds = new Set();
    const fields = ['key', 'chartKey', 'conKey', 'title', 'package', 'category', 'categoryName'];
    const entries = source.entries.map(entry => {
        const { metadata, implementation, visibility } = entry;
        for (const field of fields) {
            if (typeof metadata[field] !== 'string' || !metadata[field]) throw new Error('Missing component metadata: ' + field);
        }
        if (keys.has(metadata.key)) throw new Error('Duplicate component key: ' + metadata.key);
        keys.add(metadata.key);
        if (!categoryKeys.has(metadata.package)) throw new Error('Unknown component category: ' + metadata.package);
        if (!['public', 'internal', 'deprecated'].includes(visibility)) throw new Error('Invalid component visibility: ' + metadata.key);
        if (typeof implementation !== 'string' || !implementation) throw new Error('Missing component implementation: ' + metadata.key);
        const current = manifest.components[metadata.key];
        if (!current) throw new Error('No renderer registered: ' + metadata.key);
        for (const role of ['renderer', 'inspector', 'defaults']) {
            const file = path.resolve(workspaceRoot, current[role] || '');
            const relative = path.relative(workspaceRoot, file);
            if (!current[role] || relative.startsWith('..') || path.isAbsolute(relative) || !fs.statSync(file).isFile()) {
                throw new Error('Invalid ' + role + ' for ' + metadata.key);
            }
        }
        if (metadata.aliases !== undefined && (!Array.isArray(metadata.aliases) ||
            metadata.aliases.some(alias => typeof alias !== 'string' || !alias.trim()))) {
            throw new Error('Invalid component alias: ' + metadata.key);
        }
        if (visibility === 'public' && (!entry.capability?.purpose?.trim() || !entry.capability.keywords?.length)) {
            throw new Error('Public component needs a purpose and search keywords: ' + metadata.key);
        }
        if (!entry.capability) return { metadata, implementation, visibility };
        const capability = schema.parse(entry.capability);
        const file = path.resolve(workspaceRoot, current.defaults);
        assertConfigurationFields(path.dirname(file), capability, ts, file);
        if (capability.dashboard) {
            const { kind, minBody, recommendedBody } = capability.dashboard;
            if (visibility !== 'public' || semanticKinds.has(kind) ||
                recommendedBody.w < minBody.w || recommendedBody.h < minBody.h) {
                throw new Error('Invalid dashboard capability: ' + metadata.key);
            }
            semanticKinds.add(kind);
        }
        return { metadata, implementation, visibility, capability };
    }).sort((a, b) => a.metadata.key < b.metadata.key ? -1 : a.metadata.key > b.metadata.key ? 1 : 0);
    for (const key of Object.keys(manifest.components)) {
        if (!keys.has(key)) throw new Error('Renderer without component metadata: ' + key);
    }
    const payload = { schemaVersion: 1, categories, entries };
    const revision = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    return { ...payload, revision };
}

module.exports = { readCatalog };
