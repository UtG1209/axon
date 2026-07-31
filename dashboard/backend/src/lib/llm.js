const Groq = require('groq-sdk');
const Anthropic = require('@anthropic-ai/sdk');

const GROQ_MODEL = 'llama-3.1-8b-instant';
const CLAUDE_MODEL = 'claude-sonnet-4-6';

const VALID_CATEGORIES = ['models', 'products', 'developments', 'research', 'funding'];

let _groq = null;
let _anthropic = null;

function getGroq() {
  if (_groq) return _groq;
  if (!process.env.GROQ_API_KEY) {
    throw new Error('GROQ_API_KEY is not set in .env');
  }
  _groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return _groq;
}

function getAnthropic() {
  if (_anthropic) return _anthropic;
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not set in .env');
  }
  _anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return _anthropic;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retry a Groq call up to `retries` times on 429, waiting retryMs between attempts.
async function groqWithRetry(fn, fallback, label, retries = 3, retryMs = 2500) {
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      const is429 = err?.status === 429 || (err?.message && err.message.includes('429'));
      if (is429 && i < retries) {
        console.warn(`[llm.${label}] 429 rate limit — waiting ${retryMs}ms then retrying (attempt ${i + 1}/${retries})`);
        await sleep(retryMs);
        continue;
      }
      console.error(`[llm.${label}] Groq call failed, using fallback:`, err.message);
      return fallback;
    }
  }
  return fallback;
}

/**
 * Single Groq call that returns both category and summary.
 * One request per article instead of two — stays within the 30 RPM free-tier limit.
 * Returns { category, summary }.
 */
async function enrichArticle(title, description) {
  if (!title || typeof title !== 'string') {
    throw new Error('enrichArticle: title (string) is required');
  }
  const safeDesc = typeof description === 'string' ? description : '';
  const fallback = { category: 'developments', summary: title };

  const prompt = [
    'You are processing an AI news article. Return a JSON object with exactly two fields:',
    '{"category": "<models|products|developments|research|funding>", "summary": "<one sentence, max 25 words>"}',
    '',
    'Category rules:',
    '- models: new AI model releases, updates, benchmarks, capability announcements',
    '- products: product launches, feature releases, app updates, integrations, APIs',
    '- developments: company news, strategy, partnerships, hiring, leadership',
    '- research: papers, technical blog posts, breakthroughs, datasets',
    '- funding: investment rounds, valuations, acquisitions, IPOs',
    '',
    'Summary rules: one plain-English sentence, max 25 words, specific, no fluff.',
    '',
    `Title: ${title}`,
    `Description: ${safeDesc}`,
    '',
    'Respond with JSON only.',
  ].join('\n');

  return groqWithRetry(async () => {
    const groq = getGroq();
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0,
      max_tokens: 80,
      response_format: { type: 'json_object' },
    });
    const raw = completion?.choices?.[0]?.message?.content ?? '';
    const parsed = JSON.parse(raw);
    const cat = String(parsed.category || '').toLowerCase().trim();
    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : title;
    return {
      category: VALID_CATEGORIES.includes(cat) ? cat : 'developments',
      summary: summary || title,
    };
  }, fallback, 'enrichArticle');
}

// Keep individual exports for backward compatibility with any future callers.
async function classifyArticle(title, description) {
  const { category } = await enrichArticle(title, description);
  return category;
}

async function summarizeArticle(title, description) {
  const { summary } = await enrichArticle(title, description);
  return summary;
}

async function* tailorCV(rawCv, jd) {
  if (!rawCv || !jd) {
    throw new Error('tailorCV: rawCv and jd are required');
  }
  const cv = rawCv.trim().replace(/\n{3,}/g, '\n\n');
  const jdCapped = jd.slice(0, 3000);

  const anthropic = getAnthropic();
  const stream = anthropic.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `You are an expert CV writer. Rewrite the CV below to be a strong match for the job description provided. Keep the same factual information but adjust emphasis, wording, and ordering to highlight the most relevant experience and skills. Preserve the original formatting structure.\n\n---\n\n## JOB DESCRIPTION\n${jdCapped}\n\n---\n\n## ORIGINAL CV\n${cv}\n\n---\n\nOutput the tailored CV only, no preamble or commentary.`,
          },
        ],
      },
    ],
  });

  for await (const chunk of stream) {
    if (
      chunk.type === 'content_block_delta' &&
      chunk.delta?.type === 'text_delta' &&
      typeof chunk.delta.text === 'string'
    ) {
      yield chunk.delta.text;
    }
  }
}

module.exports = {
  GROQ_MODEL,
  CLAUDE_MODEL,
  VALID_CATEGORIES,
  getGroq,
  getAnthropic,
  enrichArticle,
  summarizeArticle,
  classifyArticle,
  tailorCV,
};
