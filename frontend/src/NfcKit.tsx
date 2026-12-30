import {useEffect,useState} from 'react';
import {CopyLink} from './LoyaltyCard';
type Kit={tags:{id:string;kind:'stamp'|'redeem';mode:'demo'|'ntag424'}[];demoEnabled:boolean;canOperate:boolean};
export default function NfcKit({id,hasProgram}:{id:string;hasProgram:boolean}){
  const [kit,setKit]=useState<Kit|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[link,setLink]=useState('');
  async function request<T>(path='',body?:unknown):Promise<T>{
    const r=await fetch('/api/businesses/'+id+'/nfc'+path,{cache:'no-store',credentials:'same-origin',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    if(!r.ok)throw new Error('No se pudo completar la operación.');return r.json();
  }
  useEffect(()=>{let active=true;request<Kit>().then(x=>{if(active)setKit(x);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[id]);
  async function prepare(){setBusy(true);setError('');try{setKit(await request<Kit>('/demo',{}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function read(kind:'stamp'|'redeem'){setBusy(true);setError('');setLink('');try{const r=await request<{tagId:string;token:string}>('/demo/read',{kind});setLink(window.location.origin+'/tap/'+r.tagId+'?demo='+r.token);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section className="auth-card"><h2>Kit de fidelidad NFC</h2><p className="field-hint">El personal presenta la etiqueta al terminar una compra o al entregar una recompensa. No necesita entrar a este panel.</p>
    {error&&<p className="feedback error">{error}</p>}{!hasProgram&&<p>Configura primero el programa de sellos.</p>}
    {kit&&<><div className="business-fields">{(['stamp','redeem'] as const).map(k=><div className="issued-card" key={k}><strong>{k==='stamp'?'Etiqueta de sellos':'Etiqueta de canje'}</strong><p>{kit.tags.some(t=>t.kind===k&&t.mode==='ntag424')?'Chip registrado (verifica en dispositivo)':'Chip físico pendiente'}</p></div>)}</div>
    {kit.demoEnabled&&hasProgram&&<><h3>Prueba local sin chips</h3><p className="field-hint">Genera una lectura de un solo uso, válida 5 minutos. Abre el enlace en el navegador donde registraste la tarjeta. Solo para desarrollo.</p>{!kit.tags.some(t=>t.mode==='demo')?<button disabled={busy||!kit.canOperate} onClick={prepare}>Preparar kit de prueba</button>:<div className="business-actions"><button disabled={busy||!kit.canOperate} onClick={()=>read('stamp')}>Simular sello</button><button className="secondary" disabled={busy||!kit.canOperate} onClick={()=>read('redeem')}>Simular canje</button></div>}{link&&<div className="issued-card"><a href={link} target="_blank" rel="noreferrer">Abrir lectura de prueba</a><CopyLink value={link}/></div>}</>}</>}
  </section>;
}
