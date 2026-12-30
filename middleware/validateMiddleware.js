const mongoose = require('mongoose');
const ApiError = require('../utils/apiError');
const { USER_ROLES, ACCOUNT_STATUSES } = require('../models/User');
const { VEHICLE_TYPES } = require('../models/Vehicle');
const {
  SLOT_STATUSES,
  VEHICLE_CATEGORIES,
  ALLOWED_STATUS_TRANSITIONS,
} = require('../models/ParkingSlot');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const validateObjectIdParam = (paramName = 'id') => (req, _res, next) => {
  const id = req.params[paramName];
  if (!isValidObjectId(id)) {
    return next(new ApiError(400, `Invalid ID format for parameter '${paramName}'.`));
  }
  next();
};

const validateRegister = (req, _res, next) => {
  const { name, email, password } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return next(new ApiError(400, 'Name is required and must be at least 2 characters.'));
  }
  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    return next(new ApiError(400, 'A valid email address is required.'));
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    return next(new ApiError(400, 'Password is required and must be at least 6 characters.'));
  }

  req.body.name = name.trim();
  req.body.email = email.trim().toLowerCase();
  next();
};

const validateLogin = (req, _res, next) => {
  const { email, password } = req.body || {};

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    return next(new ApiError(400, 'A valid email address is required.'));
  }
  if (!password || typeof password !== 'string') {
    return next(new ApiError(400, 'Password is required.'));
  }

  req.body.email = email.trim().toLowerCase();
  next();
};

const validateRoleUpdate = (req, _res, next) => {
  const { role } = req.body || {};
  if (!role || !USER_ROLES.includes(role)) {
    return next(new ApiError(400, `Role must be one of: ${USER_ROLES.join(', ')}.`));
  }
  next();
};

const validateAccountStatusUpdate = (req, _res, next) => {
  const { accountStatus } = req.body || {};
  if (!accountStatus || !ACCOUNT_STATUSES.includes(accountStatus)) {
    return next(
      new ApiError(400, `accountStatus must be one of: ${ACCOUNT_STATUSES.join(', ')}.`)
    );
  }
  next();
};

const validateVehicle = (isUpdate = false) => (req, _res, next) => {
  const { vehicleNumber, vehicleType, ownerId } = req.body || {};

  if (!isUpdate || vehicleNumber !== undefined) {
    if (!vehicleNumber || typeof vehicleNumber !== 'string' || vehicleNumber.trim().length < 4) {
      return next(new ApiError(400, 'vehicleNumber is required and must be at least 4 characters.'));
    }
    req.body.vehicleNumber = vehicleNumber.trim().toUpperCase();
  }

  if (!isUpdate || vehicleType !== undefined) {
    if (!vehicleType || !VEHICLE_TYPES.includes(vehicleType)) {
      return next(
        new ApiError(400, `vehicleType must be one of: ${VEHICLE_TYPES.join(', ')}.`)
      );
    }
  }

  if (ownerId !== undefined && !isValidObjectId(ownerId)) {
    return next(new ApiError(400, 'Invalid ownerId format.'));
  }

  if (isUpdate && vehicleNumber === undefined && vehicleType === undefined) {
    return next(new ApiError(400, 'Provide vehicleNumber or vehicleType to update.'));
  }

  next();
};

const validateSlotCreate = (req, _res, next) => {
  const { slotCode, area, floor, vehicleCategory, status } = req.body || {};

  if (!slotCode || typeof slotCode !== 'string' || !slotCode.trim()) {
    return next(new ApiError(400, 'slotCode is required.'));
  }
  if (!area || typeof area !== 'string' || !area.trim()) {
    return next(new ApiError(400, 'area is required.'));
  }
  if (floor === undefined || floor === null || floor === '' || Number.isNaN(Number(floor))) {
    return next(new ApiError(400, 'floor is required and must be a valid number.'));
  }
  const numericFloor = Number(floor);
  if (!Number.isInteger(numericFloor) || numericFloor < -5 || numericFloor > 50) {
    return next(new ApiError(400, 'floor must be an integer between -5 and 50.'));
  }
  if (!vehicleCategory || !VEHICLE_CATEGORIES.includes(vehicleCategory)) {
    return next(
      new ApiError(400, `vehicleCategory must be one of: ${VEHICLE_CATEGORIES.join(', ')}.`)
    );
  }
  if (status !== undefined && !SLOT_STATUSES.includes(status)) {
    return next(new ApiError(400, `status must be one of: ${SLOT_STATUSES.join(', ')}.`));
  }

  req.body.slotCode = slotCode.trim().toUpperCase();
  req.body.area = area.trim();
  req.body.floor = numericFloor;
  next();
};

const validateSlotUpdate = (req, _res, next) => {
  const { slotCode, area, floor, vehicleCategory, status } = req.body || {};

  if (
    slotCode === undefined &&
    area === undefined &&
    floor === undefined &&
    vehicleCategory === undefined &&
    status === undefined
  ) {
    return next(new ApiError(400, 'Provide at least one slot field to update.'));
  }

  if (slotCode !== undefined) {
    if (typeof slotCode !== 'string' || !slotCode.trim()) {
      return next(new ApiError(400, 'slotCode must be a non-empty string.'));
    }
    req.body.slotCode = slotCode.trim().toUpperCase();
  }

  if (area !== undefined) {
    if (typeof area !== 'string' || !area.trim()) {
      return next(new ApiError(400, 'area must be a non-empty string.'));
    }
    req.body.area = area.trim();
  }

  if (floor !== undefined) {
    const numericFloor = Number(floor);
    if (Number.isNaN(numericFloor) || !Number.isInteger(numericFloor) || numericFloor < -5 || numericFloor > 50) {
      return next(new ApiError(400, 'floor must be an integer between -5 and 50.'));
    }
    req.body.floor = numericFloor;
  }

  if (vehicleCategory !== undefined && !VEHICLE_CATEGORIES.includes(vehicleCategory)) {
    return next(
      new ApiError(400, `vehicleCategory must be one of: ${VEHICLE_CATEGORIES.join(', ')}.`)
    );
  }

  if (status !== undefined && !SLOT_STATUSES.includes(status)) {
    return next(new ApiError(400, `status must be one of: ${SLOT_STATUSES.join(', ')}.`));
  }

  next();
};

const validateSlotStatusBody = (req, _res, next) => {
  const { status } = req.body || {};
  if (!status || !SLOT_STATUSES.includes(status)) {
    return next(new ApiError(400, `status must be one of: ${SLOT_STATUSES.join(', ')}.`));
  }
  next();
};

const validateSlotQuery = (req, _res, next) => {
  const { status, vehicleCategory, floor } = req.query;

  if (status && !SLOT_STATUSES.includes(status)) {
    return next(new ApiError(400, `Invalid status filter. Allowed: ${SLOT_STATUSES.join(', ')}.`));
  }
  if (vehicleCategory && !VEHICLE_CATEGORIES.includes(vehicleCategory)) {
    return next(
      new ApiError(
        400,
        `Invalid vehicleCategory filter. Allowed: ${VEHICLE_CATEGORIES.join(', ')}.`
      )
    );
  }
  if (floor !== undefined && floor !== '' && Number.isNaN(Number(floor))) {
    return next(new ApiError(400, 'Invalid floor filter. Must be a number.'));
  }

  next();
};

const isValidStatusTransition = (currentStatus, nextStatus) => {
  const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
  return allowed.includes(nextStatus);
};

const validateReservationCreate = (req, _res, next) => {
  const { vehicleId, slotId, startTime, endTime } = req.body || {};

  if (!vehicleId || !isValidObjectId(vehicleId)) {
    return next(new ApiError(400, 'A valid vehicleId is required.'));
  }
  if (!slotId || !isValidObjectId(slotId)) {
    return next(new ApiError(400, 'A valid slotId is required.'));
  }
  if (!startTime || !endTime) {
    return next(new ApiError(400, 'Both startTime and endTime are required.'));
  }

  const start = new Date(startTime);
  const end = new Date(endTime);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return next(new ApiError(400, 'startTime and endTime must be valid ISO date strings.'));
  }
  if (end <= start) {
    return next(new ApiError(400, 'endTime must be later than startTime.'));
  }

  req.body.startTime = start;
  req.body.endTime = end;
  next();
};

const validateParkingEntry = (req, _res, next) => {
  const { vehicleId, slotId, reservationId } = req.body || {};

  if (!vehicleId || !isValidObjectId(vehicleId)) {
    return next(new ApiError(400, 'A valid vehicleId is required.'));
  }
  if (!slotId || !isValidObjectId(slotId)) {
    return next(new ApiError(400, 'A valid slotId is required.'));
  }
  if (reservationId !== undefined && reservationId !== null && reservationId !== '') {
    if (!isValidObjectId(reservationId)) {
      return next(new ApiError(400, 'Invalid reservationId format.'));
    }
  } else {
    req.body.reservationId = null;
  }

  next();
};

module.exports = {
  isValidObjectId,
  isValidStatusTransition,
  validateObjectIdParam,
  validateRegister,
  validateLogin,
  validateRoleUpdate,
  validateAccountStatusUpdate,
  validateVehicle,
  validateSlotCreate,
  validateSlotUpdate,
  validateSlotStatusBody,
  validateSlotQuery,
  validateReservationCreate,
  validateParkingEntry,
};
