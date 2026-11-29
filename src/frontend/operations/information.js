"use client";
import {useState} from "react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {Metrics} from "@/frontend/components/foundation-parts";
import {money} from "@/shared/money";
import {useScenario} from "./scenario";
import {Table,record} from "./table";

export function Customers({detail}) {
  const {rows,root,update}=useScenario();
  const ref=useSearchParams().get("pedido");
  const selected=ref?rows.find(r=>r.ref===ref):rows[0];
  if (!detail) return <Table headers={["Cliente do cenário","Último pedido","Origem","Histórico"]} records={rows.map(r=>record(r.ref,r.customer,r.ref,r.channel,<Link href={root+"/ficha?pedido="+r.ref}>Ver ficha</Link>))}/>;
  if(!selected)return <section><h2>Ficha indisponível</h2><Link href={root+"/clientes"}>Voltar aos clientes</Link></section>;
  const history=rows.filter(r=>r.customer===selected.customer);
  return <><section><Link href={root+"/clientes"}>Voltar aos clientes</Link><h2>{selected.customer}</h2><p>{selected.channel} · {history.length} pedido(s) no cenário</p>
    <p role="status">{selected.contactFlag||"Contacto por verificar"}</p>
    <button onClick={()=>update(selected.ref,{contactFlag:selected.contactFlag==="Contacto ambíguo"?"Contacto revisto":"Contacto ambíguo"},"Revisão de contacto")}>{selected.contactFlag==="Contacto ambíguo"?"Concluir revisão":"Sinalizar contacto ambíguo"}</button></section>
    <Table headers={["Pedido","Produto","Data","Estado"]} records={history.map(r=>record(r.ref,<Link href={root.replace(/\/operacao$/,"")+"/encomendas/"+r.ref}>{r.ref}</Link>,r.product,r.date,r.order))}/></>;
}
export function Reports() {
  const {rows}=useScenario();
  const [date,setDate]=useState("");
  const list=rows.filter(r=>!date||r.date===date.split("-").reverse().join("/"));
  const sum=key=>list.reduce((total,r)=>total+r[key],0);
  return <><label>Dia do pedido<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <Metrics metrics={[["Encomendado",money(sum("total")),"Total bruto dos pedidos"],["Por receber",money(sum("due")),"Exigível ainda não conciliado"],["Recebido",money(sum("received")),"Conferências confirmadas"]]}/>
    <Table headers={["Data","Pedido","Estado","Bruto","Recebido"]} records={list.map(r=>record(r.ref,r.date,r.ref,r.order,money(r.total),money(r.received)))} empty="Sem pedidos neste período."/></>;
}
export function Activity() {
  const {rows,events}=useScenario();
  const [source,setSource]=useState("Todas");
  const initial=rows.map(r=>record("init-"+r.ref,r.date,"Cenário inicial",r.ref,r.order,"Estado de referência"));
  const changes=events.map(e=>record(e.id,new Date(e.time).toLocaleString("pt-PT"),e.actor,e.ref,e.action,e.note||"—"));
  return <><label htmlFor="ops-origin">Origem</label><select id="ops-origin" value={source} onChange={e=>setSource(e.target.value)}><option>Todas</option><option>Alterações locais</option><option>Cenário inicial</option></select>
    <Table headers={["Data","Actor / origem","Objecto","Evento","Motivo"]} records={source==="Alterações locais"?changes:source==="Cenário inicial"?initial:[...changes,...initial]} empty="Sem actividade nesta selecção."/></>;
}
