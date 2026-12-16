// Explicit, isolated Vercel showcase. Never enables real DB access or sessions.
export const demoEnabled=()=>process.env.ORDERX_COMMERCIAL!=="1"&&process.env.ORDERX_DEMO==="1"&&process.env.VERCEL==="1"&&process.env.ORDERX_VERCEL_PREVIEW_ONLY==="1";
