const fs = require('node:fs');
const path = require('node:path');
const { fileDigest, isWorkspaceOutput, normalize, runningTransactions } = require('./transaction.cjs');

function workspaceWatchFile(watchFile) {
    return (file, callback, ...options) => {
        if (!isWorkspaceOutput(file)) return watchFile(file, callback, ...options);
        let digest = fileDigest(file), timer, pending, closed = false;
        const flush = () => {
            if (closed) return;
            if (runningTransactions().length) { timer = setTimeout(flush, 100); return; }
            const next = fileDigest(file);
            if (next !== digest) { digest = next; callback(...pending); }
        };
        const watcher = watchFile(file, (...event) => {
            pending = event;
            clearTimeout(timer);
            flush();
        }, ...options);
        return { close() { closed = true; clearTimeout(timer); watcher.close(); } };
    };
}

function workspaceWatchDirectory(watchDirectory) {
    return (directory, callback, ...options) => {
        const pending = new Map(), manifests = new Map();
        let timer, closed = false;
        function currentFiles(file) {
            if (!fs.existsSync(file)) return [];
            if (fs.statSync(file).isFile()) return [normalize(file)];
            return fs.readdirSync(file).flatMap(name => currentFiles(path.join(file, name)));
        }
        const flush = () => {
            if (closed) return;
            if (runningTransactions().length) { timer = setTimeout(flush, 100); return; }
            for (const [name, event] of pending) {
                let before = manifests.get(event.transaction.id);
                if (!before) { before = Object.keys(JSON.parse(fs.readFileSync(event.transaction.manifest, 'utf8'))); manifests.set(event.transaction.id, before); }
                const file = normalize(name), previous = before.filter(item => item === file || item.startsWith(file + '/')).sort();
                const current = currentFiles(name).sort();
                // 内容变更由 watchFile 处理；目录监听只需报告构建完成后的文件增删。
                if (previous.length !== current.length || previous.some((item, index) => item !== current[index])) callback(name);
            }
            pending.clear(); timer = undefined;
        };
        const watcher = watchDirectory(directory, name => {
            if (/[/\\]vite(?:\.[^./\\]+)*\.config\.[^/\\]+\.timestamp-\d+-[a-f\d]+\.(?:mjs|cjs|js)$/.test(name)) return;
            const file = normalize(name), transaction = isWorkspaceOutput(name) ? runningTransactions().find(item => item.roots.some(root => file === root || file.startsWith(root + '/'))) : undefined;
            if (!transaction) { callback(name); return; }
            pending.set(name, { transaction });
            if (!timer) timer = setTimeout(flush, 100);
        }, ...options);
        return { close() { closed = true; clearTimeout(timer); pending.clear(); watcher.close(); } };
    };
}

module.exports = { workspaceWatchFile, workspaceWatchDirectory };
