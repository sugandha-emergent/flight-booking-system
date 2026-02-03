const express = require('express');
const { closeDatabase } = require('./config/database');
const searchRoutes = require('./routes/searchRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const flightRoutes = require('./routes/flightRoutes');
const errorHandler = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 3000;

// ============ MIDDLEWARE ============
app.use(express.json());

// Request logging middleware (in production: use Morgan or Pino)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`${req.method} ${req.url} ${res.statusCode} ${duration}ms`);
  });
  next();
});

// ============ ROUTES ============
app.use('/api/flights', searchRoutes);   // GET /api/flights/search
app.use('/api/flights', flightRoutes);   // POST /api/flights/ingest
app.use('/api/bookings', bookingRoutes); // POST /api/bookings, GET /api/bookings/:ref

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ============ ERROR HANDLING ============
// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: { message: `Route ${req.method} ${req.url} not found`, code: 404 },
  });
});

// Centralized error handler (must be last middleware)
app.use(errorHandler);

// ============ SERVER ============
const server = app.listen(PORT, () => {
  console.log(`\n🛫 Flight Booking System running on http://localhost:${PORT}`);
  console.log(`\nAPI Endpoints:`);
  console.log(`  GET  /api/flights/search?source=DEL&destination=BOM&date=2025-03-15&seats=1`);
  console.log(`  POST /api/flights/ingest`);
  console.log(`  POST /api/bookings`);
  console.log(`  GET  /api/bookings/:reference`);
  console.log(`  GET  /health\n`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down...');
  server.close(() => {
    closeDatabase();
    process.exit(0);
  });
});

module.exports = app;
