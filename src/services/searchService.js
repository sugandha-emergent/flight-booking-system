const FlightRepository = require('../repositories/flightRepository');
const { DirectSearchStrategy, IndirectSearchStrategy } = require('../strategies/searchStrategy');
const { ValidationError } = require('../utils/errors');

// Service Layer Pattern - Contains business logic, orchestrates repositories and strategies

class SearchService {
  constructor() {
    this.flightRepository = new FlightRepository();
    // Strategy Pattern: inject different search algorithms
    this.directStrategy = new DirectSearchStrategy(this.flightRepository);
    this.indirectStrategy = new IndirectSearchStrategy(this.flightRepository);
  }

  search({ source, destination, date, seats = 1 }) {
    this._validate(source, destination, date, seats);

    // Execute both search strategies
    const directFlights = this.directStrategy.search(source, destination, date, seats);
    const indirectFlights = this.indirectStrategy.search(source, destination, date, seats);

    // Merge and sort: direct flights first, then indirect, both sorted by price
    const allResults = [...directFlights, ...indirectFlights];

    return {
      source,
      destination,
      date,
      seats_requested: seats,
      total_results: allResults.length,
      direct_count: directFlights.length,
      indirect_count: indirectFlights.length,
      results: allResults,
    };
  }

  _validate(source, destination, date, seats) {
    if (!source || !destination || !date) {
      throw new ValidationError('source, destination, and date are required');
    }
    if (source === destination) {
      throw new ValidationError('source and destination cannot be the same');
    }
    if (seats < 1 || seats > 9) {
      throw new ValidationError('seats must be between 1 and 9');
    }
    // Validate date format (YYYY-MM-DD)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new ValidationError('date must be in YYYY-MM-DD format');
    }
  }
}

module.exports = SearchService;
