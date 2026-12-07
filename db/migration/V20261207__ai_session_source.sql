-- 2026-12-07 AI 会话记录解析来源（llm / rule），追问时保持一致
ALTER TABLE ai_find_sessions
  ADD COLUMN source VARCHAR(8) NOT NULL DEFAULT 'rule' COMMENT 'llm=大模型解析，rule=规则兜底' AFTER parsed;
