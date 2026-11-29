"use client";
import {useState} from "react";
import {money} from "@/shared/money";
import {record,Table} from "./table";
import {useScenario} from "./scenario";

export function Collections() {
  const {rows,update}=useScenario();
  const pending=rows.filter(r=>r.declared>0 && !r.received);
  const [ref,setRef]=useState("");
  const [message,setMessage]=useState("");
  const current=pending.find(r=>r.ref===ref)||pending[0];
  function reconcile(e) {
    e.preventDefault();
    if(!current)return;
    const data=new FormData(e.currentTarget);
    const entered=String(data.get("amount")).trim().replace(",",".");
    if(!/^\d{1,9}(\.\d{1,2})?$/.test(entered)){setMessage("Introduz um valor em MT com até duas casas decimais.");return;}
    const [units,cents=""]=entered.split(".");
    const counted=Number(units)*100+Number(cents.padEnd(2,"0"));
    const matched=counted===current.declared&&counted===current.due;
    const note=String(data.get("note")).trim();
    if(!matched&&!note){setMessage("Descreve a divergência antes de registar.");return;}
    update(current.ref,matched?{received:counted,due:0,payment:"Conciliado"}:{payment:"Divergência"},"Conferência COD",note);
    setMessage(matched?"Recebimento confirmado no cenário.":"Divergência registada. O saldo continua por receber.");
    e.currentTarget.reset();
  }
  return <><Table headers={["Pedido","Por receber","Declarado","Confirmado","Conferência"]} records={rows.map(r=>record(r.ref,r.ref,money(r.due),money(r.declared),money(r.received),r.payment))}/>
    {current&&<form onSubmit={reconcile}><h2>Conferir declaração</h2><label>Pedido<select value={current.ref} onChange={e=>setRef(e.target.value)}>{pending.map(r=><option key={r.ref}>{r.ref}</option>)}</select></label><label>Valor contado (MT)<input name="amount" inputMode="decimal" required/></label><label>Observação em caso de diferença<input name="note"/></label><button>Registar conferência</button></form>}<p role="status">{message}</p></>;
}

export function Tasks() {
  const {rows,update,role}=useScenario();
  const [message,setMessage]=useState("");
  const [scope,setScope]=useState("Todas");
  const tasks=rows.filter(r=>!["Entregue","Cancelado"].includes(r.order));
  const visible=tasks.filter(r=>scope==="Todas"||(r.taskOwner||r.assignee)==="Sara");
  function save(e,r) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const taskOwner=String(form.get("owner")||r.assignee);
    const deadline=String(form.get("deadline"));
    update(r.ref,{taskOwner,deadline,taskState:"Reagendada"},"Reagendamento",deadline);
    setMessage(r.ref+" · tarefa reagendada");
  }
  return <><label>Fila<select value={scope} onChange={e=>setScope(e.target.value)}><option>Todas</option><option>Fila de Sara</option></select></label>
    <Table headers={["Pedido","Responsável","Prazo do cenário","Estado","Tratamento"]} records={visible.map(r=>{
      const deadline=r.deadline||"2026-11-26";
      const state=r.taskState||(deadline<"2026-11-27"?"Vencida":"Pendente");
      return record(r.ref,r.ref,r.taskOwner||r.assignee,deadline,state,state==="Concluída"?"Concluída":<details><summary>Tratar tarefa</summary><form onSubmit={e=>save(e,r)}>{role==="gestora"&&<label>Responsável<select name="owner" defaultValue={r.taskOwner||r.assignee}><option>Sara</option><option>Lina</option></select></label>}<label>Novo prazo<input name="deadline" type="date" min="2026-11-27" required/></label><button>Reagendar</button><button type="button" onClick={()=>{update(r.ref,{taskState:"Concluída"},"Tarefa concluída");setMessage("Tarefa concluída.");}}>Concluir tarefa</button></form></details>);
    })}/><p role="status">{message}</p></>;
}

export function Notices() {
  const {rows,events,read,setRead}=useScenario();
  const [onlyNew,setOnlyNew]=useState(false);
  const notices=[...events.map(e=>({id:"event-"+e.id,ref:e.ref,body:e.action})),...rows.map(r=>({id:r.ref,ref:r.ref,body:r.order}))];
  const visible=notices.filter(n=>!onlyNew||!read.includes(n.id));
  return <><label><input type="checkbox" checked={onlyNew} onChange={e=>setOnlyNew(e.target.checked)}/>Só por ler</label>
    <Table headers={["Pedido","Actualização","Leitura"]} records={visible.map(n=>record(n.id,n.ref,n.body,read.includes(n.id)?"Lida":<button onClick={()=>setRead(old=>[...old,n.id])}>Marcar como lida</button>))} empty="Sem notificações nesta selecção."/></>;
}
