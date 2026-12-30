import {useEffect,useState} from 'react';
type Tag={kind:'stamp'|'redeem';businessName:string;mode:'ntag424'|'demo'};
type Result={status:string;stampCount?:number;requiredStamps?:number;reward?:string;qrToken?:string;eventId?:string;confirmedAt?:string};
const messages:Record<string,string>={stamped:'¡Sello registrado!',redeemed:'¡Recompensa canjeada!',reward_ready:'Tu recompensa está lista. Presenta tu tarjeta al personal.',not_ready:'Todavía no completas los sellos necesarios.',cooldown:'Ya registraste una visita recientemente.',replayed:'Esta lectura ya no es válida. Solicita un nuevo toque.',not_linked:'Registra tu tarjeta en este navegador antes de tocar la etiqueta.',unavailable:'El programa no está disponible.'};
export default function PublicTap({id}:{id:string}){
  const [tag,setTag]=useState<Tag|null>(null),[result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const api='/api/public/nfc/'+encodeURIComponent(id);
  useEffect(()=>{const c=new AbortController();fetch(api,{cache:'no-store',signal:c.signal}).then(r=>{if(!r.ok)throw new Error('Etiqueta no disponible.');return r.json();}).then(setTag).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[api]);
  async function confirm(){if(busy||result)return;setBusy(true);setError('');
    const q=new URLSearchParams(location.search);
    try{const r=await fetch(api,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({demo:q.get('demo'),picc:q.get('picc'),mac:q.get('mac')})});const data=await r.json();if(!r.ok)throw new Error(data.error??'Lectura no válida.');setResult(data.result);history.replaceState(null,'',location.pathname);}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <main className="public-layout"><header><span className="brand-mark">L</span>Loyalty Platform</header><div className="public-content"><section className="auth-card">
    <h1>{tag?.businessName??'Tarjeta de fidelidad'}</h1>{tag?.mode==='demo'&&<p className="field-hint">Simulación NFC · desarrollo</p>}
    {error&&<p className="feedback error" role="alert">{error}</p>}
    {result?<><h2 role="status">{messages[result.status]??'Lectura no disponible.'}</h2>{result.stampCount!==undefined&&<p><strong>{result.stampCount} / {result.requiredStamps}</strong> sellos</p>}
      {result.status==='stamped'&&result.stampCount===result.requiredStamps&&<p className="feedback success">¡Completaste tu tarjeta! {result.reward}</p>}
      {result.status==='redeemed'&&<><p className="feedback success">{result.reward} · Tarjeta reiniciada.</p><p className="field-hint">Confirmación: {result.eventId?.slice(0,8)} · {result.confirmedAt&&new Date(result.confirmedAt).toLocaleString('es-MX')}</p></>}
      {result.qrToken&&<a href={'/card/'+encodeURIComponent(result.qrToken)}>Ver mi tarjeta</a>}</>:tag?<><h2>{tag.kind==='stamp'?'Registrar visita':'Canjear recompensa'}</h2><p>{tag.kind==='stamp'?'Confirma la lectura para sumar tus sellos.':'Confirma solo cuando el personal esté listo para entregarte la recompensa.'}</p><button onClick={confirm} disabled={busy}>{busy?'Procesando…':tag.kind==='stamp'?'Confirmar sello':'Confirmar canje'}</button></>:!error?<p>Cargando lectura…</p>:null}
  </section></div></main>;
}
