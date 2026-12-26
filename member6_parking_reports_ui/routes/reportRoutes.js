const express = require('express');
const { getSummaryReport, exportTransactionsCsv } = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');

const router = express.Router();

router.use(protect, authorizeRoles('admin'));

router.get('/summary', getSummaryReport);
router.get('/export', exportTransactionsCsv);

module.exports = router;
