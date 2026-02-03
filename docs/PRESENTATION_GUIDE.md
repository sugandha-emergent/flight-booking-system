# Flight Booking System - 30 Minute Presentation Guide

> This guide walks you through exactly what to say and show in your interview.
> Read this thoroughly before your presentation.

---

## PART 1: HIGH LEVEL DESIGN (10 minutes)

### Slide 1: Problem Statement (1 min)

**What to say:**
> "I've built a domestic flight booking system that handles search (direct + indirect flights), booking with seat reservation, and flight ingestion. Let me start with how I'd design this at scale for 10 million daily active users."

**Key numbers to mention:**
- 10M DAU × 10 searches = **100M searches/day ≈ 1K avg RPS, 3K peak**
- 10M DAU × 1 booking = **10M bookings/day ≈ 100 avg RPS, 300 peak**
- Search is **read-heavy** → optimize with caching
- Booking is **write-heavy** → optimize with ACID transactions

---

### Slide 2: Architecture Block Diagram (3 min)

**Show the block diagram from HLD.md and explain top to bottom:**

> "Starting from the client layer:"
>
> 1. **Load Balancer** (ALB/Nginx) — distributes traffic across multiple app servers. Uses health checks on `/health` endpoint to detect and remove unhealthy instances.
>
> 2. **API Gateway** — rate limiting (prevents abuse), JWT auth validation, request routing.
>
> 3. **Two separate services** — I've logically separated Search (read-heavy) and Booking (write-heavy) because they have very different scaling needs.
>    - Search can scale horizontally by adding more stateless instances
>    - Booking needs careful scaling due to consistency requirements
>
> 4. **Redis Cache** — serves ~80% of search requests without touching the database. Cache-Aside pattern with 30-second TTL.
>
> 5. **PostgreSQL** with read replicas — Primary handles all writes (bookings), replicas handle reads (search).
>
> 6. **Message Queue** — async operations like confirmation emails and analytics don't block the booking response.

**If asked "Why not microservices?":**
> "For this scale (300 peak booking RPS), a monolith or modular monolith is perfectly fine. Microservices add operational complexity (service mesh, distributed tracing, eventual consistency). I'd split into true microservices only if different components need to scale independently beyond what a monolith can handle."

---

### Slide 3: Database Choice — Why PostgreSQL? (2 min)

**What to say:**
> "I chose PostgreSQL over NoSQL for three main reasons:"
>
> 1. **ACID Transactions** — Booking requires atomicity. When a user books a connecting flight (2 segments), BOTH seat decrements and the booking record must succeed or fail together. PostgreSQL gives me native multi-statement transactions.
>
> 2. **Referential Integrity** — Flights reference airports, bookings reference flights, segments reference bookings. Foreign keys prevent orphaned data. A `CHECK(available_seats >= 0)` constraint makes it physically impossible to overbook.
>
> 3. **Complex Queries** — Finding indirect flights requires JOINing flights with inventory, filtering by connections. SQL handles this naturally. In DynamoDB, this would need multiple queries and application-side joins.

**If asked "Won't PostgreSQL be a bottleneck?":**
> "At 300 write TPS, PostgreSQL handles this easily — it can do 5000-10000 TPS. For reads, I use read replicas + Redis cache. If we truly needed more write throughput, we could shard by region (North India on Shard-1, South on Shard-2) since most domestic routes don't cross shards."

---

### Slide 4: Latency — How I Meet < 100ms Search (2 min)

**What to say:**
> "Search latency target is p90 < 100ms. Here's how I achieve it:"
>
> 1. **Redis Cache (Cache-Aside)** — ~80% of searches are for popular routes (DEL↔BOM). Cache hit returns in 1-2ms. Cache key format: `search:DEL:BOM:2025-03-15:2`
>
> 2. **Database Indexes** — For cache misses, composite indexes on `(source, destination, status)` and `(flight_date, available_seats)` make the query an index scan, not a full table scan.
>
> 3. **Prepared Statements** — SQL is compiled once at startup and reused. Eliminates the query parsing overhead on every request.
>
> 4. **Read Replicas** — Search queries hit replicas, not the primary. The primary is reserved for writes.

**Why 30-second cache TTL?**
> "30 seconds balances freshness and performance. Seat availability changes with every booking. A longer TTL means users see stale data and get errors when trying to book. But even with stale cache, the booking transaction catches the real-time availability via optimistic locking — so we never actually overbook."

---

### Slide 5: Latency — How I Meet < 200ms Booking (2 min)

**What to say:**
> "Booking is more complex because it must be correct. Here's my approach:"
>
> 1. **Single Transaction** — Everything (check seats → decrement seats → create booking → add segments) happens in one SQL transaction. No distributed transactions needed.
>
> 2. **Optimistic Locking** — Instead of `SELECT ... FOR UPDATE` (pessimistic locking which blocks other readers), I use a `version` column. The UPDATE includes `WHERE version = expected_version`. If someone else booked simultaneously, the version won't match, and I retry.
>
> 3. **Retry Logic** — On conflict, I retry up to 3 times. Conflicts are rare because different users are typically booking different flights.
>
> 4. **Minimal Transaction Scope** — Only the essential DB operations are inside the transaction. Validation happens before, cache invalidation happens after.

**Why optimistic over pessimistic locking?**
> "At 300 RPS for bookings spread across thousands of flights, the probability of two users booking the exact same flight at the exact same millisecond is very low. Optimistic locking avoids lock contention and is more scalable. Pessimistic locking would be warranted if we had very high contention on a single resource."

---

## PART 2: LOW LEVEL DESIGN (15 minutes)

### Section 1: Database Schema (3 min)

**Open `src/config/database.js` and show the schema. Explain:**

> "Five tables, each with a specific purpose:"
>
> 1. **`airports`** — reference data (code, city, name)
> 2. **`flights`** — flight schedule template (flight number, route, timing, base price)
> 3. **`flight_inventory`** — **the critical table** — tracks available seats per flight per date. This is where booking happens. Has a `version` column for optimistic locking.
> 4. **`bookings`** — booking header (reference, user, total price, status)
> 5. **`booking_segments`** — supports multi-leg flights. A direct flight has 1 segment, indirect has 2.

**Point out the indexes:**
> "These indexes are carefully designed for our query patterns. The composite index on `(source, destination, status)` directly serves the search query. Without it, the search would scan all 10,000+ flights — with it, it's a direct B-tree lookup."

---

### Section 2: Design Patterns (4 min)

**Walk through the code architecture showing each pattern:**

> "Let me show the design patterns I've used:"

**1. Repository Pattern** (`src/repositories/`)
> "Data access is completely separated from business logic. `FlightRepository` knows how to talk to the DB. The service layer doesn't write a single SQL query. This means if we switch from SQLite to PostgreSQL, only the repository changes."

**2. Service Layer Pattern** (`src/services/`)
> "All business logic lives here. Controllers are thin — they only handle HTTP request/response. Services orchestrate repositories and strategies. This separation makes the code testable — I can test business logic without HTTP."

**3. Strategy Pattern** (`src/strategies/searchStrategy.js`)
> "I have two search algorithms — `DirectSearchStrategy` and `IndirectSearchStrategy`. Each implements the same interface. The `SearchService` runs both strategies and merges results. If tomorrow we need to support 2-stop flights, I just add a new strategy without modifying existing code. This is the **Open/Closed Principle**."

**4. Optimistic Locking** (`src/services/bookingService.js`)
> "The `flight_inventory` table has a `version` column. When booking, I read the version, then UPDATE with `WHERE version = expected`. If someone else changed it, the UPDATE affects 0 rows, and I know there's a conflict. This is much more scalable than row-level locks."

**5. Singleton Pattern** (`src/config/database.js`)
> "Database connection is created once and reused. In a real system, this would be a connection pool (e.g., `pg-pool` for PostgreSQL)."

**6. Middleware Pattern** (`src/middleware/`)
> "Express middleware for cross-cutting concerns: validation (validates before controller runs), caching (checks cache before service is called), error handling (catches all errors in one place). This keeps controllers clean."

---

### Section 3: ACID Properties in Booking (4 min)

**Open `src/services/bookingService.js` and show the `_executeBookingTransaction` method:**

> "This is the most important piece of code. Let me walk through how ACID is guaranteed:"

**Atomicity:**
> "The entire booking is wrapped in `db.transaction()`. If any step fails — seat check, decrement, booking creation — everything rolls back. For an indirect flight (2 segments), both seat decrements happen atomically."

**Show the code:**
```javascript
const bookingTransaction = this.db.transaction(() => {
  // Step 1: For each flight segment, check and decrement seats
  // Step 2: Create booking record
  // Step 3: Create segments
  // If ANY step throws, entire transaction rolls back
});
```

**Consistency:**
> "The `CHECK(available_seats >= 0)` constraint means the database itself prevents overbooking. Even if my application code has a bug, the DB won't allow negative seats."

**Isolation:**
> "Optimistic locking with version check. Two concurrent bookings for the same flight: one succeeds, the other detects the version change and retries with fresh data."

**Durability:**
> "WAL (Write-Ahead Logging) mode. Once COMMIT returns, the data is persisted to disk. Even if the server crashes, the booking is safe."

---

### Section 4: API Design (2 min)

**Show the four APIs:**

| API | Method | Purpose |
|-----|--------|---------|
| `/api/flights/search` | GET | Search direct + indirect flights |
| `/api/flights/ingest` | POST | Add new flights (admin) |
| `/api/bookings` | POST | Create a booking |
| `/api/bookings/:reference` | GET | Fetch booking details |

> "RESTful design. Search is GET (cacheable), booking is POST (creates a resource). The booking API accepts an array of flight IDs — for direct flights it's one ID, for indirect it's two or more."

---

### Section 5: Live Demo (2 min)

**Start the server and run these commands:**

```bash
# Start server
npm start

# 1. Search direct flights (DEL → BOM)
curl "http://localhost:3000/api/flights/search?source=DEL&destination=BOM&date=2026-02-03&seats=2"

# 2. Search indirect flights (DEL → GOI, via BOM)
curl "http://localhost:3000/api/flights/search?source=DEL&destination=GOI&date=2026-02-03&seats=1"

# 3. Book a direct flight
curl -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -d '{"user_id":"user1","flights":[1],"date":"2026-02-03","num_seats":2}'

# 4. Book an indirect flight (2 segments)
curl -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -d '{"user_id":"user2","flights":[2, 21],"date":"2026-02-03","num_seats":1}'

# 5. Fetch booking
curl "http://localhost:3000/api/bookings/BK-XXXXXX"
```

> "Notice the response times in the server logs — all under 10ms. In production with PostgreSQL + Redis, we'd still be well under the 100ms and 200ms targets."

---

## PART 3: COMMON INTERVIEW QUESTIONS & ANSWERS

### Q: "How would you handle double-booking?"
> "Two layers of protection. First, optimistic locking via the version column — if two requests try to book the last seat simultaneously, one will fail the version check. Second, the `CHECK(available_seats >= 0)` database constraint — even if optimistic locking somehow fails, the DB physically prevents negative seats."

### Q: "What if Redis goes down?"
> "The system degrades gracefully. Cache misses route to the database. We'd see increased latency (~50ms instead of ~2ms for cache hits) and higher DB load. But the system stays functional. This is why we have read replicas — they absorb the extra read traffic."

### Q: "How would you handle 10x scale (30K search RPS)?"
> "Three approaches: (1) Add more Redis nodes / use Redis Cluster for higher cache throughput. (2) Add more read replicas. (3) CDN caching for extremely popular routes. Since search is stateless, horizontal scaling is straightforward."

### Q: "Why not use an event-driven/CQRS architecture?"
> "CQRS (Command Query Responsibility Segregation) is valuable when read and write models are fundamentally different. Here, the read model (flight + inventory for search) and write model (decrement seats for booking) are actually the same tables. Adding CQRS would mean maintaining projections, handling eventual consistency, and added complexity without clear benefit at this scale. I'd introduce it if we had 100K+ RPS or needed different read optimizations."

### Q: "How do you ensure the indirect flight search is fast?"
> "Two queries — one for outbound flights from source, one for connecting flights to destination. Both use indexed columns. I filter connections by minimum layover time (1 hour) and maximum layover (6 hours) in the SQL query itself, so the database does the heavy lifting. The results are sorted by price. This is O(outbound_flights × connecting_flights) in the worst case, but with time-based filtering, the actual numbers are small."

### Q: "What about seat selection?"
> "The requirements explicitly say no seat selection at booking time — only number of seats. If we added seat selection, I'd add a `seats` table with individual seat records (row, number, status). Seat selection would need pessimistic locking (SELECT FOR UPDATE) since multiple users actively looking at the seat map need real-time consistency."

---

## FILE STRUCTURE CHEAT SHEET

```
flight-booking-system/
├── package.json                          # Dependencies
├── src/
│   ├── index.js                          # Express app setup, routes, middleware
│   ├── config/
│   │   └── database.js                   # DB connection (Singleton), schema, indexes
│   ├── routes/
│   │   ├── searchRoutes.js               # GET /api/flights/search
│   │   ├── bookingRoutes.js              # POST/GET /api/bookings
│   │   └── flightRoutes.js               # POST /api/flights/ingest
│   ├── controllers/
│   │   ├── searchController.js           # Thin HTTP handler
│   │   ├── bookingController.js          # Thin HTTP handler
│   │   └── flightController.js           # Thin HTTP handler
│   ├── services/
│   │   ├── searchService.js              # Search business logic
│   │   ├── bookingService.js             # ⭐ ACID booking + optimistic locking
│   │   └── flightService.js              # Flight ingestion logic
│   ├── repositories/
│   │   ├── flightRepository.js           # Flight data access + prepared statements
│   │   └── bookingRepository.js          # Booking data access
│   ├── strategies/
│   │   └── searchStrategy.js             # ⭐ Strategy Pattern: Direct + Indirect search
│   ├── middleware/
│   │   ├── cache.js                      # LRU cache + Cache-Aside middleware
│   │   ├── validator.js                  # Request validation
│   │   └── errorHandler.js               # Centralized error handling
│   ├── utils/
│   │   └── errors.js                     # Custom error classes
│   └── seed/
│       └── seedData.js                   # Realistic Indian domestic flight data
└── docs/
    ├── HLD.md                            # High-level architecture document
    └── PRESENTATION_GUIDE.md             # This file
```

---

## QUICK GLOSSARY (in case interviewer asks)

| Term | Simple Explanation |
|------|-------------------|
| **ACID** | Atomicity (all-or-nothing), Consistency (rules always valid), Isolation (concurrent ops don't interfere), Durability (committed data survives crashes) |
| **Optimistic Locking** | Don't lock the row during read. Instead, check a version number during write. If someone else changed it, retry. |
| **Pessimistic Locking** | Lock the row during read (`SELECT FOR UPDATE`). Others must wait. Safer but slower. |
| **Cache-Aside** | App checks cache first. On miss, queries DB and stores result in cache. |
| **WAL Mode** | Write-Ahead Logging — changes are written to a log first, then to DB. Enables crash recovery and concurrent reads during writes. |
| **Read Replica** | A copy of the database that only handles reads. Reduces load on the primary. |
| **LRU Cache** | Least Recently Used — when cache is full, evict the entry that hasn't been accessed for the longest time. |
| **Strategy Pattern** | Define a family of algorithms, put each in a separate class, and make them interchangeable. |
| **Repository Pattern** | Separate the data access logic from business logic. Acts as a collection of domain objects. |

---

## COMMANDS TO RUN BEFORE PRESENTATION

```bash
cd /path/to/flight-booking-system
npm install              # Install dependencies
npm run seed             # Populate database with test data
npm start                # Start server on port 3000
```

Test in another terminal:
```bash
# Quick health check
curl http://localhost:3000/health
```
