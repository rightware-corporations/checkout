"use client";
import {useEffect,useState} from "react";
import {Glyph} from "@/frontend/components/orderx-glyph";
import {ProductPhoto} from "@/frontend/components/product-photo";
import {CommandHeader,SectionHeading,Empty,Status} from "@/frontend/components/foundation-parts";
import Copy from "@/frontend/components/copy-link";
import {money} from "@/shared/money";
import {plans,usage,reason,month} from "./plans.mjs";
import {currentPlan,seedProducts,seedOffers,methods,readDemo,saveDemo,cents,validOffer,sharePath} from "./model.mjs";
import "./demo-commerce.css";
const blank={name:"",description:"",price:"",image:""};
export default function CommerceDemo({view}){
 const [query,search]=useState(""),[filter,filterBy]=useState(""),[loading,upload]=useState(false);
 const states=["Recebido","Confirmado","Em entrega","Entregue","Cancelado"];
 function changeStatus(ref,state){
   const list=readDemo("orders",[]).map(o=>o.ref===ref?{...o,state}:o);
   if(saveDemo("orders",list)){setOrders(list);warn("")}else warn("Não foi possível guardar o estado.");
 }
 const [products,setProducts]=useState(seedProducts),[offers,setOffers]=useState(seedOffers),[orders,setOrders]=useState([]),[ready,setReady]=useState(false),[draft,setDraft]=useState(blank),[step,setStep]=useState(0),[selected,setSelected]=useState("kit"),[terms,setTerms]=useState({price:"1350",delivery:"100",max:"5",methods:["entrega","mpesa","emola"]}),[error,setError]=useState(""),[published,setPublished]=useState(null),[qty,setQty]=useState(1);
 useEffect(()=>{setProducts(readDemo("products",seedProducts));setOffers(readDemo("offers",seedOffers));setOrders(readDemo("orders",[]));setReady(true)},[]);
 const [plan,setPlan]=useState(plans.basic),[extra,setExtra]=useState(""),[warning,warn]=useState("");
 useEffect(()=>{setPlan(currentPlan())},[]);
 const {active,count}=usage(offers,orders);
 function selectPlan(key){
   const next=plans[key], problem=reason(next,readDemo("offers",seedOffers));
   if(problem)return warn(problem);
   if(!saveDemo("plan",key))return warn("Erro ao guardar o plano.");
   setPlan(next);setExtra("");warn("");setError("");
 }
 function update(list){
   const problem=reason(currentPlan(),list);
   if(problem){warn(problem);return false}
   if(!saveDemo("offers",list)){warn("Erro ao guardar checkouts.");return false}
   setOffers(list);warn("");return true;
 }
 const additional=products.find(p=>p.id===extra && p.id!==selected);
 const product=products.find(p=>p.id===selected);
 const offer={productId:selected,bump:plan.bump&&additional?{id:additional.id,name:additional.name,price:additional.price}:null,name:product?.name||"",description:product?.description||"",image:product?.image||"",price:cents(terms.price),delivery:cents(terms.delivery),max:Number(terms.max),methods:terms.methods};
 function choose(id){setExtra("");const p=products.find(x=>x.id===id);setSelected(id);if(p)setTerms(t=>({...t,price:(p.price/100).toFixed(2)}));setError("");}
 function field(key,value){setDraft(d=>({...d,[key]:value}));setError("")}
 function add(e){
   e.preventDefault();
   const price=cents(draft.price);
   const p={...draft,name:draft.name.trim(),price,id:crypto.randomUUID()};
   const bump=products.find(x=>x.id===extra);
   const item={name:p.name,description:p.description,productId:p.id,price,slug:crypto.randomUUID().slice(0,12),
     delivery:cents(terms.delivery),max:Number(terms.max),methods:terms.methods,
     bump:plan.bump&&bump?{id:bump.id,name:bump.name,price:bump.price}:null};
   if(!validOffer(item))return setError("Verifica o nome, o preço, a entrega e a quantidade.");
   const list=[item,...readDemo("offers",seedOffers)];
   const problem=reason(currentPlan(),list);
   if(problem)return setError(problem);
   const previous=readDemo("products",seedProducts);
   if(!saveDemo("products",[p,...previous]))return setError("Sem espaço. Experimenta uma fotografia menor.");
   if(!saveDemo("offers",list)){
     saveDemo("products",previous);
     return setError("Não foi possível guardar o link.");
   }
   setPublished(item);
 }
 useEffect(()=>{if(!ready)return;const id=new URLSearchParams(location.search).get("produto");const p=products.find(x=>x.id===id);if(p){setSelected(p.id);setTerms(t=>({...t,price:(p.price/100).toFixed(2)}))}},[ready]);
 function next(){if(step===0&&!product){setError("Selecciona um produto.");return;}if(step===1&&!validOffer(offer)){setError("Verifica os valores, a quantidade e os métodos de pagamento.");return;}setError("");setStep(s=>s+1)}
 function publish(){if(!validOffer(offer)){setError("Oferta inválida.");return;}const item={...offer,slug:crypto.randomUUID().slice(0,12)};if(!update([item,...readDemo("offers",seedOffers)]))return;setPublished(item);setStep(3)}
 const header=(title,description,action)=> <CommandHeader eyebrow="COMÉRCIO · DEMONSTRAÇÃO" title={title} description={description} action={action}/>;
 const link=(path,label)=><a className="pill ox-primary" href={"/demo/comercio/"+path}>{label}</a>;
 const photo=p=><ProductPhoto image={p.image} name={p.name}/>;
 const limit=n=>n===Infinity?"∞":n===10000?"10.000":n;
 const plansPanel=<><details open={view==="planos"} className="ox-plans">
 <summary>Plano {plan.name} · {plan.price} MT/mês · {active.size}/{limit(plan.products)} produtos activos · {count}/{limit(plan.orders)} pedidos este mês · Ver planos</summary>
 <p>Um produto fica activo enquanto estiver num checkout publicado, incluindo ofertas adicionais. Os pedidos renovam-se no primeiro dia do mês, à meia-noite de Maputo.</p>
 <div className="dc-grid">{Object.entries(plans).map(([key,p])=>
 <article key={key} className="dc-card"><h2>{p.name}</h2><strong>{p.price} MT/mês</strong><p>{p.intro}</p>
 <span>{Number.isFinite(p.products)?p.products+" produtos activos":"Produtos ilimitados"}</span>
 <span>{Number.isFinite(p.orders)?limit(p.orders)+" pedidos/mês":"Pedidos ilimitados"}</span>
 <span>{p.bump?"Inclui":"Sem"} Order Bump</span>
 <button disabled={plan===p} onClick={()=>selectPlan(key)}>{plan===p?"Plano actual":"Escolher "+p.name}</button></article>)}</div></details>
 {warning&&<p role="alert">{warning}</p>}<p className="dc-note">Dados de demonstração. Alterações guardadas apenas neste navegador. Nenhuma cobrança real.</p></>;
 const notice=<>{warning&&<p role="alert">{warning}</p>}</>;
 if(!ready)return <p role="status">A preparar demonstração…</p>;
 if(view==="planos")return <>{header("Planos","Escolhe o plano para esta demonstração.")}{plansPanel}</>;
 if(view==="painel"){
   const current=orders.filter(o=>o.month===month());
   return <>{header("A tua loja","Este mês · "+plan.name,link("novo","Novo produto"))}
     <div className="figures">
       <a href="/demo/comercio/catalogo">Produtos activos<strong>{active.size} / {limit(plan.products)}</strong></a>
       <a href="/demo/comercio/encomendas">Pedidos<strong>{count} / {limit(plan.orders)}</strong></a>
       <a href="/demo/comercio/encomendas">Valor sem cancelados<strong>{money(current.reduce((sum,o)=>sum+(o.state==="Cancelado"?0:o.total),0))}</strong></a>
     </div>
     <SectionHeading title="Últimos pedidos" action={link("encomendas","Ver pedidos")}/>
     {!orders.length&&<p>Ainda sem pedidos. Abre um produto e usa o link de compra neste navegador.</p>}
     {orders.slice(0,5).map(o=><div className="sale" key={o.ref}><div>{o.name} · {o.ref}</div>{o.state||states[0]} <strong>{money(o.total)}</strong></div>)}
     <p className="dc-note">Demonstração sem cobranças. Produtos e pedidos ficam apenas neste navegador.</p></>
 }
 if(view==="catalogo")return <>{header("Produtos","Partilha o link de cada produto.",link("novo","Novo produto"))}{notice}
 <div className="dc-grid">{products.map(p=>{
   const current=offers.find(o=>!o.paused&&(o.productId===p.id||(!o.productId&&o.name===p.name)));
   return <article className="dc-card" key={p.id}>{photo(p)}<small>{active.has(p.id)?"ACTIVO":"EM CATÁLOGO"}</small>
     <h2>{p.name}</h2><strong>{money(current?.price??p.price)}</strong>
     {current?<><Copy path={sharePath(current)}/><a className="pill" href={sharePath(current)}>Ver checkout</a>
       <button className="secondary" onClick={()=>update(readDemo("offers",seedOffers).map(o=>o.slug===current.slug?{...o,paused:true}:o))}>Pausar link</button></>
       :link("criar?produto="+encodeURIComponent(p.id),"Criar checkout")}
   </article>
 })}</div><p><a href="/demo/comercio/checkouts">Gerir todos os links e reactivar checkouts</a></p></>;
 if(view==="novo"&&published)return <section className="dc-card"><h1>Produto publicado</h1><p>{published.name} · {money(published.price)}</p>
   <p>Para veres o pedido na loja, abre o link neste navegador. Noutro dispositivo os dados não são sincronizados.</p>
   <Copy path={sharePath(published)}/><a className="pill" href={sharePath(published)}>Ver checkout</a>{link("catalogo","Voltar aos produtos")}</section>;
 if(view==="novo")return <>{header("Novo produto","Publica o produto e recebe o link de compra.")}{notice}<div className="dc-split"><section className="dc-card"><form onSubmit={add}><label>Nome do produto<input required maxLength={100} value={draft.name} onChange={e=>field("name",e.target.value)}/></label><label>Descrição<textarea rows={4} maxLength={300} value={draft.description} onChange={e=>field("description",e.target.value)}/></label><label>Preço em MT<input required inputMode="decimal" value={draft.price} onChange={e=>field("price",e.target.value)}/></label><label>Fotografia de demonstração<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>500000){setError("Selecciona JPEG, PNG ou WebP até 500 KB.");return}upload(true);const reader=new FileReader();reader.onloadend=()=>upload(false);reader.onerror=()=>setError("Erro ao ler a fotografia.");reader.onload=()=>field("image",String(reader.result));reader.readAsDataURL(file)}}/></label><label>Entrega em MT<input required inputMode="decimal" value={terms.delivery} onChange={e=>setTerms({...terms,delivery:e.target.value})}/></label>
 <details><summary>Opções de checkout</summary>
 <label>Unidades por pedido (máximo)<input required type="number" min="1" max="99" value={terms.max} onChange={e=>setTerms({...terms,max:e.target.value})}/></label>
 {Object.entries(methods).map(([id,label])=><label key={id} className="dc-method"><input type="checkbox" checked={terms.methods.includes(id)} onChange={e=>setTerms({...terms,methods:e.target.checked?[...terms.methods,id]:terms.methods.filter(m=>m!==id)})}/>{label}</label>)}
 </details>
 {plan.bump?<label>Order Bump<select value={extra} onChange={e=>setExtra(e.target.value)}><option value="">Sem oferta adicional</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.price)}</option>)}</select></label>:<a href="/demo/comercio/planos" target="_blank" rel="noopener">Order Bump disponível no Premium e Escala</a>}
 {error&&<p role="alert">{error}</p>}<button disabled={loading}>Publicar produto</button></form></section><aside className="dc-card">{photo(draft)}<h2>{draft.name||"O teu produto"}</h2><p>{draft.description}</p><strong>{Number.isSafeInteger(cents(draft.price))?money(cents(draft.price)):"0,00 MT"}</strong></aside></div></>;
 if(view==="checkouts")return <>{header("Meus checkouts","Links de venda da demonstração.",link("criar","Criar checkout"))}{notice}<div className="dc-grid">{offers.map(o=><article className="dc-card" key={o.slug}>{photo(o)}<Status value={o.paused?"Pausado":"Publicado"}/><h2>{o.name}</h2><strong>{money(o.price)}</strong><p>Entrega {money(o.delivery)}</p><button onClick={()=>update(readDemo("offers",seedOffers).map(x=>x.slug===o.slug?{...x,paused:!x.paused}:x))}>{o.paused?"Reactivar":"Pausar"}</button>{!o.paused&&<><a className="pill" href={sharePath(o)}>Abrir checkout</a><Copy path={sharePath(o)}/></>}</article>)}</div></>;
 if(view==="encomendas"){
   const results=orders.filter(o=>(!filter||filter===(o.state||states[0]))&&(o.ref+" "+o.name).toLowerCase().includes(query.trim().toLowerCase()));
   return <>{header("Pedidos","Pedidos de demonstração neste navegador.")}{notice}
   <div className="filters"><input aria-label="Pesquisar pedidos" placeholder="Referência ou produto" value={query} onChange={e=>search(e.target.value)}/>
   <select aria-label="Filtrar por estado" value={filter} onChange={e=>filterBy(e.target.value)}><option value="">Todos os estados</option>{states.map(x=><option key={x}>{x}</option>)}</select></div>
   {!results.length&&<p>{orders.length?"Sem resultados para estes filtros.":"Ainda sem pedidos."}</p>}
   {results.map(o=><article className="sale" key={o.ref}><div><small>{o.ref} · {methods[o.method]}</small><h3>{o.qty} × {o.name}</h3>{o.bump&&<p>+ 1 × {o.bump.name}</p>}</div>
   <strong>{money(o.total)}</strong><select aria-label={"Estado "+o.ref} value={o.state||states[0]} onChange={e=>changeStatus(o.ref,e.target.value)}>{states.map(x=><option key={x}>{x}</option>)}</select></article>)}</>
 }
 return <>{header("Criar checkout","Transforma um produto num link de venda em três passos.")}{notice}<div className="dc-steps">{["Produto","Oferta e pagamento","Rever","Publicado"].map((s,i)=><div key={s} className={step===i?"active":step>i?"complete":""}><span>{step>i?"✓":i+1}</span><strong>{s}</strong></div>)}</div><div className="dc-split"><section className="dc-card">
 {step===0&&<><SectionHeading title="Seleccionar produto" description="Escolhe um produto activo do catálogo."/><div className="dc-picks">{products.map(p=><button type="button" key={p.id} className={"dc-pick "+(selected===p.id?"selected":"")} onClick={()=>choose(p.id)}>{photo(p)}<span><strong>{p.name}</strong><small>{money(p.price)}</small></span><Glyph name={selected===p.id?"check":"box"}/></button>)}</div><a href="/demo/comercio/novo">+ Adicionar novo produto</a></>}
 {step===1&&<><SectionHeading title="Configurar a oferta"/>{plan.bump?<label>Order Bump<select value={extra} onChange={e=>setExtra(e.target.value)}><option value="">Sem oferta adicional</option>{products.filter(p=>p.id!==selected).map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.price)}</option>)}</select></label>:<p>Order Bump disponível nos planos Premium e Escala.</p>}<label>Preço por unidade (MT)<input inputMode="decimal" value={terms.price} onChange={e=>setTerms(t=>({...t,price:e.target.value}))}/></label><label>Entrega fixa (MT)<input inputMode="decimal" value={terms.delivery} onChange={e=>setTerms(t=>({...t,delivery:e.target.value}))}/></label><label>Quantidade máxima<input type="number" min={1} max={99} value={terms.max} onChange={e=>setTerms(t=>({...t,max:e.target.value}))}/></label><h3>Métodos de pagamento</h3>{Object.entries(methods).map(([id,label])=><label className="dc-method" key={id}><input type="checkbox" checked={terms.methods.includes(id)} onChange={e=>setTerms(t=>({...t,methods:e.target.checked?[...t.methods,id]:t.methods.filter(m=>m!==id)}))}/><Glyph name="wallet"/>{label}</label>)}</>}
 {step===2&&<><SectionHeading title="Rever antes de publicar"/><h2>{offer.name}</h2><p>{offer.description}</p><dl>{offer.bump&&<><dt>Order Bump opcional</dt><dd>{offer.bump.name} · {money(offer.bump.price)}</dd></>}<dt>Preço unitário</dt><dd>{money(offer.price)}</dd><dt>Entrega</dt><dd>{money(offer.delivery)}</dd><dt>Quantidade máxima</dt><dd>{offer.max}</dd><dt>Pagamento</dt><dd>{offer.methods.map(m=>methods[m]).join(", ")}</dd></dl><p>Confirma as condições antes de gerar o link demonstrativo.</p></>}
 {step===3&&published&&<><div className="dc-success"><Glyph name="check" size={32}/><h2>Checkout publicado</h2><p>Link de demonstração pronto a partilhar.</p></div><Copy path={sharePath(published)}/><a className="pill" href={sharePath(published)}>Abrir como comprador</a><p><a href="/demo/comercio/checkouts">Ver meus checkouts</a></p></>}
 {error&&<p role="alert">{error}</p>}{step<3&&<div className="dc-actions">{step>0&&<button type="button" className="secondary" onClick={()=>{setError("");setStep(s=>s-1)}}>Voltar</button>}<button type="button" onClick={step===2?publish:next}>{step===2?"Publicar checkout":"Continuar"}</button></div>}</section>
 <aside className="dc-card dc-preview"><p className="eyebrow">PRÉVIA DO COMPRADOR</p>{photo(product||blank)}<h2>{offer.name||"O teu produto"}</h2><p>{offer.description}</p><strong>{Number.isSafeInteger(offer.price)?money(offer.price):"—"}</strong><label>Quantidade<select value={Math.min(qty,Math.max(1,Math.min(99,offer.max||1)))} onChange={e=>setQty(Number(e.target.value))}>{Array.from({length:Math.max(1,Math.min(99,Math.floor(offer.max)||1))},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><div className="dc-total"><span>Total com entrega</span><strong>{Number.isSafeInteger(offer.price)&&Number.isSafeInteger(offer.delivery)?money(offer.price*Math.min(qty,Math.max(1,Math.min(99,offer.max||1)))+offer.delivery):"—"}</strong></div></aside></div></>
}
