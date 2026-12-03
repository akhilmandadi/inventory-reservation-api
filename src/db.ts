import { Pool } from "pg";

// Environment variables override these local development defaults.
// The pool reuses database connections instead of opening one for every query.
export const pool = new Pool({
  host: process.env.PGHOST ?? "localhost",
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE ?? "quince_interview",
  user: process.env.PGUSER ?? process.env.USER,
  password: process.env.PGPASSWORD,
});

// Write a pool error callback that logs unexpected errors from idle PostgreSQL clients.
pool.on("error", (error: Error) => {
  console.error("Unexpected error on idle PostgreSQL client", error);
});
