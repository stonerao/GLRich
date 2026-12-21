const childProcess = require('child_process');
const typescript = require('typescript');
const { workspaceWatchFile, workspaceWatchDirectory } = require('../../../tooling/build/watch-workspace.cjs');

// 共享包重建时先等完整输出；相同声明的重复写入不应反复重启 API。
typescript.sys.watchFile = workspaceWatchFile(typescript.sys.watchFile.bind(typescript.sys));
typescript.sys.watchDirectory = workspaceWatchDirectory(typescript.sys.watchDirectory.bind(typescript.sys));

const originalExecSync = childProcess.execSync;

childProcess.execSync = function execSyncWithTaskkillRaceGuard(command, options) {
  try {
    return originalExecSync.call(this, command, options);
  } catch (error) {
    const isWindowsTaskkill =
      process.platform === 'win32' &&
      typeof command === 'string' &&
      /^taskkill\s+\/pid\s+\d+\s+\/T\s+\/F$/i.test(command.trim());

    if (isWindowsTaskkill && error && error.status === 128) {
      return Buffer.alloc(0);
    }

    throw error;
  }
};

require('@nestjs/cli/bin/nest');
