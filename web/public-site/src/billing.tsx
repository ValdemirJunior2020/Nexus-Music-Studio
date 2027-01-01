import {useEffect,useState} from 'react';
import {AudioWaveform, ArrowLeft, CreditCard} from 'lucide-react';
type Plan={currency_code:string;value:string;credits:number};
type Status={enabled:boolean;credits?:number;plans?:Record<string,Plan>;error?:string};
async function billing<T>(route:string,body?:object):Promise<T>{
 const r=await fetch('/billing/'+route,{credentials:'same-origin',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await r.json();
 if(!r.ok)throw Error(data.error||'Não foi possível continuar.');
 return data;
}
export function BillingPage(){
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const query=new URLSearchParams(location.search),returned=query.get('paypal')==='return',order=query.get('token')||'';
 const refresh=()=>billing<Status>('status').then(setStatus);
 useEffect(()=>{const target=query.get('unlock');if(target&&/^[a-f0-9-]{36}$/.test(target))sessionStorage.setItem('nexus-sandbox-unlock',target);refresh().catch(e=>setMessage(e.message));if(query.get('paypal')==='cancel')setMessage('Checkout cancelado. Nenhum crédito foi adicionado.');},[]);
 async function confirm(){setBusy(true);setMessage('');try{await billing('capture',{id:order});await refresh();const target=sessionStorage.getItem('nexus-sandbox-unlock');if(target){try{const r=await fetch('/production/unlock',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:target})});if(r.ok){sessionStorage.removeItem('nexus-sandbox-unlock');location.assign('/criar');return;}}catch{}}history.replaceState({},'','/creditos');setMessage('Pagamento de teste confirmado. Créditos adicionados. Volte ao estúdio para liberar a música.');}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível confirmar.');}finally{setBusy(false);}}
 async function buy(region:string){setBusy(true);setMessage('');try{const r=await billing<{approval:string}>('create',{region});location.assign(r.approval);}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível continuar.');setBusy(false);}}
 return <div className="public-shell"><header className="public-header"><div className="public-header-inner"><a className="public-brand" href="/criar"><span className="public-brand-symbol"><AudioWaveform size={26}/></span><span><b>NEXUS</b><small>MUSIC STUDIO</small></span></a><nav><a href="/criar"><ArrowLeft size={16}/> Estúdio</a><a href="/conta">Minha conta</a></nav></div></header><main className="billing-content">
 <span className="billing-sandbox">AMBIENTE DE TESTE • SEM COBRANÇA REAL</span><h1>Créditos Nexus</h1><p>Escolha um pacote de teste, sem assinatura.</p>
 {status?.enabled&&status.credits!==undefined&&<div className="billing-balance">Saldo de teste: <strong>{status.credits} créditos</strong></div>}
 {message&&<p role="status" className="billing-message">{message}</p>}
 {status?.enabled&&returned&&order&&<button className="public-primary" disabled={busy} onClick={confirm}>Confirmar pagamento de teste</button>}
 {status?.enabled&&status.plans?<div className="billing-plans">{Object.entries(status.plans).map(([region,plan])=><article key={region}><CreditCard size={26}/><h2>{region==='US'?'Estados Unidos':'Brasil'}</h2><strong className="billing-price">{new Intl.NumberFormat(region==='BR'?'pt-BR':'en-US',{style:'currency',currency:plan.currency_code}).format(Number(plan.value))}</strong><p>{plan.credits} créditos de teste</p><button className="public-primary" disabled={busy} onClick={()=>buy(region)}>Pagar com PayPal (teste)</button></article>)}</div>:<p>{status?'Checkout de teste indisponível.':'Carregando checkout...'}</p>}
 <p className="public-subtle">Créditos válidos somente no ambiente de teste; não dão acesso ao site público.</p><a href="/entrar">Entrar na conta de teste</a></main></div>;
}
