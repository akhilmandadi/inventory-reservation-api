import { buildApp } from "./app.js";

// Only the executable entry point opens a listening socket.
const app = buildApp();

// Log startup failures and leave a non-zero process exit code.
try {
  await app.listen({ port: 3000, host: "127.0.0.1" });
} catch (error) {
  app.log.error(error, "Failed to start server");
  process.exitCode = 1;
}
