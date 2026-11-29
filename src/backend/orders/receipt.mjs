// The order reference identifies a record; the independent submission key authorizes its receipt.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const receiptCookie='orderx_receipt';
export function receiptCredential(ref,submission){
  if(typeof ref!=='string'||!ref.startsWith('ENC-')||!uuid.test(ref.slice(4))||typeof submission!=='string'||!uuid.test(submission))return null;
  return ref+':'+submission;
}
export function receiptFor(conn,ref,credential){
  if(typeof credential!=='string'||credential.length!==77||typeof ref!=='string')return null;
  const [bound,submission]=credential.split(':');
  if(bound!==ref||receiptCredential(bound,submission)!==credential)return null;
  return conn.prepare('SELECT total FROM orders WHERE ref=? AND submission=?').get(ref,submission)??null;
}
