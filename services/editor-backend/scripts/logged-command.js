const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const [, , command, ...commandArgs] = process.argv;
const logsDir = path.resolve(process.cwd(), process.env.W3D_LOG_ROOT || process.env.APP_LOG_DIR || 'logs');
const processLogPath = path.join(logsDir, 'process.log');
const errorsLogPath = path.join(logsDir, 'errors.log');
const startupLogPath = path.join(logsDir, 'startup.log');

function ensureLogsDir() {
  fs.mkdirSync(logsDir, { recursive: true });
}

function timestamp() {
  return new Date().toISOString();
}

function append(filePath, text) {
  try {
    ensureLogsDir();
    fs.appendFileSync(filePath, text, 'utf8');
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    process.stderr.write(`[logged-command] failed to write log: ${message}\n`);
  }
}

function appendRecord(filePath, context, message) {
  append(filePath, `[${timestamp()}] [${context}] ${message}\n`);
}

function formatError(error) {
  if (error instanceof Error) {
    return error.stack || `${error.name}: ${error.message}`;
  }

  return String(error);
}

function writeOutput(chunk, streamName) {
  const text = chunk.toString();
  append(processLogPath, text);

  if (streamName === 'stderr') {
    append(errorsLogPath, `[${timestamp()}] [process.stderr]\n${text}\n`);
  }
}

if (!command) {
  const message = 'Usage: node scripts/logged-command.js <command> [...args]';
  appendRecord(errorsLogPath, 'startup', message);
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

appendRecord(
  startupLogPath,
  'startup',
  `cwd=${process.cwd()} pid=${process.pid} node=${process.version} command=${[
    command,
    ...commandArgs,
  ].join(' ')}`,
);

const child = spawn(command, commandArgs, {
  cwd: process.cwd(),
  env: process.env,
  stdio: ['inherit', 'pipe', 'pipe'],
  windowsHide: true,
});

child.stdout.on('data', (chunk) => {
  writeOutput(chunk, 'stdout');
  process.stdout.write(chunk);
});

child.stderr.on('data', (chunk) => {
  writeOutput(chunk, 'stderr');
  process.stderr.write(chunk);
});

child.on('error', (error) => {
  const message = formatError(error);
  appendRecord(errorsLogPath, 'process.error', message);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});

child.on('close', (code, signal) => {
  const message = `command exited code=${code} signal=${signal || ''}`;
  appendRecord(startupLogPath, 'exit', message);

  if (code !== 0 || signal) {
    appendRecord(errorsLogPath, 'exit', message);
  }

  process.exitCode = code || (signal ? 1 : 0);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    appendRecord(startupLogPath, 'signal', `received ${signal}`);
    child.kill(signal);
  });
}

process.on('uncaughtException', (error) => {
  const message = formatError(error);
  appendRecord(errorsLogPath, 'wrapper.uncaughtException', message);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  const message = formatError(reason);
  appendRecord(errorsLogPath, 'wrapper.unhandledRejection', message);
  process.stderr.write(`${message}\n`);
});
