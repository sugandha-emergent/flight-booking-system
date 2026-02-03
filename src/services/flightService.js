const { getDatabase } = require('../config/database');
const FlightRepository = require('../repositories/flightRepository');
const { ValidationError, ConflictError } = require('../utils/errors');

// Service for ingesting new flights into the system (admin operation)

class FlightService {
  constructor() {
    this.db = getDatabase();
    this.flightRepository = new FlightRepository();
  }

  /**
   * Ingest a new flight with inventory for specified dates
   * This is an admin API - in production, this would be protected by auth middleware
   */
  ingestFlight(flightData) {
    this._validate(flightData);

    const ingestTransaction = this.db.transaction(() => {
      // Ensure airports exist
      this.flightRepository.insertAirport(
        flightData.source, flightData.source_city || flightData.source, ''
      );
      this.flightRepository.insertAirport(
        flightData.destination, flightData.destination_city || flightData.destination, ''
      );

      // Insert the flight
      let flightId;
      try {
        flightId = this.flightRepository.insertFlight(flightData);
      } catch (err) {
        if (err.message.includes('UNIQUE constraint')) {
          throw new ConflictError(
            `Flight ${flightData.flight_number} already exists`
          );
        }
        throw err;
      }

      // Create inventory for specified dates
      const dates = flightData.dates || [];
      for (const date of dates) {
        this.flightRepository.insertInventory(
          flightId, date, flightData.total_seats
        );
      }

      return {
        flight_id: flightId,
        flight_number: flightData.flight_number,
        route: `${flightData.source} → ${flightData.destination}`,
        inventory_created_for: dates.length,
      };
    });

    return ingestTransaction();
  }

  /**
   * Bulk ingest multiple flights at once
   */
  bulkIngest(flightsArray) {
    const results = [];
    const bulkTransaction = this.db.transaction(() => {
      for (const flightData of flightsArray) {
        try {
          const result = this._ingestSingle(flightData);
          results.push({ status: 'success', ...result });
        } catch (err) {
          results.push({
            status: 'error',
            flight_number: flightData.flight_number,
            error: err.message,
          });
        }
      }
    });

    bulkTransaction();
    return results;
  }

  _ingestSingle(flightData) {
    this.flightRepository.insertAirport(
      flightData.source, flightData.source_city || flightData.source, ''
    );
    this.flightRepository.insertAirport(
      flightData.destination, flightData.destination_city || flightData.destination, ''
    );

    let flightId;
    try {
      flightId = this.flightRepository.insertFlight(flightData);
    } catch (err) {
      if (err.message.includes('UNIQUE constraint')) {
        throw new ConflictError(`Flight ${flightData.flight_number} already exists`);
      }
      throw err;
    }

    const dates = flightData.dates || [];
    for (const date of dates) {
      this.flightRepository.insertInventory(flightId, date, flightData.total_seats);
    }

    return {
      flight_id: flightId,
      flight_number: flightData.flight_number,
      route: `${flightData.source} → ${flightData.destination}`,
    };
  }

  _validate(data) {
    const required = ['flight_number', 'airline', 'source', 'destination',
      'departure_time', 'arrival_time', 'duration_minutes', 'total_seats', 'base_price'];
    for (const field of required) {
      if (data[field] === undefined || data[field] === null) {
        throw new ValidationError(`${field} is required`);
      }
    }
    if (data.source === data.destination) {
      throw new ValidationError('source and destination cannot be the same');
    }
    if (data.total_seats < 1) {
      throw new ValidationError('total_seats must be at least 1');
    }
    if (data.base_price <= 0) {
      throw new ValidationError('base_price must be positive');
    }
  }
}

module.exports = FlightService;
