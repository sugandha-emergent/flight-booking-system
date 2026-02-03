from config.database import get_db


# Repository Pattern - Encapsulates all data access logic for flights
# Separates "how we talk to the DB" from "business logic"


class FlightRepository:

    def find_direct_flights(self, source, destination, date, seats):
        db = get_db()
        return db.execute(
            """
            SELECT f.*, fi.available_seats, fi.flight_date, fi.version
            FROM flights f
            JOIN flight_inventory fi ON f.id = fi.flight_id
            WHERE f.source = ? AND f.destination = ? AND fi.flight_date = ?
              AND fi.available_seats >= ? AND f.status = 'ACTIVE'
            ORDER BY f.departure_time ASC
            """,
            (source, destination, date, seats),
        ).fetchall()

    def find_outbound_flights(self, source, date, seats, final_destination):
        db = get_db()
        return db.execute(
            """
            SELECT f.*, fi.available_seats, fi.flight_date, fi.version
            FROM flights f
            JOIN flight_inventory fi ON f.id = fi.flight_id
            WHERE f.source = ? AND fi.flight_date = ?
              AND fi.available_seats >= ? AND f.status = 'ACTIVE'
              AND f.destination != ?
            ORDER BY f.departure_time ASC
            """,
            (source, date, seats, final_destination),
        ).fetchall()

    def find_connecting_flights(self, intermediate, destination, date, seats, min_departure):
        db = get_db()
        return db.execute(
            """
            SELECT f.*, fi.available_seats, fi.flight_date, fi.version
            FROM flights f
            JOIN flight_inventory fi ON f.id = fi.flight_id
            WHERE f.source = ? AND f.destination = ? AND fi.flight_date = ?
              AND fi.available_seats >= ? AND f.status = 'ACTIVE'
              AND f.departure_time > ?
            ORDER BY f.departure_time ASC
            """,
            (intermediate, destination, date, seats, min_departure),
        ).fetchall()

    def find_flight_by_id(self, flight_id, date):
        db = get_db()
        return db.execute(
            """
            SELECT f.*, fi.available_seats, fi.flight_date, fi.version
            FROM flights f
            JOIN flight_inventory fi ON f.id = fi.flight_id
            WHERE f.id = ? AND fi.flight_date = ?
            """,
            (flight_id, date),
        ).fetchone()

    def insert_airport(self, code, city, name):
        db = get_db()
        db.execute(
            "INSERT OR IGNORE INTO airports (code, city, name) VALUES (?, ?, ?)",
            (code, city, name),
        )

    def insert_flight(self, data):
        db = get_db()
        cursor = db.execute(
            """
            INSERT INTO flights (flight_number, airline, source, destination,
              departure_time, arrival_time, duration_minutes, total_seats, base_price)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["flight_number"], data["airline"], data["source"],
                data["destination"], data["departure_time"], data["arrival_time"],
                data["duration_minutes"], data["total_seats"], data["base_price"],
            ),
        )
        return cursor.lastrowid

    def insert_inventory(self, flight_id, date, available_seats):
        db = get_db()
        db.execute(
            """
            INSERT OR IGNORE INTO flight_inventory (flight_id, flight_date, available_seats, version)
            VALUES (?, ?, ?, 0)
            """,
            (flight_id, date, available_seats),
        )

    # Optimistic Locking: UPDATE only succeeds if version hasn't changed
    # Returns True if seats were decremented, False if concurrent conflict
    def decrement_seats(self, flight_id, date, seats, expected_version):
        db = get_db()
        cursor = db.execute(
            """
            UPDATE flight_inventory
            SET available_seats = available_seats - ?,
                version = version + 1
            WHERE flight_id = ? AND flight_date = ? AND version = ?
              AND available_seats >= ?
            """,
            (seats, flight_id, date, expected_version, seats),
        )
        return cursor.rowcount > 0
