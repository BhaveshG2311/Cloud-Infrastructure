const { execFile } = require('child_process');
const { promisify } = require('util');

const execFilePromise = promisify(execFile);

/**
 * Execute a binary safely without shell interpolation.
 */
async function safeExec(command, args = [], options = {}) {
  const timeout = options.timeout ?? 8000;
  try {
    const { stdout, stderr } = await execFilePromise(command, args, {
      timeout,
      maxBuffer: options.maxBuffer ?? 2 * 1024 * 1024,
      windowsHide: true,
      cwd: options.cwd
    });
    return {
      ok: true,
      stdout: (stdout || '').trim(),
      stderr: (stderr || '').trim(),
      code: 0
    };
  } catch (err) {
    return {
      ok: false,
      stdout: (err.stdout || '').trim(),
      stderr: (err.stderr || '').trim(),
      code: typeof err.code === 'number' ? err.code : -1,
      error: err.message || 'Command execution failed'
    };
  }
}

module.exports = { safeExec };
