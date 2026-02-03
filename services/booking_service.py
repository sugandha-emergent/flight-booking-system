import uuid
from config.database import get_db
from repositories.flight_repository import FlightRepository
from repositories.booking_repository import BookingRepository
from utils.errors import (
    ValidationError, InsufficientSeatsError,
    ConcurrencyConflictError, NotFoundError,
)


# Service Layer for Booking - most critical piece of the system
# Handles ACID transactions and optimistic locking for seat reservation

MAX_RETRY_ATTEMPTS = 3  # Retry on optimistic lock conflicts


class BookingService:

    def __init__(self):
        self.flight_repo = FlightRepository()
        self.booking_repo = BookingRepository()

    def book_flight(self, user_id, flights, date, num_seats):
        """
        Book a flight (direct or indirect).

        ACID Properties:
        - Atomicity:   Entire booking succeeds or rolls back together
        - Consistency: CHECK constraints ensure seats never go negative
        - Isolation:   Optimistic locking detects concurrent changes
        - Durability:  WAL mode ensures committed data survives crashes

        Optimistic Locking Flow:
        1. Read current version of flight_inventory
        2. Attempt UPDATE with WHERE version = expected_version
        3. If UPDATE affects 0 rows -> version changed -> retry
        4. After MAX_RETRY_ATTEMPTS -> return conflict error
        """
        self._validate(user_id, flights, date, num_seats)

        last_error = None

        for attempt in range(1, MAX_RETRY_ATTEMPTS + 1):
            try:
                return self._execute_booking_transaction(user_id, flights, date, num_seats)
            except ConcurrencyConflictError as e:
                if attempt < MAX_RETRY_ATTEMPTS:
                    # Optimistic lock conflict (version mismatch) - retry with fresh data
                    last_error = e
                    continue
                raise
            # InsufficientSeatsError and other errors are NOT retried - they propagate immediately

        raise last_error

    def _execute_booking_transaction(self, user_id, flights, date, num_seats):
        db = get_db()

        try:
            booking_ref = self._generate_booking_reference()
            total_price = 0
            segment_details = []

            # Step 1: Validate and reserve seats for each flight segment
            for i, flight_id in enumerate(flights):
                flight = self.flight_repo.find_flight_by_id(flight_id, date)

                if not flight:
                    raise NotFoundError(f"Flight {flight_id} not found for date {date}")

                if flight["available_seats"] < num_seats:
                    raise InsufficientSeatsError(
                        f"Flight {flight['flight_number']}: only {flight['available_seats']} "
                        f"seats available, requested {num_seats}"
                    )

                # Optimistic Locking: decrement seats only if version matches
                success = self.flight_repo.decrement_seats(
                    flight_id, date, num_seats, flight["version"]
                )

                if not success:
                    db.rollback()
                    raise ConcurrencyConflictError(
                        f"Concurrent booking conflict on flight {flight['flight_number']}"
                    )

                total_price += flight["base_price"] * num_seats

                segment_details.append({
                    "flight_id": flight_id,
                    "flight_date": date,
                    "sequence_order": i + 1,
                    "source": flight["source"],
                    "destination": flight["destination"],
                    "departure_time": flight["departure_time"],
                    "arrival_time": flight["arrival_time"],
                    "price": flight["base_price"] * num_seats,
                })

            # Step 2: Create the booking record
            booking_id = self.booking_repo.create_booking(
                booking_ref, user_id, total_price, num_seats
            )

            # Step 3: Create segments for each flight leg
            for segment in segment_details:
                self.booking_repo.add_segment(booking_id, segment)

            # COMMIT the transaction
            db.commit()

            return {
                "booking_reference": booking_ref,
                "booking_id": booking_id,
                "user_id": user_id,
                "status": "CONFIRMED",
                "total_price": total_price,
                "num_seats": num_seats,
                "segments": segment_details,
            }

        except Exception:
            db.rollback()
            raise

    def fetch_booking(self, reference):
        booking = self.booking_repo.find_by_reference(reference)
        if not booking:
            raise NotFoundError(f"Booking {reference} not found")

        segments = self.booking_repo.find_segments_by_booking_id(booking["id"])

        return {
            "booking_reference": booking["booking_reference"],
            "user_id": booking["user_id"],
            "status": booking["status"],
            "total_price": booking["total_price"],
            "num_seats": booking["num_seats"],
            "created_at": booking["created_at"],
            "segments": [
                {
                    "sequence_order": seg["sequence_order"],
                    "flight_number": seg["flight_number"],
                    "airline": seg["airline"],
                    "source": seg["source"],
                    "destination": seg["destination"],
                    "departure_time": seg["departure_time"],
                    "arrival_time": seg["arrival_time"],
                    "price": seg["price"],
                }
                for seg in segments
            ],
        }

    def _validate(self, user_id, flights, date, num_seats):
        if not user_id:
            raise ValidationError("user_id is required")
        if not flights or not isinstance(flights, list) or len(flights) == 0:
            raise ValidationError("flights must be a non-empty list of flight IDs")
        if not date:
            raise ValidationError("date is required")
        if not num_seats or num_seats < 1 or num_seats > 9:
            raise ValidationError("num_seats must be between 1 and 9")

    def _generate_booking_reference(self):
        return "BK-" + uuid.uuid4().hex[:8].upper()
