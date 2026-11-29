"use client";
import {Logistics} from "./logistics";
import {Collections,Tasks,Notices} from "./work";
import {Customers,Reports,Activity} from "./information";

const modules = {
  cobrancas: Collections, tarefas: Tasks, notificacoes: Notices,
  clientes: Customers, ficha: Customers, relatorios: Reports, actividade: Activity,
};
export function Screen({view,title}) {
  const Module = modules[view] || Logistics;
  return <><header><h1>{title}</h1><p>Simulação privada · alterações apenas nesta sessão de navegação.</p></header>
    <Module view={view} detail={view==="ficha"}/></>;
}
