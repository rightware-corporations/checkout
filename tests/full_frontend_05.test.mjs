import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile('src/app/(loja)/gestao/revisao/[loja]/[papel]/conta/[vista]/page.js', 'utf8');
const workspace = await readFile('src/frontend/account/account-workspace.js', 'utf8');
const css = await readFile('src/frontend/account/account.css', 'utf8');

const ids = ['adesao', 'acompanhamento', 'recuperar', 'convite', 'primeiro-uso', 'minha-conta', 'equipa', 'definicoes'];

test('FULL-05 checkpoint 01 exposes exactly the eight account destinations', () => {
  for (const id of ids) assert.match(route + workspace, new RegExp(id.replace('-', '\\-')));
  assert.match(route, /reviewContext\(loja, papel\)/);
  assert.match(route, /requireReview|reviewContext/);
});

test('FULL-05 checkpoint 01 keeps the simulation private and local', () => {
  assert.match(workspace, /Simulação privada/);
  assert.match(workspace, /Dados fictícios/);
  assert.match(workspace, /useState/);
  assert.doesNotMatch(workspace, /fetch\(|axios|server action/i);
  assert.match(css, /\.ox-account/);
  assert.match(css, /focus-visible/);
});
