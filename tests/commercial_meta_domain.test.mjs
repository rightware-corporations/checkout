import {test} from "node:test";
import assert from "node:assert/strict";
import {domainVerificationMetadata as metadata} from "../src/backend/commercial/meta-domain.mjs";
const valid={ORDERX_COMMERCIAL:"1",ORDERX_ORIGIN:"https://shop.example.com",ORDERX_META_VERIFICATION_DOMAIN:"shop.example.com",ORDERX_META_VERIFICATION_CODE:"testCode123456"};
test("Meta verification metadata is off by default and limited to exact platform origin",()=>{
  assert.deepEqual(metadata({}),{});
  assert.deepEqual(metadata(valid),{other:{"facebook-domain-verification":"testCode123456"}});
  for (const change of [
    {ORDERX_COMMERCIAL:"0"},{VERCEL:"1"},{ORDERX_DEMO:"1"},{ORDERX_VERCEL_PREVIEW_ONLY:"1"},
    {ORDERX_ORIGIN:"https://other.example.com"},{ORDERX_ORIGIN:"https://shop.example.com/path"},
    {ORDERX_META_VERIFICATION_CODE:"<script>alert(1)</script>"},
    {ORDERX_META_VERIFICATION_CODE:undefined},
    {ORDERX_META_VERIFICATION_DOMAIN:"shop.example.com/"},
    {ORDERX_META_VERIFICATION_DOMAIN:"checkout.up.railway.app",ORDERX_ORIGIN:"https://checkout.up.railway.app"},
    {ORDERX_META_VERIFICATION_DOMAIN:"checkout.vercel.app",ORDERX_ORIGIN:"https://checkout.vercel.app"}
  ]) assert.deepEqual(metadata({...valid,...change}),{});
});
