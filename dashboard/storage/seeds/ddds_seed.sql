-- Daily Dose of Data Science book — chapter-by-chapter learning tasks
-- Idempotent: topics ON CONFLICT DO NOTHING, tasks WHERE NOT EXISTS

-- ── Topics ────────────────────────────────────────────────────────────────────

INSERT INTO learning_topics (name, category, description) VALUES
  ('DDDS: LLMs',                'Daily Dose of DS', 'LLM fundamentals — architecture, training, generation, and local deployment'),
  ('DDDS: Prompt Engineering',  'Daily Dose of DS', 'Techniques for reasoning, structured output, and sampling in LLMs'),
  ('DDDS: Fine-tuning',         'Daily Dose of DS', 'Fine-tuning methods — LoRA, GRPO, IFT, and reinforcement learning'),
  ('DDDS: RAG',                 'Daily Dose of DS', 'Retrieval-augmented generation — architectures, chunking, and evaluation'),
  ('DDDS: Context Engineering', 'Daily Dose of DS', 'Context design for agents — types, workflows, and Claude Skills'),
  ('DDDS: AI Agents',           'Daily Dose of DS', 'Agent design patterns, memory, multi-agent systems, and deployment'),
  ('DDDS: MCP',                 'Daily Dose of DS', 'Model Context Protocol — architecture, primitives, clients, and servers'),
  ('DDDS: LLM Optimization',    'Daily Dose of DS', 'Model compression, KV caching, and inference optimisation'),
  ('DDDS: LLM Evaluation',      'Daily Dose of DS', 'Evaluation methods — G-eval, arena judges, multi-turn, red teaming'),
  ('DDDS: LLM Deployment',      'Daily Dose of DS', 'vLLM, LitServe, and deployment differences for LLMs'),
  ('DDDS: LLM Observability',   'Daily Dose of DS', 'Observability vs evaluation, implementation patterns')
ON CONFLICT (name) DO NOTHING;

-- ── LLMs tasks ────────────────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What is an LLM?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What is an LLM?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Need for LLMs', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Need for LLMs' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What makes an LLM "large"?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What makes an LLM "large"?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'How are LLMs built?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'How are LLMs built?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'How to train an LLM from scratch?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'How to train an LLM from scratch?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'How do LLMs work?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'How do LLMs work?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '7 LLM Generation Parameters', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '7 LLM Generation Parameters' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '4 LLM Text Generation Strategies', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '4 LLM Text Generation Strategies' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '3 Techniques to Train an LLM Using Another LLM', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '3 Techniques to Train an LLM Using Another LLM' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '4 Ways to Run LLMs Locally', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '4 Ways to Run LLMs Locally' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Transformer vs. Mixture of Experts in LLMs', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLMs'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Transformer vs. Mixture of Experts in LLMs' AND t.topic_id = lt.id);

-- ── Prompt Engineering tasks ──────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What is Prompt Engineering?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Prompt Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What is Prompt Engineering?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '3 Prompting Techniques for Reasoning in LLMs', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Prompt Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '3 Prompting Techniques for Reasoning in LLMs' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Verbalized Sampling', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Prompt Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Verbalized Sampling' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'JSON Prompting for LLMs', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Prompt Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'JSON Prompting for LLMs' AND t.topic_id = lt.id);

-- ── Fine-tuning tasks ─────────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What is Fine-tuning?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What is Fine-tuning?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Issues with Traditional Fine-tuning', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Issues with Traditional Fine-tuning' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '5 LLM Fine-tuning Techniques', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '5 LLM Fine-tuning Techniques' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Implementing LoRA From Scratch', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Implementing LoRA From Scratch' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'How does LoRA work?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'How does LoRA work?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Generate Your Own LLM Fine-tuning Dataset (IFT)', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Generate Your Own LLM Fine-tuning Dataset (IFT)' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'SFT vs RFT', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'SFT vs RFT' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Build a Reasoning LLM using GRPO (Hands On)', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Build a Reasoning LLM using GRPO (Hands On)' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Bottleneck in Reinforcement Learning', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Bottleneck in Reinforcement Learning' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'The OpenEnv Framework', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'The OpenEnv Framework' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Reinforcement Trainer (ART)', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Fine-tuning'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Reinforcement Trainer (ART)' AND t.topic_id = lt.id);

-- ── RAG tasks ─────────────────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What is RAG?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What is RAG?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What are Vector Databases?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What are Vector Databases?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'The Purpose of Vector Databases in RAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'The Purpose of Vector Databases in RAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Workflow of a RAG System', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Workflow of a RAG System' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '5 Chunking Strategies for RAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '5 Chunking Strategies for RAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Prompting vs. RAG vs. Fine-tuning', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Prompting vs. RAG vs. Fine-tuning' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '8 RAG Architectures', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '8 RAG Architectures' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'RAG vs Agentic RAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'RAG vs Agentic RAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Traditional RAG vs HyDE', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Traditional RAG vs HyDE' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Full-model Fine-tuning vs. LoRA vs. RAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Full-model Fine-tuning vs. LoRA vs. RAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'RAG vs REFRAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'RAG vs REFRAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'RAG vs CAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'RAG vs CAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'RAG, Agentic RAG and AI Memory', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: RAG'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'RAG, Agentic RAG and AI Memory' AND t.topic_id = lt.id);

-- ── Context Engineering tasks ─────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What is Context Engineering?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Context Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What is Context Engineering?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Context Engineering for Agents', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Context Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Context Engineering for Agents' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '6 Types of Contexts for AI Agents', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Context Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '6 Types of Contexts for AI Agents' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Build a Context Engineering Workflow', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Context Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Build a Context Engineering Workflow' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Context Engineering in Claude Skills', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Context Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Context Engineering in Claude Skills' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Manual RAG Pipeline vs Agentic Context Engineering', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: Context Engineering'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Manual RAG Pipeline vs Agentic Context Engineering' AND t.topic_id = lt.id);

-- ── AI Agents tasks ───────────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What is an AI Agent?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What is an AI Agent?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent vs LLM vs RAG', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent vs LLM vs RAG' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Building Blocks of AI Agents', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Building Blocks of AI Agents' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Memory Types in AI Agents', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Memory Types in AI Agents' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Importance of Memory for Agentic Systems', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Importance of Memory for Agentic Systems' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '5 Agentic AI Design Patterns', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '5 Agentic AI Design Patterns' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'ReAct Implementation from Scratch', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'ReAct Implementation from Scratch' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '5 Levels of Agentic AI Systems', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '5 Levels of Agentic AI Systems' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '30 Must-Know Agentic AI Terms', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '30 Must-Know Agentic AI Terms' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '4 Layers of Agentic AI', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '4 Layers of Agentic AI' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '7 Patterns in Multi-Agent Systems', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '7 Patterns in Multi-Agent Systems' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent2Agent (A2A) Protocol', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent2Agent (A2A) Protocol' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent-User Interaction Protocol (AG-UI)', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent-User Interaction Protocol (AG-UI)' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Protocol Landscape', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Protocol Landscape' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Agent Optimization with Opik', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Agent Optimization with Opik' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'AI Agent Deployment Strategies', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: AI Agents'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'AI Agent Deployment Strategies' AND t.topic_id = lt.id);

-- ── MCP tasks ─────────────────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'What is MCP?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'What is MCP?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Why was MCP Created?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Why was MCP Created?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'MCP Architecture Overview', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'MCP Architecture Overview' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Tools, Resources and Prompts in MCP', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Tools, Resources and Prompts in MCP' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'API versus MCP', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'API versus MCP' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'MCP versus Function Calling', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'MCP versus Function Calling' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, '6 Core MCP Primitives', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = '6 Core MCP Primitives' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Creating MCP Agents', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Creating MCP Agents' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Common Pitfall: Tool Overload & Server Manager', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Common Pitfall: Tool Overload & Server Manager' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Creating an MCP Client', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Creating an MCP Client' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'MCP Server', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: MCP'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'MCP Server' AND t.topic_id = lt.id);

-- ── LLM Optimization tasks ────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Why do we Need LLM Optimization?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Optimization'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Why do we Need LLM Optimization?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Model Compression', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Optimization'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Model Compression' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Regular ML Inference vs. LLM Inference', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Optimization'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Regular ML Inference vs. LLM Inference' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'KV Caching in LLMs', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Optimization'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'KV Caching in LLMs' AND t.topic_id = lt.id);

-- ── LLM Evaluation tasks ──────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'G-eval', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Evaluation'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'G-eval' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'LLM Arena-as-a-Judge', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Evaluation'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'LLM Arena-as-a-Judge' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Multi-turn Evals for LLM Apps', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Evaluation'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Multi-turn Evals for LLM Apps' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Evaluating MCP-powered LLM Apps', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Evaluation'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Evaluating MCP-powered LLM Apps' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Component-level Evals for LLM Apps', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Evaluation'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Component-level Evals for LLM Apps' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Red Teaming LLM Apps', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Evaluation'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Red Teaming LLM Apps' AND t.topic_id = lt.id);

-- ── LLM Deployment tasks ──────────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Why is LLM Deployment Different?', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Deployment'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Why is LLM Deployment Different?' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'vLLM: An LLM Inference Engine', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Deployment'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'vLLM: An LLM Inference Engine' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'LitServe', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Deployment'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'LitServe' AND t.topic_id = lt.id);

-- ── LLM Observability tasks ───────────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Evaluation vs Observability', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Observability'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Evaluation vs Observability' AND t.topic_id = lt.id);

INSERT INTO learning_tasks (topic_id, title, status, source_type)
SELECT lt.id, 'Observability Implementation', 'todo', 'curriculum'
FROM learning_topics lt WHERE lt.name = 'DDDS: LLM Observability'
  AND NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = 'Observability Implementation' AND t.topic_id = lt.id);
