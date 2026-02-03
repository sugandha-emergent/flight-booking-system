/**
 * Seed script - populates the database with realistic domestic flight data
 * Run: npm run seed
 *
 * Creates:
 * - 10 major Indian airports
 * - 25+ flights covering various routes
 * - Inventory for the next 7 days
 */

const { getDatabase, closeDatabase } = require('../config/database');

function seed() {
  const db = getDatabase();

  console.log('Seeding database...\n');

  // Clear existing data
  db.exec(`
    DELETE FROM booking_segments;
    DELETE FROM bookings;
    DELETE FROM flight_inventory;
    DELETE FROM flights;
    DELETE FROM airports;
  `);

  // ============ AIRPORTS ============
  const airports = [
    ['DEL', 'Delhi', 'Indira Gandhi International Airport'],
    ['BOM', 'Mumbai', 'Chhatrapati Shivaji Maharaj International Airport'],
    ['BLR', 'Bangalore', 'Kempegowda International Airport'],
    ['MAA', 'Chennai', 'Chennai International Airport'],
    ['CCU', 'Kolkata', 'Netaji Subhas Chandra Bose International Airport'],
    ['HYD', 'Hyderabad', 'Rajiv Gandhi International Airport'],
    ['GOI', 'Goa', 'Dabolim Airport'],
    ['PNQ', 'Pune', 'Pune Airport'],
    ['JAI', 'Jaipur', 'Jaipur International Airport'],
    ['AMD', 'Ahmedabad', 'Sardar Vallabhbhai Patel International Airport'],
  ];

  const insertAirport = db.prepare(
    'INSERT INTO airports (code, city, name) VALUES (?, ?, ?)'
  );
  for (const a of airports) {
    insertAirport.run(...a);
  }
  console.log(`✓ Inserted ${airports.length} airports`);

  // ============ FLIGHTS ============
  const flights = [
    // DEL <-> BOM (Delhi-Mumbai: busiest route)
    ['AI-101', 'Air India', 'DEL', 'BOM', '06:00', '08:15', 135, 180, 4500],
    ['6E-201', 'IndiGo', 'DEL', 'BOM', '09:30', '11:45', 135, 200, 3800],
    ['UK-301', 'Vistara', 'DEL', 'BOM', '14:00', '16:15', 135, 170, 5200],
    ['SG-401', 'SpiceJet', 'DEL', 'BOM', '18:00', '20:15', 135, 190, 3500],
    ['AI-102', 'Air India', 'BOM', 'DEL', '07:00', '09:15', 135, 180, 4500],
    ['6E-202', 'IndiGo', 'BOM', 'DEL', '11:00', '13:15', 135, 200, 3900],
    ['UK-302', 'Vistara', 'BOM', 'DEL', '16:00', '18:15', 135, 170, 5300],

    // DEL <-> BLR (Delhi-Bangalore)
    ['AI-103', 'Air India', 'DEL', 'BLR', '05:30', '08:30', 180, 180, 5500],
    ['6E-203', 'IndiGo', 'DEL', 'BLR', '10:00', '13:00', 180, 200, 4200],
    ['AI-104', 'Air India', 'BLR', 'DEL', '09:00', '12:00', 180, 180, 5500],
    ['6E-204', 'IndiGo', 'BLR', 'DEL', '15:00', '18:00', 180, 200, 4300],

    // BOM <-> BLR (Mumbai-Bangalore)
    ['UK-305', 'Vistara', 'BOM', 'BLR', '07:00', '08:45', 105, 170, 3500],
    ['6E-205', 'IndiGo', 'BOM', 'BLR', '12:00', '13:45', 105, 200, 3000],
    ['UK-306', 'Vistara', 'BLR', 'BOM', '09:30', '11:15', 105, 170, 3600],
    ['6E-206', 'IndiGo', 'BLR', 'BOM', '16:00', '17:45', 105, 200, 3100],

    // DEL <-> HYD
    ['AI-107', 'Air India', 'DEL', 'HYD', '06:30', '09:00', 150, 180, 4800],
    ['6E-207', 'IndiGo', 'DEL', 'HYD', '13:00', '15:30', 150, 200, 4000],
    ['AI-108', 'Air India', 'HYD', 'DEL', '10:00', '12:30', 150, 180, 4800],

    // HYD <-> BLR
    ['SG-409', 'SpiceJet', 'HYD', 'BLR', '08:00', '09:15', 75, 190, 2500],
    ['6E-209', 'IndiGo', 'HYD', 'BLR', '14:00', '15:15', 75, 200, 2200],

    // BOM <-> GOI
    ['SG-411', 'SpiceJet', 'BOM', 'GOI', '08:00', '09:05', 65, 190, 2800],
    ['6E-211', 'IndiGo', 'BOM', 'GOI', '14:30', '15:35', 65, 200, 2500],
    ['SG-412', 'SpiceJet', 'GOI', 'BOM', '10:00', '11:05', 65, 190, 2900],

    // DEL <-> JAI
    ['AI-113', 'Air India', 'DEL', 'JAI', '07:00', '08:00', 60, 150, 2200],
    ['AI-114', 'Air India', 'JAI', 'DEL', '09:00', '10:00', 60, 150, 2300],

    // BOM <-> HYD
    ['UK-315', 'Vistara', 'BOM', 'HYD', '06:30', '08:00', 90, 170, 3200],
    ['UK-316', 'Vistara', 'HYD', 'BOM', '11:00', '12:30', 90, 170, 3300],

    // DEL <-> CCU
    ['AI-117', 'Air India', 'DEL', 'CCU', '08:00', '10:15', 135, 180, 4600],
    ['6E-217', 'IndiGo', 'CCU', 'DEL', '12:00', '14:15', 135, 200, 4100],
  ];

  const insertFlight = db.prepare(`
    INSERT INTO flights (flight_number, airline, source, destination,
      departure_time, arrival_time, duration_minutes, total_seats, base_price)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const flightIds = [];
  for (const f of flights) {
    const result = insertFlight.run(...f);
    flightIds.push(result.lastInsertRowid);
  }
  console.log(`✓ Inserted ${flights.length} flights`);

  // ============ INVENTORY (next 7 days) ============
  const insertInventory = db.prepare(`
    INSERT INTO flight_inventory (flight_id, flight_date, available_seats, version)
    VALUES (?, ?, ?, 0)
  `);

  const today = new Date();
  let inventoryCount = 0;

  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const date = new Date(today);
    date.setDate(date.getDate() + dayOffset);
    const dateStr = date.toISOString().split('T')[0]; // YYYY-MM-DD

    for (let i = 0; i < flightIds.length; i++) {
      // Vary available seats to make it realistic
      const totalSeats = flights[i][7];
      const bookedPercentage = Math.random() * 0.6; // 0-60% booked
      const available = Math.floor(totalSeats * (1 - bookedPercentage));
      insertInventory.run(flightIds[i], dateStr, available);
      inventoryCount++;
    }
  }
  console.log(`✓ Created ${inventoryCount} inventory records (${flights.length} flights × 7 days)`);

  console.log('\n✓ Database seeded successfully!');
  console.log('\nSample routes to search:');
  console.log('  Direct:   DEL → BOM, BOM → BLR, DEL → HYD');
  console.log('  Indirect: DEL → GOI (via BOM), DEL → BLR (via HYD)');
  console.log(`\nDates available: ${today.toISOString().split('T')[0]} to ${new Date(today.getTime() + 6 * 86400000).toISOString().split('T')[0]}`);

  closeDatabase();
}

seed();
