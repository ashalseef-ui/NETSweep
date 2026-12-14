import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type {
  Settings,
  SnmpLinkNeighbor,
  SnmpPortMapping,
  SnmpTargetRecord,
  SubnetRecord,
  WireDevice,
  WireEvent,
} from './types.ts';

interface SqliteStatement {
  run(...params: unknown[]): { changes: number };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

type DatabaseSyncConstructor = new (location: string) => SqliteDatabase;

export interface LoadedStorageState {
  devices: WireDevice[];
  events: WireEvent[];
  subnets: SubnetRecord[];
  settings?: Settings;
  scanCount: number;
}

function loadNodeSqliteConstructor(): DatabaseSyncConstructor | null {
  try {
    const req = createRequire(import.meta.url);
    const mod = req('node:sqlite') as { DatabaseSync?: DatabaseSyncConstructor };
    return typeof mod?.DatabaseSync === 'function' ? mod.DatabaseSync : null;
  } catch {
    return null;
  }
}

export class SqliteStorageBackend {
  public readonly dbPath: string;
  private db: SqliteDatabase;

  private constructor(dbPath: string, db: SqliteDatabase) {
    this.dbPath = dbPath;
    this.db = db;
    this.initSchema();
  }

  public static tryCreate(dataDir: string): SqliteStorageBackend | null {
    const DatabaseSync = loadNodeSqliteConstructor();
    if (!DatabaseSync) return null;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const dbPath = path.join(dataDir, 'seefscan.db');
      const legacyDbPath = path.join(dataDir, 'netwatch.db');
      if (!fs.existsSync(dbPath) && fs.existsSync(legacyDbPath)) {
        try {
          fs.copyFileSync(legacyDbPath, dbPath);
        } catch {
          // ignore migration copy error
        }
      }
      const db = new DatabaseSync(dbPath);
      return new SqliteStorageBackend(dbPath, db);
    } catch {
      return null;
    }
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS devices (
        id TEXT PRIMARY KEY,
        ip TEXT NOT NULL,
        mac TEXT NOT NULL,
        status TEXT NOT NULL,
        subnet_id TEXT,
        is_routed INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_devices_ip ON devices(ip);
      CREATE INDEX IF NOT EXISTS idx_devices_mac ON devices(mac);
      CREATE INDEX IF NOT EXISTS idx_devices_status ON devices(status);
      CREATE INDEX IF NOT EXISTS idx_devices_subnet ON devices(subnet_id);

      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        timestamp TEXT NOT NULL,
        type TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_seq ON events(seq);
      CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);

      CREATE TABLE IF NOT EXISTS subnets (
        id TEXT PRIMARY KEY,
        cidr TEXT NOT NULL UNIQUE,
        data TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS snmp_targets (
        id TEXT PRIMARY KEY,
        ip TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        community TEXT NOT NULL,
        port INTEGER NOT NULL DEFAULT 161,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_polled_at TEXT,
        sys_name TEXT,
        sys_descr TEXT
      );

      CREATE TABLE IF NOT EXISTS snmp_topology (
        key TEXT PRIMARY KEY,
        data TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  public hasBeenInitialized(): boolean {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get('schema_ready');
    return Boolean(row);
  }

  public markInitialized(): void {
    this.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('schema_ready', '1');
  }

  public loadState(defaultSettings: Settings): LoadedStorageState {
    const devRows = this.db.prepare('SELECT data FROM devices ORDER BY sort_order ASC').all();
    const evtRows = this.db.prepare('SELECT data FROM events ORDER BY seq ASC').all();
    const subRows = this.db.prepare('SELECT data FROM subnets').all();
    const settingsRow = this.db.prepare('SELECT value FROM meta WHERE key = ?').get('settings');
    const scanCountRow = this.db.prepare('SELECT value FROM meta WHERE key = ?').get('scanCount');

    const devices: WireDevice[] = [];
    for (const r of devRows) {
      try {
        devices.push(JSON.parse(String(r.data)) as WireDevice);
      } catch {
        // ignore corrupt row
      }
    }

    const events: WireEvent[] = [];
    for (const r of evtRows) {
      try {
        events.push(JSON.parse(String(r.data)) as WireEvent);
      } catch {
        // ignore corrupt row
      }
    }

    const subnets: SubnetRecord[] = [];
    for (const r of subRows) {
      try {
        subnets.push(JSON.parse(String(r.data)) as SubnetRecord);
      } catch {
        // ignore corrupt row
      }
    }

    let settings = { ...defaultSettings };
    if (settingsRow?.value) {
      try {
        settings = { ...defaultSettings, ...(JSON.parse(String(settingsRow.value)) as Partial<Settings>) };
      } catch {
        // fallback to default
      }
    }

    const scanCount = scanCountRow?.value ? Number(scanCountRow.value) || 0 : 0;

    return { devices, events, subnets, settings, scanCount };
  }

  public persistAll(state: {
    devices: WireDevice[];
    events: WireEvent[];
    subnets: SubnetRecord[];
    settings: Settings;
    scanCount: number;
  }): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM devices');
      const insertDev = this.db.prepare(
        'INSERT INTO devices (id, ip, mac, status, subnet_id, is_routed, sort_order, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      state.devices.forEach((d, idx) => {
        insertDev.run(
          d.id,
          d.ip,
          d.mac,
          d.status,
          d.subnetId || null,
          d.isRouted ? 1 : 0,
          idx,
          JSON.stringify(d)
        );
      });

      this.db.exec('DELETE FROM events');
      const insertEvt = this.db.prepare(
        'INSERT INTO events (id, seq, timestamp, type, data) VALUES (?, ?, ?, ?, ?)'
      );
      state.events.forEach((e, idx) => {
        insertEvt.run(e.id, idx, e.timestamp, e.type, JSON.stringify(e));
      });

      this.db.exec('DELETE FROM subnets');
      const insertSub = this.db.prepare('INSERT INTO subnets (id, cidr, data) VALUES (?, ?, ?)');
      for (const s of state.subnets) {
        insertSub.run(s.id, s.cidr, JSON.stringify(s));
      }

      const upsertMeta = this.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
      upsertMeta.run('settings', JSON.stringify(state.settings));
      upsertMeta.run('scanCount', String(state.scanCount));
      upsertMeta.run('schema_ready', '1');

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getSnmpTargets(): SnmpTargetRecord[] {
    const rows = this.db
      .prepare('SELECT id, name, ip, community, port, enabled, last_polled_at, sys_name, sys_descr FROM snmp_targets ORDER BY name ASC')
      .all();
    return rows.map(r => ({
      id: String(r.id),
      name: String(r.name),
      ip: String(r.ip),
      community: String(r.community),
      port: Number(r.port) || 161,
      enabled: Number(r.enabled) === 1,
      lastPolledAt: r.last_polled_at ? String(r.last_polled_at) : undefined,
      sysName: r.sys_name ? String(r.sys_name) : undefined,
      sysDescr: r.sys_descr ? String(r.sys_descr) : undefined,
    }));
  }

  public upsertSnmpTarget(target: SnmpTargetRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO snmp_targets
         (id, ip, name, community, port, enabled, last_polled_at, sys_name, sys_descr)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        target.id,
        target.ip,
        target.name,
        target.community,
        target.port,
        target.enabled ? 1 : 0,
        target.lastPolledAt || null,
        target.sysName || null,
        target.sysDescr || null
      );
  }

  public deleteSnmpTarget(id: string): boolean {
    const res = this.db.prepare('DELETE FROM snmp_targets WHERE id = ?').run(id);
    return res.changes > 0;
  }

  public saveSnmpTopology(
    portMappings: SnmpPortMapping[],
    linkNeighbors: SnmpLinkNeighbor[],
    lastPolledAt: string
  ): void {
    const stmt = this.db.prepare('INSERT OR REPLACE INTO snmp_topology (key, data) VALUES (?, ?)');
    stmt.run('portMappings', JSON.stringify(portMappings));
    stmt.run('linkNeighbors', JSON.stringify(linkNeighbors));
    stmt.run('lastPolledAt', JSON.stringify(lastPolledAt));
  }

  public loadSnmpTopology(): {
    portMappings: SnmpPortMapping[];
    linkNeighbors: SnmpLinkNeighbor[];
    lastPolledAt?: string;
  } {
    const getVal = (key: string): string | null => {
      const row = this.db.prepare('SELECT data FROM snmp_topology WHERE key = ?').get(key);
      return row?.data ? String(row.data) : null;
    };
    try {
      const pm = getVal('portMappings');
      const ln = getVal('linkNeighbors');
      const lp = getVal('lastPolledAt');
      return {
        portMappings: pm ? (JSON.parse(pm) as SnmpPortMapping[]) : [],
        linkNeighbors: ln ? (JSON.parse(ln) as SnmpLinkNeighbor[]) : [],
        lastPolledAt: lp ? (JSON.parse(lp) as string) : undefined,
      };
    } catch {
      return { portMappings: [], linkNeighbors: [] };
    }
  }

  public getFileSizeBytes(): number {
    let total = 0;
    for (const p of [this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`]) {
      try {
        if (fs.existsSync(p)) total += fs.statSync(p).size;
      } catch {
        // ignore
      }
    }
    return total;
  }

  public vacuum(): void {
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');
  }

  public integrityCheck(): { ok: boolean; detail: string } {
    const row = this.db.prepare('PRAGMA integrity_check').get();
    const val = row ? String(Object.values(row)[0] || 'ok') : 'ok';
    return { ok: val.toLowerCase() === 'ok', detail: val };
  }

  public close(): void {
    try {
      this.db.close();
    } catch {
      // ignore
    }
  }
}
