import NfcKit from './NfcKit';
import {useState,useEffect,type FormEvent} from 'react';
import {CopyLink,linkFor,QrImage,StampCard,type Program} from './LoyaltyCard';

type Business={id:string;name:string;slug:string;role:'owner'|'employee';canOperate:boolean};
type Customer={id:string;name:string;email:string;qrToken:string|null;stampCount:number|null};
const defaultProgram:Program={name:'Tarjeta de sellos',requiredStamps:10,rewardDescription:'',expiryDays:null,primaryColor:'#285B46',stampsPerTap:1,minStampMinutes:60};
async function api<T>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
  const res=await fetch('/api/businesses'+path,{method,cache:'no-store',credentials:'same-origin',signal,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const data=await res.json().catch(()=>null);if(!res.ok||!data)throw new Error(data?.error??'No se pudo completar la operación.');
  return data as T;
}

export default function LoyaltyPanel({business,onBack}:{business:Business;onBack:()=>void}){
  const [program,setProgram]=useState<Program|null>(null),[draft,setDraft]=useState<Program>(defaultProgram);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [canOperate,setCanOperate]=useState(business.canOperate);
  const [error,setError]=useState(''),[message,setMessage]=useState('');
  const [editing,setEditing]=useState(false),[tab,setTab]=useState<'program'|'customers'|'nfc'>('program');
  const [customers,setCustomers]=useState<Customer[]>([]),[hasMore,setHasMore]=useState(false),[offset,setOffset]=useState(0);
  const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[reload,setReload]=useState(0);
  const [customerName,setCustomerName]=useState(''),[customerEmail,setCustomerEmail]=useState('');
  const [issued,setIssued]=useState<string|null>(null);
  const [showJoin,setShowJoin]=useState(false),[publicEnrollment,setPublicEnrollment]=useState(false);
  const base='/'+business.id;
  useEffect(()=>{
    const controller=new AbortController();
    api<{program:Program|null;canOperate:boolean;publicEnrollment:boolean}>(base+'/program','GET',undefined,controller.signal).then(data=>{
      setProgram(data.program);setDraft(data.program??defaultProgram);setCanOperate(data.canOperate);setPublicEnrollment(data.publicEnrollment);setEditing(!data.program&&business.role==='owner'&&data.canOperate);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[base,business.role]);
  useEffect(()=>{
    if(tab!=='customers')return;
    const controller=new AbortController();
    api<{customers:Customer[];hasMore:boolean}>(base+'/customers?q='+encodeURIComponent(search)+'&offset='+offset,'GET',undefined,controller.signal)
      .then(data=>{if(!controller.signal.aborted){setCustomers(data.customers);setHasMore(data.hasMore);}})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return()=>controller.abort();
  },[base,tab,search,offset,reload]);
  function patch<K extends keyof Program>(key:K,value:Program[K]){setDraft(p=>({...p,[key]:value}));}
  async function save(e:FormEvent){
    e.preventDefault();if(busy)return;setBusy(true);setError('');setMessage('');
    try{const data=await api<{program:Program}>(base+'/program','PUT',draft);setProgram(data.program);setDraft(data.program);setEditing(false);setMessage('Programa guardado.');}
    catch(err){setError(err instanceof Error?err.message:'No se pudo guardar.');}finally{setBusy(false);}
  }
  async function register(e:FormEvent){
    e.preventDefault();if(busy)return;setBusy(true);setError('');setMessage('');setIssued(null);
    try{
      const data=await api<{card:{qrToken:string}}>(base+'/customers','POST',{name:customerName,email:customerEmail});
      setIssued(data.card.qrToken);setCustomerName('');setCustomerEmail('');setMessage('Cliente registrado y tarjeta creada.');setQuery('');setSearch('');setOffset(0);setReload(x=>x+1);
      setProgram(p=>p?{...p,rulesLocked:true}:null);
    }catch(err){setError(err instanceof Error?err.message:'No se pudo registrar.');}finally{setBusy(false);}
  }
  const current=editing?draft:program;
  const preview=current?{businessName:business.name,programName:current.name,requiredStamps:current.requiredStamps,rewardDescription:current.rewardDescription||'Tu próximo premio',primaryColor:current.primaryColor,stampCount:0,cycleExpiresAt:null,canOperate}:null;
  return <section className="loyalty-panel">
    <button className="secondary" type="button" onClick={onBack}>← Mis establecimientos</button>
    <div className="loyalty-heading"><div><p className="eyebrow">Establecimiento</p><h1>{business.name}</h1></div><span className={'status '+(canOperate?'online':'offline')}>{canOperate?'Servicio vigente':'Sin vigencia'}</span></div>
    <div className="loyalty-tabs"><button className={tab==='program'?'selected':''} onClick={()=>{setTab('program');setError('');setMessage('');}}>Programa de sellos</button>{business.role==='owner'&&<button className={tab==='nfc'?'selected':''} onClick={()=>setTab('nfc')}>Kit NFC</button>}<button className={tab==='customers'?'selected':''} onClick={()=>{setTab('customers');setError('');setMessage('');}}>Clientes</button></div>
    {error&&<p className="feedback error" role="alert">{error}</p>}{message&&<p className="feedback success" role="status">{message}</p>}
    {loading?<p role="status">Cargando programa…</p>:tab==='program'?<div className="loyalty-grid"><section className="auth-card">
      <h2>Programa de sellos</h2>
      {editing?<form onSubmit={save}>
        <label>Nombre<input value={draft.name} onChange={e=>patch('name',e.target.value)} required minLength={2} maxLength={100}/></label>
        {program?.rulesLocked&&<p className="feedback success">Las condiciones de recompensa están protegidas porque ya hay tarjetas emitidas. Puedes editar el nombre, color y reglas por visita.</p>}
        <label>Sellos para obtener recompensa<input type="number" min={1} max={30} value={draft.requiredStamps} disabled={!!program?.rulesLocked} onChange={e=>patch('requiredStamps',Number(e.target.value))} required/></label>
        <label>Recompensa<input value={draft.rewardDescription} onChange={e=>patch('rewardDescription',e.target.value)} required minLength={2} maxLength={250} disabled={!!program?.rulesLocked} placeholder="Ej. Un servicio gratis"/></label>
        <label>Caducidad de los sellos<select value={draft.expiryDays===null?'none':'days'} disabled={!!program?.rulesLocked} onChange={e=>patch('expiryDays',e.target.value==='none'?null:30)}><option value="none">Sin caducidad</option><option value="days">Configurar días</option></select></label>
        {draft.expiryDays!==null&&<label>Días de vigencia<input type="number" min={1} max={3650} value={draft.expiryDays} onChange={e=>patch('expiryDays',Number(e.target.value))} disabled={!!program?.rulesLocked} required/></label>}
        <label>Sellos por toque<input type="number" min={1} max={draft.requiredStamps} value={draft.stampsPerTap} onChange={e=>patch('stampsPerTap',Number(e.target.value))} required/></label><label>Minutos mínimos entre visitas<input type="number" min={0} max={1440} value={draft.minStampMinutes} onChange={e=>patch('minStampMinutes',Number(e.target.value))} required/></label><label>Color de tarjeta<input className="color-control" type="color" value={draft.primaryColor} onChange={e=>patch('primaryColor',e.target.value)}/></label>
        <button disabled={busy}>{busy?'Guardando…':'Guardar programa'}</button>
        {program&&<button type="button" className="secondary edit-business" disabled={busy} onClick={()=>{setDraft(program);setEditing(false);}}>Cancelar</button>}
      </form>:program?<><p className="form-intro">{program.name}</p><dl className="program-details"><dt>Meta</dt><dd>{program.requiredStamps} sellos</dd><dt>Recompensa</dt><dd>{program.rewardDescription}</dd><dt>Por toque</dt><dd>{program.stampsPerTap} sello(s)</dd><dt>Intervalo</dt><dd>{program.minStampMinutes} min</dd><dt>Caducidad</dt><dd>{program.expiryDays===null?'Sin caducidad':program.expiryDays+' días'}</dd></dl>
        {business.role==='owner'&&canOperate&&<button onClick={()=>{setDraft(program);setEditing(true);}}>Editar programa</button>}
        {canOperate&&publicEnrollment&&<button className="secondary edit-business" onClick={()=>setShowJoin(p=>!p)}>{showJoin?'Ocultar QR':'Enlace y QR de inscripción'}</button>}
        {showJoin&&canOperate&&publicEnrollment&&<div className="join-share"><QrImage value={linkFor('join',business.slug)} label="Código QR de registro de clientes"/><CopyLink value={linkFor('join',business.slug)}/><a href={linkFor('join',business.slug)} target="_blank" rel="noreferrer">Abrir inscripción</a><p className="field-hint">En desarrollo el enlace solo funciona donde sea accesible el servidor local.</p></div>}
      </>:<p className="field-hint">Todavía no hay un programa activo. Se necesita propietario y suscripción vigente.</p>}
    </section>{preview&&<section className="loyalty-preview"><h3>Vista previa de la tarjeta</h3><StampCard card={{...preview,requiredStamps:Math.max(1,Math.min(30,preview.requiredStamps||1))}}/></section>}</div>:tab==='nfc'?<NfcKit id={business.id} hasProgram={!!program}/>:
    <section className="auth-card"><h2>Clientes registrados</h2>
      {program&&canOperate&&<form onSubmit={register} className="business-form"><h3>Registrar cliente</h3><div className="business-fields"><label>Nombre<input value={customerName} onChange={e=>setCustomerName(e.target.value)} minLength={2} maxLength={100} required/></label><label>Correo electrónico<input type="email" value={customerEmail} onChange={e=>setCustomerEmail(e.target.value)} maxLength={254} required/></label></div><button type="submit" disabled={busy}>Crear tarjeta</button></form>}
      {!program&&<p className="field-hint">Configura el programa antes de registrar clientes.</p>}
      {issued&&<div className="issued-card"><strong>Tarjeta emitida</strong><QrImage value={linkFor('card',issued)} label="QR para abrir la tarjeta recién creada"/><CopyLink value={linkFor('card',issued)}/><a href={linkFor('card',issued)} target="_blank" rel="noreferrer">Ver tarjeta</a></div>}
      <form className="customer-search" onSubmit={e=>{e.preventDefault();setSearch(query);setOffset(0);}}><input aria-label="Buscar clientes" placeholder="Buscar por nombre o correo" value={query} onChange={e=>setQuery(e.target.value)} maxLength={100}/><button type="submit" className="compact">Buscar</button></form>
      {customers.length===0?<p className="field-hint">No hay clientes en esta búsqueda.</p>:<div className="customer-list">{customers.map(c=><div className="customer-row" key={c.id}><div><strong>{c.name}</strong><p>{c.email}</p></div><span>{c.stampCount??0} sellos</span>{c.qrToken&&<a href={linkFor('card',c.qrToken)} target="_blank" rel="noreferrer">Ver tarjeta</a>}</div>)}</div>}
      {(offset>0||hasMore)&&<div className="business-actions"><button className="secondary" disabled={!offset} onClick={()=>setOffset(x=>Math.max(0,x-50))}>Anterior</button><button className="secondary" disabled={!hasMore} onClick={()=>setOffset(x=>x+50)}>Siguiente</button></div>}
    </section>}
  </section>;
}
