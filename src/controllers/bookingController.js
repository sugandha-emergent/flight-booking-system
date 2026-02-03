const BookingService = require('../services/bookingService');
const { searchCache } = require('../middleware/cache');

const bookingService = new BookingService();

function bookFlight(req, res, next) {
  try {
    const { user_id, flights, date, num_seats } = req.body;

    const booking = bookingService.bookFlight({
      user_id,
      flights,
      date,
      num_seats,
    });

    // Invalidate search cache for affected routes since seat availability changed
    searchCache.invalidate(date);

    res.status(201).json({
      success: true,
      data: booking,
    });
  } catch (error) {
    next(error);
  }
}

function fetchBooking(req, res, next) {
  try {
    const { reference } = req.params;
    const booking = bookingService.fetchBooking(reference);

    res.json({
      success: true,
      data: booking,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { bookFlight, fetchBooking };
