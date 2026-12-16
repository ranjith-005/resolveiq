// env.js is imported first so missing variables stop the app before anything else runs.
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import app from "./app.js";

await connectDB();

const server = app.listen(env.port, () => {
  console.log(`ResolveIQ API listening on port ${env.port} (${env.nodeEnv})`);
});

// Another process already owns the port (usually an older API that was never stopped). Say so
// plainly instead of a bare stack trace, so it isn't mistaken for a login or database problem.
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `Port ${env.port} is already in use, probably by another ResolveIQ API that is still running.\n` +
        `Stop it first. Windows: netstat -ano | findstr :${env.port}  then  taskkill /PID <pid> /T /F`
    );
  } else {
    console.error(`Server error: ${error.message}`);
  }
  process.exit(1);
});
