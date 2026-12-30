import {useEffect,useState,type FormEvent} from 'react';
import {CopyLink,linkFor,StampCard,type PublicCard} from './LoyaltyCard';
type Join={businessName:string;name:string;requiredStamps:number;rewardDescription:string;expiryDays:number|null;primaryColor:string};
async function api<T>(path:string,body?:unknown,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/api/public'+path,{cache:'no-store',signal,credentials:'same-origin',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const data=await response.json().catch(()=>null);if(!response.ok||!data)throw new Error(data?.error??'No se pudo cargar el programa.');
  return data as T;
}
export default function PublicLoyalty({kind,value}:{kind:'join'|'card';value:string}){
  const [program,setProgram]=useState<Join|null>(null),[card,setCard]=useState<PublicCard|null>(null);
  const [demoPairing,setDemoPairing]=useState(false),[linked,setLinked]=useState(false);
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[consent,setConsent]=useState(false);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  const path=encodeURIComponent(value);
  useEffect(()=>{
    const controller=new AbortController();
    const work=kind==='join'?api<{program:Join}>('/join/'+path,undefined,controller.signal).then(r=>setProgram(r.program)):api<{card:PublicCard;demoPairing:boolean}>('/cards/'+path,undefined,controller.signal).then(r=>{setCard(r.card);setDemoPairing(r.demoPairing);});
    work.catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[kind,path]);
  useEffect(()=>{
    if(kind!=='card')return;
    let alive=true;
    const refresh=()=>{if(document.visibilityState==='visible')api<{card:PublicCard}>('/cards/'+path).then(r=>{if(alive)setCard(r.card);}).catch(()=>{});};
    document.addEventListener('visibilitychange',refresh);
    return()=>{alive=false;document.removeEventListener('visibilitychange',refresh);};
  },[kind,path]);
  async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');
    try{const data=await api<{qrToken:string}>('/join/'+path,{name,email,consent});window.location.replace('/card/'+encodeURIComponent(data.qrToken));}
    catch(err){setError(err instanceof Error?err.message:'No se pudo registrar.');setBusy(false);}
  }
  return <main className="public-layout"><header><span className="brand-mark">L</span><span>Loyalty Platform</span></header><div className="public-content">
    {loading?<p role="status">Cargando…</p>:program?<><h1>{program.businessName}</h1><p className="intro">Acumula {program.requiredStamps} sellos para obtener: {program.rewardDescription}.</p>
      <section className="auth-card"><h2>Obtén tu tarjeta</h2><form onSubmit={submit}><label>Nombre<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={100} required autoComplete="name"/></label><label>Correo electrónico<input type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} required autoComplete="email"/></label><label className="consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/> Acepto que el establecimiento use mi nombre y correo para gestionar mi tarjeta de fidelidad.</label><p className="field-hint">Versión de pruebas. No ingreses datos personales reales.</p>{error&&<p className="feedback error" role="alert">{error}</p>}<button type="submit" disabled={busy}>{busy?'Creando…':'Obtener tarjeta'}</button></form></section></>:card?<><StampCard card={card}/><section className="auth-card save-card"><h2>Guarda tu tarjeta</h2><p className="field-hint">Conserva este enlace para consultarla. Apple Wallet y Google Wallet se añadirán posteriormente.</p><CopyLink value={linkFor('card',value)}/><button className="secondary" onClick={()=>location.reload()}>Actualizar tarjeta</button>{demoPairing&&<><button className="secondary" disabled={linked||busy} onClick={async()=>{setBusy(true);try{await api('/device/demo-link',{cardToken:value});setLinked(true);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{linked?'Navegador vinculado':'Vincular navegador (solo prueba)'}</button>{error&&<p className="feedback error">{error}</p>}</>}</section></>:<p className="feedback error">{error||'No disponible.'}</p>}
  </div></main>;
}
