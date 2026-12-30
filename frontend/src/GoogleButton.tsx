import { useEffect, useRef, useState } from 'react';

type GoogleId = {
  initialize(options:{client_id:string;nonce:string;callback:(response:{credential:string})=>void;auto_select:boolean;ux_mode:'popup'}):void;
  renderButton(element:HTMLElement,options:{theme:'outline';size:'large';text:'continue_with';shape:'rectangular';width:number;locale:string}):void;
};
type GoogleWindow=Window&{google?:{accounts:{id:GoogleId}}};
const gisWindow=window as GoogleWindow;
let scriptPromise:Promise<GoogleId>|undefined;

function loadGoogle():Promise<GoogleId> {
  if(gisWindow.google?.accounts.id)return Promise.resolve(gisWindow.google.accounts.id);
  if(!scriptPromise)scriptPromise=new Promise<GoogleId>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    const timeout=window.setTimeout(()=>fail(),15000);
    function fail(){clearTimeout(timeout);script.remove();scriptPromise=undefined;reject(new Error('No se pudo cargar Google.'));}
    script.onload=()=>{
      clearTimeout(timeout);
      if(gisWindow.google?.accounts.id)resolve(gisWindow.google.accounts.id);
      else fail();
    };
    script.onerror=fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}
async function api<T>(path:string,body?:unknown,signal?:AbortSignal):Promise<T> {
  const res=await fetch('/api/auth/google'+path,{
    method:body===undefined?'GET':'POST',
    credentials:'same-origin',cache:'no-store',signal,
    ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  });
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw new Error(data?.error??'No se pudo conectar con Google.');
  return data as T;
}

export default function GoogleButton<T>({link=false,onSuccess,onBusy}:{link?:boolean;onSuccess:(session:T)=>void;onBusy:(busy:boolean)=>void}) {
  const host=useRef<HTMLDivElement>(null);
  const callbacks=useRef({onSuccess,onBusy});
  callbacks.current={onSuccess,onBusy};
  const [configured,setConfigured]=useState<boolean|null>(null);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState(false);
  const [attempt,setAttempt]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    let active=true,sent=false;
    setMessage('');setPending(false);
    (async()=>{
      const config=await api<{clientId:string|null}>('/config',undefined,controller.signal);
      if(!active)return;
      setConfigured(Boolean(config.clientId));
      if(!config.clientId)return;
      const google=await loadGoogle();
      if(!active)return;
      const challenge=await api<{nonce:string}>(link?'/link/challenge':'/challenge',{},controller.signal);
      if(!active||!host.current)return;
      google.initialize({client_id:config.clientId,nonce:challenge.nonce,auto_select:false,ux_mode:'popup',
        callback:async({credential})=>{
          if(!active||sent)return;
          sent=true;setPending(true);callbacks.current.onBusy(true);setMessage('');
          try {
            const session=await api<T>(link?'/link':'/login',{credential},controller.signal);
            if(active)callbacks.current.onSuccess(session);
          } catch(e) {
            if(active)setMessage(e instanceof Error?e.message:'No se pudo iniciar sesión con Google.');
          } finally {
            if(active)setPending(false);
            callbacks.current.onBusy(false);
          }
        }
      });
      host.current.replaceChildren();
      google.renderButton(host.current,{theme:'outline',size:'large',text:'continue_with',shape:'rectangular',
        width:Math.min(host.current.clientWidth||320,360),locale:'es'});
    })().catch(e=>{if(active){setConfigured(true);setMessage(e instanceof Error?e.message:'No se pudo cargar Google.');}});
    return()=>{active=false;controller.abort();};
  },[link,attempt]);

  if(configured===false)return null;
  return <div className={'google-auth'+(link?' google-link':'')}>
    {configured&&link&&<><h3>Vincular Google</h3><p className="field-hint">Usa una cuenta de Google con el mismo correo electrónico.</p></>}
    <div ref={host} className={pending||message?'google-button inactive':'google-button'} aria-hidden={pending||Boolean(message)} />
    {pending&&<p role="status" className="field-hint">Verificando con Google…</p>}
    {message&&<div><p className="feedback error" role="alert">{message}</p><button type="button" className="secondary" onClick={()=>setAttempt(x=>x+1)}>Volver a intentar</button></div>}
    {configured&&!link&&<div className="auth-separator"><span>o con correo</span></div>}
  </div>;
}
