const ParkingTransaction = require('../models/ParkingTransaction');
const ParkingSlot = require('../models/ParkingSlot');
const Vehicle = require('../models/Vehicle');
const Reservation = require('../models/Reservation');
const ApiError = require('../utils/apiError');
const { sendResponse } = require('../utils/response');
const { logActivity } = require('../utils/fileLogger');
const { syncExpiredReservations } = require('../utils/reservationSync');

const populateTransaction = (query) =>
  query
    .populate('vehicleId', 'vehicleNumber vehicleType')
    .populate('slotId', 'slotCode area floor vehicleCategory status')
    .populate('recordedBy', 'name email role')
    .populate('reservationId', 'startTime endTime status');

// GET /api/parking (staff, admin)
const getTransactions = async (req, res, next) => {
  try {
    await syncExpiredReservations();

    const filter = {};
    if (req.query.active === 'true') {
      filter.exitTime = null;
    } else if (req.query.active === 'false') {
      filter.exitTime = { $ne: null };
    }

    const transactions = await populateTransaction(
      ParkingTransaction.find(filter).sort({ entryTime: -1 })
    );

    return sendResponse(res, 200, 'Parking transactions fetched successfully.', transactions);
  } catch (error) {
    next(error);
  }
};

// GET /api/parking/:id (staff, admin)
const getTransactionById = async (req, res, next) => {
  try {
    const transaction = await populateTransaction(ParkingTransaction.findById(req.params.id));
    if (!transaction) {
      throw new ApiError(404, 'Parking transaction not found.');
    }
    return sendResponse(res, 200, 'Parking transaction fetched successfully.', transaction);
  } catch (error) {
    next(error);
  }
};

// POST /api/parking/entry (staff, admin)
const recordEntry = async (req, res, next) => {
  try {
    await syncExpiredReservations();

    const { vehicleId, slotId, reservationId } = req.body;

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

    if (slot.status === 'maintenance') {
      throw new ApiError(400, `Slot '${slot.slotCode}' is under maintenance.`);
    }
    if (slot.status === 'occupied') {
      throw new ApiError(409, `Slot '${slot.slotCode}' is already occupied.`);
    }
    if (vehicle.vehicleType !== slot.vehicleCategory) {
      throw new ApiError(
        400,
        `Vehicle type '${vehicle.vehicleType}' does not match slot category '${slot.vehicleCategory}'.`
      );
    }

    const existingActiveTx = await ParkingTransaction.findOne({
      vehicleId: vehicle._id,
      exitTime: null,
    });
    if (existingActiveTx) {
      throw new ApiError(
        409,
        `Vehicle '${vehicle.vehicleNumber}' already has an active parking session.`
      );
    }

    let linkedReservationId = null;

    if (reservationId) {
      const reservation = await Reservation.findById(reservationId);
      if (!reservation) {
        throw new ApiError(404, 'Referenced reservation not found.');
      }
      if (reservation.status !== 'confirmed') {
        throw new ApiError(
          409,
          `Reservation is not active (current status: '${reservation.status}').`
        );
      }
      if (String(reservation.vehicleId) !== String(vehicle._id)) {
        throw new ApiError(400, 'Reservation does not match the specified vehicle.');
      }
      if (String(reservation.slotId) !== String(slot._id)) {
        throw new ApiError(400, 'Reservation does not match the specified slot.');
      }
      linkedReservationId = reservation._id;
    } else {
      // Automatically link an active confirmed reservation matching this vehicle and slot
      const matchingReservation = await Reservation.findOne({
        vehicleId: vehicle._id,
        slotId: slot._id,
        status: 'confirmed',
        endTime: { $gte: new Date() },
      }).sort({ startTime: 1 });

      if (matchingReservation) {
        linkedReservationId = matchingReservation._id;
      } else if (slot.status === 'reserved') {
        const otherReservation = await Reservation.findOne({
          slotId: slot._id,
          status: 'confirmed',
          endTime: { $gte: new Date() },
        }).sort({ startTime: 1 });

        if (otherReservation && String(otherReservation.vehicleId) !== String(vehicle._id)) {
          throw new ApiError(
            409,
            `Slot '${slot.slotCode}' is reserved for a different vehicle.`
          );
        }
      }
    }

    const transaction = await ParkingTransaction.create({
      reservationId: linkedReservationId,
      vehicleId: vehicle._id,
      slotId: slot._id,
      entryTime: new Date(),
      exitTime: null,
      durationMinutes: 0,
      recordedBy: req.user._id,
    });

    slot.status = 'occupied';
    await slot.save();

    const populated = await populateTransaction(ParkingTransaction.findById(transaction._id));

    logActivity('VEHICLE_ENTRY', {
      transactionId: String(transaction._id),
      vehicleNumber: vehicle.vehicleNumber,
      slotCode: slot.slotCode,
      reservationId: linkedReservationId ? String(linkedReservationId) : null,
      recordedBy: String(req.user._id),
    });

    return sendResponse(res, 201, 'Vehicle entry recorded successfully.', populated);
  } catch (error) {
    next(error);
  }
};

// POST /api/parking/:id/exit (staff, admin)
const recordExit = async (req, res, next) => {
  try {
    const transaction = await ParkingTransaction.findById(req.params.id);
    if (!transaction) {
      throw new ApiError(404, 'Parking transaction not found.');
    }

    if (transaction.exitTime) {
      throw new ApiError(409, 'This parking transaction is already closed.');
    }

    const exitTime = new Date();
    const diffMs = exitTime.getTime() - new Date(transaction.entryTime).getTime();
    const durationMinutes = Math.max(1, Math.ceil(diffMs / 60000));

    // Close linked reservation (or any matching active confirmed reservation for walk-in/auto-link)
    let closedReservationId = null;
    if (transaction.reservationId) {
      const linked = await Reservation.findOneAndUpdate(
        { _id: transaction.reservationId, status: 'confirmed' },
        { status: 'completed' },
        { new: true }
      );
      if (linked) closedReservationId = linked._id;
    } else {
      const matched = await Reservation.findOneAndUpdate(
        {
          vehicleId: transaction.vehicleId,
          slotId: transaction.slotId,
          status: 'confirmed',
        },
        { status: 'completed' },
        { sort: { startTime: 1 }, new: true }
      );
      if (matched) {
        transaction.reservationId = matched._id;
        closedReservationId = matched._id;
      }
    }

    transaction.exitTime = exitTime;
    transaction.durationMinutes = durationMinutes;
    await transaction.save();

    // Check if another active confirmed reservation exists for this slot (never override maintenance)
    const pendingReservation = await Reservation.findOne({
      slotId: transaction.slotId,
      status: 'confirmed',
      endTime: { $gte: exitTime },
    });

    const slot = await ParkingSlot.findById(transaction.slotId);
    if (slot && slot.status !== 'maintenance') {
      slot.status = pendingReservation ? 'reserved' : 'available';
      await slot.save();
    }

    const populated = await populateTransaction(ParkingTransaction.findById(transaction._id));

    logActivity('VEHICLE_EXIT', {
      transactionId: String(transaction._id),
      slotCode: slot ? slot.slotCode : String(transaction.slotId),
      completedReservationId: closedReservationId ? String(closedReservationId) : null,
      durationMinutes,
      recordedBy: String(req.user._id),
    });

    return sendResponse(res, 200, 'Vehicle exit recorded successfully.', populated);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getTransactions,
  getTransactionById,
  recordEntry,
  recordExit,
};
