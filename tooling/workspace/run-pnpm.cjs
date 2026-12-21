const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

function resolvePnpm() {
    const candidates = [
        process.env.npm_execpath,
        path.join(path.dirname(process.execPath), 'node_modules/pnpm/bin/pnpm.mjs'),
        path.join(path.dirname(process.execPath), 'node_modules/pnpm/bin/pnpm.cjs')
    ];
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
        candidates.push(path.join(dir, 'node_modules/pnpm/bin/pnpm.mjs'));
        candidates.push(path.join(dir, 'node_modules/pnpm/bin/pnpm.cjs'));
        const executable = path.join(dir, 'pnpm');
        if (fs.existsSync(executable)) candidates.push(fs.realpathSync(executable));
    }
    const cli = candidates.find(candidate => candidate && /^pnpm\.(?:cjs|mjs|js)$/.test(path.basename(candidate)) && fs.existsSync(candidate));
    if (!cli) throw new Error('Cannot locate pnpm CLI. Install the version declared in packageManager or launch through pnpm.');
    return cli;
}

function runPnpm(args, options = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [resolvePnpm(), ...args], {
            stdio: 'inherit', windowsHide: true, ...options
        });
        const forward = signal => child.kill(signal);
        const onInterrupt = () => forward('SIGINT');
        const onTerminate = () => forward('SIGTERM');
        process.on('SIGINT', onInterrupt);
        process.on('SIGTERM', onTerminate);
        const cleanup = () => {
            process.off('SIGINT', onInterrupt);
            process.off('SIGTERM', onTerminate);
        };
        child.on('error', error => { cleanup(); reject(error); });
        child.on('exit', (code, signal) => {
            cleanup();
            if (code === 0 && !signal) resolve();
            else reject(new Error(`pnpm ${args.join(' ')} exited with ${signal || code}`));
        });
    });
}

module.exports = { resolvePnpm, runPnpm };

if (require.main === module) {
    runPnpm(process.argv.slice(2)).catch(error => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    });
}
