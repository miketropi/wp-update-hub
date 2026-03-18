const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const updateRoutes = require('./routes/update.routes');
const downloadRoutes = require('./routes/download.routes');
const licenseRoutes = require('./routes/license.routes');
const cacheRoutes = require('./routes/cache.routes');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(helmet());
app.use(express.json());

app.use(
  rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later' },
  })
);

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.use(updateRoutes);
app.use(downloadRoutes);
app.use(licenseRoutes);
app.use(cacheRoutes);

app.use(errorHandler);

module.exports = app;
