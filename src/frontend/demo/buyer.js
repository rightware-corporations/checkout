"use client";
import {useEffect,useState} from "react";
import {Glyph} from "@/frontend/components/orderx-glyph";
import {ProductPhoto} from "@/frontend/components/product-photo";
import {money} from "@/shared/money";
import {month,canOrder,totalFor} from "./plans.mjs";
import {currentPlan,seedOffers,methods,readDemo,saveDemo,validOffer} from "./model.mjs";
import "./demo-commerce.css";
export default function BuyerDemo({slug}){
 const [extra,setExtra]=useState(false);
 const [offer,setOffer]=useState(null),[ready,setReady]=useState(false),[qty,setQty]=useState(1),[step,setStep]=useState(0),[method,setMethod]=useState("entrega"),[ref,setRef]=useState(""),[error,setError]=useState("");
 const [contact,setContact]=useState({name:"Cliente de demonstração",phone:"840000000",province:"Maputo",city:"Matola",address:"Morada fictícia"});
 useEffect(()=>{let o=readDemo("offers",seedOffers).find(x=>x.slug===slug);if(!o)try{o=JSON.parse(new URLSearchParams(location.search).get("oferta")||"null")}catch{}if(validOffer(o)&&!o.paused){setOffer(o);setMethod(o.methods[0])}setReady(true)},[slug]);
 const change=(key,value)=>setContact(c=>({...c,[key]:value}));
 if(!ready)return <main className="dc-buyer">A carregar checkout…</main>;
 if(!offer)return <main className="dc-buyer"><h1>Oferta indisponível</h1><a href="/demo/comercio/checkouts">Voltar aos checkouts</a></main>;
 const total=totalFor(offer,qty,extra);
 async function finish(){
  if(navigator.locks)return navigator.locks.request("orderx-demo-orders",submit);
  submit();
 }
 function submit(){
  const local=readDemo("offers",seedOffers).find(x=>x.slug===slug);
  if(local?.paused || (local && offer.bump && !currentPlan().bump))return setError("Oferta indisponível.");
  const period=month(),orders=readDemo("orders",[]);
  if(!canOrder(currentPlan(),orders,period))return setError("A loja atingiu o limite mensal de pedidos.");
 if(!offer.methods.includes(method))return;const id="DEMO-"+crypto.randomUUID().slice(0,8).toUpperCase();const order={month:period,bump:extra?offer.bump:null,ref:id,name:offer.name,qty,total,method};if(!saveDemo("orders",[order,...orders])){setError("Não foi possível guardar a simulação.");return}setRef(id);setStep(3)}
 return <main className="dc-buyer"><header className="dc-buyer-head"><a href="/"><img src="/brand/positivo.svg" alt="ORDERX" width="140"/></a><span><Glyph name="shield"/> Checkout de demonstração</span></header><div className="dc-buyer-banner">Não introduzas dados reais. Nenhum pagamento será efectuado.</div><div className="dc-steps">{["Produto","Entrega","Pagamento","Confirmação"].map((s,i)=><div key={s} className={step===i?"active":step>i?"complete":""}><span>{step>i?"✓":i+1}</span><strong>{s}</strong></div>)}</div>
 <div className="dc-split"><section className="dc-card dc-product"><ProductPhoto image={offer.image||""} name={offer.name}/><p className="eyebrow">AMORA · LOJA DEMONSTRATIVA</p><h1>{offer.name}</h1><p>{offer.description}</p><strong className="dc-price">{money(offer.price)}</strong><div className="dc-total"><span>Subtotal ({qty})</span><strong>{money(offer.price*qty)}</strong></div><div className="dc-total"><span>Entrega</span><strong>{money(offer.delivery)}</strong></div>{extra&&<div className="dc-total"><span>1 × {offer.bump.name}</span><strong>{money(offer.bump.price)}</strong></div>}<div className="dc-total dc-grand"><span>Total</span><strong>{money(total)}</strong></div></section>
 <section className="dc-card">{step===0&&<>{offer.bump&&<label className="ox-bump"><input type="checkbox" checked={extra} onChange={e=>setExtra(e.target.checked)}/> Adicionar 1 × {offer.bump.name} por {money(offer.bump.price)}</label>}<h2>Escolhe a quantidade</h2><div className="dc-qty"><button type="button" className="secondary" disabled={qty===1} onClick={()=>setQty(q=>q-1)}>−</button><strong>{qty}</strong><button type="button" disabled={qty===offer.max} onClick={()=>setQty(q=>q+1)}>+</button></div><button onClick={()=>setStep(1)}>Continuar para entrega</button></>}
 {step===1&&<form onSubmit={e=>{e.preventDefault();setStep(2)}}><h2>Dados de entrega</h2><p>Usa apenas os valores fictícios abaixo.</p>{[["name","Nome"],["phone","Telefone"],["province","Província"],["city","Cidade / distrito"],["address","Morada"]].map(([id,label])=><label key={id}>{label}<input required maxLength={150} value={contact[id]} onChange={e=>change(id,e.target.value)}/></label>)}<div className="dc-actions"><button type="button" className="secondary" onClick={()=>setStep(0)}>Voltar</button><button>Rever pagamento</button></div></form>}
 {step===2&&<><h2>Pagamento e revisão</h2><p>Escolhe um método de pagamento simulado.</p>{offer.methods.map(m=><label className={"dc-method "+(method===m?"selected":"")} key={m}><input type="radio" name="payment" checked={method===m} onChange={()=>setMethod(m)}/><Glyph name="wallet"/><span>{methods[m]}</span></label>)}<div className="dc-summary"><strong>Revisão da encomenda</strong><p>{qty} × {offer.name}</p><p>{contact.city}, {contact.province}</p><strong>{money(total)}</strong></div><p className="dc-note">Não será pedida carteira, PIN, OTP ou autorização de pagamento.</p>{error&&<p role="alert">{error}</p>}<div className="dc-actions"><button className="secondary" onClick={()=>setStep(1)}>Voltar</button><button onClick={finish}>{method==="entrega"?"Simular encomenda":"Simular pagamento"}</button></div></>}
 {step===3&&<><div className="dc-success"><Glyph name="check" size={40}/><h2>Encomenda simulada recebida</h2><p>Referência {ref}</p><strong>{money(total)}</strong><p>{method==="entrega"?"Pagamento na entrega — simulação":"Pagamento simulado — nenhuma cobrança efectuada"}</p></div><a className="pill" href="/demo/comercio/encomendas">Ver no painel da loja</a><p><a href="/demo/comercio/checkouts">Voltar aos checkouts</a></p></>}
 </section></div><footer className="dc-buyer-head"><small>ORDERX · Um produto RIGHTWARE · Demonstração</small></footer></main>
}