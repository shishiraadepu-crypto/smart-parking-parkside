const express = require('express');
const {
  getTransactions,
  getTransactionById,
  recordEntry,
  recordExit,
} = require('../controllers/parkingController');
const { protect } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const {
  validateObjectIdParam,
  validateParkingEntry,
} = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect, authorizeRoles('staff', 'admin'));

router.get('/', getTransactions);
router.post('/entry', validateParkingEntry, recordEntry);
router.get('/:id', validateObjectIdParam('id'), getTransactionById);
router.post('/:id/exit', validateObjectIdParam('id'), recordExit);

module.exports = router;
