const { AppError } = require('../../lib/errors');
const { toApiTime } = require('../../lib/time');
const { loadRules } = require('../rule/service');
const bookingRepo = require('../booking/repository');
const repo = require('./repository');

/** S-06 信用分：分数、90 天爽约次数、距停权还差几次、停权截止时间 */
async function getCredit(userId) {
  const rules = await loadRules();
  const user = await bookingRepo.findUser(userId);
  if (!user) throw AppError.notFound('用户');
  const now = new Date();
  const [noShowCount, suspension] = await Promise.all([
    bookingRepo.countNoShowInDays(userId, 90, now),
    bookingRepo.findActiveSuspension(userId, now),
  ]);
  return {
    credit_score: user.credit_score,
    no_show_count_90d: noShowCount,
    remaining_before_suspend: Math.max(0, rules.SUSPEND_THRESHOLD - noShowCount),
    suspended_until: suspension ? toApiTime(suspension.endAt) : null,
    rule: {
      threshold: rules.SUSPEND_THRESHOLD,
      suspend_days: rules.SUSPEND_DAYS,
      penalty: Math.abs(rules.CREDIT_NO_SHOW),
    },
  };
}

async function listRecords(userId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.page_size || query.pageSize) || 20));
  const { rows, total } = await repo.listCreditRecords(userId, {
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return {
    items: rows.map((r) => ({
      id: r.id,
      booking_id: r.bookingId,
      delta: r.delta,
      balance_after: r.balanceAfter,
      reason: r.reason,
      remark: r.remark,
      created_at: toApiTime(r.createdAt),
    })),
    page,
    page_size: pageSize,
    total,
  };
}

module.exports = { getCredit, listRecords };
