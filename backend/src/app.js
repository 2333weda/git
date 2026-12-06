const express = require('express');
const { requestId } = require('./middlewares/request-id');
const { errorHandler, notFoundHandler } = require('./middlewares/error');
const healthRoutes = require('./modules/health/routes');
const authRoutes = require('./modules/auth/routes');
const userRoutes = require('./modules/user/routes');
const bookingRoutes = require('./modules/booking/routes');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(requestId);

  // 健康检查（不带 /api 前缀，便于探活）
  app.use(healthRoutes);

  // 业务路由
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/bookings', bookingRoutes);
  app.use('/api/v1', userRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
