# Flight Booking System

Domestic flight booking system with Search, Booking, and Flight Ingestion APIs.

## Setup

```bash
pip install -r requirements.txt
python seed/seed_data.py       # Populates DB with 29 flights across 10 Indian airports
python app.py                  # Server starts on http://localhost:3000
```

## APIs

### 1. Search Flights
```
GET /api/flights/search?source=DEL&destination=BOM&date=2026-02-03&seats=2
```
Returns both direct and indirect (1-stop) flights.

### 2. Book Flight
```
POST /api/bookings
Content-Type: application/json

{
  "user_id": "user1",
  "flights": [1],
  "date": "2026-02-03",
  "num_seats": 2
}
```
For indirect flights, pass multiple flight IDs: `"flights": [2, 21]`

### 3. Fetch Booking
```
GET /api/bookings/:booking_reference
```

### 4. Ingest Flight
```
POST /api/flights/ingest
Content-Type: application/json

{
  "flight_number": "AI-999",
  "airline": "Air India",
  "source": "DEL",
  "destination": "GOI",
  "departure_time": "07:30",
  "arrival_time": "10:00",
  "duration_minutes": 150,
  "total_seats": 160,
  "base_price": 5500,
  "dates": ["2026-02-03", "2026-02-04"]
}
```

## Tech Stack

- **Runtime**: Python 3 + Flask
- **Database**: SQLite with ACID transactions
- **Concurrency**: Optimistic locking with version-based conflict detection

## Design Patterns

- **Repository Pattern** — Data access layer separated from business logic
- **Service Layer** — Business logic isolated from HTTP handling
- **Strategy Pattern** — Direct and Indirect search as interchangeable algorithms
- **Optimistic Locking** — Version-based concurrency control for bookings
- **Singleton** — Database connection management
- **Decorator Pattern** — Caching (LRU with TTL), centralized error handling
