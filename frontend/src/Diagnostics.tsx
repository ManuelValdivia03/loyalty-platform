import { useEffect, useState } from 'react';

type Status = 'checking' | 'online' | 'offline' | 'unknown';
const labels: Record<Status, string> = {
  checking: 'Comprobando…', online: 'Disponible', offline: 'No disponible', unknown: 'Sin verificar'
};

async function probe(path: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try { return await fetch(path, { signal: controller.signal, cache: 'no-store' }); }
  finally { clearTimeout(timeout); }
}

export default function App() {
  const [api, setApi] = useState<Status>('unknown');
  const [database, setDatabase] = useState<Status>('unknown');
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    setApi('checking');
    setDatabase('checking');
    try {
      const live = await probe('/api/health/live');
      if (!live.ok || (await live.json()).status !== 'ok') throw new Error();
      setApi('online');
    } catch {
      setApi('offline');
      setDatabase('unknown');
      setBusy(false);
      return;
    }
    try {
      const ready = await probe('/api/health/ready');
      const body = await ready.json();
      setDatabase(ready.ok && body.database === 'connected' ? 'online' : 'offline');
    } catch {
      setDatabase('unknown');
    } finally { setBusy(false); }
  }

  useEffect(() => { void verify(); }, []);
  return (
    <main>
      <header><span className="brand-mark" aria-hidden="true">L</span><span>Loyalty Platform</span><span className="tag">Desarrollo local</span></header>
      <section className="content">
        <p className="eyebrow">Estado del sistema</p>
        <h1>Entorno de desarrollo</h1>
        <p className="intro">Verifica que la aplicación y PostgreSQL estén comunicándose antes de comenzar los módulos de fidelización.</p>
        <section className="status-card" aria-label="Servicios" aria-live="polite">
          <div className="service"><div><h2>Frontend</h2><p>React + Vite</p></div><span className="status online">Disponible</span></div>
          <div className="service"><div><h2>API</h2><p>Node.js + Express</p></div><span className={'status '+api}>{labels[api]}</span></div>
          <div className="service"><div><h2>Base de datos</h2><p>PostgreSQL</p></div><span className={'status '+database}>{labels[database]}</span></div>
          <button type="button" disabled={busy} onClick={()=>void verify()}>{busy ? 'Verificando…' : 'Comprobar conexión'}</button>
        </section>
        <p className="note">Esta pantalla es de diagnóstico. Aún no se emiten tarjetas de Apple Wallet ni Google Wallet.</p>
      </section>
    </main>
  );
}
