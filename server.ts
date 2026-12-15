import express from 'express';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { DATA_DIR, LedgerStore } from './server/store.ts';
import { NetworkEngine } from './server/engine.ts';
import { openFolderInOS } from './server/netenv.ts';
import { devicesToCsv } from './server/assets.ts';
import type { DevicePatch, Settings, SoftwareAuditRequest } from './server/types.ts';
import { hasValidBearerToken, isLoopbackHost, validateRemoteAccess } from './server/auth.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve('.env');
if (fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const PORT = 3000;
const HOST = process.env.SEEFSCAN_HOST || '127.0.0.1';
const API_TOKEN = process.env.SEEFSCAN_API_TOKEN;
const REQUIRE_API_TOKEN = !isLoopbackHost(HOST);

validateRemoteAccess(HOST, API_TOKEN);

async function bootstrap() {
  const app = express();
  app.use('/v1', (req, res, next) => {
    if (!REQUIRE_API_TOKEN || hasValidBearerToken(req.get('authorization'), API_TOKEN || '')) {
      return next();
    }
    res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(401).json({ error: { code: 'unauthorized', message: 'A valid bearer token is required.' } });
  });
  app.use(express.json());

  const store = new LedgerStore();
  const engine = new NetworkEngine(store);

  app.get('/v1/health', (_req, res) => {
    res.json({ ok: true, version: '0.2.0-alpha.1', runtime: 'node-express' });
  });

  app.get('/v1/network', async (_req, res) => {
    try {
      const info = await engine.getNetworkInfo();
      res.json(info);
    } catch (err) {
      res.status(500).json({ error: { code: 'internal', message: String(err) } });
    }
  });

  app.get('/v1/devices', (_req, res) => {
    res.json(store.getDevices());
  });

  app.get('/v1/devices/:id', (req, res) => {
    const device = store.getDevice(req.params.id);
    if (!device) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Device not found' } });
    }
    res.json(device);
  });

  app.patch('/v1/devices/:id', (req, res) => {
    const patch = req.body as DevicePatch;
    const updated = store.updateDevice(req.params.id, patch);
    if (!updated) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Device not found' } });
    }
    res.json(updated);
  });

  app.post('/v1/devices/:id/merge', (req, res) => {
    const { sourceId } = (req.body || {}) as { sourceId?: string };
    if (!sourceId) {
      return res.status(400).json({ error: { code: 'invalid_argument', message: 'sourceId is required' } });
    }
    const ok = store.mergeDevices(req.params.id, sourceId);
    if (!ok) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Target or source device not found' } });
    }
    res.json({ success: true });
  });

  app.get('/v1/devices/:id/history', (req, res) => {
    res.json(engine.getHistory(req.params.id));
  });

  app.post('/v1/devices/:id/ports', async (req, res) => {
    try {
      const svcs = await engine.scanDevicePorts(req.params.id);
      res.json(svcs);
    } catch (err) {
      res.status(404).json({ error: { code: 'not_found', message: err instanceof Error ? err.message : 'Device not found' } });
    }
  });

  app.post('/v1/devices/:id/software-audit', async (req, res) => {
    const body = (req.body || {}) as Partial<SoftwareAuditRequest>;
    const protocol = body.protocol;
    if (protocol !== 'ssh' && protocol !== 'winrm' && protocol !== 'wmi' && protocol !== 'local') {
      return res.status(400).json({
        error: { code: 'invalid_argument', message: 'protocol must be ssh, winrm, wmi, or local' },
      });
    }
    try {
      const result = await engine.auditDeviceSoftware(req.params.id, {
        protocol,
        port: typeof body.port === 'number' ? body.port : undefined,
        username: typeof body.username === 'string' ? body.username : undefined,
        password: typeof body.password === 'string' ? body.password : undefined,
        privateKey: typeof body.privateKey === 'string' ? body.privateKey : undefined,
        useTls: typeof body.useTls === 'boolean' ? body.useTls : undefined,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Software audit failed';
      const status = msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: { code: status === 404 ? 'not_found' : 'audit_failed', message: msg } });
    }
  });

  app.get('/v1/events', (_req, res) => {
    res.json(store.getEvents());
  });

  app.get('/v1/subnets', async (_req, res) => {
    try {
      const list = await engine.getSubnets();
      res.json(list);
    } catch (err) {
      res.status(500).json({ error: { code: 'internal', message: String(err) } });
    }
  });

  app.post('/v1/subnets', (req, res) => {
    const body = (req.body || {}) as {
      name?: string;
      cidr?: string;
      vlanId?: string;
      gateway?: string;
      description?: string;
      scanEnabled?: boolean;
    };
    if (!body.cidr) {
      return res.status(400).json({ error: { code: 'invalid_argument', message: 'cidr is required' } });
    }
    try {
      const created = store.addCustomSubnet({
        name: body.name || body.cidr,
        cidr: body.cidr,
        vlanId: body.vlanId,
        gateway: body.gateway,
        description: body.description,
        scanEnabled: body.scanEnabled,
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: { code: 'invalid_argument', message: err instanceof Error ? err.message : 'Invalid subnet' } });
    }
  });

  app.patch('/v1/subnets/:id', (req, res) => {
    const updated = store.updateCustomSubnet(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Custom subnet not found' } });
    }
    res.json(updated);
  });

  app.delete('/v1/subnets/:id', (req, res) => {
    const ok = store.removeCustomSubnet(req.params.id);
    if (!ok) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Custom subnet not found' } });
    }
    res.status(204).end();
  });

  app.get('/v1/neighbors', async (_req, res) => {
    try {
      const snapshot = await engine.getNeighbors();
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: { code: 'internal', message: String(err) } });
    }
  });

  app.get('/v1/capabilities', async (_req, res) => {
    try {
      const caps = await engine.getCapabilities();
      res.json(caps);
    } catch (err) {
      res.status(500).json({ error: { code: 'internal', message: String(err) } });
    }
  });

  app.get('/v1/snmp', (_req, res) => {
    res.json(engine.getSnmpSnapshot());
  });

  app.post('/v1/snmp/targets', (req, res) => {
    const body = (req.body || {}) as {
      id?: string;
      name?: string;
      ip?: string;
      community?: string;
      port?: number;
      enabled?: boolean;
    };
    if (!body.ip) {
      return res.status(400).json({ error: { code: 'invalid_argument', message: 'ip is required' } });
    }
    try {
      const saved = engine.addSnmpTarget({
        id: body.id,
        name: body.name || `Switch ${body.ip}`,
        ip: body.ip,
        community: body.community || 'public',
        port: body.port,
        enabled: body.enabled,
      });
      const { community: _masked, ...safeTarget } = saved;
      res.status(201).json({ ...safeTarget, hasCommunity: Boolean(_masked) });
    } catch (err) {
      res.status(400).json({ error: { code: 'invalid_argument', message: err instanceof Error ? err.message : 'Invalid SNMP target' } });
    }
  });

  app.delete('/v1/snmp/targets/:id', (req, res) => {
    const ok = engine.removeSnmpTarget(req.params.id);
    if (!ok) {
      return res.status(404).json({ error: { code: 'not_found', message: 'SNMP target not found' } });
    }
    res.status(204).end();
  });

  app.post('/v1/snmp/poll', async (_req, res) => {
    try {
      const result = await engine.pollSnmpTargets();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: { code: 'internal', message: err instanceof Error ? err.message : 'SNMP poll failed' } });
    }
  });

  app.get('/v1/assets/summary', (_req, res) => {
    res.json(store.getAssetSummary());
  });

  app.get('/v1/assets/export', (req, res) => {
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const devices = store.getDevices();
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="seefscan-assets.json"');
      return res.send(JSON.stringify(devices, null, 2));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="seefscan-assets.csv"');
    return res.send(devicesToCsv(devices));
  });

  app.post('/v1/scans', (req, res) => {
    if (req.body?.source === 'scheduled') {
      const tick = engine.runScheduledScanTick();
      if (tick.skipped) {
        return res.status(200).json({ scanId: tick.scanId, skipped: true, reason: 'scheduled scan skipped, previous scan still running' });
      }
      return res.status(202).json({ scanId: tick.scanId });
    }
    const type = req.body?.type === 'full' ? 'full' : 'quick';
    const target = typeof req.body?.target === 'string' && req.body.target.trim() ? req.body.target.trim() : 'active';
    try {
      const { scanId, alreadyRunning } = engine.startScan(type, target);
      if (alreadyRunning) {
        return res.status(200).json({ scanId, alreadyRunning: true });
      }
      res.status(202).json({ scanId });
    } catch (err) {
      res.status(400).json({ error: { code: 'invalid_argument', message: err instanceof Error ? err.message : 'Invalid scan target' } });
    }
  });

  app.get('/v1/scans/active', (_req, res) => {
    res.json(engine.getActiveScan());
  });

  app.post('/v1/scans/cancel', (_req, res) => {
    const result = engine.cancelScan();
    if (!result.cancelled) {
      return res.status(404).json({ error: { code: 'not_found', message: 'No active scan running' } });
    }
    res.json(result);
  });

  app.post('/v1/scans/:id/cancel', (req, res) => {
    const result = engine.cancelScan(req.params.id);
    if (!result.cancelled) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Active scan not found' } });
    }
    res.json(result);
  });

  app.get('/v1/scans/:id', (req, res) => {
    const job = engine.getScan(req.params.id);
    if (!job) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Scan not found' } });
    }
    res.json(job.snapshot);
  });

  app.get('/v1/scans/:id/stream', (req, res) => {
    const job = engine.getScan(req.params.id);
    if (!job) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Scan not found' } });
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const emitSnapshot = () => {
      const snap = job.snapshot;
      if (snap.done && snap.error) {
        send('scan-error', { message: snap.error });
        cleanup();
        res.end();
        return;
      }
      if (snap.done && snap.result) {
        send('done', snap.result);
        cleanup();
        res.end();
        return;
      }
      send('progress', snap);
    };

    const onChange = () => emitSnapshot();
    const keepAlive = setInterval(() => {
      res.write(': keep-alive\n\n');
    }, 15_000);

    const cleanup = () => {
      clearInterval(keepAlive);
      job.off('change', onChange);
    };

    res.once('close', cleanup);
    job.on('change', onChange);
    emitSnapshot();
  });

  app.post('/v1/ping', async (req, res) => {
    const { ip } = (req.body || {}) as { ip?: string };
    if (!ip || !net.isIP(ip)) {
      return res.status(400).json({ error: { code: 'invalid_argument', message: 'A valid IP address is required.' } });
    }
    const result = await engine.ping(ip);
    res.json(result);
  });

  app.post('/v1/wol', async (req, res) => {
    const { mac } = (req.body || {}) as { mac?: string };
    if (!mac) {
      return res.status(400).json({ error: { code: 'invalid_argument', message: 'mac is required' } });
    }
    try {
      const result = await engine.wakeOnLan(mac);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: { code: 'invalid_argument', message: err instanceof Error ? err.message : 'Invalid MAC' } });
    }
  });

  app.get('/v1/settings', (_req, res) => {
    res.json(store.getSettings());
  });

  app.put('/v1/settings', (req, res) => {
    const body = (req.body || {}) as Partial<Settings>;
    const current = store.getSettings();
    const merged: Settings = { ...current, ...body };
    const validIntervals = new Set(['1m', '5m', '15m', '1h', 'manual']);
    if (!validIntervals.has(merged.scanInterval)) {
      return res.status(400).json({
        error: { code: 'invalid_settings', message: 'scanInterval must be one of: 1m, 5m, 15m, 1h, manual' },
      });
    }
    const saved = store.updateSettings(merged);
    engine.configureScheduler();
    res.json(saved);
  });

  app.get('/v1/data/stats', (_req, res) => {
    res.json(store.getDatabaseStats());
  });

  app.post('/v1/data/vacuum', (_req, res) => {
    res.json(store.vacuum());
  });

  app.post('/v1/data/integrity', (_req, res) => {
    res.json(store.integrityCheck());
  });

  app.post('/v1/data/prune', (req, res) => {
    const olderThanDays = typeof req.body?.olderThanDays === 'number' && req.body.olderThanDays >= 1
      ? req.body.olderThanDays
      : 30;
    const deletedCount = store.pruneEvents(olderThanDays);
    res.json({ deletedCount, olderThanDays });
  });

  app.post('/v1/data/open', async (_req, res) => {
    try {
      await openFolderInOS(DATA_DIR);
      res.status(204).end();
    } catch (err) {
      res.status(501).json({
        error: {
          code: 'unsupported',
          message: err instanceof Error ? err.message : 'Could not open data directory',
        },
      });
    }
  });

  app.delete('/v1/data', (_req, res) => {
    store.clearHistory();
    res.status(204).end();
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`SeefScan live engine listening on http://${HOST}:${PORT}`);
  });
}

bootstrap().catch(err => {
  console.error('Failed to start SeefScan server:', err);
  process.exit(1);
});
