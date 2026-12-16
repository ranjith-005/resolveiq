// Sends an email to the running API as an email provider would (POST /api/v1/inbound/email).
// For local demos; no email provider needed.
//
//   npm run simulate:email -- --from customer1@resolveiq.test --subject "Payment failed" --text "Money debited for ORD-5003"
//   npm run simulate:email -- --from customer1@resolveiq.test --subject "Re: [TKT-1001] Payment" --text "Any update?"
//
// Reads INBOUND_SECRET from server/.env. API_URL defaults to http://localhost:5000.
import { parseArgs } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const { values: args } = parseArgs({
  options: {
    from: { type: "string" },
    subject: { type: "string", default: "" },
    text: { type: "string", default: "" },
  },
});

if (!args.from || !(args.subject || args.text)) {
  console.error('Usage: npm run simulate:email -- --from <email> --subject "<subject>" --text "<body>"');
  process.exit(1);
}
if (!process.env.INBOUND_SECRET) {
  console.error("INBOUND_SECRET is not set in server/.env (see .env.example).");
  process.exit(1);
}

const apiUrl = (process.env.API_URL || "http://localhost:5000").replace(/\/+$/, "");
const res = await fetch(`${apiUrl}/api/v1/inbound/email`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Inbound-Secret": process.env.INBOUND_SECRET },
  body: JSON.stringify({ from: args.from, subject: args.subject, text: args.text }),
});
console.log(res.status, JSON.stringify(await res.json(), null, 2));
process.exitCode = res.ok ? 0 : 1;
