import type { PoolClient, QueryResultRow } from "pg";

// Application-facing fields use camelCase; the repository maps PostgreSQL's snake_case columns.
export interface Inventory {
  sku: string;
  availableQuantity: number;
  updatedAt: Date;
}

// These outcomes let the service distinguish missing inventory from low stock.
export type DecrementInventoryResult =
  | { status: "updated"; availableQuantity: number }
  | { status: "insufficient"; availableQuantity: number }
  | { status: "not_found" };

interface InventoryRow extends QueryResultRow {
  sku: string;
  available_quantity: number;
  updated_at: Date;
}

// Write a function that fetches a SKU's inventory and returns null when it is missing.
export async function getInventoryBySku(
  client: PoolClient,
  sku: string,
): Promise<Inventory | null> {
  // Return null for an unknown SKU so callers can handle it separately from insufficient stock.
  const result = await client.query<InventoryRow>(
    `SELECT sku, available_quantity, updated_at
     FROM inventory
     WHERE sku = $1`,
    [sku],
  );
  const row = result.rows[0];

  if (!row) {
    return null;
  }

  return {
    sku: row.sku,
    availableQuantity: row.available_quantity,
    updatedAt: row.updated_at,
  };
}

// Write a function that validates quantity, safely decrements stock, and reports missing or low stock.
export async function decrementInventory(
  client: PoolClient,
  sku: string,
  quantity: number,
): Promise<DecrementInventoryResult> {
  // Match PostgreSQL INTEGER limits before sending the value to the database.
  if (
    !Number.isInteger(quantity) ||
    quantity <= 0 ||
    quantity > 2_147_483_647
  ) {
    throw new RangeError("Quantity must be a positive PostgreSQL INTEGER");
  }

  // Checking and decrementing in one statement prevents concurrent requests from overselling.
  const result = await client.query<Pick<InventoryRow, "available_quantity">>(
    `UPDATE inventory
     SET available_quantity = available_quantity - $2,
         updated_at = NOW()
     WHERE sku = $1
       AND available_quantity >= $2
     RETURNING available_quantity`,
    [sku, quantity],
  );
  const updatedRow = result.rows[0];

  if (updatedRow) {
    return {
      status: "updated",
      availableQuantity: updatedRow.available_quantity,
    };
  }

  // A zero-row update can mean either a missing SKU or insufficient stock.
  const inventory = await getInventoryBySku(client, sku);

  if (!inventory) {
    return { status: "not_found" };
  }

  return {
    status: "insufficient",
    availableQuantity: inventory.availableQuantity,
  };
}
