const mongoose = require('mongoose');

const SLOT_STATUSES = ['available', 'reserved', 'occupied', 'maintenance'];
const VEHICLE_CATEGORIES = ['car', 'bike', 'ev'];

const ALLOWED_STATUS_TRANSITIONS = {
  available: ['available', 'reserved', 'occupied', 'maintenance'],
  reserved: ['reserved', 'occupied', 'available', 'maintenance'],
  occupied: ['occupied', 'available'],
  maintenance: ['maintenance', 'available'],
};

const parkingSlotSchema = new mongoose.Schema(
  {
    slotCode: {
      type: String,
      required: [true, 'Slot code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [20, 'Slot code cannot exceed 20 characters'],
    },
    area: {
      type: String,
      required: [true, 'Area is required'],
      trim: true,
      maxlength: [50, 'Area cannot exceed 50 characters'],
    },
    floor: {
      type: Number,
      required: [true, 'Floor is required'],
      min: [-5, 'Floor cannot be lower than -5'],
      max: [50, 'Floor cannot exceed 50'],
    },
    vehicleCategory: {
      type: String,
      required: [true, 'Vehicle category is required'],
      enum: {
        values: VEHICLE_CATEGORIES,
        message: 'Vehicle category must be one of: car, bike, ev',
      },
    },
    status: {
      type: String,
      enum: {
        values: SLOT_STATUSES,
        message: 'Status must be one of: available, reserved, occupied, maintenance',
      },
      default: 'available',
    },
  },
  { timestamps: true }
);

parkingSlotSchema.index({ status: 1, vehicleCategory: 1 });

module.exports = mongoose.model('ParkingSlot', parkingSlotSchema);
module.exports.SLOT_STATUSES = SLOT_STATUSES;
module.exports.VEHICLE_CATEGORIES = VEHICLE_CATEGORIES;
module.exports.ALLOWED_STATUS_TRANSITIONS = ALLOWED_STATUS_TRANSITIONS;
