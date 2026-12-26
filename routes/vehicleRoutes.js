const express = require('express');
const {
  getVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle,
} = require('../controllers/vehicleController');
const { protect } = require('../middleware/authMiddleware');
const { validateObjectIdParam, validateVehicle } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router.route('/')
  .get(getVehicles)
  .post(validateVehicle(false), createVehicle);

router.route('/:id')
  .get(validateObjectIdParam('id'), getVehicleById)
  .put(validateObjectIdParam('id'), validateVehicle(true), updateVehicle)
  .delete(validateObjectIdParam('id'), deleteVehicle);

module.exports = router;
