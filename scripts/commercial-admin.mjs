import { openStore, provision } from "../src/backend/commercial/core.mjs";
process.umask(0o077);
const {
  ORDERX_COMMERCIAL_DB: path,
  ORDERX_ADMIN_EMAIL: email,
  ORDERX_ADMIN_PASSWORD: pass,
} = process.env;
if (!email || !pass || process.env.VERCEL)
  throw Error("Missing bootstrap settings or unsupported host");
const db = openStore(path, true);
try {
  await provision(db, email, pass);
  console.log("Administrador criado. Remover variáveis de bootstrap.");
} finally {
  db.close();
}
