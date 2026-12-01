// `param` names the page parameter of this list; `keep` preserves other lists' positions,
// so the main consultation and the operational queues paginate independently.
export function QueuePagination({data,root,param="page",keep={},label="Paginação da fila"}){
  if(!data)return null;
  const {page,pages,count}=data;
  const extra=Object.fromEntries(Object.entries(keep).filter(([k,v])=>k!==param&&typeof v==="string"&&v));
  const href=n=>root+"?"+new URLSearchParams({...extra,[param]:String(n)});
  return <nav aria-label={label}><p>{count} registos · Página {page} de {pages}</p>{page>1&&<a href={href(page-1)}>Anterior</a>} {page<pages&&<a href={href(page+1)}>Seguinte</a>}</nav>;
}
