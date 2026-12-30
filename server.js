const path = require('path');
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const connectDB = require('./config/db');
const { requestLogger } = require('./middleware/loggerMiddleware');
const { notFoundHandler, globalErrorHandler } = require('./middleware/errorMiddleware');
const { sendResponse } = require('./utils/response');

const authRoutes = require('./routes/authRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const slotRoutes = require('./routes/slotRoutes');
const reservationRoutes = require('./routes/reservationRoutes');
const parkingRoutes = require('./routes/parkingRoutes');
const reportRoutes = require('./routes/reportRoutes');

const app = express();

// Core middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(requestLogger);

// Cached MongoDB connection middleware (for Vercel serverless deployments)
let dbPromise = null;
app.use('/api', async (req, _res, next) => {
  if (req.path === '/health') return next();
  try {
    if (!dbPromise) {
      dbPromise = connectDB();
    }
    await dbPromise;
    next();
  } catch (error) {
    dbPromise = null;
    next(error);
  }
});

// Serve static frontend UI from public/
app.use(express.static(path.join(__dirname, 'public')));

// Health check endpoint
app.get('/api/health', (_req, res) => {
  sendResponse(res, 200, 'Smart Parking Management System API is running.', {
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

// Modular API routers
app.use('/api/auth', authRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/slots', slotRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/parking', parkingRoutes);
app.use('/api/reports', reportRoutes);

// API 404 & centralized global error handler
app.use('/api/*', notFoundHandler);

// Fallback to index.html for non-API routes (basic SPA-friendly behavior)
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(globalErrorHandler);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  if (!process.env.JWT_SECRET) {
    console.error('Fatal: JWT_SECRET is missing in environment variables.');
    process.exit(1);
  }

  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`Server listening on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

// Export app for testing/inspection and only listen when invoked directly
if (require.main === module) {
  startServer();
}

module.exports = app;
