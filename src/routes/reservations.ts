import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { createReservation } from "../services/reservation-service.js";

// Define the request schema: require a nonblank SKU and positive PostgreSQL INTEGER quantity.
const createReservationBodySchema = z.object({
  // Write a validator that rejects whitespace-only SKU values.
  sku: z.string().refine((sku) => sku.trim().length > 0, {
    message: "SKU must not be blank",
  }),
  // Write a validator that accepts only positive PostgreSQL INTEGER quantities.
  quantity: z.number().int().positive().max(2_147_483_647),
});

// Write a Fastify plugin that registers POST /reservations.
export const reservationRoutes: FastifyPluginAsync = async (app) => {
  // Write a handler that validates input, calls the service, and maps outcomes to HTTP responses.
  app.post("/reservations", async (request, reply) => {
    const parsedBody = createReservationBodySchema.safeParse(request.body);

    if (!parsedBody.success) {
      return reply.code(400).send({
        status: "invalid_request",
        error: "Invalid request body",
        details: parsedBody.error.issues,
      });
    }

    // Keep service outcomes transport-independent and map them to HTTP here.
    const result = await createReservation(
      parsedBody.data.sku,
      parsedBody.data.quantity,
    );

    if (result.status === "created") {
      return reply.code(201).send(result);
    }

    if (result.status === "not_found") {
      return reply.code(404).send({
        status: "not_found",
        error: "Inventory SKU not found",
      });
    }

    return reply.code(409).send({
      status: "insufficient",
      error: "Insufficient inventory",
      availableQuantity: result.availableQuantity,
    });
  });
};
