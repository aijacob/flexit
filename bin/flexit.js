#!/usr/bin/env node
import { main } from '../src/cli.js';
import { log, c, closeAll } from '../src/util.js';

/** Close the speech models, then let the process end by itself; force it if something hangs on. */
async function finish(code) {
  await closeAll();
  process.exitCode = code;
  setTimeout(() => process.exit(code), 3000).unref();
}

main(process.argv.slice(2)).then(
  (code) => finish(code ?? 0),
  (err) => {
    log.err(err.message);
    if (err.hint) console.error(`  ${c.dim(err.hint)}`);
    if (process.env.FLEXIT_DEBUG) console.error(err.stack);
    return finish(1);
  },
);
