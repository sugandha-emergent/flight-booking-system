const SearchService = require('../services/searchService');

// Controller Layer - Thin layer that handles HTTP concerns only
// Business logic stays in the Service layer

const searchService = new SearchService();

function searchFlights(req, res, next) {
  try {
    const { source, destination, date, seats } = req.query;

    const results = searchService.search({
      source,
      destination,
      date,
      seats: parseInt(seats) || 1,
    });

    res.json({
      success: true,
      data: results,
    });
  } catch (error) {
    next(error); // Pass to centralized error handler
  }
}

module.exports = { searchFlights };
