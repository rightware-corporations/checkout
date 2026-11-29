import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureIdentity,configureOwner,authenticate } from '../src/backend/identity/repository.mjs';
import { ensureTeam,inviteMember,activateMember,authenticateMember } from '../src/backend/team/repository.mjs';
import { loginDestination,publicLoginError } from '../src/backend/identity/login-response.mjs';
const now=1000,owner={username:'owner.qa',password:'qa-owner-password-2026'},password='qa-team-password-2026';
function setup(t){const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON; CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL)');ensureIdentity(db);ensureTeam(db);configureOwner(db,owner);return db;}
test('Every public failure uses the same destination and message',()=>{
  for(const [scope,root] of [['owner','/gestao'],['team','/colaborador']]){
    for(const status of ['invalid','limited','error','forbidden',undefined,null])assert.equal(loginDestination(scope,status),root+'?erro=acesso');
    assert.equal(loginDestination(scope,'ok'),root);
  }
  assert.equal(publicLoginError,'Credenciais inválidas ou acesso temporariamente bloqueado.');
  assert.throws(()=>loginDestination('other','ok'));
});
test('Owner unknown bucket and known invalid credentials produce identical public failure, distinct internal status',t=>{
  const db=setup(t);for(let i=0;i<8;i++)authenticate(db,{username:'unknown'+i,password:'wrong',now});
  const a=authenticate(db,{username:'unknown',password:'wrong',now}),b=authenticate(db,{...owner,password:'wrong',now});
  assert.deepEqual([a.status,b.status],['limited','invalid']);assert.equal(loginDestination('owner',a.status),loginDestination('owner',b.status));
  assert.equal(authenticate(db,{...owner,now}).status,'ok');
  assert.equal(db.prepare("SELECT count(*) n FROM security_events WHERE scope='owner' AND subject='unknown' AND action='locked'").get().n,1);
});
test('Team login and activation do not reveal blocked versus invalid credentials publicly',t=>{
  const db=setup(t),ownerToken=authenticate(db,{...owner,now}).token;
  const invite=inviteMember(db,{ownerToken,username:'desk.qa',role:'atendimento',now});assert.equal(invite.status,'ok');
  assert.equal(activateMember(db,{username:'desk.qa',code:invite.code,password,now}).status,'ok');
  for(let i=0;i<8;i++)authenticateMember(db,{username:'unknown'+i,password:'wrong',now});
  const a=authenticateMember(db,{username:'unknown',password:'wrong',now}),b=authenticateMember(db,{username:'desk.qa',password:'wrong',now});
  assert.deepEqual([a.status,b.status],['limited','invalid']);assert.equal(loginDestination('team',a.status),loginDestination('team',b.status));
  const c=activateMember(db,{username:'unknown',code:'wrong',password,now}),d=activateMember(db,{username:'desk.qa',code:'wrong',password,now});
  assert.deepEqual([c.status,d.status],['limited','invalid']);assert.equal(loginDestination('team',c.status),loginDestination('team',d.status));
  assert.equal(authenticateMember(db,{username:'desk.qa',password,now}).status,'ok');
});
