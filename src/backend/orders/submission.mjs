import { randomUUID } from "node:crypto";
import { reserveInTransaction } from "../inventory/reservations.mjs";
import { linkManagesStock } from "../inventory/policy.mjs";
import { offerState } from "../catalog/offers.mjs";

const fields = ["name", "phone", "province", "city", "bairro", "address"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// One transaction owns validation against the published offer and the stored receipt.
// A replay must match the original buyer data; it never rewrites a receipt.
export function submitOrder(conn, { slug, submission, qty, ...input }, { reserveStock = false } = {}) {
  if (typeof slug !== "string" || typeof submission !== "string" || !uuid.test(submission)) return { status: "invalid" };
  const buyer = Object.fromEntries(fields.map(key => [key, typeof input[key] === "string" ? input[key].trim() : ""]));
  if (!Number.isSafeInteger(qty) || qty < 1 ||
      !/^(?:\+?258)?\d{9}$/.test(buyer.phone.replace(/[ -]/g, "")) || buyer.phone.length > 240 ||
      ![buyer.name, buyer.province, buyer.city, buyer.address].every(v => v.length > 0 && v.length <= 240) || buyer.bairro.length > 120) return { status: "invalid" };
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = (() => {
      const link = conn.prepare("SELECT price,delivery,max_qty,bairro FROM links WHERE slug=?").get(slug);
      if (!link) return { status: "missing" };
      if (!link.bairro) buyer.bairro = "";
      const existing = conn.prepare("SELECT ref,qty,name,phone,province,city,bairro,address FROM orders WHERE slug=? AND submission=?").get(slug, submission);
      if (existing) {
        const same = existing.qty === qty && fields.every(key => existing[key] === buyer[key]);
        return same ? { status: "replayed", ref: existing.ref } : { status: "conflict" };
      }
      // Checked after replay, inside the same IMMEDIATE transaction as the insert:
      // an order accepted before a pause stays replayable; none is accepted after it.
      if (offerState(conn, slug) !== "published") return { status: "paused" };
      const total = qty * link.price + link.delivery;
      if (!Number.isSafeInteger(link.max_qty) || qty > link.max_qty ||
          !Number.isSafeInteger(link.price) || link.price <= 0 ||
          !Number.isSafeInteger(link.delivery) || link.delivery < 0 || !Number.isSafeInteger(total)) return { status: "invalid" };
      const ref = "ENC-" + randomUUID();
      conn.prepare(`INSERT INTO orders(ref,slug,submission,name,phone,province,city,bairro,address,qty,price,delivery,total)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ref, slug, submission, ...fields.map(key => buyer[key]), qty, link.price, link.delivery, total);
      if (reserveStock === true || linkManagesStock(conn, slug)) {
        const reserved = reserveInTransaction(conn, ref);
        if (reserved !== "ok") return { status: "stock_" + reserved };
      }
      return { status: "created", ref };
    })();
    conn.exec(result.status.startsWith("stock_") ? "ROLLBACK" : "COMMIT");
    return result;
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
}
