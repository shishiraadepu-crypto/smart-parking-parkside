const fs = require('fs').promises;
const path = require('path');

const LOGS_DIR = path.join(__dirname, '..', 'logs');
const ERROR_LOG_PATH = path.join(LOGS_DIR, 'error.log');
const ACTIVITY_LOG_PATH = path.join(LOGS_DIR, 'activity.log');

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'jwt',
  'authorization',
  'secret',
  'jwt_secret',
]);

let dirReadyPromise = null;

const ensureLogsDir = () => {
  if (!dirReadyPromise) {
    dirReadyPromise = fs.mkdir(LOGS_DIR, { recursive: true }).catch((err) => {
      dirReadyPromise = null;
      console.error('Failed to create logs directory:', err.message);
    });
  }
  return dirReadyPromise;
};

const sanitize = (value) => {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sanitize);

  const cleaned = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      cleaned[key] = '[REDACTED]';
    } else if (typeof val === 'object' && val !== null) {
      cleaned[key] = sanitize(val);
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
};

const appendLogLine = async (filePath, payload) => {
  try {
    await ensureLogsDir();
    const line = JSON.stringify(payload) + '\n';
    await fs.appendFile(filePath, line, 'utf8');
  } catch (err) {
    console.error(`Failed to write log file (${path.basename(filePath)}):`, err.message);
  }
};

/**
 * Asynchronously append a key application event to logs/activity.log.
 * Non-blocking: does not delay the HTTP response.
 */
const logActivity = (event, details = {}) => {
  const entry = {
    timestamp: new Date().toISOString(),
    level: 'INFO',
    event,
    details: sanitize(details),
  };

  setImmediate(() => {
    appendLogLine(ACTIVITY_LOG_PATH, entry);
  });
};

/**
 * Asynchronously append an error entry to logs/error.log.
 * Non-blocking: does not delay the HTTP response.
 */
const logError = (err, req = null, context = 'APP_ERROR') => {
  const entry = {
    timestamp: new Date().toISOString(),
    level: 'ERROR',
    context,
    message: err && err.message ? err.message : String(err),
    statusCode: (err && err.statusCode) || 500,
    method: req ? req.method : undefined,
    url: req ? req.originalUrl : undefined,
    userId: req && req.user ? String(req.user._id) : undefined,
    stack: err && err.stack ? err.stack : undefined,
  };

  setImmediate(() => {
    appendLogLine(ERROR_LOG_PATH, sanitize(entry));
  });
};

module.exports = {
  logActivity,
  logError,
  LOGS_DIR,
  ERROR_LOG_PATH,
  ACTIVITY_LOG_PATH,
};
