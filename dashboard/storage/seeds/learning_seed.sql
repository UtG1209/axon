-- Learning curriculum seed
-- Idempotent: safe to re-run; no duplicates will be inserted.

-- ─────────────────────────────────────────────
-- TOPICS
-- ─────────────────────────────────────────────

INSERT INTO learning_topics (name, category, description)
VALUES
  (
    'LLM Foundations',
    'AI Engineering',
    'Core concepts behind large language models: architecture, attention, tokenisation, embeddings, and context windows.'
  ),
  (
    'LLM Application Development',
    'AI Engineering',
    'Building production applications on top of LLMs: prompt engineering, the Anthropic API, RAG pipelines, and agent frameworks.'
  ),
  (
    'ML Modeling & Evaluation',
    'Data Science',
    'Rigorous model development: bias-variance analysis, cross-validation, classification metrics, and model selection.'
  ),
  (
    'MLOps & Deployment',
    'Data Science',
    'Taking models to production: containerisation, serving APIs, experiment tracking, versioning, and CI/CD.'
  )
ON CONFLICT (name) DO NOTHING;


-- ─────────────────────────────────────────────
-- TASKS — LLM Foundations
-- ─────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Understand the Transformer architecture (encoder-decoder, residual connections, layer norm)',
       'https://huggingface.co/learn/nlp-course/chapter1/4',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Foundations'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Understand the Transformer architecture (encoder-decoder, residual connections, layer norm)'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Deep-dive into attention mechanisms: scaled dot-product and multi-head attention',
       'https://jalammar.github.io/illustrated-transformer/',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Foundations'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Deep-dive into attention mechanisms: scaled dot-product and multi-head attention'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Learn tokenisation: BPE, WordPiece, and how vocabulary size affects model behaviour',
       'https://huggingface.co/learn/nlp-course/chapter2/4',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Foundations'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Learn tokenisation: BPE, WordPiece, and how vocabulary size affects model behaviour'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Explore word and sentence embeddings: semantic similarity, vector spaces, and dimensionality',
       'https://huggingface.co/learn/nlp-course/chapter2/2',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Foundations'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Explore word and sentence embeddings: semantic similarity, vector spaces, and dimensionality'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Understand context windows: token limits, positional encoding, and long-context strategies',
       'https://www.anthropic.com/research/long-context-windows',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Foundations'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Understand context windows: token limits, positional encoding, and long-context strategies'
      AND t.topic_id = lt.id
  );


-- ─────────────────────────────────────────────
-- TASKS — LLM Application Development
-- ─────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Master prompt engineering basics: zero-shot, few-shot, chain-of-thought, and system prompts',
       'https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Application Development'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Master prompt engineering basics: zero-shot, few-shot, chain-of-thought, and system prompts'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Use the Anthropic API (claude-sonnet-4-6): messages API, streaming, tool use, and prompt caching',
       'https://docs.anthropic.com/en/api/getting-started',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Application Development'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Use the Anthropic API (claude-sonnet-4-6): messages API, streaming, tool use, and prompt caching'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Survey LangChain and LlamaIndex: chains, agents, document loaders, and when to use each',
       'https://python.langchain.com/docs/introduction/',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Application Development'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Survey LangChain and LlamaIndex: chains, agents, document loaders, and when to use each'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Build a RAG pipeline: chunk documents, embed with a sentence transformer, retrieve with cosine similarity',
       'https://docs.llamaindex.ai/en/stable/getting_started/concepts/',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Application Development'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Build a RAG pipeline: chunk documents, embed with a sentence transformer, retrieve with cosine similarity'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Build a simple chatbot end-to-end: conversational memory, multi-turn context, and basic guardrails',
       'https://docs.anthropic.com/en/docs/build-with-claude/guides',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'LLM Application Development'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Build a simple chatbot end-to-end: conversational memory, multi-turn context, and basic guardrails'
      AND t.topic_id = lt.id
  );


-- ─────────────────────────────────────────────
-- TASKS — ML Modeling & Evaluation
-- ─────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Analyse bias-variance tradeoff: underfitting, overfitting, regularisation techniques',
       'https://scikit-learn.org/stable/auto_examples/model_selection/plot_underfitting_overfitting.html',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'ML Modeling & Evaluation'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Analyse bias-variance tradeoff: underfitting, overfitting, regularisation techniques'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Implement cross-validation: k-fold, stratified k-fold, time-series split, and nested CV',
       'https://scikit-learn.org/stable/modules/cross_validation.html',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'ML Modeling & Evaluation'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Implement cross-validation: k-fold, stratified k-fold, time-series split, and nested CV'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Calculate and interpret precision, recall, F1 score, and confusion matrices on imbalanced datasets',
       'https://scikit-learn.org/stable/modules/model_evaluation.html#classification-metrics',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'ML Modeling & Evaluation'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Calculate and interpret precision, recall, F1 score, and confusion matrices on imbalanced datasets'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Plot and interpret ROC curves and AUC: threshold selection and multi-class extension',
       'https://scikit-learn.org/stable/modules/model_evaluation.html#roc-metrics',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'ML Modeling & Evaluation'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Plot and interpret ROC curves and AUC: threshold selection and multi-class extension'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Apply model selection strategies: grid search, random search, Bayesian optimisation with Optuna',
       'https://optuna.readthedocs.io/en/stable/tutorial/10_key_features/003_efficient_optimization_algorithms.html',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'ML Modeling & Evaluation'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Apply model selection strategies: grid search, random search, Bayesian optimisation with Optuna'
      AND t.topic_id = lt.id
  );


-- ─────────────────────────────────────────────
-- TASKS — MLOps & Deployment
-- ─────────────────────────────────────────────

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Containerise a ML model with Docker: Dockerfile, COPY artefacts, multi-stage builds',
       'https://docs.docker.com/guides/use-case/ml/',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'MLOps & Deployment'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Containerise a ML model with Docker: Dockerfile, COPY artefacts, multi-stage builds'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Serve a model with FastAPI: prediction endpoint, Pydantic schemas, async inference, health check',
       'https://fastapi.tiangolo.com/tutorial/',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'MLOps & Deployment'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Serve a model with FastAPI: prediction endpoint, Pydantic schemas, async inference, health check'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Track experiments with MLflow: log parameters, metrics, artefacts, and compare runs in the UI',
       'https://mlflow.org/docs/latest/tracking.html',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'MLOps & Deployment'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Track experiments with MLflow: log parameters, metrics, artefacts, and compare runs in the UI'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Version models with MLflow Model Registry: stage transitions (Staging → Production), aliases',
       'https://mlflow.org/docs/latest/model-registry.html',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'MLOps & Deployment'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Version models with MLflow Model Registry: stage transitions (Staging → Production), aliases'
      AND t.topic_id = lt.id
  );

INSERT INTO learning_tasks (topic_id, title, resource_url, status, source_type)
SELECT lt.id,
       'Set up CI/CD for ML: GitHub Actions pipeline that trains, tests, and deploys on merge to main',
       'https://docs.github.com/en/actions/use-cases-and-examples/publishing-packages/publishing-docker-images',
       'todo', 'curriculum'
FROM learning_topics lt
WHERE lt.name = 'MLOps & Deployment'
  AND NOT EXISTS (
    SELECT 1 FROM learning_tasks t
    WHERE t.title = 'Set up CI/CD for ML: GitHub Actions pipeline that trains, tests, and deploys on merge to main'
      AND t.topic_id = lt.id
  );
