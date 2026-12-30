const Reservation = require('../models/Reservation');
const ParkingSlot = require('../models/ParkingSlot');
const ParkingTransaction = require('../models/ParkingTransaction');
const { logActivity } = require('./fileLogger');

/**
 * Marks any confirmed reservations whose endTime has passed as 'ended'
 * and frees their slot back to 'available' when no other active confirmed
 * reservation holds it (never overrides 'occupied' or 'maintenance').
 */
const syncExpiredReservations = async () => {
  const now = new Date();

  const expiredReservations = await Reservation.find({
    status: 'confirmed',
    endTime: { $lt: now },
  });

  if (!expiredReservations.length) {
    return 0;
  }

  const affectedSlotIds = new Set();

  for (const reservation of expiredReservations) {
    reservation.status = 'ended';
    await reservation.save();
    affectedSlotIds.add(String(reservation.slotId));

    logActivity('RESERVATION_ENDED', {
      reservationId: String(reservation._id),
      slotId: String(reservation.slotId),
      vehicleId: String(reservation.vehicleId),
      endTime: reservation.endTime.toISOString(),
    });
  }

  for (const slotId of affectedSlotIds) {
    const slot = await ParkingSlot.findById(slotId);
    if (!slot || slot.status !== 'reserved') {
      continue;
    }

    const [activeReservation, activeTransaction] = await Promise.all([
      Reservation.findOne({
        slotId: slot._id,
        status: 'confirmed',
        endTime: { $gte: now },
      }),
      ParkingTransaction.findOne({
        slotId: slot._id,
        exitTime: null,
      }),
    ]);

    if (!activeReservation && !activeTransaction) {
      slot.status = 'available';
      await slot.save();
    }
  }

  return expiredReservations.length;
};

module.exports = { syncExpiredReservations };
