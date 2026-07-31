-- Daily Dose of DS — AI Agents focused book
-- Adds granular building-blocks tasks to existing topic + new Projects topic
-- Idempotent: topics ON CONFLICT DO NOTHING, tasks WHERE NOT EXISTS

-- ── New topic ─────────────────────────────────────────────────────────────────

INSERT INTO learning_topics (name, category, description) VALUES
  ('DDDS: AI Agents Projects', 'Daily Dose of DS', '12 hands-on AI agent projects — RAG, voice, multi-agent, financial, memory, content creation')
ON CONFLICT (name) DO NOTHING;

-- ── Granular building-block tasks → existing "DDDS: AI Agents" topic ──────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Role-playing', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Role-playing' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Focus / Tasks', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Focus / Tasks' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Tools', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Tools' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Custom Tools', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Custom Tools' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Custom Tools via MCP', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Custom Tools via MCP' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Cooperation', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Cooperation' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Guardrails', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Guardrails' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Building Block: Memory', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Building Block: Memory' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Pattern: Reflection', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Pattern: Reflection' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Pattern: Tool Use', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Pattern: Tool Use' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Pattern: ReAct (Reason and Act)', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Pattern: ReAct (Reason and Act)' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Pattern: Planning', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Pattern: Planning' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Pattern: Multi-Agent', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Pattern: Multi-Agent' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Level 1: Basic Responder', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Level 1: Basic Responder' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Level 2: Router Pattern', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Level 2: Router Pattern' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Level 3: Tool Calling', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Level 3: Tool Calling' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Level 4: Multi-Agent', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Level 4: Multi-Agent' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agentic Level 5: Autonomous', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agentic Level 5: Autonomous' AND t.topic_id = lt.id);

-- ── 12 Hands-on project tasks → new "DDDS: AI Agents Projects" topic ──────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 1: Agentic RAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 1: Agentic RAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 2: Voice RAG Agent', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 2: Voice RAG Agent' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 3: Multi-agent Flight Finder', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 3: Multi-agent Flight Finder' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 4: Financial Analyst Agent', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 4: Financial Analyst Agent' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 5: Brand Monitoring System', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 5: Brand Monitoring System' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 6: Multi-agent Hotel Finder', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 6: Multi-agent Hotel Finder' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 7: Multi-agent Deep Researcher', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 7: Multi-agent Deep Researcher' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 8: Human-like Memory for Agents', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 8: Human-like Memory for Agents' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 9: Multi-agent Book Writer', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 9: Multi-agent Book Writer' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 10: Multi-agent Content Creation System', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 10: Multi-agent Content Creation System' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 11: Documentation Writer Flow', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 11: Documentation Writer Flow' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Project 12: News Generator', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents Projects'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Project 12: News Generator' AND t.topic_id = lt.id);
