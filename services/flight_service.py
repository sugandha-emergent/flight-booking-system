import sqlite3
from config.database import get_db
from repositories.flight_repository import FlightRepository
from utils.errors import ValidationError, ConflictError


# Service for ingesting new flights into the system (admin operation)


class FlightService:

    def __init__(self):
        self.flight_repo = FlightRepository()

    def ingest_flight(self, data):
        self._validate(data)
        db = get_db()

        try:
            # Ensure airports exist
            self.flight_repo.insert_airport(
                data["source"], data.get("source_city", data["source"]), ""
            )
            self.flight_repo.insert_airport(
                data["destination"], data.get("destination_city", data["destination"]), ""
            )

            # Insert the flight
            try:
                flight_id = self.flight_repo.insert_flight(data)
            except sqlite3.IntegrityError:
                raise ConflictError(f"Flight {data['flight_number']} already exists")

            # Create inventory for specified dates
            dates = data.get("dates", [])
            for date in dates:
                self.flight_repo.insert_inventory(flight_id, date, data["total_seats"])

            db.commit()

            return {
                "flight_id": flight_id,
                "flight_number": data["flight_number"],
                "route": f"{data['source']} -> {data['destination']}",
                "inventory_created_for": len(dates),
            }

        except Exception:
            db.rollback()
            raise

    def bulk_ingest(self, flights_list):
        results = []
        for flight_data in flights_list:
            try:
                result = self.ingest_flight(flight_data)
                results.append({"status": "success", **result})
            except Exception as e:
                results.append({
                    "status": "error",
                    "flight_number": flight_data.get("flight_number"),
                    "error": str(e),
                })
        return results

    def _validate(self, data):
        required = [
            "flight_number", "airline", "source", "destination",
            "departure_time", "arrival_time", "duration_minutes",
            "total_seats", "base_price",
        ]
        for field in required:
            if field not in data or data[field] is None:
                raise ValidationError(f"{field} is required")
        if data["source"] == data["destination"]:
            raise ValidationError("source and destination cannot be the same")
        if data["total_seats"] < 1:
            raise ValidationError("total_seats must be at least 1")
        if data["base_price"] <= 0:
            raise ValidationError("base_price must be positive")
