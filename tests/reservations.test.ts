import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createReservation } from "../src/services/reservation-service.js";

// Mock the service so these tests focus on HTTP validation and response mapping.
vi.mock("../src/services/reservation-service.js", () => ({
  createReservation: vi.fn(),
}));

const createReservationMock = vi.mocked(createReservation);
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  vi.resetAllMocks();
  app = buildApp();
});

afterEach(async () => {
  await app.close();
});

describe("POST /reservations", () => {
  // A valid request should pass validated values to the service and serialize its result.
  it("returns 201 for a valid reservation", async () => {
    const reservation = {
      id: "c6e8dfb0-3f26-4d60-87c9-35cd76d27127",
      sku: "SKU-1",
      quantity: 2,
      status: "CONFIRMED" as const,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    createReservationMock.mockResolvedValue({
      status: "created",
      reservation,
    });

    const response = await app.inject({
      method: "POST",
      url: "/reservations",
      payload: { sku: "SKU-1", quantity: 2 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      status: "created",
      reservation: {
        ...reservation,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    });
    expect(createReservationMock).toHaveBeenCalledWith("SKU-1", 2);
  });

  // An absent SKU is a client-visible not-found result, not a server error.
  it("returns 404 for an unknown SKU", async () => {
    createReservationMock.mockResolvedValue({ status: "not_found" });

    const response = await app.inject({
      method: "POST",
      url: "/reservations",
      payload: { sku: "UNKNOWN", quantity: 1 },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      status: "not_found",
      error: "Inventory SKU not found",
    });
    expect(createReservationMock).toHaveBeenCalledWith("UNKNOWN", 1);
  });

  // The conflict response tells clients how much stock was available.
  it("returns 409 with available quantity when inventory is insufficient", async () => {
    createReservationMock.mockResolvedValue({
      status: "insufficient",
      availableQuantity: 3,
    });

    const response = await app.inject({
      method: "POST",
      url: "/reservations",
      payload: { sku: "SKU-1", quantity: 5 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      status: "insufficient",
      error: "Insufficient inventory",
      availableQuantity: 3,
    });
    expect(createReservationMock).toHaveBeenCalledWith("SKU-1", 5);
  });

  // The largest PostgreSQL INTEGER is valid input; the service is mocked to avoid database writes.
  it("accepts the maximum PostgreSQL INTEGER quantity", async () => {
    const reservation = {
      id: "c6e8dfb0-3f26-4d60-87c9-35cd76d27127",
      sku: "SKU-1",
      quantity: 2_147_483_647,
      status: "CONFIRMED" as const,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    createReservationMock.mockResolvedValue({
      status: "created",
      reservation,
    });

    const response = await app.inject({
      method: "POST",
      url: "/reservations",
      payload: { sku: "SKU-1", quantity: 2_147_483_647 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      status: "created",
      reservation: {
        ...reservation,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    });
    expect(createReservationMock).toHaveBeenCalledWith(
      "SKU-1",
      2_147_483_647,
    );
  });

  // Invalid payloads must be rejected before the business service is called.
  it.each([
    ["empty SKU", { sku: "", quantity: 1 }],
    ["whitespace-only SKU", { sku: " \t ", quantity: 1 }],
    ["missing SKU", { quantity: 1 }],
    ["missing quantity", { sku: "SKU-1" }],
    ["zero quantity", { sku: "SKU-1", quantity: 0 }],
    ["negative quantity", { sku: "SKU-1", quantity: -1 }],
    ["fractional quantity", { sku: "SKU-1", quantity: 1.5 }],
    ["out-of-range quantity", { sku: "SKU-1", quantity: 2_147_483_648 }],
  ])("returns 400 for %s", async (_description, payload) => {
    const response = await app.inject({
      method: "POST",
      url: "/reservations",
      payload,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      status: "invalid_request",
      error: "Invalid request body",
    });
    expect(createReservationMock).not.toHaveBeenCalled();
  });

  // A missing body must fail schema validation before reaching the service.
  it("returns 400 when the request body is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/reservations",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      status: "invalid_request",
      error: "Invalid request body",
    });
    expect(createReservationMock).not.toHaveBeenCalled();
  });

  // Fastify rejects malformed JSON before the route handler runs.
  it("returns 400 when the request body is malformed JSON", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/reservations",
      headers: { "content-type": "application/json" },
      payload: '{"sku":',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      statusCode: 400,
      error: "Bad Request",
    });
    expect(createReservationMock).not.toHaveBeenCalled();
  });
});
