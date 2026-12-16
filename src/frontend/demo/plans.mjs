export const plans = {
  basic: {name:"Básico", price:"237", products:2, orders:60, bump:false, intro:"Testa o mercado e valida os primeiros produtos."},
  premium: {name:"Premium", price:"697", products:12, orders:10000, bump:true, intro:"Aumenta o valor de cada venda com ofertas adicionais."},
  scale: {name:"Escala", price:"1.237", products:Infinity, orders:Infinity, bump:true, intro:"Gere um catálogo extenso e grandes volumes de vendas."}
};

export function month(date = new Date()) {
  return new Date(date.getTime()+7200000).toISOString().slice(0,7); // Maputo UTC+2
}
export function usage(offers, orders, period = month()) {
  const active = new Set();
  for (const o of offers) {
    if (o.paused) continue;
    active.add(o.productId || o.name);
    if (o.bump) active.add(o.bump.id);
  }
  return {active, count:orders.filter(o=>o.month===period).length};
}
export function reason(plan, offers) {
  if (!plan.bump && offers.some(o=>!o.paused && o.bump))
    return "Pausa os checkouts com Order Bump antes de mudar para o Básico.";
  if (usage(offers, []).active.size > plan.products)
    return "Limite de produtos activos excedido. Pausa checkouts ou muda de plano.";
  return "";
}
export function canOrder(plan, orders, period = month()) {
  return usage([], orders, period).count < plan.orders;
}
export function totalFor(offer, qty, extra) {
  return offer.price * qty + offer.delivery + (extra && offer.bump ? offer.bump.price : 0);
}
