# Custom exception classes for consistent error handling across the application


class AppError(Exception):
    """Base error class for all application errors."""
    def __init__(self, message, status_code):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class NotFoundError(AppError):
    def __init__(self, message="Resource not found"):
        super().__init__(message, 404)


class ValidationError(AppError):
    def __init__(self, message="Validation failed"):
        super().__init__(message, 400)


class ConflictError(AppError):
    def __init__(self, message="Conflict occurred"):
        super().__init__(message, 409)


class InsufficientSeatsError(AppError):
    def __init__(self, message="Insufficient seats available"):
        super().__init__(message, 409)


# Separate error for optimistic lock conflicts (retryable)
# vs InsufficientSeatsError which is NOT retryable (seats genuinely sold out)
class ConcurrencyConflictError(AppError):
    def __init__(self, message="Concurrent modification detected"):
        super().__init__(message, 409)
