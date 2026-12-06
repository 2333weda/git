const mysql = require('mysql2/promise');
const { config } = require('../config');

let pool = null;

/** 懒加载连接池：未配置数据库时启动阶段不会失败 */
function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      connectionLimit: config.db.connectionLimit,
      timezone: '+08:00',
      dateStrings: false,
      charset: 'utf8mb4',
    });
  }
  return pool;
}

async function ping() {
  const conn = await getPool().getConnection();
  try {
    await conn.ping();
    return true;
  } finally {
    conn.release();
  }
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = { getPool, ping, closePool };
