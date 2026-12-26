const { Readable, Transform } = require('stream');

const CSV_HEADERS = [
  'TransactionID',
  'ReservationID',
  'VehicleNumber',
  'VehicleType',
  'SlotCode',
  'Area',
  'Floor',
  'EntryTime',
  'ExitTime',
  'DurationMinutes',
  'Status',
  'RecordedByName',
  'RecordedByEmail',
];

const escapeCsvField = (value) => {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const formatDate = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

/**
 * Transform stream converting populated ParkingTransaction objects into CSV lines.
 */
const createTransactionCsvTransform = () => {
  let headerSent = false;

  return new Transform({
    objectMode: true,
    transform(tx, _encoding, callback) {
      try {
        let output = '';
        if (!headerSent) {
          output += CSV_HEADERS.join(',') + '\n';
          headerSent = true;
        }

        const vehicle = tx.vehicleId || {};
        const slot = tx.slotId || {};
        const staff = tx.recordedBy || {};

        const row = [
          tx._id,
          tx.reservationId || '',
          vehicle.vehicleNumber || '',
          vehicle.vehicleType || '',
          slot.slotCode || '',
          slot.area || '',
          slot.floor !== undefined ? slot.floor : '',
          formatDate(tx.entryTime),
          formatDate(tx.exitTime),
          tx.durationMinutes !== undefined && tx.durationMinutes !== null ? tx.durationMinutes : '',
          tx.exitTime ? 'completed' : 'active',
          staff.name || '',
          staff.email || '',
        ];

        output += row.map(escapeCsvField).join(',') + '\n';
        callback(null, output);
      } catch (err) {
        callback(err);
      }
    },
    flush(callback) {
      // Ensure CSV header is still emitted when there are zero transactions
      if (!headerSent) {
        this.push(CSV_HEADERS.join(',') + '\n');
      }
      callback();
    },
  });
};

/**
 * Wraps a Mongoose query cursor in a Node.js Readable stream (or accepts an array).
 */
const createTransactionReadableStream = (source) => {
  if (source && typeof source.on === 'function' && typeof source.pipe === 'function') {
    return source;
  }

  return Readable.from(Array.isArray(source) ? source : []);
};

module.exports = {
  CSV_HEADERS,
  escapeCsvField,
  createTransactionCsvTransform,
  createTransactionReadableStream,
};
