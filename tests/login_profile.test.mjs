import test from "node:test";
import assert from "node:assert/strict";
import { resolveLoginProfile,ownerAccessMode } from "../src/shared/login-profile.mjs";
test("public profile selection uses only the three known profiles",()=>{
  for(const [input,expected] of [["proprietario","owner"],["colaborador","team"],["administrador","admin"]])assert.equal(resolveLoginProfile(input),expected);
  for(const input of [undefined,null,[],["administrador"],"constructor","__proto__","https://example.com","admin",""])assert.equal(resolveLoginProfile(input),"owner");
});
test("fresh installation shows onboarding, existing owner takes priority, legacy remains compatible",()=>{
  assert.equal(ownerAccessMode(false,false),"enrollment");
  assert.equal(ownerAccessMode(false,true),"legacy");
  assert.equal(ownerAccessMode(true,false),"account");
  assert.equal(ownerAccessMode(true,true),"account");
});
