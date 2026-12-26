const Vehicle = require('../models/Vehicle');
const ParkingTransaction = require('../models/ParkingTransaction');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const ApiError = require('../utils/apiError');
const { sendResponse } = require('../utils/response');

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ensureVehicleAccess = (vehicle, user) => {
  const isOwner = String(vehicle.ownerId._id || vehicle.ownerId) === String(user._id);
  const isPrivileged = user.role === 'admin' || user.role === 'staff';
  if (!isOwner && !isPrivileged) {
    throw new ApiError(403, 'You do not have permission to access this vehicle.');
  }
};

// GET /api/vehicles
const getVehicles = async (req, res, next) => {
  try {
    const filter = {};
    const { vehicleType, search } = req.query;

    if (req.user.role === 'user') {
      filter.ownerId = req.user._id;
    }

    if (vehicleType && ['car', 'bike', 'ev'].includes(vehicleType)) {
      filter.vehicleType = vehicleType;
    }

    if (search && search.trim()) {
      filter.vehicleNumber = { $regex: escapeRegex(search.trim()), $options: 'i' };
    }

    const vehicles = await Vehicle.find(filter)
      .populate('ownerId', 'name email role')
      .sort({ createdAt: -1 });

    return sendResponse(res, 200, 'Vehicles fetched successfully.', vehicles);
  } catch (error) {
    next(error);
  }
};

// GET /api/vehicles/:id
const getVehicleById = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id).populate('ownerId', 'name email role');
    if (!vehicle) {
      throw new ApiError(404, 'Vehicle not found.');
    }

    ensureVehicleAccess(vehicle, req.user);
    return sendResponse(res, 200, 'Vehicle fetched successfully.', vehicle);
  } catch (error) {
    next(error);
  }
};

// POST /api/vehicles
const createVehicle = async (req, res, next) => {
  try {
    const { vehicleNumber, vehicleType, ownerId } = req.body;

    let assignedOwnerId = req.user._id;
    if (ownerId && req.user.role === 'admin') {
      const targetUser = await User.findById(ownerId);
      if (!targetUser) {
        throw new ApiError(404, 'Specified owner user not found.');
      }
      assignedOwnerId = targetUser._id;
    }

    const existing = await Vehicle.findOne({ vehicleNumber });
    if (existing) {
      throw new ApiError(409, `Vehicle '${vehicleNumber}' is already registered.`);
    }

    const vehicle = await Vehicle.create({
      vehicleNumber,
      vehicleType,
      ownerId: assignedOwnerId,
    });

    const populated = await vehicle.populate('ownerId', 'name email role');
    return sendResponse(res, 201, 'Vehicle registered successfully.', populated);
  } catch (error) {
    next(error);
  }
};

// PUT /api/vehicles/:id
const updateVehicle = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      throw new ApiError(404, 'Vehicle not found.');
    }

    const isOwner = String(vehicle.ownerId) === String(req.user._id);
    if (!isOwner && req.user.role !== 'admin') {
      throw new ApiError(403, 'Only the vehicle owner or an admin can update this vehicle.');
    }

    const { vehicleNumber, vehicleType } = req.body;

    if (vehicleNumber !== undefined && vehicleNumber !== vehicle.vehicleNumber) {
      const duplicate = await Vehicle.findOne({ vehicleNumber, _id: { $ne: vehicle._id } });
      if (duplicate) {
        throw new ApiError(409, `Vehicle '${vehicleNumber}' is already registered.`);
      }
      vehicle.vehicleNumber = vehicleNumber;
    }

    if (vehicleType !== undefined) {
      vehicle.vehicleType = vehicleType;
    }

    await vehicle.save();
    const populated = await vehicle.populate('ownerId', 'name email role');

    return sendResponse(res, 200, 'Vehicle updated successfully.', populated);
  } catch (error) {
    next(error);
  }
};

// DELETE /api/vehicles/:id
const deleteVehicle = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      throw new ApiError(404, 'Vehicle not found.');
    }

    const isOwner = String(vehicle.ownerId) === String(req.user._id);
    if (!isOwner && req.user.role !== 'admin') {
      throw new ApiError(403, 'Only the vehicle owner or an admin can delete this vehicle.');
    }

    const activeTx = await ParkingTransaction.findOne({
      vehicleId: vehicle._id,
      exitTime: null,
    });
    if (activeTx) {
      throw new ApiError(
        409,
        'Cannot delete vehicle while it has an active parking session.'
      );
    }

    const activeReservation = await Reservation.findOne({
      vehicleId: vehicle._id,
      status: 'confirmed',
    });
    if (activeReservation) {
      throw new ApiError(
        409,
        'Cannot delete vehicle while it has a confirmed reservation. Cancel the reservation first.'
      );
    }

    await vehicle.deleteOne();
    return sendResponse(res, 200, 'Vehicle deleted successfully.', { _id: vehicle._id });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle,
};
