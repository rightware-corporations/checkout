import test from "node:test";
import assert from "node:assert/strict";
import {localStorageUnavailable} from "../src/shared/runtime-storage.mjs";
test("Vercel and explicitly restricted preview refuse local SQLite",()=>{
  assert.equal(localStorageUnavailable({VERCEL:"1"}),true);
  assert.equal(localStorageUnavailable({ORDERX_VERCEL_PREVIEW_ONLY:"1"}),true);
  assert.equal(localStorageUnavailable({RAILWAY_VOLUME_MOUNT_PATH:"/data"}),false);
  assert.equal(localStorageUnavailable({VERCEL:"0",ORDERX_VERCEL_PREVIEW_ONLY:"0"}),false);
  assert.equal(localStorageUnavailable({}),false);
});
