import sqlite3
import os
import threading

# Singleton Pattern - One connection per thread (sqlite3 requires this)
# In production with PostgreSQL, you'd use a connection pool (e.g., psycopg2.pool)

_local = threading.local()
DB_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "flight_booking.db")


def get_db():
    """Get a database connection for the current thread."""
    if not hasattr(_local, "connection") or _local.connection is None:
        _local.connection = sqlite3.connect(DB_PATH)
        _local.connection.row_factory = sqlite3.Row  # Return dicts instead of tuples
        _local.connection.execute("PRAGMA journal_mode = WAL")  # Better concurrent reads
        _local.connection.execute("PRAGMA foreign_keys = ON")
        _local.connection.execute("PRAGMA busy_timeout = 5000")
    return _local.connection


def close_db():
    """Close the database connection for the current thread."""
    if hasattr(_local, "connection") and _local.connection is not None:
        _local.connection.close()
        _local.connection = None


def init_db():
    """Create tables and indexes if they don't exist."""
    db = get_db()
    db.executescript("""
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
        -- Critical for meeting <100ms p90 latency requirement

        CREATE INDEX IF NOT EXISTS idx_flights_route
            ON flights(source, destination, status);

        CREATE INDEX IF NOT EXISTS idx_inventory_flight_date
            ON flight_inventory(flight_id, flight_date);

        CREATE INDEX IF NOT EXISTS idx_inventory_availability
            ON flight_inventory(flight_date, available_seats);

        CREATE INDEX IF NOT EXISTS idx_bookings_reference
            ON bookings(booking_reference);

        CREATE INDEX IF NOT EXISTS idx_bookings_user
            ON bookings(user_id);

        CREATE INDEX IF NOT EXISTS idx_segments_booking
            ON booking_segments(booking_id);
    """)
    db.commit()
