import Fastify, { type FastifyInstance } from "fastify";
import { pool } from "./db.js";
import { reservationRoutes } from "./routes/reservations.js";

// Write buildApp to create Fastify, register its routes, and return it without listening.
export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: true });

  app.register(reservationRoutes);

  // Write the health handler to query PostgreSQL and return 503 if the query fails.
  app.get("/health", async (_request, reply) => {
    try {
      await pool.query("SELECT 1");
      return { status: "healthy", database: "connected" };
    } catch (error) {
      app.log.error({ err: error }, "Health check failed: database unavailable");
      return reply.code(503).send({
        status: "unhealthy",
        database: "disconnected",
        error: "Database unavailable",
      });
    }
  });

  return app;
}
