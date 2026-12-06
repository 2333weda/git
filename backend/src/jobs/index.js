const cron = require('node-cron');
const { logger } = require('../lib/logger');
const { config } = require('../config');
const { releaseNoShow } = require('./release-no-show');

let tasks = [];

function start() {
  if (!config.jobsEnabled) {
    logger.info('定时任务未启用（ENABLE_JOBS=false）');
    return;
  }
  tasks.push(
    cron.schedule('* * * * *', () => {
      releaseNoShow().catch((err) => logger.error({ err }, 'release-no-show job failed'));
    }),
  );
  logger.info({ tasks: tasks.length }, '定时任务已启动');
}

function stop() {
  tasks.forEach((t) => t.stop());
  tasks = [];
}

module.exports = { start, stop, releaseNoShow };
