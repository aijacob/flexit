import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fetchModel } from '../src/models.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-models-'));
const all = () => fs.readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => /\.(onnx|part)/.test(f)).sort();
const body = (n) => new Uint8Array(n).map((_, i) => i % 251);
const reply = (bytes, headers = {}) => new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 70000) c.enqueue(bytes.slice(i, i + 70000)); c.close(); } }), { headers: { 'content-length': String(bytes.length), ...headers } });

test('model files: written whole, closed, and only fetched once', async () => {
  const asked = [], bytes = body(1_000_000);
  const get = async (u) => { asked.push(String(u)); return String(u).endsWith('none.onnx') ? new Response('', { status: 404 }) : reply(bytes); };
  await fetchModel('a/b', ['onnx/x.onnx', 'onnx/none.onnx'], { dir, get, host: 'https://models.example/' });
  assert.deepEqual(asked, ['https://models.example/a/b/resolve/main/onnx/x.onnx', 'https://models.example/a/b/resolve/main/onnx/none.onnx']);
  assert.deepEqual(all(), ['a/b/onnx/x.onnx']);
  assert.ok(Buffer.from(bytes).equals(fs.readFileSync(path.join(dir, 'a/b/onnx/x.onnx'))));
  await fetchModel('a/b', ['onnx/x.onnx'], { dir, get: () => assert.fail('already here') });
});

test('model files: a download that is cut off leaves nothing behind', async () => {
  await assert.rejects(fetchModel('a/c', ['onnx/x.onnx'], { dir, get: async () => reply(body(5000), { 'content-length': '9000' }) }), /stopped early \(5000 of 9000 bytes\)/);
  const broken = async () => new Response(new ReadableStream({ pull(c) { if (this.n) c.error(new Error('connection lost')); else { this.n = 1; c.enqueue(body(5000)); } } }));
  await assert.rejects(fetchModel('a/c', ['onnx/x.onnx'], { dir, get: broken }), /connection lost/);
  await assert.rejects(fetchModel('a/c', ['onnx/x.onnx'], { dir, get: async () => new Response('', { status: 503 }) }), /\(503\)/);
  await assert.rejects(fetchModel('a/c', ['onnx/x.onnx'], { dir, get: async () => { throw new TypeError('fetch failed'); } }), /Could not reach huggingface\.co/);
  assert.deepEqual(all(), ['a/b/onnx/x.onnx']);
});
