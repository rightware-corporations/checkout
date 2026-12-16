export const plans = {
  basic: {
    name: "Básico",
    price: "237",
    products: 2,
    orders: 60,
    bump: false,
    intro: "Testa o mercado e valida os primeiros produtos.",
  },
  premium: {
    name: "Premium",
    price: "697",
    products: 12,
    orders: 10000,
    bump: true,
    intro: "Aumenta o valor de cada venda com ofertas adicionais.",
  },
  scale: {
    name: "Escala",
    price: "1.237",
    products: Infinity,
    orders: Infinity,
    bump: true,
    intro: "Gere um catálogo extenso e grandes volumes de vendas.",
  },
};

export function month(date = new Date()) {
  return new Date(date.getTime() + 7200000).toISOString().slice(0, 7); // Maputo UTC+2
}
