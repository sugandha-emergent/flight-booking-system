# Flight Booking System - High Level Design (HLD)

## System Requirements Recap

| Metric | Value |
|--------|-------|
| DAU | 10 Million |
| Searches/user | 10 |
| Search RPS (avg/peak) | 1K / 3K |
| Bookings/user | 1 |
| Booking RPS (avg/peak) | 100 / 300 |
| Search Latency (p90) | < 100ms |
| Booking Latency (p90) | < 200ms |

---

## High-Level Architecture Block Diagram

```
                                   ┌─────────────────────────────────────────────┐
                                   │              CLIENTS                        │
                                   │    (Web App / Mobile App / Partner APIs)    │
                                   └──────────────────┬──────────────────────────┘
                                                      │
                                                      ▼
                                   ┌──────────────────────────────────────┐
                                   │          CDN (CloudFront)            │
                                   │    Static assets + API edge cache    │
                                   └──────────────────┬───────────────────┘
                                                      │
                                                      ▼
                                   ┌──────────────────────────────────────┐
                                   │     LOAD BALANCER (ALB / Nginx)      │
                                   │  - Round Robin / Least Connections   │
                                   │  - Health checks on /health          │
                                   │  - SSL termination                   │
                                   └──────────┬───────────────┬───────────┘
                                              │               │
                              ┌───────────────┘               └────────────────┐
                              ▼                                                ▼
               ┌──────────────────────────┐                  ┌──────────────────────────┐
               │     API GATEWAY          │                  │      API GATEWAY         │
               │  - Rate Limiting         │                  │   (Replica for HA)       │
               │  - Auth / JWT validation │                  │                          │
               │  - Request routing       │                  │                          │
               └──────┬──────────┬────────┘                  └──────────────────────────┘
                      │          │
          ┌───────────┘          └──────────────┐
          ▼                                     ▼
┌───────────────────────┐            ┌───────────────────────┐
│   SEARCH SERVICE      │            │  BOOKING SERVICE      │
│   (Read-Heavy)        │            │  (Write-Heavy)        │
│                       │            │                       │
│ ┌───────────────────┐ │            │ ┌───────────────────┐ │
│ │ Search Controller │ │            │ │Booking Controller │ │
│ ├───────────────────┤ │            │ ├───────────────────┤ │
│ │ Search Service    │ │            │ │Booking Service    │ │
│ │ (Direct+Indirect  │ │            │ │(ACID Transactions │ │
│ │  Strategy Pattern)│ │            │ │ Optimistic Lock)  │ │
│ ├───────────────────┤ │            │ ├───────────────────┤ │
│ │ Flight Repository │ │            │ │Booking Repository │ │
│ └───────────────────┘ │            │ └───────────────────┘ │
│                       │            │                       │
│ Horizontally scalable │            │  Scale carefully -    │
│ (stateless, cacheable)│            │  needs consistency    │
└───────────┬───────────┘            └──────────┬────────────┘
            │                                   │
            ▼                                   ▼
┌───────────────────────┐            ┌───────────────────────┐
│     REDIS CACHE       │            │   FLIGHT INGESTION    │
│                       │            │     SERVICE           │
│  Search results cache │            │  (Admin / Batch)      │
│  TTL: 30 seconds      │            │  - Add new flights    │
│  Key: route+date+seats│            │  - Update inventory   │
│                       │            │  - Invalidate cache   │
│  Cache-Aside Pattern  │            │                       │
└───────────┬───────────┘            └──────────┬────────────┘
            │                                   │
            └──────────────┬────────────────────┘
                           ▼
              ┌──────────────────────────┐
              │    PostgreSQL CLUSTER    │
              │                          │
              │  ┌────────────────────┐  │
              │  │   PRIMARY (Write)  │  │
              │  │                    │  │
              │  │  Bookings go here  │  │
              │  │  Seat decrements   │  │
              │  │  Flight ingestion  │  │
              │  └────────┬───────────┘  │
              │           │ Replication  │
              │     ┌─────┴─────┐       │
              │     ▼           ▼       │
              │ ┌────────┐ ┌────────┐   │
              │ │Replica │ │Replica │   │
              │ │  (R1)  │ │  (R2)  │   │
              │ │ Search │ │ Search │   │
              │ │ reads  │ │ reads  │   │
              │ └────────┘ └────────┘   │
              └──────────────────────────┘

              ┌──────────────────────────┐
              │    ASYNC / BACKGROUND    │
              │                          │
              │  Message Queue (SQS/     │
              │  Kafka) for:             │
              │  - Booking confirmation  │
              │    emails                │
              │  - Analytics events      │
              │  - Audit logging         │
              │                          │
              └──────────────────────────┘
```

---

## Database Choice: PostgreSQL

**Why PostgreSQL over NoSQL?**

| Factor | PostgreSQL | DynamoDB/MongoDB |
|--------|-----------|-----------------|
| ACID Transactions | Native, multi-row | Limited / eventual consistency |
| Relational Joins | Excellent (flights ↔ bookings ↔ segments) | Requires denormalization |
| Data Integrity | Foreign keys, CHECK constraints | App-level enforcement |
| Complex Queries | SQL joins for indirect flight search | Multiple queries needed |
| Optimistic Locking | Native with row versioning | Conditional writes |
| Seat Inventory | `CHECK(available_seats >= 0)` prevents overbooking | No native constraint |

**Key Insight**: Booking is a *relational* problem. A booking references flights, flights reference airports, booking has multiple segments. SQL's referential integrity prevents orphaned data and invalid states.

---

## How We Meet the Non-Functional Requirements

### 1. Search Latency < 100ms (p90)

```
Client Request
    │
    ▼
┌─────────────────────────────────────────┐
│           CACHING LAYER                 │
│                                         │
│  Cache Key: search:{src}:{dst}:{date}   │
│  TTL: 30 seconds                        │
│  Hit Rate: ~80% (popular routes)        │
│                                         │
│  Cache HIT → return in ~1-2ms           │
│  Cache MISS → query DB (~20-40ms)       │
│            → store in cache             │
│            → return response            │
└─────────────────────────────────────────┘
```

**Strategies applied:**
1. **Redis Cache** (Cache-Aside pattern): Popular routes (DEL↔BOM) get cache hit ratio of ~80%
2. **Read Replicas**: Search queries go to read replicas, not primary
3. **Database Indexes**: Composite indexes on `(source, destination, status)` and `(flight_date, available_seats)`
4. **Prepared Statements**: SQL compiled once, reused for every query — eliminates query parsing overhead
5. **Connection Pooling**: Reuse DB connections instead of creating new ones per request

### 2. Booking Latency < 200ms (p90)

```
Booking Request
    │
    ▼
┌─────────────────────────────────────────┐
│       SINGLE TRANSACTION                │
│                                         │
│  BEGIN TRANSACTION                      │
│    1. Read flight_inventory + version   │
│    2. UPDATE seats WHERE version = N    │
│       (Optimistic Locking)              │
│    3. INSERT booking                    │
│    4. INSERT booking_segments           │
│  COMMIT                                 │
│                                         │
│  All in one transaction = ~10-50ms      │
│  Retry on conflict (max 3 attempts)     │
└─────────────────────────────────────────┘
```

**Strategies applied:**
1. **Optimistic Locking**: No row-level locks held during read — only version check at write
2. **Minimal Transaction Scope**: Only the essential operations are inside the transaction
3. **Retry Logic**: If version conflict (concurrent booking), retry up to 3 times
4. **Write to Primary Only**: Bookings go to primary DB (no replication lag concern)

### 3. Handling 3K Peak RPS (Search)

```
3000 RPS (peak)
    │
    ▼
Load Balancer distributes across N app servers
    │
    ├── 80% cache hit (~2400 RPS) → Redis serves in <2ms
    │
    └── 20% cache miss (~600 RPS) → Distributed across 2 read replicas
                                     = 300 RPS per replica (easily handled)
```

**Horizontal Scaling:**
- Search service is **stateless** → add more instances behind LB
- Read replicas can be added dynamically
- Redis cluster for cache scaling

### 4. Handling 300 Peak RPS (Booking)

```
300 RPS (peak)
    │
    ▼
Load Balancer distributes across N app servers
    │
    ▼
All writes go to PostgreSQL Primary
    │
    ▼
Optimistic Locking ensures consistency
(conflicts are rare: different users book different flights)
```

**At 300 RPS**: PostgreSQL primary can handle 5000-10000 TPS. We're well within limits.
**If we need more**: Shard by route/region (e.g., North India flights on Shard-1, South India on Shard-2).

---

## Caching Strategy Deep Dive

```
┌──────────────────────────────────────────────────────┐
│                CACHE-ASIDE PATTERN                    │
│                                                       │
│  READ (Search):                                       │
│    1. Check Redis for cached result                   │
│    2. If HIT → return cached data                     │
│    3. If MISS → query DB → store in Redis → return    │
│                                                       │
│  WRITE (Booking):                                     │
│    1. Execute DB transaction                          │
│    2. Invalidate affected cache entries               │
│       (e.g., all search results for that date/route)  │
│                                                       │
│  TTL: 30 seconds                                      │
│  Why 30s? Balances freshness vs performance.          │
│  Seats change frequently during peak booking.         │
│  30s means worst case, a user sees stale availability │
│  for 30s — the booking transaction will still catch   │
│  the actual conflict via optimistic locking.           │
└──────────────────────────────────────────────────────┘
```

**Why not longer TTL?** Seat availability changes frequently. Stale data = user frustration when "available" seats can't be booked. 30s is the sweet spot.

**Why not shorter TTL?** Below 10s, cache hit ratio drops significantly, increasing DB load.

---

## Data Flow Diagrams

### Search Flow
```
Client → LB → API Gateway → Search Service
                                    │
                               Check Cache
                              /          \
                         HIT /            \ MISS
                            /              \
                     Return cached    Query Read Replica
                     response         ├── Direct flights (1 query)
                                      ├── Outbound flights (1 query)
                                      └── Connecting flights (N queries)
                                              │
                                        Store in Cache
                                              │
                                        Return response
```

### Booking Flow
```
Client → LB → API Gateway → Booking Service
                                    │
                             BEGIN TRANSACTION
                                    │
                    ┌───── Read inventory + version
                    │
                    ├───── UPDATE seats (optimistic lock check)
                    │         │
                    │    ┌────┴─────┐
                    │    │ Success  │ Version match
                    │    └────┬─────┘
                    │         │
                    ├───── INSERT booking
                    ├───── INSERT segments
                    │
                    └───── COMMIT
                              │
                    Invalidate cache for affected routes
                              │
                    Return booking confirmation
                              │
                    (Async) Send confirmation email via Queue
```

---

## Failure Handling

| Scenario | Solution |
|----------|----------|
| DB Primary down | Promote read replica to primary (automated failover) |
| Redis down | Cache miss → all traffic to DB (graceful degradation) |
| Concurrent bookings for same flight | Optimistic locking → retry → fail gracefully |
| App server crash | Load balancer routes to healthy instances |
| Overbooking attempt | CHECK constraint `available_seats >= 0` prevents negative seats |

---

## Technology Summary

| Component | Technology | Rationale |
|-----------|-----------|-----------|
| API Layer | Node.js + Express | Event-driven, great for I/O bound operations |
| Database | PostgreSQL | ACID, relational integrity, proven at scale |
| Cache | Redis | Sub-millisecond reads, TTL support, pub/sub for invalidation |
| Load Balancer | AWS ALB / Nginx | Layer 7 routing, health checks, SSL termination |
| Message Queue | SQS / Kafka | Async processing (emails, analytics) |
| Monitoring | Datadog / Prometheus + Grafana | p90 latency tracking, alerting |
| Deployment | Docker + Kubernetes / ECS | Auto-scaling based on CPU/RPS metrics |
