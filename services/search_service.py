from repositories.flight_repository import FlightRepository
from strategies.search_strategy import DirectSearchStrategy, IndirectSearchStrategy
from utils.errors import ValidationError


# Service Layer Pattern - Contains business logic, orchestrates repositories and strategies


class SearchService:

    def __init__(self):
        self.flight_repo = FlightRepository()
        # Strategy Pattern: inject different search algorithms
        self.direct_strategy = DirectSearchStrategy(self.flight_repo)
        self.indirect_strategy = IndirectSearchStrategy(self.flight_repo)

    def search(self, source, destination, date, seats=1):
        self._validate(source, destination, date, seats)

        # Execute both search strategies
        direct_flights = self.direct_strategy.search(source, destination, date, seats)
        indirect_flights = self.indirect_strategy.search(source, destination, date, seats)

        all_results = direct_flights + indirect_flights

        return {
            "source": source,
            "destination": destination,
            "date": date,
            "seats_requested": seats,
            "total_results": len(all_results),
            "direct_count": len(direct_flights),
            "indirect_count": len(indirect_flights),
            "results": all_results,
        }

    def _validate(self, source, destination, date, seats):
        if not source or not destination or not date:
            raise ValidationError("source, destination, and date are required")
        if source == destination:
            raise ValidationError("source and destination cannot be the same")
        if seats < 1 or seats > 9:
            raise ValidationError("seats must be between 1 and 9")
