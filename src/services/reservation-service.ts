import { pool } from "../db.js";
import { decrementInventory } from "../repositories/inventory-repository.js";
import {
  insertReservation,
  type Reservation,
} from "../repositories/reservation-repository.js";

export type CreateReservationResult =
  | { status: "created"; reservation: Reservation }
  | { status: "not_found" }
  | { status: "insufficient"; availableQuantity: number };

// Write a function that creates a reservation in one transaction and always releases its client.
export async function createReservation(
  sku: string,
  quantity: number,
): Promise<CreateReservationResult> {
  // One client lets the inventory update and reservation insert share a transaction.
  const client = await pool.connect();
  let releaseError: Error | boolean | undefined;

  try {
    await client.query("BEGIN");

    // Await each step so reservation insertion follows a successful stock decrement.
    const inventoryResult = await decrementInventory(client, sku, quantity);

    if (inventoryResult.status === "not_found") {
      await client.query("ROLLBACK");
      return { status: "not_found" };
    }

    if (inventoryResult.status === "insufficient") {
      await client.query("ROLLBACK");
      return {
        status: "insufficient",
        availableQuantity: inventoryResult.availableQuantity,
      };
    }

    const reservation = await insertReservation(client, { sku, quantity });
    await client.query("COMMIT");

    return { status: "created", reservation };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      // Discard a connection with uncertain transaction state without hiding the original error.
      releaseError = rollbackError instanceof Error ? rollbackError : true;
      console.error("Failed to roll back reservation transaction", rollbackError);
    }

    throw error;
  } finally {
    // Reuse a healthy client or remove it from the pool if rollback failed.
    client.release(releaseError);
  }
}
