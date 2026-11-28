export function parseCheckoutTerms({price,delivery,max}) {
  const cents=value=>{
    const text=String(value??"").trim();
    return /^\d{1,7}([.,]\d{1,2})?$/.test(text)?Math.round(Number(text.replace(",","."))*100):NaN;
  };
  const p=cents(price),d=cents(delivery),q=Number(max);
  return p>0&&d>=0&&Number.isInteger(q)&&q>=1&&q<=99?{price:p,delivery:d,max:q}:null;
}
