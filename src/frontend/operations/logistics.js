"use client";
import {useState} from "react";
import Link from "next/link";
import {Table,record} from "./table";
import {useScenario} from "./scenario";

export function Logistics({view}) {
  const {rows,events,role,root,update}=useScenario();
  const [message,setMessage]=useState("");
  const [choice,setChoice]=useState(rows[0]?.ref||"");
  const [quantity,setQuantity]=useState("");
  const [reason,setReason]=useState("");
  const row=rows.find(r=>r.ref===choice);
  function adjust(e) {
    e.preventDefault();
    const delta=Number(quantity);
    if (!row || !Number.isSafeInteger(delta)||!delta||!Number.isSafeInteger(row.physical+delta)||row.physical+delta<row.reserved || !reason.trim()) {
      setMessage("Indica uma variação inteira e um motivo. O saldo deve cobrir a reserva.");return;
    }
    if(events.some(v=>v.ref===choice&&v.delta===delta&&v.note===reason.trim())) {setMessage("Esta correcção já foi registada.");return;}
    update(choice,{physical:row.physical+delta},"Correcção de stock",reason.trim(),delta);
    setQuantity("");setReason("");setMessage("Movimento compensatório registado no cenário.");
  }
  function delivery(r,state) {
    const patch={delivery:state,courier:"Estafeta fictício"};
    if(state==="Entregue") {
      Object.assign(patch,{order:"Entregue",declared:r.total,payment:"Declarado / por conciliar"});
      if(role==="gestora") Object.assign(patch,{physical:r.physical-r.qty,reserved:0});
    }
    update(r.ref,patch,state,"",state==="Entregue"?-r.qty:0);
    setMessage(r.ref+" · "+state);
  }
  let body;
  if(view==="correccao") body=rows.length?<form onSubmit={adjust}><label>Produto<select value={choice} onChange={e=>setChoice(e.target.value)}>{rows.map(r=><option key={r.ref} value={r.ref}>{r.product}</option>)}</select></label><p>Físico {row.physical} · Reservado {row.reserved}</p><label>Variação em unidades<input type="number" step="1" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><label>Motivo<input required value={reason} onChange={e=>setReason(e.target.value)}/></label><button>Registar correcção</button><Link href={root+"/movimentos"}>Consultar movimentos</Link></form>:<p>Sem produtos para corrigir.</p>;
  else if(view==="movimentos") body=<Table headers={["Referência","Movimento","Unidades","Motivo"]} records={events.filter(e=>e.delta).map(e=>record(e.id,e.ref,e.action,e.delta,e.note||"Entrega"))} empty="Ainda não há movimentos nesta sessão de revisão."/>;
  else if(view==="stock") body=<Table headers={["Produto","Físico","Reservado","Disponível","Situação"]} records={rows.map(r=>record(r.ref,r.product,r.physical,r.reserved,r.physical-r.reserved,r.physical===r.reserved?"Indisponível":r.reserved?"Com reserva":"Disponível"))}/>;
  else {
    const mission=view==="missao";
    const list=rows.filter(r=>mission?r.courier:!["Por confirmar","Cancelado"].includes(r.order));
    body=<Table headers={["Pedido","Destino","Entrega","Acção"]} records={list.map(r=>{
      let action="Concluída";
      if(!r.courier&&r.delivery!=="Entregue") action=<button onClick={()=>delivery(r,"Em curso")}>Atribuir ao estafeta</button>;
      else if(r.delivery==="Tentativa falhada") action=<button onClick={()=>delivery(r,"Em curso")}>Iniciar retentativa</button>;
      else if(r.delivery==="Em curso") action=mission?<div className="ops-actions"><button onClick={()=>delivery(r,"Entregue")}>Entregar e declarar</button><button onClick={()=>delivery(r,"Tentativa falhada")}>Registar tentativa falhada</button></div>:<Link href={root+"/missao"}>Abrir missão</Link>;
      return record(r.ref,r.ref,r.province,r.delivery,action);
    })}/>;
  }
  return <>{body}<p role="status">{message}</p></>;
}
