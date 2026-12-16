import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Load server/.env regardless of the directory the process was started from.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

const REQUIRED_VARS = ["PORT", "MONGODB_URI", "JWT_SECRET", "CLIENT_URL", "NODE_ENV"];

const missing = REQUIRED_VARS.filter((name) => !process.env[name]?.trim());

if (missing.length > 0) {
  console.error(
    `Missing required environment variables: ${missing.join(", ")}.\n` +
      "Copy server/.env.example to server/.env and fill them in."
  );
  process.exit(1);
}

// A short HMAC secret can be brute-forced, letting anyone forge login tokens. The secret itself is
// never printed.
const MIN_JWT_SECRET_LENGTH = 32;
const jwtSecretLength = process.env.JWT_SECRET.trim().length;
if (jwtSecretLength < MIN_JWT_SECRET_LENGTH) {
  console.error(
    `JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters (it has ${jwtSecretLength}).\n` +
      `Generate one with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
  );
  process.exit(1);
}

// Optional. Shared secret that email providers and the order system send in the
// X-Inbound-Secret header to POST /api/v1/inbound/*. Unset = those endpoints answer 503.
const inboundSecret = process.env.INBOUND_SECRET?.trim() || null;
if (inboundSecret && inboundSecret.length < MIN_JWT_SECRET_LENGTH) {
  console.error(
    `INBOUND_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters (it has ${inboundSecret.length}), or be left unset.`
  );
  process.exit(1);
}

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port <= 0) {
  console.error(`Invalid PORT "${process.env.PORT}": it must be a positive whole number.`);
  process.exit(1);
}

export const env = Object.freeze({
  port,
  mongodbUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  clientUrl: process.env.CLIENT_URL,
  nodeEnv: process.env.NODE_ENV,
  isProduction: process.env.NODE_ENV === "production",
  inboundSecret,
});
