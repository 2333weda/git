const path = require('node:path');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '..', '.env') });

const toInt = (v, def) => (v === undefined || v === '' ? def : Number.parseInt(v, 10));

const config = {
  env: process.env.NODE_ENV || 'development',
  port: toInt(process.env.PORT, 3000),
  logLevel: process.env.LOG_LEVEL || 'info',

  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-change-me',
    expiresIn: process.env.JWT_EXPIRES_IN || '2h',
  },

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: toInt(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'zhiyue',
    connectionLimit: toInt(process.env.DB_POOL_SIZE, 10),
  },

  wx: {
    appid: process.env.WX_APPID || '',
    secret: process.env.WX_SECRET || '',
  },

  jobsEnabled: process.env.ENABLE_JOBS === 'true',

  /** 六项业务规则参数的默认值，运行期由 rule_configs 表覆盖 */
  rules: {
    MIN_SLOT_MINUTES: 30,
    MAX_DURATION_MINUTES: 240,
    GAP_MINUTES: 20,
    BOOKING_WINDOW_DAYS: 14,
    NO_SHOW_MINUTES: 15,
    SUSPEND_THRESHOLD: 3,
    SUSPEND_DAYS: 7,
    CREDIT_INIT: 100,
    CREDIT_NO_SHOW: -10,
    LOG_RETENTION_DAYS: 180,
  },
};

const isProd = config.env === 'production';

module.exports = { config, isProd };
