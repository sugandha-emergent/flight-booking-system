const express = require('express');
const { bookFlight, fetchBooking } = require('../controllers/bookingController');
const { validateBookingBody } = require('../middleware/validator');

const router = express.Router();

// POST /api/bookings - Create a new booking
router.post('/', validateBookingBody, bookFlight);

// GET /api/bookings/:reference - Fetch booking by reference
router.get('/:reference', fetchBooking);

module.exports = router;
