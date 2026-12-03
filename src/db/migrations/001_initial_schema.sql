-- One row per SKU; the primary key prevents duplicates and the check prevents negative stock.
CREATE TABLE inventory (
    sku TEXT PRIMARY KEY,
    available_quantity INTEGER NOT NULL,
    CONSTRAINT inventory_available_quantity_nonnegative
        CHECK (available_quantity >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reservations reference known SKUs and use checks to keep quantity and status valid.
CREATE TABLE reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku TEXT NOT NULL REFERENCES inventory(sku),
    quantity INTEGER NOT NULL,
    CONSTRAINT reservations_quantity_positive CHECK (quantity > 0),
    status TEXT NOT NULL DEFAULT 'CONFIRMED',
    CONSTRAINT reservations_status_valid
        CHECK (status IN ('CONFIRMED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Speeds up queries that find reservations for a particular SKU.
CREATE INDEX reservations_sku_idx ON reservations(sku);
