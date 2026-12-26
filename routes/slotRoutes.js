const express = require('express');
const {
  getSlots,
  getSlotById,
  createSlot,
  updateSlot,
  updateSlotStatus,
  deleteSlot,
} = require('../controllers/slotController');
const { protect } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const {
  validateObjectIdParam,
  validateSlotCreate,
  validateSlotUpdate,
  validateSlotStatusBody,
  validateSlotQuery,
} = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router.route('/')
  .get(validateSlotQuery, getSlots)
  .post(authorizeRoles('admin'), validateSlotCreate, createSlot);

router.route('/:id')
  .get(validateObjectIdParam('id'), getSlotById)
  .put(authorizeRoles('admin'), validateObjectIdParam('id'), validateSlotUpdate, updateSlot)
  .delete(authorizeRoles('admin'), validateObjectIdParam('id'), deleteSlot);

router.patch(
  '/:id/status',
  authorizeRoles('staff', 'admin'),
  validateObjectIdParam('id'),
  validateSlotStatusBody,
  updateSlotStatus
);

module.exports = router;
