const express = require('express');
const {
  getReservations,
  getReservationById,
  createReservation,
  cancelReservation,
} = require('../controllers/reservationController');
const { protect } = require('../middleware/authMiddleware');
const {
  validateObjectIdParam,
  validateReservationCreate,
} = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router.route('/')
  .get(getReservations)
  .post(validateReservationCreate, createReservation);

router.get('/:id', validateObjectIdParam('id'), getReservationById);
router.patch('/:id/cancel', validateObjectIdParam('id'), cancelReservation);

module.exports = router;
