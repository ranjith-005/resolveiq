// env.js is imported first so missing variables stop the app before anything else runs.
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import app from "./app.js";

await connectDB();

app.listen(env.port, () => {
  console.log(`ResolveIQ API listening on port ${env.port} (${env.nodeEnv})`);
});
