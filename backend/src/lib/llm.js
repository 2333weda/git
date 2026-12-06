/**
 * LLM 客户端：OpenAI 兼容的 /chat/completions。
 * 未配置密钥、超时、HTTP 错误、JSON 解析失败时一律返回 { ok: false }，由上层降级。
 * 环境变量在调用时读取，便于测试注入。
 */
async function chatJSON({ messages, timeoutMs }) {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return { ok: false, reason: 'no_key' };

  const base = (process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL || 'deepseek-chat';
  const timeout = Number(timeoutMs || process.env.LLM_TIMEOUT_MS || 2500);

  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) return { ok: false, reason: `http_${res.status}` };
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (!text) return { ok: false, reason: 'empty' };
    return { ok: true, parsed: JSON.parse(text), model };
  } catch (err) {
    const reason = err?.name === 'TimeoutError' ? 'timeout' : 'error';
    return { ok: false, reason, error: err };
  }
}

module.exports = { chatJSON };
