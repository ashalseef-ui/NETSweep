import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { fetchSsdpHardwareDetails } from '../server/netenv.ts';

async function listen(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
}

async function close(server: Server): Promise<void> {
  server.close();
  await once(server, 'close');
}

test('SSDP document fetches do not follow redirects', async t => {
  let redirectedRequests = 0;
  const destination = createServer((_req, res) => {
    redirectedRequests++;
    res.end('<root><friendlyName>unexpected</friendlyName></root>');
  });
  const destinationPort = await listen(destination);
  const source = createServer((_req, res) => {
    res.writeHead(302, { Location: `http://127.0.0.1:${destinationPort}/description.xml` });
    res.end();
  });
  const sourcePort = await listen(source);
  t.after(async () => {
    await close(source);
    await close(destination);
  });

  const evidence = await fetchSsdpHardwareDetails(
    '127.0.0.1',
    `http://127.0.0.1:${sourcePort}/description.xml`
  );
  assert.deepEqual(evidence, []);
  assert.equal(redirectedRequests, 0);
});

test('SSDP descriptions exceeding the response limit are ignored', async t => {
  const source = createServer((_req, res) => {
    res.end(`<root>${'x'.repeat(32768)}</root>`);
  });
  const sourcePort = await listen(source);
  t.after(() => close(source));

  const evidence = await fetchSsdpHardwareDetails(
    '127.0.0.1',
    `http://127.0.0.1:${sourcePort}/description.xml`
  );
  assert.deepEqual(evidence, []);
});
