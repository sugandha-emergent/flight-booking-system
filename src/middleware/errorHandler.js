const { AppError } = require('../utils/errors');

// Centralized Error Handler Middleware
// All errors flow through this single handler - ensures consistent error response format

function errorHandler(err, req, res, _next) {
  // Log error for debugging (in production: send to monitoring like Datadog/Sentry)
  console.error(`[ERROR] ${req.method} ${req.url} - ${err.message}`);

  // Operational errors (expected) - return structured error response
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        message: err.message,
        code: err.statusCode,
      },
    });
  }

  // Programming errors (unexpected) - return generic 500
  // Don't leak internal details to client
  res.status(500).json({
    success: false,
    error: {
      message: 'Internal server error',
      code: 500,
    },
  });
}

module.exports = errorHandler;
