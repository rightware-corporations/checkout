"use client";
import {useRef,useEffect,useState} from "react";
import {Glyph} from "@/frontend/components/orderx-glyph";
import {ProductPhoto} from "@/frontend/components/product-photo";
import {money} from "@/shared/money";
import {month,canOrder,totalFor} from "./plans.mjs";
import {currentPlan,seedOffers,methods,readDemo,saveDemo,validOffer} from "./model.mjs";
import "./demo-commerce.css";
export default function BuyerDemo({slug}){
 const pending=useRef(false);
 const [extra,setExtra]=useState(false);
 const [offer,setOffer]=useState(null),[ready,setReady]=useState(false),[qty,setQty]=useState(1),[step,setStep]=useState(0),[method,setMethod]=useState("entrega"),[ref,setRef]=useState(""),[error,setError]=useState("");
 const [contact,setContact]=useState({name:"Cliente de demonstração",phone:"840000000",province:"Maputo",city:"Matola",address:"Morada fictícia"});
 useEffect(()=>{let o=readDemo("offers",seedOffers).find(x=>x.slug===slug);if(!o)try{o=JSON.parse(new URLSearchParams(location.search).get("oferta")||"null")}catch{}if(validOffer(o)&&!o.paused){const product=readDemo("products",[]).find(p=>p.id===o.productId);setOffer({...o,image:product?.image||o.image});setMethod(o.methods[0])}setReady(true)},[slug]);
 const change=(key,value)=>setContact(c=>({...c,[key]:value}));
 if(!ready)return <main className="dc-buyer">A carregar checkout…</main>;
 if(!offer)return <main className="dc-buyer"><h1>Oferta indisponível</h1><a href="/demo/comercio/checkouts">Voltar aos checkouts</a></main>;
 const total=totalFor(offer,qty,extra);
 async function finish(){
  if(pending.current)return;
  pending.current=true;
  try{
    if(navigator.locks)await navigator.locks.request("orderx-demo-orders",submit);
    else submit();
  }catch{setError("Não foi possível confirmar o pedido.");pending.current=false}
 }
 function reject(msg){pending.current=false;setError(msg)}

 function submit(){
  const local=readDemo("offers",seedOffers).find(x=>x.slug===slug);
  if(local?.paused || (local && offer.bump && !currentPlan().bump))return reject("Oferta indisponível.");
  const period=month(),orders=readDemo("orders",[]);
  if(!canOrder(currentPlan(),orders,period))return reject("A loja atingiu o limite mensal de pedidos.");
 if(!offer.methods.includes(method))return;const id="DEMO-"+crypto.randomUUID().slice(0,8).toUpperCase();const order={month:period,bump:extra?offer.bump:null,ref:id,name:offer.name,qty,total,method};if(!saveDemo("orders",[order,...orders])){reject("Não foi possível guardar a simulação.");return}setRef(id);setStep(3);window.scrollTo(0,0)}
 return <main className="dc-buyer"><header className="dc-buyer-head"><a href="/"><img src="/brand/positivo.svg" alt="ORDERX" width="140"/></a><span><Glyph name="shield"/> Checkout de demonstração</span></header><div className="dc-buyer-banner">Não introduzas dados reais. Nenhum pagamento será efectuado.</div> <div className="dc-split"><section className="dc-card dc-product"><ProductPhoto image={offer.image||""} name={offer.name}/><p className="eyebrow">AMORA · LOJA DEMONSTRATIVA</p><h1>{offer.name}</h1><p>{offer.description}</p><strong className="dc-price">{money(offer.price)}</strong><div className="dc-total"><span>Subtotal ({qty})</span><strong>{money(offer.price*qty)}</strong></div><div className="dc-total"><span>Entrega</span><strong>{money(offer.delivery)}</strong></div>{extra&&<div className="dc-total"><span>1 × {offer.bump.name}</span><strong>{money(offer.bump.price)}</strong></div>}<div className="dc-total dc-grand"><span>Total</span><strong>{money(total)}</strong></div></section>
 <section className="dc-card">{step!==3&&<form onSubmit={e=>{e.preventDefault();finish()}}>
 <h2>O teu pedido</h2>
 <label>Quantidade<select value={qty} onChange={e=>setQty(Number(e.target.value))}>{Array.from({length:offer.max},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
 {offer.bump&&<label className="ox-bump"><input type="checkbox" checked={extra} onChange={e=>setExtra(e.target.checked)}/> Adicionar 1 × {offer.bump.name} por {money(offer.bump.price)}</label>}
 <h3>Entrega</h3>
 {[["name","Nome"],["phone","Telefone"],["province","Província"],["city","Cidade / distrito"],["address","Morada"]].map(([id,label])=><label key={id}>{label}<input required autoComplete="off" type={id==="phone"?"tel":"text"} pattern={id==="phone"?"8[2-7][0-9]{7}":".*[^ ].*"} maxLength={150} value={contact[id]} onChange={e=>change(id,e.target.value)}/></label>)}
 <label>Pagamento<select value={method} onChange={e=>setMethod(e.target.value)}>{offer.methods.map(m=><option key={m} value={m}>{methods[m]}</option>)}</select></label>
 <p>Simulação local. Os contactos fictícios não ficam guardados.</p>
 {error&&<p role="alert">{error}</p>}
 <button type="submit">Confirmar pedido · {money(total)}</button></form>}
 {step===3&&<><div className="dc-success"><Glyph name="check" size={40}/><h2>Pedido recebido</h2><p>Referência {ref}</p><strong>{money(total)}</strong><p>{method==="entrega"?"Pagamento na entrega — simulação":"Pagamento simulado — nenhuma cobrança efectuada"}</p></div><a className="pill" href="/demo/comercio/encomendas">Ver no painel da loja</a><p><a href="/demo/comercio/checkouts">Voltar aos checkouts</a></p></>}
 </section></div><footer className="dc-buyer-head"><small>ORDERX · Um produto RIGHTWARE · Demonstração</small></footer></main>
}