// Custom error classes for consistent error handling across the application

class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true; // Distinguishes expected errors from programming bugs
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404);
  }
}

class ValidationError extends AppError {
  constructor(message = 'Validation failed') {
    super(message, 400);
  }
}

class ConflictError extends AppError {
  constructor(message = 'Conflict occurred') {
    super(message, 409);
  }
}

class InsufficientSeatsError extends AppError {
  constructor(message = 'Insufficient seats available') {
    super(message, 409);
  }
}

// Separate error for optimistic lock conflicts (retryable)
// vs InsufficientSeatsError which is NOT retryable (seats genuinely sold out)
class ConcurrencyConflictError extends AppError {
  constructor(message = 'Concurrent modification detected') {
    super(message, 409);
  }
}

module.exports = {
  AppError,
  NotFoundError,
  ValidationError,
  ConflictError,
  InsufficientSeatsError,
  ConcurrencyConflictError,
};
