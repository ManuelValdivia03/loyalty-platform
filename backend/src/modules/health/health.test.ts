import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { createApp } from '../../app.js';

async function withServer(checkDatabase: () => Promise<void>, run: (base: string) => Promise<void>) {
  const server = createApp(checkDatabase).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
}

test('liveness responde sin consultar la base', async () => {
  await withServer(async () => { throw new Error('no disponible'); }, async base => {
    const response = await fetch(base + '/api/health/live');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {status:'ok'});
    assert.equal(response.headers.has('x-powered-by'), false);
  });
});

test('readiness comprueba la conexión', async () => {
  await withServer(async () => {}, async base => {
    const response = await fetch(base + '/api/health/ready');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {status:'ok',database:'connected'});
  });
});

test('readiness devuelve 503 sin exponer errores internos', async () => {
  await withServer(async () => { throw new Error('secreto interno'); }, async base => {
    const response = await fetch(base + '/api/health/ready');
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {status:'unavailable',database:'disconnected'});
  });
});

test('rutas inexistentes devuelven 404', async () => {
  await withServer(async () => {}, async base => {
    const response = await fetch(base + '/api/unknown');
    assert.equal(response.status, 404);
  });
});
