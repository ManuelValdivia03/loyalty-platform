import {useEffect,useState} from 'react';
import QRCode from 'qrcode';

export type Program={id?:string;name:string;requiredStamps:number;rewardDescription:string;expiryDays:number|null;primaryColor:string;rulesLocked?:boolean};
export type PublicCard={businessName:string;programName:string;requiredStamps:number;rewardDescription:string;primaryColor:string;stampCount:number;cycleExpiresAt:string|null;canOperate:boolean};
export const linkFor=(kind:'join'|'card',value:string)=>window.location.origin+'/'+kind+'/'+encodeURIComponent(value);

export function QrImage({value,label,size=160}:{value:string;label:string;size?:number}){
  const [src,setSrc]=useState('');
  useEffect(()=>{let active=true;setSrc('');QRCode.toDataURL(value,{width:size*2,margin:2,errorCorrectionLevel:'M'}).then(x=>{if(active)setSrc(x);}).catch(()=>{if(active)setSrc('');});return()=>{active=false;};},[value,size]);
  return src?<img className="qr-image" src={src} alt={label} width={size} height={size}/>:<p role="status">Preparando código QR…</p>;
}
export function CopyLink({value,label='Copiar enlace'}:{value:string;label?:string}){
  const [copied,setCopied]=useState(false);
  const [error,setError]=useState(false);
  return <div className="copy-link"><input aria-label="Enlace" readOnly value={value} onFocus={e=>e.currentTarget.select()}/>
    <button className="secondary" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied(true);setError(false);}catch{setError(true);}}}>{copied?'Copiado':label}</button>
    {error&&<small role="alert">Copia el enlace del campo.</small>}</div>;
}
function contrast(hex:string){
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*rgb[0]!+.7152*rgb[1]!+.0722*rgb[2]!>.179?'#172c25':'#fff';
}
export function StampCard({card,token}:{card:PublicCard;token?:string}){
  const fg=contrast(card.primaryColor);
  return <article className="digital-card" style={{background:card.primaryColor,color:fg}}>
    <div className="digital-card-header"><span>{card.businessName}</span><span>{card.stampCount}/{card.requiredStamps}</span></div>
    <h2>{card.programName}</h2>
    <div className="digital-stamps" aria-label={`${card.stampCount} de ${card.requiredStamps} sellos`}>{Array.from({length:card.requiredStamps},(_,i)=><span key={i} className={i<card.stampCount?'filled':''} style={i<card.stampCount?{background:fg,color:card.primaryColor}:{borderColor:fg}}>{i<card.stampCount?'✓':i+1}</span>)}</div>
    <div className="digital-reward"><span>Tu recompensa</span><strong>{card.rewardDescription}</strong></div>
    {token&&<div className="card-qr"><QrImage value={token} label="Código QR de la tarjeta de fidelidad" size={156}/><span>Presenta este código al comerciante</span></div>}
    {card.cycleExpiresAt&&<p className="card-dates">Vigencia del ciclo: {new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeZone:'America/Mexico_City'}).format(new Date(card.cycleExpiresAt))}</p>}
    {!card.canOperate&&<p className="card-dates">Servicio temporalmente no disponible</p>}
  </article>;
}
