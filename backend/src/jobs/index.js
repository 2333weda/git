const cron = require('node-cron');
const { logger } = require('../lib/logger');
const { config } = require('../config');

let tasks = [];

/**
 * 超时未签到释放（C-08）：每分钟扫描 PENDING 且 start_at + 15min < now 的预约。
 * 待 booking 模块提供 repository 后接入，当前仅保留调度骨架。
 */
async function releaseNoShow() {
  logger.debug('job:release-no-show placeholder');
}

function start() {
  if (!config.jobsEnabled) {
    logger.info('定时任务未启用（ENABLE_JOBS=false）');
    return;
  }
  tasks.push(cron.schedule('* * * * *', () => {
    releaseNoShow().catch((err) => logger.error({ err }, 'release-no-show failed'));
  }));
  logger.info({ tasks: tasks.length }, '定时任务已启动');
}

function stop() {
  tasks.forEach((t) => t.stop());
  tasks = [];
}

module.exports = { start, stop, releaseNoShow };
