const { getPool } = require('../db/pool');

/** 在单个连接上执行事务；回调抛错则回滚 */
async function withTransaction(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // 忽略回滚失败，原始错误更有价值
    }
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { withTransaction };
