import { useEffect, useState, type FormEvent } from 'react';
import Diagnostics from './Diagnostics';
import GoogleButton from './GoogleButton';

type Membership = { business_id:string; name:string; role:'owner'|'employee'; status:'pending'|'active' };
type Session = { user:{id:string;name:string;email:string;isPlatformAdmin:boolean;googleLinked:boolean;emailVerified:boolean}; businesses:Membership[] };
type Mode = 'login' | 'register';

class ApiError extends Error {
  constructor(message:string,readonly status:number) { super(message); }
}
async function request<T>(path:string,method='GET',body?:unknown):Promise<T> {
  const response = await fetch('/api/auth'+path,{
    method,cache:'no-store',credentials:'same-origin',
    ...(method==='GET'?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body??{})})
  });
  const data = response.status===204 ? null : await response.json().catch(()=>null);
  if (!response.ok) throw new ApiError(data?.error??'No se pudo completar la solicitud.',response.status);
  if (response.status!==204 && !data) throw new Error('La API no está disponible.');
  return data as T;
}

export default function App() {
  const [mode,setMode] = useState<Mode>('login');
  const [session,setSession] = useState<Session|null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [name,setName] = useState('');
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [diagnostics,setDiagnostics] = useState(false);

  useEffect(()=>{
    let mounted = true;
    request<Session>('/me').then(s=>{if(mounted)setSession(s);}).catch(e=>{
      if(mounted && (!(e instanceof ApiError) || e.status!==401)) setError('No se pudo conectar con el servidor. Comprueba el estado del sistema.');
    }).finally(()=>{if(mounted)setLoading(false);});
    return ()=>{mounted=false;};
  },[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try {
      if(mode==='register') {
        await request('/register','POST',{name,email,password});
        setMode('login');setName('');setMessage('Si el registro es válido, ya puedes iniciar sesión.');
      } else {
        setSession(await request<Session>('/login','POST',{email,password}));
      }
      setPassword('');
    } catch(e) {setError(e instanceof Error?e.message:'No se pudo conectar con el servidor.');}
    finally {setBusy(false);}
  }

  async function logout() {
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try {await request('/logout','POST');setSession(null);setPassword('');setMode('login');}
    catch {setError('No fue posible cerrar sesión. Intenta de nuevo.');}
    finally {setBusy(false);}
  }
  function acceptGoogle(value:Session) {setPassword('');setError('');setMessage('');setSession(value);}
  function switchMode() {setMode(mode==='login'?'register':'login');setPassword('');setMessage('');setError('');}

  if(diagnostics) return <><div className="diagnostics-back"><button className="secondary" onClick={()=>setDiagnostics(false)}>Volver a mi cuenta</button></div><Diagnostics/></>;
  return <main>
    <header><span className="brand-mark" aria-hidden="true">L</span><span>Loyalty Platform</span><button type="button" className="header-link" onClick={()=>setDiagnostics(true)}>Estado del sistema</button></header>
    {loading ? <section className="content" role="status">Comprobando sesión…</section> : session ?
      <section className="content dashboard">
        <div className="dashboard-top"><div><p className="eyebrow">Mi cuenta</p><h1>Hola, {session.user.name}</h1><p className="intro">{session.user.email}</p></div><button className="secondary logout" disabled={busy} onClick={()=>void logout()}>{busy?'Cerrando…':'Cerrar sesión'}</button></div>
        {error && <p className="feedback error" role="alert">{error}</p>}
        <section className="auth-card"><h2>Mis establecimientos</h2>
          {session.businesses.length ? <div className="business-list">{session.businesses.map(b=><div className="service" key={b.business_id}><div><h3>{b.name}</h3><p>{b.role==='owner'?'Propietario':'Empleado'}</p></div><span className={'status '+(b.status==='active'?'online':'checking')}>{b.status==='active'?'Activo':'Pendiente'}</span></div>)}</div>
          : <div className="empty"><strong>No tienes establecimientos registrados</strong><p>En la siguiente etapa podrás crear y configurar tu establecimiento.</p></div>}
        </section>
        <section className="auth-card account-security"><h2>Seguridad de mi cuenta</h2>
          <p className="field-hint">{session.user.emailVerified?'Correo verificado':'Correo pendiente de verificación'}</p>
          {session.user.googleLinked?<p className="google-linked">Google vinculado</p>:<GoogleButton<Session> link onSuccess={acceptGoogle} onBusy={setBusy}/>}
        </section>
      </section> :
      <section className="auth-layout">
        <div className="auth-intro"><p className="eyebrow">Fidelización digital</p><h1>Haz que tus clientes vuelvan.</h1><p className="intro">Gestiona la fidelidad de tus clientes desde un solo lugar.</p><div className="stamp-example" aria-hidden="true"><div className="stamp-card-title"><span>Tarjeta de sellos</span><span>3 / 6</span></div><div className="stamp-row">{[0,1,2,3,4,5].map(i=><span key={i} className={i<3?'filled':''}>{i<3?'✓':'•'}</span>)}</div><div className="stamp-caption">Vista ilustrativa de una tarjeta</div></div></div>
        <div className="auth-card">
          <h2>{mode==='login'?'Iniciar sesión':'Crear cuenta'}</h2>
          <p className="form-intro">{mode==='login'?'Accede a tu cuenta de comerciante.':'Registra tu cuenta de comerciante.'}</p>
          <GoogleButton<Session> onSuccess={acceptGoogle} onBusy={setBusy}/>
          <form onSubmit={submit}>
            {mode==='register' && <label htmlFor="name">Nombre<input id="name" name="name" autoComplete="name" minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} required /></label>}
            <label htmlFor="email">Correo electrónico<input id="email" name="email" type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} required /></label>
            <label htmlFor="password">Contraseña<input id="password" name="password" type="password" autoComplete={mode==='register'?'new-password':'current-password'} minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} required /></label>
            {mode==='register' && <p className="field-hint">Usa al menos 12 caracteres.</p>}
            {error && <p className="feedback error" role="alert">{error}</p>}
            {message && <p className="feedback success" role="status">{message}</p>}
            <button type="submit" disabled={busy}>{busy?'Procesando…':mode==='login'?'Iniciar sesión':'Crear cuenta'}</button>
          </form>
          <p className="switch-text">{mode==='login'?'¿No tienes cuenta?':'¿Ya tienes cuenta?'} <button type="button" className="text-button" onClick={switchMode} disabled={busy}>{mode==='login'?'Regístrate':'Inicia sesión'}</button></p>
        </div>
      </section>}
  </main>;
}
