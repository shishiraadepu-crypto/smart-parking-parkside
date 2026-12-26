const { pipeline } = require('stream');
const ParkingSlot = require('../models/ParkingSlot');
const ParkingTransaction = require('../models/ParkingTransaction');
const Reservation = require('../models/Reservation');
const { sendResponse } = require('../utils/response');
const {
  createTransactionReadableStream,
  createTransactionCsvTransform,
} = require('../utils/csvStream');
const { logActivity, logError } = require('../utils/fileLogger');

// GET /api/reports/summary (admin only)
const getSummaryReport = async (_req, res, next) => {
  try {
    const [slotCounts, activeSessions, totalSessions, confirmedReservations] = await Promise.all([
      ParkingSlot.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      ParkingTransaction.countDocuments({ exitTime: null }),
      ParkingTransaction.countDocuments(),
      Reservation.countDocuments({ status: 'confirmed' }),
    ]);

    const slotsByStatus = {
      available: 0,
      reserved: 0,
      occupied: 0,
      maintenance: 0,
    };
    let totalSlots = 0;

    for (const item of slotCounts) {
      if (slotsByStatus[item._id] !== undefined) {
        slotsByStatus[item._id] = item.count;
      }
      totalSlots += item.count;
    }

    return sendResponse(res, 200, 'Summary report generated successfully.', {
      totalSlots,
      slotsByStatus,
      activeSessions,
      totalSessions,
      confirmedReservations,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/reports/export (admin only) — streams CSV via Node.js Readable + Transform streams
const exportTransactionsCsv = (req, res, next) => {
  try {
    const filter = {};
    if (req.query.active === 'true') {
      filter.exitTime = null;
    } else if (req.query.active === 'false') {
      filter.exitTime = { $ne: null };
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="parking-report.csv"');

    // Mongoose cursor acts as a Readable stream emitting documents one at a time
    const cursorStream = ParkingTransaction.find(filter)
      .sort({ entryTime: -1 })
      .populate('vehicleId', 'vehicleNumber vehicleType')
      .populate('slotId', 'slotCode area floor')
      .populate('recordedBy', 'name email')
      .lean()
      .cursor();

    const readableStream = createTransactionReadableStream(cursorStream);
    const csvTransform = createTransactionCsvTransform();

    logActivity('CSV_REPORT_EXPORTED', {
      exportedBy: String(req.user._id),
      filter,
    });

    pipeline(readableStream, csvTransform, res, (err) => {
      if (err) {
        logError(err, req, 'CSV_EXPORT_STREAM_ERROR');
        if (!res.headersSent) {
          next(err);
        } else {
          res.end();
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getSummaryReport,
  exportTransactionsCsv,
};
