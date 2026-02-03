const { v4: uuidv4 } = require('uuid');
const { getDatabase } = require('../config/database');
const FlightRepository = require('../repositories/flightRepository');
const BookingRepository = require('../repositories/bookingRepository');
const { ValidationError, InsufficientSeatsError, ConcurrencyConflictError, NotFoundError } = require('../utils/errors');

// Service Layer for Booking - most critical piece of the system
// Handles ACID transactions and optimistic locking for seat reservation

const MAX_RETRY_ATTEMPTS = 3; // Retry on optimistic lock conflicts

class BookingService {
  constructor() {
    this.db = getDatabase();
    this.flightRepository = new FlightRepository();
    this.bookingRepository = new BookingRepository();
  }

  /**
   * Book a flight (direct or indirect)
   *
   * ACID Properties:
   * - Atomicity:   Entire booking (all segments) succeeds or fails together via transaction
   * - Consistency: CHECK constraints ensure seats never go negative
   * - Isolation:   SQLite serializes writes; optimistic locking detects concurrent changes
   * - Durability:  WAL mode ensures committed data survives crashes
   *
   * Optimistic Locking Flow:
   * 1. Read current version of flight_inventory
   * 2. Attempt UPDATE with WHERE version = expected_version
   * 3. If UPDATE affects 0 rows → version changed → retry
   * 4. After MAX_RETRY_ATTEMPTS → return conflict error
   */
  bookFlight({ user_id, flights, date, num_seats }) {
    this._validateBooking(user_id, flights, date, num_seats);

    let lastError = null;

    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
      try {
        const result = this._executeBookingTransaction(user_id, flights, date, num_seats);
        return result;
      } catch (error) {
        if (error instanceof ConcurrencyConflictError && attempt < MAX_RETRY_ATTEMPTS) {
          // Optimistic lock conflict (version mismatch) - retry with fresh data
          lastError = error;
          continue;
        }
        throw error;
      }
    }

    throw lastError;
  }

  _executeBookingTransaction(userId, flights, date, numSeats) {
    // db.transaction() wraps everything in BEGIN...COMMIT/ROLLBACK
    const bookingTransaction = this.db.transaction(() => {
      const bookingRef = this._generateBookingReference();
      let totalPrice = 0;
      const segmentDetails = [];

      // Step 1: Validate and reserve seats for each flight segment
      for (let i = 0; i < flights.length; i++) {
        const flightId = flights[i];
        const flight = this.flightRepository.findFlightById(flightId, date);

        if (!flight) {
          throw new NotFoundError(`Flight ${flightId} not found for date ${date}`);
        }

        if (flight.available_seats < numSeats) {
          throw new InsufficientSeatsError(
            `Flight ${flight.flight_number}: only ${flight.available_seats} seats available, requested ${numSeats}`
          );
        }

        // Optimistic Locking: decrement seats only if version matches
        const success = this.flightRepository.decrementSeats(
          flightId, date, numSeats, flight.version
        );

        if (!success) {
          // Version mismatch = concurrent modification detected (retryable)
          throw new ConcurrencyConflictError(
            `Concurrent booking conflict on flight ${flight.flight_number}`
          );
        }

        totalPrice += flight.base_price * numSeats;

        segmentDetails.push({
          flight_id: flightId,
          flight_date: date,
          sequence_order: i + 1,
          source: flight.source,
          destination: flight.destination,
          departure_time: flight.departure_time,
          arrival_time: flight.arrival_time,
          price: flight.base_price * numSeats,
        });
      }

      // Step 2: Create the booking record
      const bookingId = this.bookingRepository.createBooking(
        bookingRef, userId, totalPrice, numSeats
      );

      // Step 3: Create segments for each flight leg
      for (const segment of segmentDetails) {
        this.bookingRepository.addSegment(bookingId, segment);
      }

      return {
        booking_reference: bookingRef,
        booking_id: bookingId,
        user_id: userId,
        status: 'CONFIRMED',
        total_price: totalPrice,
        num_seats: numSeats,
        segments: segmentDetails,
      };
    });

    // Execute the transaction
    return bookingTransaction();
  }

  fetchBooking(reference) {
    const booking = this.bookingRepository.findByReference(reference);
    if (!booking) {
      throw new NotFoundError(`Booking ${reference} not found`);
    }

    const segments = this.bookingRepository.findSegmentsByBookingId(booking.id);

    return {
      booking_reference: booking.booking_reference,
      user_id: booking.user_id,
      status: booking.status,
      total_price: booking.total_price,
      num_seats: booking.num_seats,
      created_at: booking.created_at,
      segments: segments.map(seg => ({
        sequence_order: seg.sequence_order,
        flight_number: seg.flight_number,
        airline: seg.airline,
        source: seg.source,
        destination: seg.destination,
        departure_time: seg.departure_time,
        arrival_time: seg.arrival_time,
        price: seg.price,
      })),
    };
  }

  _validateBooking(userId, flights, date, numSeats) {
    if (!userId) throw new ValidationError('user_id is required');
    if (!flights || !Array.isArray(flights) || flights.length === 0) {
      throw new ValidationError('flights must be a non-empty array of flight IDs');
    }
    if (!date) throw new ValidationError('date is required');
    if (!numSeats || numSeats < 1 || numSeats > 9) {
      throw new ValidationError('num_seats must be between 1 and 9');
    }
  }

  _generateBookingReference() {
    // Short, readable booking reference like "BK-A1B2C3D4"
    return 'BK-' + uuidv4().substring(0, 8).toUpperCase();
  }
}

module.exports = BookingService;
