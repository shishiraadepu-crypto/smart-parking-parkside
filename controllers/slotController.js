const ParkingSlot = require('../models/ParkingSlot');
const { ALLOWED_STATUS_TRANSITIONS } = require('../models/ParkingSlot');
const { isValidStatusTransition } = require('../middleware/validateMiddleware');
const ApiError = require('../utils/apiError');
const { sendResponse } = require('../utils/response');
const { syncExpiredReservations } = require('../utils/reservationSync');

const ALLOWED_SORT_FIELDS = new Set([
  'slotCode',
  '-slotCode',
  'area',
  '-area',
  'floor',
  '-floor',
  'status',
  '-status',
  'vehicleCategory',
  '-vehicleCategory',
  'createdAt',
  '-createdAt',
]);

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/slots
const getSlots = async (req, res, next) => {
  try {
    await syncExpiredReservations();

    const { status, vehicleCategory, area, floor, search, sort } = req.query;
    const filter = {};

    if (status) {
      filter.status = status;
    }

    if (vehicleCategory) {
      filter.vehicleCategory = vehicleCategory;
    }

    if (area && area.trim()) {
      filter.area = { $regex: escapeRegex(area.trim()), $options: 'i' };
    }

    if (floor !== undefined && floor !== '') {
      filter.floor = Number(floor);
    }

    if (search && search.trim()) {
      const regex = { $regex: escapeRegex(search.trim()), $options: 'i' };
      filter.$or = [{ slotCode: regex }, { area: regex }];
    }

    const sortParam = sort && ALLOWED_SORT_FIELDS.has(sort) ? sort : 'slotCode';
    const slots = await ParkingSlot.find(filter).sort(sortParam);

    return sendResponse(res, 200, 'Parking slots fetched successfully.', slots);
  } catch (error) {
    next(error);
  }
};

// GET /api/slots/:id
const getSlotById = async (req, res, next) => {
  try {
    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) {
      throw new ApiError(404, 'Parking slot not found.');
    }
    return sendResponse(res, 200, 'Parking slot fetched successfully.', slot);
  } catch (error) {
    next(error);
  }
};

// POST /api/slots (admin only)
const createSlot = async (req, res, next) => {
  try {
    const { slotCode, area, floor, vehicleCategory, status } = req.body;

    const existing = await ParkingSlot.findOne({ slotCode });
    if (existing) {
      throw new ApiError(409, `Parking slot '${slotCode}' already exists.`);
    }

    const slot = await ParkingSlot.create({
      slotCode,
      area,
      floor,
      vehicleCategory,
      status: status || 'available',
    });

    return sendResponse(res, 201, 'Parking slot created successfully.', slot);
  } catch (error) {
    next(error);
  }
};

// PUT /api/slots/:id (admin only)
const updateSlot = async (req, res, next) => {
  try {
    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) {
      throw new ApiError(404, 'Parking slot not found.');
    }

    const { slotCode, area, floor, vehicleCategory, status } = req.body;

    if (slotCode !== undefined && slotCode !== slot.slotCode) {
      const duplicate = await ParkingSlot.findOne({ slotCode, _id: { $ne: slot._id } });
      if (duplicate) {
        throw new ApiError(409, `Parking slot '${slotCode}' already exists.`);
      }
      slot.slotCode = slotCode;
    }

    if (status !== undefined && !isValidStatusTransition(slot.status, status)) {
      throw new ApiError(
        400,
        `Invalid status transition from '${slot.status}' to '${status}'. Allowed: ${ALLOWED_STATUS_TRANSITIONS[slot.status].join(', ')}.`
      );
    }

    if (area !== undefined) slot.area = area;
    if (floor !== undefined) slot.floor = floor;
    if (vehicleCategory !== undefined) slot.vehicleCategory = vehicleCategory;
    if (status !== undefined) slot.status = status;

    await slot.save();
    return sendResponse(res, 200, 'Parking slot updated successfully.', slot);
  } catch (error) {
    next(error);
  }
};

// PATCH /api/slots/:id/status (staff, admin)
const updateSlotStatus = async (req, res, next) => {
  try {
    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) {
      throw new ApiError(404, 'Parking slot not found.');
    }

    const { status } = req.body;
    if (!isValidStatusTransition(slot.status, status)) {
      throw new ApiError(
        400,
        `Invalid status transition from '${slot.status}' to '${status}'. Allowed: ${ALLOWED_STATUS_TRANSITIONS[slot.status].join(', ')}.`
      );
    }

    slot.status = status;
    await slot.save();

    return sendResponse(res, 200, 'Parking slot status updated successfully.', slot);
  } catch (error) {
    next(error);
  }
};

// DELETE /api/slots/:id (admin only)
const deleteSlot = async (req, res, next) => {
  try {
    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) {
      throw new ApiError(404, 'Parking slot not found.');
    }

    if (slot.status === 'occupied') {
      throw new ApiError(409, 'Cannot delete an occupied parking slot. Record vehicle exit first.');
    }

    await slot.deleteOne();
    return sendResponse(res, 200, 'Parking slot deleted successfully.', { _id: slot._id });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getSlots,
  getSlotById,
  createSlot,
  updateSlot,
  updateSlotStatus,
  deleteSlot,
};
