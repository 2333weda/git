const { getPool } = require('../../db/pool');
const { config } = require('../../config');

let cache = { value: null, at: 0 };
const TTL_MS = 60_000;

/** 从 rule_configs 读取六项参数，失败时回落到 config.rules 默认值 */
async function loadRules() {
  const now = Date.now();
  if (cache.value && now - cache.at < TTL_MS) return cache.value;
  const rules = { ...config.rules };
  try {
    const [rows] = await getPool().query('SELECT rule_key, rule_value FROM rule_configs');
    for (const row of rows) {
      const n = Number(row.rule_value);
      if (!Number.isNaN(n)) rules[row.rule_key] = n;
    }
  } catch {
    // 数据库不可用时使用默认值，保证只读接口仍能工作
  }
  cache = { value: rules, at: now };
  return rules;
}

function clearRuleCache() {
  cache = { value: null, at: 0 };
}

module.exports = { loadRules, clearRuleCache };
