const destinations = [
  ["clientes","Clientes",["gestora","atendimento"]],
  ["ficha","Ficha do cliente",["gestora","atendimento"]],
  ["relatorios","Relatórios",["gestora","financeiro"]],
  ["actividade","Actividade e histórico",["gestora","financeiro","stock"]],
  ["cobrancas","Cobranças e conciliação",["gestora","financeiro"]],
  ["tarefas","Tarefas e atribuições",["gestora","atendimento"]],
  ["notificacoes","Notificações",["gestora","financeiro","estafeta","stock","atendimento"]],
  ["entregas","Gestão de entregas",["gestora"]],
  ["missao","Missão do estafeta",["gestora","estafeta"]],
  ["stock","Stock e disponibilidade",["gestora","stock"]],
  ["movimentos","Movimentos de stock",["gestora","stock"]],
  ["correccao","Correcção de stock",["gestora","stock"]],
];
export function available(role) {
  return destinations.filter(([, ,roles]) => roles.includes(role));
}
