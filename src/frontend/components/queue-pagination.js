export function QueuePagination({data,root}){
  if(!data)return null;
  const {page,pages,count}=data;
  const href=n=>root+"?"+new URLSearchParams({page:String(n)});
  return <nav aria-label="Paginação da fila"><p>{count} registos · Página {page} de {pages}</p>{page>1&&<a href={href(page-1)}>Anterior</a>} {page<pages&&<a href={href(page+1)}>Seguinte</a>}</nav>;
}
