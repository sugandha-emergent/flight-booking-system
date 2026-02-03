const { getDatabase } = require('../config/database');

// Repository Pattern - Encapsulates all data access logic for flights
// This separates "how we talk to the DB" from "business logic"

class FlightRepository {
  constructor() {
    this.db = getDatabase();
    this._prepareStatements();
  }

  // Prepared statements are compiled once and reused - significant performance gain
  // This is key for meeting the <100ms latency requirement
  _prepareStatements() {
    this.stmts = {
      findDirectFlights: this.db.prepare(`
        SELECT f.*, fi.available_seats, fi.flight_date, fi.version
        FROM flights f
        JOIN flight_inventory fi ON f.id = fi.flight_id
        WHERE f.source = ? AND f.destination = ? AND fi.flight_date = ?
          AND fi.available_seats >= ? AND f.status = 'ACTIVE'
        ORDER BY f.departure_time ASC
      `),

      // For indirect flights: find all outbound flights from source
      findOutboundFlights: this.db.prepare(`
        SELECT f.*, fi.available_seats, fi.flight_date, fi.version
        FROM flights f
        JOIN flight_inventory fi ON f.id = fi.flight_id
        WHERE f.source = ? AND fi.flight_date = ?
          AND fi.available_seats >= ? AND f.status = 'ACTIVE'
          AND f.destination != ?
        ORDER BY f.departure_time ASC
      `),

      // For indirect flights: find connecting flights from intermediate city
      findConnectingFlights: this.db.prepare(`
        SELECT f.*, fi.available_seats, fi.flight_date, fi.version
        FROM flights f
        JOIN flight_inventory fi ON f.id = fi.flight_id
        WHERE f.source = ? AND f.destination = ? AND fi.flight_date = ?
          AND fi.available_seats >= ? AND f.status = 'ACTIVE'
          AND f.departure_time > ?
        ORDER BY f.departure_time ASC
      `),

      findFlightById: this.db.prepare(`
        SELECT f.*, fi.available_seats, fi.flight_date, fi.version
        FROM flights f
        JOIN flight_inventory fi ON f.id = fi.flight_id
        WHERE f.id = ? AND fi.flight_date = ?
      `),

      insertFlight: this.db.prepare(`
        INSERT INTO flights (flight_number, airline, source, destination,
          departure_time, arrival_time, duration_minutes, total_seats, base_price, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
      `),

      insertInventory: this.db.prepare(`
        INSERT OR IGNORE INTO flight_inventory (flight_id, flight_date, available_seats, version)
        VALUES (?, ?, ?, 0)
      `),

      // Optimistic Locking: UPDATE only succeeds if version hasn't changed
      // If another transaction changed the version, this returns changes=0
      // and we know there was a concurrent modification
      decrementSeats: this.db.prepare(`
        UPDATE flight_inventory
        SET available_seats = available_seats - ?,
            version = version + 1
        WHERE flight_id = ? AND flight_date = ? AND version = ?
          AND available_seats >= ?
      `),

      insertAirport: this.db.prepare(`
        INSERT OR IGNORE INTO airports (code, city, name) VALUES (?, ?, ?)
      `),

      getInventory: this.db.prepare(`
        SELECT * FROM flight_inventory WHERE flight_id = ? AND flight_date = ?
      `),
    };
  }

  findDirectFlights(source, destination, date, seats) {
    return this.stmts.findDirectFlights.all(source, destination, date, seats);
  }

  findOutboundFlights(source, date, seats, finalDestination) {
    return this.stmts.findOutboundFlights.all(source, date, seats, finalDestination);
  }

  findConnectingFlights(intermediate, destination, date, seats, minDepartureTime) {
    return this.stmts.findConnectingFlights.all(
      intermediate, destination, date, seats, minDepartureTime
    );
  }

  findFlightById(flightId, date) {
    return this.stmts.findFlightById.get(flightId, date);
  }

  insertAirport(code, city, name) {
    return this.stmts.insertAirport.run(code, city, name);
  }

  insertFlight(flightData) {
    const result = this.stmts.insertFlight.run(
      flightData.flight_number,
      flightData.airline,
      flightData.source,
      flightData.destination,
      flightData.departure_time,
      flightData.arrival_time,
      flightData.duration_minutes,
      flightData.total_seats,
      flightData.base_price
    );
    return result.lastInsertRowid;
  }

  insertInventory(flightId, date, availableSeats) {
    return this.stmts.insertInventory.run(flightId, date, availableSeats);
  }

  getInventory(flightId, date) {
    return this.stmts.getInventory.get(flightId, date);
  }

  // This is the critical method for booking - uses optimistic locking
  // Returns true if seats were successfully decremented, false if concurrent conflict
  decrementSeats(flightId, date, seats, expectedVersion) {
    const result = this.stmts.decrementSeats.run(
      seats, flightId, date, expectedVersion, seats
    );
    return result.changes > 0; // true = success, false = conflict or insufficient seats
  }
}

module.exports = FlightRepository;
