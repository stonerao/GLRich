const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { workspaceRoot } = require('../workspace/package-paths.cjs');

const transactionRoot = path.join(workspaceRoot, '.cache', 'workspace-build', 'transactions');
const normalize = file => path.resolve(file).replace(/\\/g, '/');

function fileDigest(file) {
    try { return createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function isWorkspaceOutput(file) {
    const relative = path.relative(path.join(workspaceRoot, 'packages'), path.resolve(file)).replace(/\\/g, '/');
    return /^[^/.][^/]*\/dist(?:\/|$)/.test(relative);
}

function processIsAlive(pid) {
    try { process.kill(pid, 0); return true; }
    catch (error) { return error.code !== 'ESRCH'; }
}

const finishedTransactions = new Map();

function readTransactions() {
    if (!fs.existsSync(transactionRoot)) return [];
    return fs.readdirSync(transactionRoot).filter(name => name.endsWith('.json')).map(name => {
        const file = path.join(transactionRoot, name);
        // finish 原子发布一次终态；扫描依赖时复用历史结果，运行中的事务仍每次读取。
        const finished = finishedTransactions.get(file);
        if (finished) return finished;
        const result = file + '.result';
        const state = { ...JSON.parse(fs.readFileSync(file, 'utf8')), ...(fs.existsSync(result) ? JSON.parse(fs.readFileSync(result, 'utf8')) : {}), file };
        if (state.status === 'complete' || state.status === 'failed') finishedTransactions.set(file, state);
        return state;
    });
}

function runningTransactions() {
    return readTransactions().filter(item => item.status === 'running' && processIsAlive(item.pid));
}

function writeAtomic(file, value) {
    const temporary = file + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(value));
    fs.renameSync(temporary, file);
}

function beginTransaction(roots) {
    fs.mkdirSync(transactionRoot, { recursive: true });
    const id = process.pid + '-' + randomUUID();
    const file = path.join(transactionRoot, id + '.json');
    const before = {};
    function visit(directory) {
        if (!fs.existsSync(directory)) return;
        for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
            const child = path.join(directory, item.name);
            if (item.isDirectory()) visit(child);
            else if (item.isFile()) before[normalize(child)] = fileDigest(child);
        }
    }
    roots.forEach(visit);
    const manifest = path.join(transactionRoot, id + '.manifest');
    fs.writeFileSync(manifest, JSON.stringify(before));
    const state = { id, pid: process.pid, startedAt: Date.now(), status: 'running', roots: roots.map(normalize), manifest };
    writeAtomic(file, state);
    return {
        finish(success) {
            state.status = success ? 'complete' : 'failed';
            state.finishedAt = Date.now();
            writeAtomic(file + '.result', { status: state.status, finishedAt: state.finishedAt });
        }
    };
}

let pendingWait;
async function observeBuilds() {
    const observed = new Map();
    for (;;) {
        const active = runningTransactions();
        active.forEach(item => observed.set(item.file, item));
        if (!active.length) break;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    for (const item of observed.values()) {
        const resultFile = item.file + '.result';
        const result = JSON.parse(fs.readFileSync(fs.existsSync(resultFile) ? resultFile : item.file, 'utf8'));
        if (result.status !== 'complete') throw new Error(`Workspace SDK build did not complete: ${item.id}`);
    }
}

function waitForBuilds() {
    // 一次构建可能产生数千个 HMR 事件，共用轮询，避免阻塞开发服务的 API 代理。
    return pendingWait ||= observeBuilds().finally(() => { pendingWait = undefined; });
}

module.exports = { beginTransaction, fileDigest, isWorkspaceOutput, normalize, readTransactions, runningTransactions, transactionRoot, waitForBuilds };
