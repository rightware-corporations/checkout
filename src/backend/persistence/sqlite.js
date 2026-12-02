import "server-only";
import { localStorageUnavailable } from "@/shared/runtime-storage.mjs";
import { openInitializedDatabase } from "./open-initialized.mjs";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { ensureCatalog } from "../catalog/repository.mjs";
import { ensureOrderHistory } from "../orders/history.mjs";
import { ensureInventory } from "../inventory/repository.mjs";
import { ensureReservations } from "../inventory/reservations.mjs";
import { ensureStockPolicy } from "../inventory/policy.mjs";
import { ensureCollections } from "../finance/repository.mjs";
import { ensureNotifications } from "../notifications/repository.mjs";
import { ensureSettings } from "../settings/repository.mjs";
import { ensureIdentity } from "../identity/repository.mjs";
import { ensureTeam } from "../team/repository.mjs";
import { ensureStockRequests } from "../team/stock-requests.mjs";
import { ensureFinanceRequests } from "../team/finance-requests.mjs";
import { ensureCourier } from "../team/courier.mjs";
import { ensureAttendance } from "../team/attendance.mjs";
import { ensureOnboarding } from "../onboarding/repository.mjs";
let database;
export function db() {
  if (localStorageUnavailable()) throw new Error("ORDERX_STORAGE_UNAVAILABLE: local SQLite requires a persistent volume");
  if (database) return database;
  const path = process.env.CHECKOUT_DB || "data/checkout.sqlite";
  mkdirSync(dirname(path), { recursive: true });
  const conn = openInitializedDatabase(path, conn => {
    conn.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS links (
      slug TEXT PRIMARY KEY, title TEXT NOT NULL, price INTEGER NOT NULL, delivery INTEGER NOT NULL,
      max_qty INTEGER NOT NULL, image TEXT NOT NULL, bairro INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      ref TEXT PRIMARY KEY, slug TEXT NOT NULL REFERENCES links(slug), submission TEXT NOT NULL,
      name TEXT NOT NULL, phone TEXT NOT NULL, province TEXT NOT NULL, city TEXT NOT NULL,
      bairro TEXT NOT NULL, address TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL,
      delivery INTEGER NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'Recebida',
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(slug,submission)
    );
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    `);
    ensureCatalog(conn);
    ensureOrderHistory(conn);
    ensureInventory(conn);
    ensureReservations(conn);
    ensureStockPolicy(conn);
    ensureCollections(conn);
    ensureNotifications(conn);
    ensureSettings(conn);
    ensureIdentity(conn);
    ensureTeam(conn);
    ensureStockRequests(conn);
    ensureAttendance(conn);
    ensureFinanceRequests(conn);
    ensureCourier(conn);
    ensureOnboarding(conn);
  });
  database = conn;
  return conn;
}
