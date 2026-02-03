"""
Seed script - populates the database with realistic domestic flight data.
Run: python seed/seed_data.py

Creates:
- 10 major Indian airports
- 29 flights covering various routes
- Inventory for the next 7 days
"""

import os
import sys
import random
from datetime import datetime, timedelta

# Add project root to path so imports work
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from config.database import get_db, init_db


def seed():
    init_db()
    db = get_db()

    print("Seeding database...\n")

    # Clear existing data
    db.executescript("""
        DELETE FROM booking_segments;
        DELETE FROM bookings;
        DELETE FROM flight_inventory;
        DELETE FROM flights;
        DELETE FROM airports;
    """)

    # ============ AIRPORTS ============
    airports = [
        ("DEL", "Delhi", "Indira Gandhi International Airport"),
        ("BOM", "Mumbai", "Chhatrapati Shivaji Maharaj International Airport"),
        ("BLR", "Bangalore", "Kempegowda International Airport"),
        ("MAA", "Chennai", "Chennai International Airport"),
        ("CCU", "Kolkata", "Netaji Subhas Chandra Bose International Airport"),
        ("HYD", "Hyderabad", "Rajiv Gandhi International Airport"),
        ("GOI", "Goa", "Dabolim Airport"),
        ("PNQ", "Pune", "Pune Airport"),
        ("JAI", "Jaipur", "Jaipur International Airport"),
        ("AMD", "Ahmedabad", "Sardar Vallabhbhai Patel International Airport"),
    ]

    for code, city, name in airports:
        db.execute("INSERT INTO airports (code, city, name) VALUES (?, ?, ?)", (code, city, name))
    print(f"  Inserted {len(airports)} airports")

    # ============ FLIGHTS ============
    flights = [
        # DEL <-> BOM (Delhi-Mumbai: busiest route)
        ("AI-101", "Air India",  "DEL", "BOM", "06:00", "08:15", 135, 180, 4500),
        ("6E-201", "IndiGo",     "DEL", "BOM", "09:30", "11:45", 135, 200, 3800),
        ("UK-301", "Vistara",    "DEL", "BOM", "14:00", "16:15", 135, 170, 5200),
        ("SG-401", "SpiceJet",   "DEL", "BOM", "18:00", "20:15", 135, 190, 3500),
        ("AI-102", "Air India",  "BOM", "DEL", "07:00", "09:15", 135, 180, 4500),
        ("6E-202", "IndiGo",     "BOM", "DEL", "11:00", "13:15", 135, 200, 3900),
        ("UK-302", "Vistara",    "BOM", "DEL", "16:00", "18:15", 135, 170, 5300),

        # DEL <-> BLR (Delhi-Bangalore)
        ("AI-103", "Air India",  "DEL", "BLR", "05:30", "08:30", 180, 180, 5500),
        ("6E-203", "IndiGo",     "DEL", "BLR", "10:00", "13:00", 180, 200, 4200),
        ("AI-104", "Air India",  "BLR", "DEL", "09:00", "12:00", 180, 180, 5500),
        ("6E-204", "IndiGo",     "BLR", "DEL", "15:00", "18:00", 180, 200, 4300),

        # BOM <-> BLR (Mumbai-Bangalore)
        ("UK-305", "Vistara",    "BOM", "BLR", "07:00", "08:45", 105, 170, 3500),
        ("6E-205", "IndiGo",     "BOM", "BLR", "12:00", "13:45", 105, 200, 3000),
        ("UK-306", "Vistara",    "BLR", "BOM", "09:30", "11:15", 105, 170, 3600),
        ("6E-206", "IndiGo",     "BLR", "BOM", "16:00", "17:45", 105, 200, 3100),

        # DEL <-> HYD
        ("AI-107", "Air India",  "DEL", "HYD", "06:30", "09:00", 150, 180, 4800),
        ("6E-207", "IndiGo",     "DEL", "HYD", "13:00", "15:30", 150, 200, 4000),
        ("AI-108", "Air India",  "HYD", "DEL", "10:00", "12:30", 150, 180, 4800),

        # HYD <-> BLR
        ("SG-409", "SpiceJet",   "HYD", "BLR", "08:00", "09:15",  75, 190, 2500),
        ("6E-209", "IndiGo",     "HYD", "BLR", "14:00", "15:15",  75, 200, 2200),

        # BOM <-> GOI
        ("SG-411", "SpiceJet",   "BOM", "GOI", "08:00", "09:05",  65, 190, 2800),
        ("6E-211", "IndiGo",     "BOM", "GOI", "14:30", "15:35",  65, 200, 2500),
        ("SG-412", "SpiceJet",   "GOI", "BOM", "10:00", "11:05",  65, 190, 2900),

        # DEL <-> JAI
        ("AI-113", "Air India",  "DEL", "JAI", "07:00", "08:00",  60, 150, 2200),
        ("AI-114", "Air India",  "JAI", "DEL", "09:00", "10:00",  60, 150, 2300),

        # BOM <-> HYD
        ("UK-315", "Vistara",    "BOM", "HYD", "06:30", "08:00",  90, 170, 3200),
        ("UK-316", "Vistara",    "HYD", "BOM", "11:00", "12:30",  90, 170, 3300),

        # DEL <-> CCU
        ("AI-117", "Air India",  "DEL", "CCU", "08:00", "10:15", 135, 180, 4600),
        ("6E-217", "IndiGo",     "CCU", "DEL", "12:00", "14:15", 135, 200, 4100),
    ]

    flight_ids = []
    for f in flights:
        cursor = db.execute(
            """INSERT INTO flights (flight_number, airline, source, destination,
               departure_time, arrival_time, duration_minutes, total_seats, base_price)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            f,
        )
        flight_ids.append(cursor.lastrowid)
    print(f"  Inserted {len(flights)} flights")

    # ============ INVENTORY (next 7 days) ============
    today = datetime.now()
    inventory_count = 0

    for day_offset in range(7):
        date = today + timedelta(days=day_offset)
        date_str = date.strftime("%Y-%m-%d")

        for i, fid in enumerate(flight_ids):
            total_seats = flights[i][7]
            booked_pct = random.random() * 0.6  # 0-60% booked
            available = int(total_seats * (1 - booked_pct))
            db.execute(
                "INSERT INTO flight_inventory (flight_id, flight_date, available_seats, version) VALUES (?, ?, ?, 0)",
                (fid, date_str, available),
            )
            inventory_count += 1

    db.commit()
    print(f"  Created {inventory_count} inventory records ({len(flights)} flights x 7 days)")

    end_date = (today + timedelta(days=6)).strftime("%Y-%m-%d")
    print(f"\nDatabase seeded successfully!")
    print(f"\nSample routes to search:")
    print(f"  Direct:   DEL -> BOM, BOM -> BLR, DEL -> HYD")
    print(f"  Indirect: DEL -> GOI (via BOM), DEL -> BLR (via HYD)")
    print(f"\nDates available: {today.strftime('%Y-%m-%d')} to {end_date}")


if __name__ == "__main__":
    seed()
