import re
import time
from datetime import date
from flask import Flask, request, jsonify

from config.database import init_db, close_db
from services.search_service import SearchService
from services.booking_service import BookingService
from services.flight_service import FlightService
from middleware.cache import cache_search, search_cache
from utils.errors import AppError, ValidationError

app = Flask(__name__)

# ============ Services (initialized once) ============
search_service = SearchService()
booking_service = BookingService()
flight_service = FlightService()


# ============ Request Logging Middleware ============
@app.before_request
def log_request_start():
    request._start_time = time.time()


@app.after_request
def log_request_end(response):
    duration = int((time.time() - getattr(request, "_start_time", time.time())) * 1000)
    print(f"{request.method} {request.path} {response.status_code} {duration}ms")
    return response


# ============ Centralized Error Handler ============
@app.errorhandler(AppError)
def handle_app_error(error):
    return jsonify({
        "success": False,
        "error": {"message": error.message, "code": error.status_code},
    }), error.status_code


@app.errorhandler(Exception)
def handle_unexpected_error(error):
    print(f"[ERROR] {request.method} {request.path} - {error}")
    return jsonify({
        "success": False,
        "error": {"message": "Internal server error", "code": 500},
    }), 500


# ============ Validation Helpers ============
DATE_REGEX = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def validate_date_not_in_past(date_str):
    today = date.today().isoformat()
    if date_str < today:
        raise ValidationError("date cannot be in the past")


# ============ ROUTES ============

# --- Health Check ---
@app.route("/health")
def health():
    return jsonify({"status": "ok"})


# --- Search Flights ---
@app.route("/api/flights/search")
@cache_search
def search_flights():
    source = request.args.get("source", "").upper()
    destination = request.args.get("destination", "").upper()
    date_str = request.args.get("date", "")
    seats = request.args.get("seats", "1")

    # Validation
    if not source or len(source) != 3:
        raise ValidationError("source must be a 3-letter airport code")
    if not destination or len(destination) != 3:
        raise ValidationError("destination must be a 3-letter airport code")
    if not DATE_REGEX.match(date_str):
        raise ValidationError("date must be in YYYY-MM-DD format")
    validate_date_not_in_past(date_str)

    try:
        seats = int(seats)
    except ValueError:
        seats = 1
    if seats < 1 or seats > 9:
        raise ValidationError("seats must be between 1 and 9")

    results = search_service.search(source, destination, date_str, seats)
    return jsonify({"success": True, "data": results})


# --- Book Flight ---
@app.route("/api/bookings", methods=["POST"])
def book_flight():
    data = request.get_json()
    if not data:
        raise ValidationError("Request body must be JSON")

    user_id = data.get("user_id")
    flights = data.get("flights")
    date_str = data.get("date", "")
    num_seats = data.get("num_seats")

    # Validation
    if not user_id or not isinstance(user_id, str):
        raise ValidationError("user_id is required and must be a string")
    if not flights or not isinstance(flights, list) or len(flights) == 0:
        raise ValidationError("flights must be a non-empty list of flight IDs")
    if not all(isinstance(fid, int) and fid > 0 for fid in flights):
        raise ValidationError("each flight ID must be a positive integer")
    if not DATE_REGEX.match(date_str):
        raise ValidationError("date must be in YYYY-MM-DD format")
    validate_date_not_in_past(date_str)
    if not isinstance(num_seats, int) or num_seats < 1 or num_seats > 9:
        raise ValidationError("num_seats must be an integer between 1 and 9")

    booking = booking_service.book_flight(user_id, flights, date_str, num_seats)

    # Invalidate search cache for affected date since seat availability changed
    search_cache.invalidate(date_str)

    return jsonify({"success": True, "data": booking}), 201


# --- Fetch Booking ---
@app.route("/api/bookings/<reference>")
def fetch_booking(reference):
    booking = booking_service.fetch_booking(reference)
    return jsonify({"success": True, "data": booking})


# --- Ingest Flight ---
@app.route("/api/flights/ingest", methods=["POST"])
def ingest_flight():
    data = request.get_json()
    if not data:
        raise ValidationError("Request body must be JSON")

    # Support both single and bulk ingestion
    if isinstance(data, list):
        if len(data) == 0:
            raise ValidationError("Array must not be empty")
        results = flight_service.bulk_ingest(data)
        return jsonify({"success": True, "data": results}), 201

    result = flight_service.ingest_flight(data)
    return jsonify({"success": True, "data": result}), 201


# ============ Teardown ============
@app.teardown_appcontext
def teardown_db(exception):
    close_db()


# ============ Entry Point ============
if __name__ == "__main__":
    init_db()
    print("\nFlight Booking System running on http://localhost:3000")
    print("\nAPI Endpoints:")
    print("  GET  /api/flights/search?source=DEL&destination=BOM&date=2025-03-15&seats=1")
    print("  POST /api/flights/ingest")
    print("  POST /api/bookings")
    print("  GET  /api/bookings/:reference")
    print("  GET  /health\n")
    app.run(host="0.0.0.0", port=3000, debug=False)
