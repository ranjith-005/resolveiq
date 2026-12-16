// Runs before any test module is loaded. The other variables (MONGODB_URI, JWT_SECRET, ...) come
// from server/.env, loaded by config/env.js. Tests only ever use the throwaway database
// "resolveiq_test" on that cluster (see helpers.js); dev and production data are never touched.
process.env.NODE_ENV = "test";
// Fixed secret for the /inbound endpoints in tests (dotenv never overrides a variable that is
// already set, so a value in server/.env doesn't change it).
process.env.INBOUND_SECRET = "test-inbound-secret-0123456789abcdef0123";
