#!/usr/bin/env node
import { main } from '../src/cli.js';
import { log, c } from '../src/util.js';
import { quit } from '../src/exit.js';

main(process.argv.slice(2)).then(
  (code) => quit(code ?? 0),
  (err) => {
    log.err(err.message);
    if (err.hint) console.error(`  ${c.dim(err.hint)}`);
    if (process.env.FLEXIT_DEBUG) console.error(err.stack);
    return quit(1);
  },
);
