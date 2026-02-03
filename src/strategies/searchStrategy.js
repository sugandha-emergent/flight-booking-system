// Strategy Pattern - Different algorithms for finding flights
// This makes it easy to add new search strategies (e.g., multi-hop) without modifying existing code
// Open/Closed Principle: open for extension, closed for modification

const MIN_LAYOVER_MINUTES = 60;  // Minimum connection time between flights
const MAX_LAYOVER_MINUTES = 360; // Maximum 6 hour layover

class DirectSearchStrategy {
  constructor(flightRepository) {
    this.flightRepository = flightRepository;
  }

  search(source, destination, date, seats) {
    const flights = this.flightRepository.findDirectFlights(
      source, destination, date, seats
    );

    return flights.map(flight => ({
      type: 'DIRECT',
      total_duration: flight.duration_minutes,
      total_price: flight.base_price,
      segments: [this._formatFlight(flight)],
    }));
  }

  _formatFlight(flight) {
    return {
      flight_id: flight.id,
      flight_number: flight.flight_number,
      airline: flight.airline,
      source: flight.source,
      destination: flight.destination,
      departure_time: flight.departure_time,
      arrival_time: flight.arrival_time,
      duration_minutes: flight.duration_minutes,
      price: flight.base_price,
      available_seats: flight.available_seats,
    };
  }
}

class IndirectSearchStrategy {
  constructor(flightRepository) {
    this.flightRepository = flightRepository;
  }

  search(source, destination, date, seats) {
    const results = [];

    // Step 1: Find all flights departing from source (excluding direct to destination)
    const outboundFlights = this.flightRepository.findOutboundFlights(
      source, date, seats, destination
    );

    // Step 2: For each outbound flight, find connecting flights to the destination
    for (const outbound of outboundFlights) {
      const minConnectionTime = this._addMinutes(
        outbound.arrival_time, MIN_LAYOVER_MINUTES
      );

      const connectingFlights = this.flightRepository.findConnectingFlights(
        outbound.destination, // intermediate city = outbound's destination
        destination,
        date,
        seats,
        minConnectionTime
      );

      // Step 3: Pair outbound + connecting flights, filter by max layover
      for (const connecting of connectingFlights) {
        const layover = this._getMinutesDiff(
          outbound.arrival_time, connecting.departure_time
        );

        // Skip if layover is negative (midnight wrap) or exceeds max — enforces same-day travel
        if (layover > 0 && layover <= MAX_LAYOVER_MINUTES) {
          results.push({
            type: 'INDIRECT',
            stops: 1,
            layover_city: outbound.destination,
            layover_minutes: layover,
            total_duration: outbound.duration_minutes + layover + connecting.duration_minutes,
            total_price: outbound.base_price + connecting.base_price,
            segments: [
              this._formatFlight(outbound, 1),
              this._formatFlight(connecting, 2),
            ],
          });
        }
      }
    }

    // Sort by total price ascending
    return results.sort((a, b) => a.total_price - b.total_price);
  }

  _formatFlight(flight, order) {
    return {
      flight_id: flight.id,
      flight_number: flight.flight_number,
      airline: flight.airline,
      source: flight.source,
      destination: flight.destination,
      departure_time: flight.departure_time,
      arrival_time: flight.arrival_time,
      duration_minutes: flight.duration_minutes,
      price: flight.base_price,
      available_seats: flight.available_seats,
      sequence_order: order,
    };
  }

  _addMinutes(timeStr, minutes) {
    const [h, m] = timeStr.split(':').map(Number);
    const totalMinutes = h * 60 + m + minutes;
    const newH = Math.floor(totalMinutes / 60) % 24;
    const newM = totalMinutes % 60;
    return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
  }

  _getMinutesDiff(time1, time2) {
    const [h1, m1] = time1.split(':').map(Number);
    const [h2, m2] = time2.split(':').map(Number);
    return (h2 * 60 + m2) - (h1 * 60 + m1);
  }
}

module.exports = { DirectSearchStrategy, IndirectSearchStrategy };
