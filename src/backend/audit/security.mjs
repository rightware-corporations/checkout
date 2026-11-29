import { sessionValid } from '../identity/repository.mjs';
import { securityScopes,securityActions } from '../identity/security-events.mjs';
export function securityFeed(conn,token,params={},now=Date.now()){
  conn.exec('BEGIN');
  try{
    if(!sessionValid(conn,token,now)){conn.exec('COMMIT');return null;}
    const filters={},clauses=[],args=[];
    for(const [key,allowed] of [['scope',securityScopes],['action',securityActions]]){
      const v=params[key];if(v===undefined||v==='')continue;
      if(!allowed.includes(v)){conn.exec('COMMIT');return {error:'invalid'};}
      filters[key]=v;clauses.push(key+'=?');args.push(v);
    }
    const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
    const count=conn.prepare('SELECT COUNT(*) AS n FROM security_events'+where).get(...args).n;
    const pages=Math.max(1,Math.ceil(count/50));
    const requested=typeof params.page==='string'?Number(params.page):params.page;
    const page=Math.min(pages,Number.isSafeInteger(requested)&&requested>0?requested:1);
    const rows=conn.prepare('SELECT id,scope,subject,action,created FROM security_events'+where+' ORDER BY id DESC LIMIT 50 OFFSET ?').all(...args,(page-1)*50);
    conn.exec('COMMIT');return {filters,count,pages,page,rows};
  }catch(error){conn.exec('ROLLBACK');throw error;}
}
