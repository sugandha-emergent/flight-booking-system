const express = require('express');
const { ingestFlight } = require('../controllers/flightController');
const { validateFlightIngest } = require('../middleware/validator');

const router = express.Router();

// POST /api/flights/ingest - Add new flights to the system
router.post('/ingest', validateFlightIngest, ingestFlight);

module.exports = router;
