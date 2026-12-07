const express = require('express');
const { requestId } = require('./middlewares/request-id');
const { errorHandler, notFoundHandler } = require('./middlewares/error');
const healthRoutes = require('./modules/health/routes');
const authRoutes = require('./modules/auth/routes');
const userRoutes = require('./modules/user/routes');
const bookingRoutes = require('./modules/booking/routes');
const venueRoutes = require('./modules/venue/routes');
const availabilityRoutes = require('./modules/availability/routes');
const creditRoutes = require('./modules/credit/routes');
const appealRoutes = require('./modules/appeal/routes');
const approvalRoutes = require('./modules/approval/routes');
const aiRoutes = require('./modules/ai/routes');
const adminRoutes = require('./modules/admin/routes');
const filesRoutes = require('./modules/files/routes');
const bookingAdminRoutes = require('./modules/booking/admin-routes');
const venueAdminRoutes = require('./modules/venue/admin-routes');
const userAdminRoutes = require('./modules/user/admin-routes');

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
  app.use('/api/v1/venues', venueRoutes);
  app.use('/api/v1/availability', availabilityRoutes);
  app.use('/api/v1/admin', adminRoutes);
  app.use('/api/v1/admin/bookings', bookingAdminRoutes);
  app.use('/api/v1/files', filesRoutes);
  app.use('/api/v1/admin/venues', venueAdminRoutes);
  app.use('/api/v1/admin/users', userAdminRoutes);
  app.use('/api/v1', creditRoutes); // /me/credit
  app.use('/api/v1', appealRoutes); // /me/appeals、/bookings/:id/appeals
  app.use('/api/v1', approvalRoutes); // /approval-requests
  app.use('/api/v1', aiRoutes); // /ai/find-slot、/me/ai-sessions
  app.use('/api/v1', userRoutes); // /me

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
