const path = require('node:path');

const backend = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
if (args.includes('--help')) {
    process.stdout.write('npm run cleanup:orphans -- [--after ID] [--limit 20]\n'
        + 'npm run cleanup:orphans -- --project-id ID [--apply]\n');
} else {
    main().catch(error => {
        process.stderr.write((error instanceof Error ? error.message : '孤立资产盘点失败') + '\n');
        process.exitCode = 1;
    });
}

async function main() {
    const options = { after: '', limit: 20, projectId: '', apply: false };
    for (let index = 0; index < args.length; index++) {
        const argument = args[index];
        if (argument === '--apply') options.apply = true;
        else if (['--after', '--limit', '--project-id'].includes(argument)) {
            const value = args[++index];
            if (!value || value.startsWith('--')) throw Error(argument + ' 缺少参数');
            if (argument === '--limit') options.limit = Number(value);
            else if (argument === '--after') options.after = value;
            else options.projectId = value;
        } else throw Error('未知参数 ' + argument);
    }
    if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100) throw Error('--limit 必须为1至100的整数');
    if (options.apply && !options.projectId) throw Error('--apply 必须指定 --project-id');
    require('ts-node').register({ project: path.join(backend, 'tsconfig.json'), transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node', resolvePackageJsonExports: false, resolvePackageJsonImports: false } });
    const dataSource = require(path.join(backend, 'src/database/data-source.ts')).default;
    const { findOrphanProjectIds, inspectOrphanProject, reconcileOrphanProject } = require(path.join(backend, 'src/asset-cleanup/orphans.ts'));
    try {
        await dataSource.initialize();
        if (options.apply) {
            const result = await reconcileOrphanProject(dataSource, options.projectId);
            process.stdout.write(JSON.stringify({ mode: 'apply', ...result }, null, 2) + '\n');
        } else {
            const ids = options.projectId ? [options.projectId] : await findOrphanProjectIds(dataSource.manager, options.after, options.limit);
            const projects = [];
            for (const id of ids) projects.push(await inspectOrphanProject(dataSource.manager, id));
            process.stdout.write(JSON.stringify({ mode: 'dry-run', projects, nextCursor: options.projectId || ids.length < options.limit ? null : ids.at(-1) }, null, 2) + '\n');
        }
    } finally {
        if (dataSource.isInitialized) await dataSource.destroy();
    }
}
