from config.database import get_db


# Repository Pattern for Booking data access


class BookingRepository:

    def create_booking(self, booking_reference, user_id, total_price, num_seats):
        db = get_db()
        cursor = db.execute(
            """
            INSERT INTO bookings (booking_reference, user_id, status, total_price, num_seats)
            VALUES (?, ?, 'CONFIRMED', ?, ?)
            """,
            (booking_reference, user_id, total_price, num_seats),
        )
        return cursor.lastrowid

    def add_segment(self, booking_id, segment):
        db = get_db()
        db.execute(
            """
            INSERT INTO booking_segments
              (booking_id, flight_id, flight_date, sequence_order, source, destination,
               departure_time, arrival_time, price)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                booking_id, segment["flight_id"], segment["flight_date"],
                segment["sequence_order"], segment["source"], segment["destination"],
                segment["departure_time"], segment["arrival_time"], segment["price"],
            ),
        )

    def find_by_reference(self, reference):
        db = get_db()
        return db.execute(
            "SELECT * FROM bookings WHERE booking_reference = ?",
            (reference,),
        ).fetchone()

    def find_segments_by_booking_id(self, booking_id):
        db = get_db()
        return db.execute(
            """
            SELECT bs.*, f.flight_number, f.airline
            FROM booking_segments bs
            JOIN flights f ON bs.flight_id = f.id
            WHERE bs.booking_id = ?
            ORDER BY bs.sequence_order ASC
            """,
            (booking_id,),
        ).fetchall()
