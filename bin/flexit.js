#!/usr/bin/env node
import { main } from '../src/cli.js';
import { log, c, closeAll } from '../src/util.js';
import { quit } from '../src/exit.js';

/** Close the speech models, then leave. */
const finish = async (code) => { await closeAll(); await quit(code); };

main(process.argv.slice(2)).then(
  (code) => finish(code ?? 0),
  (err) => {
    log.err(err.message);
    if (err.hint) console.error(`  ${c.dim(err.hint)}`);
    if (process.env.FLEXIT_DEBUG) console.error(err.stack);
    return finish(1);
  },
);
