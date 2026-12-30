import LoyaltyPanel from './LoyaltyPanel';
import { useEffect,useRef,useState,type FormEvent } from 'react';

const categories={cafe:'Cafetería',barbershop:'Barbería',beauty:'Salón de belleza o uñas',clinic:'Clínica',other:'Otro'} as const;
type Category=keyof typeof categories;
type Profile={name:string;category:Category;city:string};
type Subscription={status:'trial'|'active'|'expired'|'cancelled'|'pending';priceCents:number;currency:string;startsAt:string;endsAt:string;remainingDays:number};
type Business=Profile&{id:string;slug:string;role:'owner'|'employee';status:'pending'|'active'|'suspended';subscription:Subscription|null;canOperate:boolean};
type Editor={kind:'create';key:string;draft:Profile}|{kind:'edit';id:string;draft:Profile};
const emptyProfile:Profile={name:'',category:'cafe',city:'Coatepec'};
const money=(cents:number)=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:2,minimumFractionDigits:0}).format(cents/100);
const date=(value:string)=>new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'}).format(new Date(value));

class BusinessError extends Error {
  constructor(message:string,readonly status:number){super(message);}
}
async function api<T>(path:string,method='GET',body?:Profile,key?:string,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/api/businesses'+path,{method,signal,cache:'no-store',credentials:'same-origin',
    ...(body?{headers:{'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw new BusinessError(data?.error??'No se pudo conectar con el servidor.',response.status);
  return data as T;
}
function subscriptionLabel(b:Business){
  if(b.status==='suspended')return {text:'Suspendido',tone:'offline'};
  if(b.status==='pending')return {text:'Pendiente',tone:'checking'};
  switch(b.subscription?.status){
    case 'trial':return {text:'Prueba activa',tone:'online'};
    case 'active':return {text:'Suscripción activa',tone:'online'};
    case 'expired':return {text:'Vencida',tone:'offline'};
    case 'cancelled':return {text:'Cancelada',tone:'offline'};
    default:return {text:'Sin suscripción activa',tone:'checking'};
  }
}

export default function BusinessPanel({onUnauthorized}:{onUnauthorized:()=>void}){
  const [businesses,setBusinesses]=useState<Business[]>([]);
  const [loading,setLoading]=useState(true);
  const [selected,setSelected]=useState<Business|null>(null);
  const [editor,setEditor]=useState<Editor|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [retry,setRetry]=useState(0);
  const unauthorized=useRef(onUnauthorized);unauthorized.current=onUnauthorized;
  function handleError(e:unknown){
    if(e instanceof BusinessError&&e.status===401)unauthorized.current();
    else setError(e instanceof Error?e.message:'No se pudo completar la solicitud.');
  }
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    api<{businesses:Business[]}>('','GET',undefined,undefined,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setBusinesses(data.businesses);})
      .catch(e=>{if(!controller.signal.aborted)handleError(e);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[retry]);
  function create(){
    setError('');setMessage('');
    setEditor({kind:'create',key:crypto.randomUUID(),draft:{...emptyProfile}});
  }
  function edit(b:Business){
    setError('');setMessage('');
    setEditor({kind:'edit',id:b.id,draft:{name:b.name,category:b.category,city:b.city}});
  }
  function change<K extends keyof Profile>(field:K,value:Profile[K]){
    setEditor(previous=>previous?{...previous,draft:{...previous.draft,[field]:value}}:previous);
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!editor||busy)return;
    setBusy(true);setError('');setMessage('');
    try{
      const result=editor.kind==='create'
        ?await api<{business:Business}>('','POST',editor.draft,editor.key)
        :await api<{business:Business}>('/'+editor.id,'PATCH',editor.draft);
      setBusinesses(prev=>[result.business,...prev.filter(b=>b.id!==result.business.id)]);
      setMessage(editor.kind==='create'?'Establecimiento registrado. Tu prueba está activa.':'Datos actualizados.');
      setEditor(null);
    }catch(e){handleError(e);}finally{setBusy(false);}
  }
  if(selected)return <LoyaltyPanel key={selected.id} business={selected} onBack={()=>{setSelected(null);setRetry(x=>x+1);}}/>;
  return <section className="auth-card businesses-panel">
    <div className="panel-heading"><div><h2>Mis establecimientos</h2><p className="field-hint">Administra tus negocios y consulta sus suscripciones.</p></div>
      {!editor&&!loading&&<button type="button" className="compact" onClick={create}>+ Nuevo establecimiento</button>}</div>
    {loading?<p role="status" className="field-hint">Cargando establecimientos…</p>:<>
      {message&&<p className="feedback success" role="status">{message}</p>}
      {error&&<p className="feedback error" role="alert">{error}</p>}
      {editor&&<form className="business-form" onSubmit={submit}>
        <h3>{editor.kind==='create'?'Registrar establecimiento':'Editar establecimiento'}</h3>
        <label htmlFor="business-name">Nombre del negocio<input id="business-name" value={editor.draft.name} onChange={e=>change('name',e.target.value)} minLength={2} maxLength={100} required autoFocus/></label>
        <div className="business-fields">
          <label htmlFor="business-category">Giro<select id="business-category" value={editor.draft.category} onChange={e=>change('category',e.target.value as Category)}>{Object.entries(categories).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
          <label htmlFor="business-city">Ciudad o localidad<input id="business-city" value={editor.draft.city} onChange={e=>change('city',e.target.value)} minLength={2} maxLength={100} required/></label>
        </div>
        {editor.kind==='create'&&<div className="trial-box"><div><strong>7 días gratis</strong><p>Después, $299 MXN al mes por establecimiento. Sin cobro automático ni tarjeta bancaria.</p></div></div>}
        <div className="business-actions"><button type="submit" className="compact" disabled={busy}>{busy?'Guardando…':editor.kind==='create'?'Registrar e iniciar prueba':'Guardar cambios'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setEditor(null);setError('');}}>Cancelar</button></div>
      </form>}
      {!businesses.length&&!editor&&!error&&<div className="empty business-empty"><strong>Aún no tienes establecimientos</strong><p>Registra tu primer negocio para iniciar la prueba gratuita.</p></div>}
      {error&&!editor&&<button type="button" className="secondary" onClick={()=>setRetry(x=>x+1)}>Volver a cargar</button>}
      <div className="business-grid">{businesses.map(b=>{
        const label=subscriptionLabel(b),sub=b.subscription;
        return <article className="business-card" key={b.id}>
          <div className="business-card-top"><div className="business-avatar" aria-hidden="true">{b.name.charAt(0).toUpperCase()}</div><span className={'status '+label.tone}>{label.text}</span></div>
          <h3>{b.name}</h3><p className="business-meta">{categories[b.category]} · {b.city}</p>
          <p className="business-role">{b.role==='owner'?'Propietario':'Empleado'}</p>
          {sub&&<div className="subscription-detail">
            <div><span>{sub.status==='trial'?'Tiempo restante':'Vigencia'}</span><strong>{sub.status==='trial'?`${sub.remainingDays} ${sub.remainingDays===1?'día':'días'}`:b.canOperate?'Activa':'No vigente'}</strong></div>
            <div><span>{sub.status==='expired'?'Venció':'Fin del periodo'}</span><strong>{date(sub.endsAt)}</strong></div>
            {sub.status==='trial'&&<div className="trial-progress" role="progressbar" aria-label="Días restantes de prueba" aria-valuemin={0} aria-valuemax={7} aria-valuenow={Math.min(7,sub.remainingDays)}><span style={{width:Math.min(100,sub.remainingDays/7*100)+'%'}}/></div>}
            {b.role==='owner'&&<p className="plan-price">{money(sub.priceCents)} MXN / mes</p>}
          </div>}
          {b.status!=='suspended'&&<button type="button" className="compact manage-business" disabled={Boolean(editor)} onClick={()=>setSelected(b)}>Gestionar fidelización</button>}
          {b.role==='owner'&&b.status!=='suspended'&&<button type="button" className="secondary edit-business" disabled={busy||Boolean(editor)} onClick={()=>edit(b)}>Editar datos</button>}
        </article>;
      })}</div>
    </>}
  </section>;
}
