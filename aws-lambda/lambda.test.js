import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { handler } = require('./index.js');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Lambda handler returns 200 JSON health payload', async () => {
  const res = await handler({ rawPath: '/health', requestContext: { http: { method: 'GET' } } }, { functionName: 'test-fn' });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.status, 'ok');
  assert.equal(body.provider, 'aws-lambda');
  assert.equal(body.functionName, 'test-fn');
});

test('Lambda handler /info returns runtime and memory details', async () => {
  const res = await handler({ rawPath: '/info' }, { memoryLimitInMB: '128' });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.service, 'hybrid-cloud-public-lambda');
  assert.equal(body.memoryLimitMb, '128');
});

test('package.mjs generates a valid ZIP archive', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'package.mjs')]);
  const zipPath = path.join(__dirname, 'dist', 'hybrid-cloud-lambda.zip');
  assert.equal(fs.existsSync(zipPath), true);
  const buf = fs.readFileSync(zipPath);
  assert.equal(buf.subarray(0, 4).toString('hex'), '504b0304');
});
