const pino = require('pino');
const { config } = require('../config');

const logger = pino({
  level: config.logLevel,
  base: { service: 'zhiyue-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

module.exports = { logger };
