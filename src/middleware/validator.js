const { ValidationError } = require('../utils/errors');

// Validation middleware - validates request data before it reaches controllers
// Single Responsibility Principle: validation logic is separated from business logic

function assertDateNotInPast(dateStr) {
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD in local terms
  if (dateStr < today) {
    throw new ValidationError('date cannot be in the past');
  }
}

function validateSearchQuery(req, res, next) {
  const { source, destination, date } = req.query;
  const seats = parseInt(req.query.seats) || 1;

  if (!source || typeof source !== 'string' || source.length !== 3) {
    return next(new ValidationError('source must be a 3-letter airport code'));
  }
  if (!destination || typeof destination !== 'string' || destination.length !== 3) {
    return next(new ValidationError('destination must be a 3-letter airport code'));
  }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return next(new ValidationError('date must be in YYYY-MM-DD format'));
  }
  try { assertDateNotInPast(date); } catch (e) { return next(e); }
  if (seats < 1 || seats > 9) {
    return next(new ValidationError('seats must be between 1 and 9'));
  }

  // Normalize to uppercase
  req.query.source = source.toUpperCase();
  req.query.destination = destination.toUpperCase();
  req.query.seats = seats;

  next();
}

function validateBookingBody(req, res, next) {
  const { user_id, flights, date, num_seats } = req.body;

  if (!user_id || typeof user_id !== 'string') {
    return next(new ValidationError('user_id is required and must be a string'));
  }
  if (!flights || !Array.isArray(flights) || flights.length === 0) {
    return next(new ValidationError('flights must be a non-empty array of flight IDs'));
  }
  if (!flights.every(id => Number.isInteger(id) && id > 0)) {
    return next(new ValidationError('each flight ID must be a positive integer'));
  }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return next(new ValidationError('date must be in YYYY-MM-DD format'));
  }
  try { assertDateNotInPast(date); } catch (e) { return next(e); }
  if (!num_seats || !Number.isInteger(num_seats) || num_seats < 1 || num_seats > 9) {
    return next(new ValidationError('num_seats must be an integer between 1 and 9'));
  }

  next();
}

function validateFlightIngest(req, res, next) {
  const data = req.body;

  if (Array.isArray(data)) {
    // Bulk ingest - basic check
    if (data.length === 0) {
      return next(new ValidationError('Array must not be empty'));
    }
    return next();
  }

  const required = ['flight_number', 'airline', 'source', 'destination',
    'departure_time', 'arrival_time', 'duration_minutes', 'total_seats', 'base_price'];

  for (const field of required) {
    if (data[field] === undefined || data[field] === null) {
      return next(new ValidationError(`${field} is required`));
    }
  }

  next();
}

module.exports = { validateSearchQuery, validateBookingBody, validateFlightIngest };
