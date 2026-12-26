
const Reservation = require('../models/Reservation');
const ParkingSlot = require('../models/ParkingSlot');

const syncExpiredReservations = async () => {
  try {
    const now = new Date();
    const expired = await Reservation.find({
      status: 'active',
      endTime: { $lt: now },
    });

    for (const reservation of expired) {
      reservation.status = 'expired';
      await reservation.save();

      if (reservation.slot) {
        await ParkingSlot.findByIdAndUpdate(reservation.slot, {
          status: 'available',
        });
      }
    }
  } catch (err) {
    console.error('Reservation sync warning:', err.message);
  }
};

module.exports = { syncExpiredReservations };
