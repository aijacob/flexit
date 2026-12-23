/* Leaving the process cleanly on every system. */

const flush = (s) => new Promise((done) => { if (s.destroyed || !s.writable) done(); else s.write('', () => done()); });

/**
 * Exit with `code`.
 * On a Mac, the speech library (onnxruntime 1.21) aborts while the process shuts down, so a finished render
 * would still report exit code 134. Replacing the process with one that only returns the code skips that step.
 * https://github.com/microsoft/onnxruntime/issues/24579
 */
export async function quit(code = 0, { platform = process.platform } = {}) {
  if (platform === 'darwin' && typeof process.execve === 'function') {
    await Promise.all([flush(process.stdout), flush(process.stderr)]);
    process.emit('exit', code);
    try { process.execve('/bin/sh', ['sh', '-c', `exit ${Number(code) & 255}`], {}); } catch { /* exit the usual way */ }
  }
  process.exit(code);
}
