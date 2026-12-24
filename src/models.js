/*
 * Getting speech models onto disk. The speech library downloads them too, but it starts loading a
 * file before the write has been closed, which Windows refuses, and a download that is cut off
 * leaves half a model behind that is then used for good. So the large files are fetched here first:
 * under a temporary name, checked for length, closed, and only then given their real name.
 */
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { FlexitError, cacheRoot, mkdirp } from './util.js';

export const modelsDir = () => path.join(cacheRoot(), 'models');

/** Download `files` of a model that are not there yet. Files the model does not have are left to the library. */
export async function fetchModel(repo, files, { host = 'https://huggingface.co', dir = modelsDir(), get = fetch } = {}) {
  for (const f of files) {
    const to = path.join(dir, repo, f);
    if (fs.existsSync(to)) continue;
    let res;
    try { res = await get(new URL(`${repo}/resolve/main/${f}`, `${host.replace(/\/+$/, '')}/`)); } catch (e) { throw new FlexitError(`Could not reach ${new URL(host).host} to download the speech model (${e.cause?.code || e.message})`, 'The first run needs the internet; after that it works offline.'); }
    if (res.status === 404) { await res.body?.cancel(); continue; }
    if (!res.ok || !res.body) throw new FlexitError(`Could not download the speech model ${repo} (${res.status})`, 'Check the internet connection and run it again.');
    mkdirp(path.dirname(to));
    const part = `${to}.${process.pid}.part`, out = fs.createWriteStream(part);
    try {
      let got = 0;
      const closed = finished(out);
      closed.catch(() => {}); // reported by the await below
      for await (const chunk of res.body) { got += chunk.length; if (!out.write(chunk)) await Promise.race([once(out, 'drain'), closed]); }
      out.end();
      await closed;
      const want = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length'));
      if (want && got !== want) throw new FlexitError(`The download of ${path.basename(f)} stopped early (${got} of ${want} bytes)`, 'Run it again.');
      try { fs.renameSync(part, to); } catch (e) { if (!fs.existsSync(to)) throw e; } // another FlexIt got there first
    } finally { out.destroy(); fs.rmSync(part, { force: true }); }
  }
}
