# Strategy Pattern - Different algorithms for finding flights
# Open/Closed Principle: open for extension, closed for modification
# Add new strategies (e.g., multi-hop) without modifying existing code

MIN_LAYOVER_MINUTES = 60   # Minimum connection time
MAX_LAYOVER_MINUTES = 360  # Maximum 6 hour layover


class DirectSearchStrategy:
    """Finds non-stop flights between source and destination."""

    def __init__(self, flight_repository):
        self.flight_repo = flight_repository

    def search(self, source, destination, date, seats):
        flights = self.flight_repo.find_direct_flights(source, destination, date, seats)
        return [
            {
                "type": "DIRECT",
                "total_duration": f["duration_minutes"],
                "total_price": f["base_price"],
                "segments": [self._format_flight(f)],
            }
            for f in flights
        ]

    def _format_flight(self, f):
        return {
            "flight_id": f["id"],
            "flight_number": f["flight_number"],
            "airline": f["airline"],
            "source": f["source"],
            "destination": f["destination"],
            "departure_time": f["departure_time"],
            "arrival_time": f["arrival_time"],
            "duration_minutes": f["duration_minutes"],
            "price": f["base_price"],
            "available_seats": f["available_seats"],
        }


class IndirectSearchStrategy:
    """Finds 1-stop connecting flights between source and destination."""

    def __init__(self, flight_repository):
        self.flight_repo = flight_repository

    def search(self, source, destination, date, seats):
        results = []

        # Step 1: Find all flights departing from source (excluding direct to destination)
        outbound_flights = self.flight_repo.find_outbound_flights(
            source, date, seats, destination
        )

        # Step 2: For each outbound, find connecting flights to destination
        for outbound in outbound_flights:
            min_connection_time = _add_minutes(
                outbound["arrival_time"], MIN_LAYOVER_MINUTES
            )

            connecting_flights = self.flight_repo.find_connecting_flights(
                outbound["destination"],  # intermediate city
                destination,
                date,
                seats,
                min_connection_time,
            )

            # Step 3: Pair outbound + connecting, filter by max layover
            for connecting in connecting_flights:
                layover = _get_minutes_diff(
                    outbound["arrival_time"], connecting["departure_time"]
                )

                # Skip if layover is negative (midnight wrap) or exceeds max
                if 0 < layover <= MAX_LAYOVER_MINUTES:
                    results.append({
                        "type": "INDIRECT",
                        "stops": 1,
                        "layover_city": outbound["destination"],
                        "layover_minutes": layover,
                        "total_duration": (
                            outbound["duration_minutes"] + layover + connecting["duration_minutes"]
                        ),
                        "total_price": outbound["base_price"] + connecting["base_price"],
                        "segments": [
                            self._format_flight(outbound, 1),
                            self._format_flight(connecting, 2),
                        ],
                    })

        # Sort by total price ascending
        results.sort(key=lambda r: r["total_price"])
        return results

    def _format_flight(self, f, order):
        return {
            "flight_id": f["id"],
            "flight_number": f["flight_number"],
            "airline": f["airline"],
            "source": f["source"],
            "destination": f["destination"],
            "departure_time": f["departure_time"],
            "arrival_time": f["arrival_time"],
            "duration_minutes": f["duration_minutes"],
            "price": f["base_price"],
            "available_seats": f["available_seats"],
            "sequence_order": order,
        }


# --- Helper functions ---

def _add_minutes(time_str, minutes):
    h, m = map(int, time_str.split(":"))
    total = h * 60 + m + minutes
    new_h = (total // 60) % 24
    new_m = total % 60
    return f"{new_h:02d}:{new_m:02d}"


def _get_minutes_diff(time1, time2):
    h1, m1 = map(int, time1.split(":"))
    h2, m2 = map(int, time2.split(":"))
    return (h2 * 60 + m2) - (h1 * 60 + m1)
