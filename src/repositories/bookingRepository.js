const { getDatabase } = require('../config/database');

// Repository Pattern for Booking data access

class BookingRepository {
  constructor() {
    this.db = getDatabase();
    this._prepareStatements();
  }

  _prepareStatements() {
    this.stmts = {
      insertBooking: this.db.prepare(`
        INSERT INTO bookings (booking_reference, user_id, status, total_price, num_seats)
        VALUES (?, ?, 'CONFIRMED', ?, ?)
      `),

      insertSegment: this.db.prepare(`
        INSERT INTO booking_segments
          (booking_id, flight_id, flight_date, sequence_order, source, destination,
           departure_time, arrival_time, price)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),

      findByReference: this.db.prepare(`
        SELECT * FROM bookings WHERE booking_reference = ?
      `),

      findSegmentsByBookingId: this.db.prepare(`
        SELECT bs.*, f.flight_number, f.airline
        FROM booking_segments bs
        JOIN flights f ON bs.flight_id = f.id
        WHERE bs.booking_id = ?
        ORDER BY bs.sequence_order ASC
      `),

    };
  }

  createBooking(bookingReference, userId, totalPrice, numSeats) {
    const result = this.stmts.insertBooking.run(
      bookingReference, userId, totalPrice, numSeats
    );
    return result.lastInsertRowid;
  }

  addSegment(bookingId, segment) {
    return this.stmts.insertSegment.run(
      bookingId,
      segment.flight_id,
      segment.flight_date,
      segment.sequence_order,
      segment.source,
      segment.destination,
      segment.departure_time,
      segment.arrival_time,
      segment.price
    );
  }

  findByReference(reference) {
    return this.stmts.findByReference.get(reference);
  }

  findSegmentsByBookingId(bookingId) {
    return this.stmts.findSegmentsByBookingId.all(bookingId);
  }

}

module.exports = BookingRepository;
