// Keep public authentication failures indistinguishable by URL or message.
export const publicLoginError = "Credenciais inválidas ou acesso temporariamente bloqueado.";
export function loginDestination(scope,status){
  const root=scope==='owner'?'/gestao':scope==='team'?'/colaborador':null;
  if(!root)throw new Error('Invalid login scope');
  return status==='ok'?root:root+'?erro=acesso';
}
