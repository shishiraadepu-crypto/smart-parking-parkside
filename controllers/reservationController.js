const Reservation = require('../models/Reservation');
const Vehicle = require('../models/Vehicle');
const ParkingSlot = require('../models/ParkingSlot');
const ApiError = require('../utils/apiError');
const { sendResponse } = require('../utils/response');
const { logActivity } = require('../utils/fileLogger');
const { syncExpiredReservations } = require('../utils/reservationSync');

const populateReservation = (query) =>
  query
    .populate('userId', 'name email role')
    .populate('vehicleId', 'vehicleNumber vehicleType')
    .populate('slotId', 'slotCode area floor vehicleCategory status');

// GET /api/reservations
const getReservations = async (req, res, next) => {
  try {
    await syncExpiredReservations();

    const filter = {};
    const { status } = req.query;

    if (req.user.role === 'user') {
      filter.userId = req.user._id;
    }

    if (status && ['confirmed', 'cancelled', 'completed', 'ended'].includes(status)) {
      filter.status = status;
    }

    const reservations = await populateReservation(
      Reservation.find(filter).sort({ createdAt: -1 })
    );

    return sendResponse(res, 200, 'Reservations fetched successfully.', reservations);
  } catch (error) {
    next(error);
  }
};

// GET /api/reservations/:id
const getReservationById = async (req, res, next) => {
  try {
    const reservation = await populateReservation(Reservation.findById(req.params.id));
    if (!reservation) {
      throw new ApiError(404, 'Reservation not found.');
    }

    const isOwner = String(reservation.userId._id) === String(req.user._id);
    if (!isOwner && req.user.role === 'user') {
      throw new ApiError(403, 'You do not have permission to view this reservation.');
    }

    return sendResponse(res, 200, 'Reservation fetched successfully.', reservation);
  } catch (error) {
    next(error);
  }
};

// POST /api/reservations
const createReservation = async (req, res, next) => {
  try {
    await syncExpiredReservations();

    const { vehicleId, slotId, startTime, endTime } = req.body;

    const [vehicle, slot] = await Promise.all([
      Vehicle.findById(vehicleId),
      ParkingSlot.findById(slotId),
    ]);

    if (!vehicle) {
      throw new ApiError(404, 'Vehicle not found.');
    }
    if (!slot) {
      throw new ApiError(404, 'Parking slot not found.');
    }

    if (req.user.role === 'user' && String(vehicle.ownerId) !== String(req.user._id)) {
      throw new ApiError(403, 'You can only reserve slots for your own vehicles.');
    }

    if (slot.status === 'maintenance') {
      throw new ApiError(400, `Parking slot '${slot.slotCode}' is currently under maintenance.`);
    }

    if (vehicle.vehicleType !== slot.vehicleCategory) {
      throw new ApiError(
        400,
        `Vehicle type '${vehicle.vehicleType}' does not match slot category '${slot.vehicleCategory}'.`
      );
    }

    // Prevent the same vehicle from holding multiple active confirmed reservations
    const activeVehicleReservation = await Reservation.findOne({
      vehicleId: vehicle._id,
      status: 'confirmed',
      endTime: { $gt: new Date() },
    });

    if (activeVehicleReservation) {
      throw new ApiError(
        409,
        'This vehicle already has an active reservation. Complete or cancel it before booking another time slot.'
      );
    }

    // Prevent overlapping confirmed reservations for the same slot
    const conflictingSlotReservation = await Reservation.findOne({
      slotId: slot._id,
      status: 'confirmed',
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    });

    if (conflictingSlotReservation) {
      throw new ApiError(
        409,
        `Parking slot '${slot.slotCode}' already has a confirmed reservation during the requested time window.`
      );
    }

    const reservation = await Reservation.create({
      userId: req.user.role === 'user' ? req.user._id : vehicle.ownerId,
      vehicleId: vehicle._id,
      slotId: slot._id,
      startTime,
      endTime,
      status: 'confirmed',
    });

    if (slot.status === 'available') {
      slot.status = 'reserved';
      await slot.save();
    }

    const populated = await populateReservation(Reservation.findById(reservation._id));

    logActivity('RESERVATION_CREATED', {
      reservationId: String(reservation._id),
      userId: String(req.user._id),
      vehicleNumber: vehicle.vehicleNumber,
      slotCode: slot.slotCode,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
    });

    return sendResponse(res, 201, 'Reservation confirmed successfully.', populated);
  } catch (error) {
    next(error);
  }
};

// PATCH /api/reservations/:id/cancel
const cancelReservation = async (req, res, next) => {
  try {
    const reservation = await Reservation.findById(req.params.id);
    if (!reservation) {
      throw new ApiError(404, 'Reservation not found.');
    }

    const isOwner = String(reservation.userId) === String(req.user._id);
    if (!isOwner && req.user.role === 'user') {
      throw new ApiError(403, 'You can only cancel your own reservations.');
    }

    if (reservation.status !== 'confirmed') {
      throw new ApiError(
        409,
        `Cannot cancel a reservation with status '${reservation.status}'.`
      );
    }

    reservation.status = 'cancelled';
    await reservation.save();

    // Free slot if no other confirmed reservation remains for it
    const otherActive = await Reservation.findOne({
      slotId: reservation.slotId,
      status: 'confirmed',
      _id: { $ne: reservation._id },
    });

    if (!otherActive) {
      const slot = await ParkingSlot.findById(reservation.slotId);
      if (slot && slot.status === 'reserved') {
        slot.status = 'available';
        await slot.save();
      }
    }

    const populated = await populateReservation(Reservation.findById(reservation._id));

    logActivity('RESERVATION_CANCELLED', {
      reservationId: String(reservation._id),
      cancelledBy: String(req.user._id),
      slotId: String(reservation.slotId),
    });

    return sendResponse(res, 200, 'Reservation cancelled successfully.', populated);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getReservations,
  getReservationById,
  createReservation,
  cancelReservation,
};
