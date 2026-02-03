const Database = require('better-sqlite3');
const path = require('path');

// Singleton Pattern - Single database connection reused across the app
let dbInstance = null;

function getDatabase() {
  if (!dbInstance) {
    const dbPath = path.join(__dirname, '..', '..', 'flight_booking.db');
    dbInstance = new Database(dbPath, { verbose: null });

    // Enable WAL mode for better concurrent read performance
    // WAL = Write-Ahead Logging: readers don't block writers, writers don't block readers
    dbInstance.pragma('journal_mode = WAL');
    dbInstance.pragma('foreign_keys = ON');
    dbInstance.pragma('busy_timeout = 5000');

    initializeSchema(dbInstance);
  }
  return dbInstance;
}

function initializeSchema(db) {
  db.exec(`
    -- Airports table
    CREATE TABLE IF NOT EXISTS airports (
      code TEXT PRIMARY KEY,
      city TEXT NOT NULL,
      name TEXT NOT NULL
    );

    -- Flights table (the flight schedule/template)
    CREATE TABLE IF NOT EXISTS flights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      flight_number TEXT NOT NULL UNIQUE,
      airline TEXT NOT NULL,
      source TEXT NOT NULL REFERENCES airports(code),
      destination TEXT NOT NULL REFERENCES airports(code),
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      total_seats INTEGER NOT NULL,
      base_price REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'CANCELLED'))
    );

    -- Flight Inventory (per-date seat availability)
    -- This is the key table for booking - tracks available seats per flight per date
    -- 'version' column enables Optimistic Locking for concurrent booking safety
    CREATE TABLE IF NOT EXISTS flight_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      flight_id INTEGER NOT NULL REFERENCES flights(id),
      flight_date TEXT NOT NULL,
      available_seats INTEGER NOT NULL CHECK(available_seats >= 0),
      version INTEGER NOT NULL DEFAULT 0,
      UNIQUE(flight_id, flight_date)
    );

    -- Bookings table
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_reference TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK(status IN ('CONFIRMED', 'CANCELLED')),
      total_price REAL NOT NULL,
      num_seats INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Booking Segments (supports multi-leg/indirect flights)
    -- A direct flight booking has 1 segment, indirect has 2+ segments
    CREATE TABLE IF NOT EXISTS booking_segments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL REFERENCES bookings(id),
      flight_id INTEGER NOT NULL REFERENCES flights(id),
      flight_date TEXT NOT NULL,
      sequence_order INTEGER NOT NULL,
      source TEXT NOT NULL,
      destination TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      price REAL NOT NULL
    );

    -- ============ INDEXES for Search Performance ============
    -- These indexes are critical for meeting the <100ms p90 latency requirement

    -- Index for flight search by route (source + destination)
    CREATE INDEX IF NOT EXISTS idx_flights_route
      ON flights(source, destination, status);

    -- Index for inventory lookup by flight and date
    CREATE INDEX IF NOT EXISTS idx_inventory_flight_date
      ON flight_inventory(flight_id, flight_date);

    -- Index for inventory search with available seats
    CREATE INDEX IF NOT EXISTS idx_inventory_availability
      ON flight_inventory(flight_date, available_seats);

    -- Index for booking lookup by reference
    CREATE INDEX IF NOT EXISTS idx_bookings_reference
      ON bookings(booking_reference);

    -- Index for user's bookings
    CREATE INDEX IF NOT EXISTS idx_bookings_user
      ON bookings(user_id);

    -- Index for booking segments
    CREATE INDEX IF NOT EXISTS idx_segments_booking
      ON booking_segments(booking_id);
  `);
}

function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = { getDatabase, closeDatabase };
