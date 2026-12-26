const mongoose = require('mongoose');
const { logError, logActivity } = require('../utils/fileLogger');

const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error('MONGO_URI is not defined in environment variables.');
  }

  try {
    const conn = await mongoose.connect(mongoUri);
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    logActivity('DB_CONNECTED', { host: conn.connection.host, db: conn.connection.name });
    return conn;
  } catch (error) {
    logError(error, null, 'DB_CONNECTION_FAILED');
    throw error;
  }
};

module.exports = connectDB;
