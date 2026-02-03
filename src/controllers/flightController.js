const FlightService = require('../services/flightService');

const flightService = new FlightService();

function ingestFlight(req, res, next) {
  try {
    // Support both single and bulk ingestion
    if (Array.isArray(req.body)) {
      const results = flightService.bulkIngest(req.body);
      return res.status(201).json({
        success: true,
        data: results,
      });
    }

    const result = flightService.ingestFlight(req.body);
    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { ingestFlight };
