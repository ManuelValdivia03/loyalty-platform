import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import PublicLoyalty from './PublicLoyalty';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Contenedor principal no encontrado.');
const route=window.location.pathname.match(/^\/(join|card)\/([^/]+)\/?$/);
if(route){
  const policy=document.createElement('meta');
  policy.name='referrer';policy.content='no-referrer';document.head.appendChild(policy);
}
createRoot(root).render(<StrictMode>{route?<PublicLoyalty kind={route[1] as 'join'|'card'} value={route[2]!}/>:<App />}</StrictMode>);
