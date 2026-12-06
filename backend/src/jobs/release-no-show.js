const repo = require('../modules/booking/repository');
const { withTransaction } = require('../lib/tx');
const { logger } = require('../lib/logger');
const { loadRules } = require('../modules/rule/service');
const { addDays } = require('../lib/time');

/**
 * C-08 超时未签到释放：每分钟扫描 PENDING 且 start_at + NO_SHOW_MINUTES < now 的预约。
 * 每条预约独立事务，单条失败不影响其他；UPDATE ... WHERE status='PENDING' 保证幂等。
 */
async function releaseNoShow({ now = new Date(), limit = 200 } = {}) {
  const rules = await loadRules();
  const candidates = await repo.findNoShowCandidates(now, rules.NO_SHOW_MINUTES, limit);
  let released = 0;

  for (const c of candidates) {
    try {
      const ok = await withTransaction(async (conn) => {
        const affected = await repo.updateStatus(conn, c.id, {
          status: 'NO_SHOW',
          no_show_at: new Date(),
        });
        if (!affected) return false;

        await repo.deleteSlots(conn, c.id);

        const user = await repo.findUser(c.userId, conn);
        const penalty = rules.CREDIT_NO_SHOW ?? -10;
        const balance = Math.max(0, (user?.credit_score ?? rules.CREDIT_INIT ?? 100) + penalty);
        await repo.setCreditScore(conn, c.userId, balance);
        await repo.addCreditRecord(conn, {
          userId: c.userId,
          bookingId: c.id,
          delta: penalty,
          balanceAfter: balance,
          reason: 'NO_SHOW',
          remark: '超时未签到自动扣分',
        });

        const noShowCount = await repo.countNoShowInDays(c.userId, 90, now, conn);
        if (noShowCount >= rules.SUSPEND_THRESHOLD) {
          const active = await repo.findActiveSuspension(c.userId, now, conn);
          if (!active) {
            await repo.addSuspension(conn, {
              userId: c.userId,
              bookingId: c.id,
              startAt: now,
              endAt: addDays(now, rules.SUSPEND_DAYS),
              remark: `90 天内第 ${noShowCount} 次爽约`,
            });
            await repo.addNotification(conn, {
              userId: c.userId,
              type: 'SUSPENDED',
              title: '预约功能已暂停',
              content: `90 天内爽约 ${noShowCount} 次，暂停 ${rules.SUSPEND_DAYS} 天`,
            });
          }
        }

        await repo.addNotification(conn, {
          userId: c.userId,
          type: 'NO_SHOW',
          title: '预约已因未签到释放',
          content: `预约 ${c.bookingNo} 超时未签到，信用分 -10`,
        });

        await repo.addOperationLog(conn, {
          actorRole: 'SYSTEM',
          actionType: 'BOOKING_NO_SHOW',
          targetType: 'BOOKING',
          targetId: c.id,
          before: { status: 'PENDING' },
          after: { status: 'NO_SHOW', credit_score: balance },
        });

        return true;
      });
      if (ok) released += 1;
    } catch (err) {
      logger.error({ err, bookingId: c.id }, 'release-no-show failed for booking');
    }
  }

  if (released > 0) logger.info({ released }, 'released overdue bookings');
  return released;
}

module.exports = { releaseNoShow };
