const requestLogger = (req, res, next) => {
  const start = Date.now();

  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const userTag = req.user ? `${req.user.role}:${req.user._id}` : 'anonymous';
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${durationMs}ms) [${userTag}]`
    );
  });

  next();
};

module.exports = { requestLogger };
