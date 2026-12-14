import { NetworkService } from './NetworkService';
import { EngineConnection, HttpNetworkService } from './HttpNetworkService';

export interface ServiceHandle {
  service: NetworkService;
  startupError?: string;
}

function fromQuery(): EngineConnection | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const api = q.get('api');
    const token = q.get('token');
    if (api && token) {
      sessionStorage.setItem('seefscan.conn', JSON.stringify({ baseUrl: api, token }));
      window.history.replaceState(null, '', window.location.pathname);
      return { baseUrl: api, token };
    }
    const saved = sessionStorage.getItem('seefscan.conn') || sessionStorage.getItem('netwatch.conn');
    return saved ? (JSON.parse(saved) as EngineConnection) : null;
  } catch {
    return null;
  }
}

export async function createNetworkService(): Promise<ServiceHandle> {
  const conn = fromQuery() ?? { baseUrl: '', token: '' };
  const svc = new HttpNetworkService(conn);
  try {
    await svc.getNetworkInfo();
    return { service: svc };
  } catch (e) {
    return {
      service: svc,
      startupError: e instanceof Error ? e.message : 'Unable to reach SeefScan live engine.',
    };
  }
}
