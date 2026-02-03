const express = require('express');
const { searchFlights } = require('../controllers/searchController');
const { validateSearchQuery } = require('../middleware/validator');
const { cacheMiddleware, searchCache } = require('../middleware/cache');

const router = express.Router();

// GET /api/flights/search?source=DEL&destination=BOM&date=2025-03-15&seats=2
// Middleware chain: validate → cache check → controller
router.get('/search', validateSearchQuery, cacheMiddleware(searchCache), searchFlights);

module.exports = router;
