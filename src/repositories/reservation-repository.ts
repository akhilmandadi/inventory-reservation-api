import type { PoolClient, QueryResultRow } from "pg";

// This union mirrors the statuses accepted by the database constraint.
export type ReservationStatus = "CONFIRMED" | "CANCELLED";

// App-facing reservation fields are mapped from the database row below.
export interface Reservation {
  id: string;
  sku: string;
  quantity: number;
  status: ReservationStatus;
  createdAt: Date;
}

// The database supplies the ID, status, and timestamp defaults during insertion.
export interface CreateReservationInput {
  sku: string;
  quantity: number;
}

interface ReservationRow extends QueryResultRow {
  id: string;
  sku: string;
  quantity: number;
  status: ReservationStatus;
  created_at: Date;
}

// Write a function that maps a database row into the application-facing reservation shape.
function mapReservation(row: ReservationRow): Reservation {
  return {
    id: row.id,
    sku: row.sku,
    quantity: row.quantity,
    status: row.status,
    createdAt: row.created_at,
  };
}

// Write a function that inserts a reservation and returns its database-generated fields.
export async function insertReservation(
  client: PoolClient,
  input: CreateReservationInput,
): Promise<Reservation> {
  // RETURNING captures the generated ID and defaults without a separate query.
  const result = await client.query<ReservationRow>(
    `INSERT INTO reservations (sku, quantity)
     VALUES ($1, $2)
     RETURNING id, sku, quantity, status, created_at`,
    [input.sku, input.quantity],
  );
  const row = result.rows[0];

  if (!row) {
    throw new Error("Reservation insert did not return a row");
  }

  return mapReservation(row);
}

// Write a function that fetches a reservation by ID and returns null when it is missing.
export async function getReservationById(
  client: PoolClient,
  id: string,
): Promise<Reservation | null> {
  const result = await client.query<ReservationRow>(
    `SELECT id, sku, quantity, status, created_at
     FROM reservations
     WHERE id = $1`,
    [id],
  );
  const row = result.rows[0];

  return row ? mapReservation(row) : null;
}
