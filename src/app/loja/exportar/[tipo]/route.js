import { enabled, principal, store } from "@/backend/commercial/runtime";
import { exportCommercial } from "@/backend/commercial/reports.mjs";
import { Rule } from "@/backend/commercial/core.mjs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request,{params}) {
  if(!enabled()) return new Response(null,{status:404,headers});
  const a=await principal(), {tipo}=await params;
  if(!a) return new Response(null,{status:401,headers});
  const permitted={pedidos:["owner","finance"],stock:["owner","stock"],movimentos:["owner","stock"]};
  if(!Object.hasOwn(permitted,tipo)) return new Response(null,{status:404,headers});
  if(!permitted[tipo].includes(a.role)) return new Response(null,{status:403,headers});
  try {
    const csv=exportCommercial(store(),a,tipo);
    return new Response(csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="orderx-'+tipo+'.csv"'}});
  } catch(e) {
    if(e instanceof Rule) return new Response(e.message,{status:422,headers});
    throw e;
  }
}
