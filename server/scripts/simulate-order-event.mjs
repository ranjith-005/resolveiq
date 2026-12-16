// Sends an order update to the running API as the order system / courier would
// (POST /api/v1/inbound/order-events). Proactive outreach may open a ticket for the customer.
//
//   npm run simulate:order -- ORD-5003 --delivery DELAYED --note "Held at sorting centre" --location "Mumbai hub"
//   npm run simulate:order -- ORD-5005 --delivery DELIVERY_FAILED --note "Customer not reachable"
//   npm run simulate:order -- ORD-5006 --payment FAILED
//
// Reads INBOUND_SECRET from server/.env. API_URL defaults to http://localhost:5000.
import { parseArgs } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    delivery: { type: "string" },
    payment: { type: "string" },
    note: { type: "string" },
    location: { type: "string" },
  },
});

const [orderNumber] = positionals;
if (!orderNumber || !(args.delivery || args.payment)) {
  console.error("Usage: npm run simulate:order -- <ORD-xxxx> [--delivery <STATUS>] [--payment <STATUS>] [--note ...] [--location ...]");
  process.exit(1);
}
if (!process.env.INBOUND_SECRET) {
  console.error("INBOUND_SECRET is not set in server/.env (see .env.example).");
  process.exit(1);
}

const apiUrl = (process.env.API_URL || "http://localhost:5000").replace(/\/+$/, "");
const body = { orderNumber, deliveryStatus: args.delivery, paymentStatus: args.payment, note: args.note, location: args.location };
const res = await fetch(`${apiUrl}/api/v1/inbound/order-events`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Inbound-Secret": process.env.INBOUND_SECRET },
  body: JSON.stringify(body),
});
const json = await res.json();
console.log(res.status, JSON.stringify({ message: json.message, outreach: json.data?.outreach, deliveryStatus: json.data?.order?.deliveryStatus, paymentStatus: json.data?.order?.paymentStatus, errors: json.errors }, null, 2));
process.exitCode = res.ok ? 0 : 1;
