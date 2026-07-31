# CV Manager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a paste-CV + paste-JD UI that streams a Claude-tailored CV back in real time, with a line-diff view and copy/download controls.

**Architecture:** `tailorCV` in `llm.js` is already a stub async generator — replace it with real Anthropic SDK streaming. The Express route `POST /api/cv/tailor` iterates the generator and writes SSE chunks (`data: <token>\n\n`). The React frontend consumes the stream via `fetch` + `ReadableStream`, appending tokens to Zustand `tailoredCv`. Line-diff is hand-rolled (split by `\n`, compare line-by-line) — no diff library needed.

**Tech Stack:** React 18 + Vite + Tailwind CSS + Zustand | Node.js + Express + Anthropic SDK (`claude-sonnet-4-6`) + PostgreSQL (`cv_versions` table)

---

## File Structure

| File | Action | Purpose |
|------|--------|---------|
| `backend/src/lib/llm.js` | Modify | Replace `tailorCV` stub with real Anthropic streaming generator |
| `backend/src/routes/cv.js` | Modify | Add `POST /tailor` SSE endpoint |
| `frontend/src/tabs/CVManager/index.jsx` | Rewrite | Full UI: two-panel input, streaming output, diff view, copy/download |

---

## Task 1: Wire `tailorCV` in `backend/src/lib/llm.js`

**Files:**
- Modify: `backend/src/lib/llm.js:113-118`

- [ ] **Step 1: Replace the `tailorCV` stub with a real streaming generator**

Replace the existing stub (lines 113–119):
```js
// old stub:
async function* tailorCV(cv, jd) {
  if (!cv || !jd) {
    throw new Error('tailorCV: cv and jd are required');
  }
  yield '[stub tailored CV — task #019b will wire the real Claude streaming call]\n';
  yield `CV length: ${cv.length} chars · JD length: ${jd.length} chars\n`;
}
```

With this real implementation:
```js
async function* tailorCV(rawCv, jd) {
  if (!rawCv || !jd) {
    throw new Error('tailorCV: rawCv and jd are required');
  }
  const cv = rawCv.trim().replace(/\n{3,}/g, '\n\n'); // strip excessive blank lines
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
```

- [ ] **Step 2: Verify the export is unchanged**

`tailorCV` is already exported in `module.exports` at the bottom of the file — no change needed there.

- [ ] **Step 3: Commit**
```bash
git add backend/src/lib/llm.js
git commit -m "feat(cv): wire real Anthropic streaming in tailorCV generator"
```

---

## Task 2: Add `POST /api/cv/tailor` SSE endpoint in `backend/src/routes/cv.js`

**Files:**
- Modify: `backend/src/routes/cv.js`

- [ ] **Step 1: Add the tailor route after the existing POST `/` route**

Add this route before `module.exports = router;`:
```js
const { tailorCV } = require('../lib/llm');

router.post('/tailor', async (req, res, next) => {
  const { raw_cv, jd_snippet } = req.body || {};
  if (!raw_cv || typeof raw_cv !== 'string' || !raw_cv.trim()) {
    return res.status(400).json({ error: 'raw_cv (non-empty string) is required' });
  }
  if (!jd_snippet || typeof jd_snippet !== 'string' || !jd_snippet.trim()) {
    return res.status(400).json({ error: 'jd_snippet (non-empty string) is required' });
  }

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  let fullText = '';

  try {
    for await (const token of tailorCV(raw_cv, jd_snippet)) {
      fullText += token;
      // Escape newlines so each SSE data field is a single line
      const escaped = token.replace(/\n/g, '\\n');
      res.write(`data: ${escaped}\n\n`);
    }

    // Persist completed tailored CV
    try {
      await query(
        `INSERT INTO cv_versions (raw_cv, tailored_cv, jd_snippet) VALUES ($1, $2, $3)`,
        [raw_cv.trim(), fullText, jd_snippet.slice(0, 3000)]
      );
    } catch (dbErr) {
      console.error('[cv/tailor] failed to persist cv_version:', dbErr.message);
      // Non-fatal — streaming already completed
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    console.error('[cv/tailor] streaming error:', err.message);
    res.write('data: [ERROR]\n\n');
    res.end();
  }
});
```

Note: `const { query } = require('../db');` is already at the top of the file. `tailorCV` require needs to be added at the top too — add it alongside the existing imports.

- [ ] **Step 2: Add `tailorCV` import at the top of the file**

Add after the existing requires at line 1–2:
```js
const { tailorCV } = require('../lib/llm');
```

- [ ] **Step 3: Manual smoke test (with server running)**
```bash
curl -s -N -X POST http://localhost:3001/api/cv/tailor \
  -H "Content-Type: application/json" \
  -d '{"raw_cv":"Software engineer with 5 years Python experience.","jd_snippet":"Looking for a Python developer"}' \
  | head -20
```
Expected: SSE lines like `data: Here is the tailored...\n\n` followed by `data: [DONE]\n\n`.

Test 400 validation:
```bash
curl -s -X POST http://localhost:3001/api/cv/tailor \
  -H "Content-Type: application/json" \
  -d '{"raw_cv":"","jd_snippet":"job"}' | jq
# Expected: {"error":"raw_cv (non-empty string) is required"}
```

- [ ] **Step 4: Commit**
```bash
git add backend/src/routes/cv.js
git commit -m "feat(cv): add POST /api/cv/tailor SSE streaming endpoint"
```

---

## Task 3: Rewrite `frontend/src/tabs/CVManager/index.jsx`

**Files:**
- Rewrite: `frontend/src/tabs/CVManager/index.jsx`

- [ ] **Step 1: Write the complete CVManager component**

```jsx
import { useRef, useState } from 'react';
import { useStore } from '../../store';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
const JD_MAX_CHARS = 3000;

function computeLineDiff(original, tailored) {
  const origLines = original.split('\n');
  const tailLines = tailored.split('\n');
  const maxLen = Math.max(origLines.length, tailLines.length);
  const result = [];
  for (let i = 0; i < maxLen; i++) {
    const o = origLines[i] ?? null;
    const t = tailLines[i] ?? null;
    if (o === t) {
      result.push({ type: 'same', text: t ?? '' });
    } else {
      if (o !== null) result.push({ type: 'removed', text: o });
      if (t !== null) result.push({ type: 'added', text: t });
    }
  }
  return result;
}

function DiffView({ original, tailored }) {
  const lines = computeLineDiff(original, tailored);
  return (
    <div className="rounded border border-slate-200 bg-white p-3 font-mono text-sm leading-relaxed overflow-auto max-h-[500px]">
      {lines.map((line, i) => (
        <div
          key={i}
          className={
            line.type === 'removed'
              ? 'bg-red-50 text-red-700 line-through'
              : line.type === 'added'
              ? 'bg-green-50 text-green-800'
              : 'text-slate-700'
          }
        >
          {line.text || ' '}
        </div>
      ))}
    </div>
  );
}

export default function CVManager() {
  const rawCv = useStore((s) => s.cv.rawCv);
  const tailoredCv = useStore((s) => s.cv.tailoredCv);
  const jdText = useStore((s) => s.cv.jdText);
  const isStreaming = useStore((s) => s.cv.isStreaming);
  const setRawCv = useStore((s) => s.setRawCv);
  const setTailoredCv = useStore((s) => s.setTailoredCv);
  const setJdText = useStore((s) => s.setJdText);
  const setIsStreaming = useStore((s) => s.setIsStreaming);

  const [outputTab, setOutputTab] = useState('raw'); // 'raw' | 'diff'
  const [copyLabel, setCopyLabel] = useState('Copy');
  const isMountedRef = useRef(true);
  const readerRef = useRef(null);

  // Cleanup on unmount
  const cleanupStream = () => {
    if (readerRef.current) {
      readerRef.current.cancel().catch(() => {});
      readerRef.current = null;
    }
  };

  // useEffect cleanup registered on mount
  // (React StrictMode will unmount/remount — cleanupStream handles that)
  const handleUnmount = () => {
    isMountedRef.current = false;
    cleanupStream();
  };

  // Attach cleanup via ref callback pattern (no useEffect needed for this simple case)
  // Instead, use a cleanup via the component's returned JSX ref — simplest is just cleanupStream in the button handler cancel path

  const handleTailor = async () => {
    if (!rawCv.trim() || !jdText.trim() || isStreaming) return;
    cleanupStream();
    setTailoredCv('');
    setIsStreaming(true);
    setOutputTab('raw');

    try {
      const res = await fetch(`${API_BASE}/api/cv/tailor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw_cv: rawCv, jd_snippet: jdText }),
      });

      if (!res.ok) {
        const { error } = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      readerRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop(); // keep incomplete chunk

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice('data: '.length);
          if (payload === '[DONE]') break;
          if (payload === '[ERROR]') throw new Error('Streaming error from server');
          // Unescape newlines
          const token = payload.replace(/\\n/g, '\n');
          if (isMountedRef.current) {
            setTailoredCv((prev) => prev + token);
          }
        }
      }
    } catch (err) {
      if (isMountedRef.current) {
        setTailoredCv(`[Error: ${err.message}]`);
      }
    } finally {
      readerRef.current = null;
      if (isMountedRef.current) {
        setIsStreaming(false);
      }
    }
  };

  const handleCopy = async () => {
    if (!tailoredCv || isStreaming) return;
    await navigator.clipboard.writeText(tailoredCv);
    setCopyLabel('Copied!');
    setTimeout(() => setCopyLabel('Copy'), 2000);
  };

  const handleDownload = () => {
    if (!tailoredCv || isStreaming) return;
    const blob = new Blob([tailoredCv], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tailored-cv.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const canTailor = rawCv.trim().length > 0 && jdText.trim().length > 0 && !isStreaming;
  const hasOutput = tailoredCv.length > 0;

  return (
    <section
      className="mx-auto max-w-7xl px-4 py-6"
      ref={(el) => {
        if (!el) handleUnmount();
      }}
    >
      <h2 className="text-2xl font-semibold">CV Manager</h2>
      <p className="mt-1 text-sm text-slate-500">
        Paste your CV and job description, then let Claude tailor it in real time.
      </p>

      {/* Input panels */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Your CV
          </label>
          <textarea
            className="h-64 w-full rounded border border-slate-200 bg-white p-3 font-mono text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-400"
            placeholder="Paste your CV here…"
            value={rawCv}
            onChange={(e) => setRawCv(e.target.value)}
            disabled={isStreaming}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center justify-between text-sm font-medium text-slate-700">
            <span>Job Description</span>
            <span
              className={`text-xs ${
                jdText.length > JD_MAX_CHARS * 0.9 ? 'text-amber-600' : 'text-slate-400'
              }`}
            >
              {jdText.length}/{JD_MAX_CHARS}
            </span>
          </label>
          <textarea
            className="h-64 w-full rounded border border-slate-200 bg-white p-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-400"
            placeholder="Paste the job description here… (capped at 3,000 chars)"
            value={jdText}
            onChange={(e) => setJdText(e.target.value.slice(0, JD_MAX_CHARS))}
            disabled={isStreaming}
          />
        </div>
      </div>

      {/* Action button */}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={handleTailor}
          disabled={!canTailor}
          className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isStreaming ? 'Tailoring…' : 'Tailor CV with Claude'}
        </button>
        {isStreaming && (
          <span className="text-xs text-slate-400">
            Streaming — this takes ~15–30 seconds
          </span>
        )}
      </div>

      {/* Output */}
      {hasOutput && (
        <div className="mt-8">
          {/* Output tabs */}
          <div className="flex items-center justify-between border-b border-slate-200">
            <div className="flex gap-2">
              {['raw', 'diff'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  disabled={tab === 'diff' && isStreaming}
                  onClick={() => setOutputTab(tab)}
                  className={[
                    'px-3 py-2 text-sm transition-colors capitalize',
                    outputTab === tab
                      ? 'border-b-2 border-slate-900 font-bold text-slate-900'
                      : 'text-slate-500 hover:text-slate-800',
                    tab === 'diff' && isStreaming ? 'opacity-40 cursor-not-allowed' : '',
                  ].join(' ')}
                >
                  {tab === 'diff' ? 'Diff View' : 'Raw Output'}
                </button>
              ))}
            </div>
            {/* Action buttons */}
            <div className="flex gap-2 pb-1">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!hasOutput || isStreaming}
                className="rounded border border-slate-200 px-3 py-1 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                {copyLabel}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!hasOutput || isStreaming}
                className="rounded border border-slate-200 px-3 py-1 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                Download .txt
              </button>
            </div>
          </div>

          <div className="mt-4">
            {outputTab === 'raw' ? (
              <pre className="max-h-[500px] overflow-auto rounded border border-slate-200 bg-white p-4 font-mono text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                {tailoredCv}
                {isStreaming && (
                  <span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-blue-500 align-text-bottom" />
                )}
              </pre>
            ) : (
              <DiffView original={rawCv} tailored={tailoredCv} />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 2: Verify `setTailoredCv` accepts a function updater**

The Zustand `setTailoredCv` action in `frontend/src/store/index.js` currently is:
```js
setTailoredCv: (tailoredCv) =>
  set((state) => ({ cv: { ...state.cv, tailoredCv } })),
```
This does NOT support functional updates (passing `(prev) => prev + token`). Fix the store action:
```js
setTailoredCv: (tailoredCvOrFn) =>
  set((state) => ({
    cv: {
      ...state.cv,
      tailoredCv:
        typeof tailoredCvOrFn === 'function'
          ? tailoredCvOrFn(state.cv.tailoredCv)
          : tailoredCvOrFn,
    },
  })),
```

- [ ] **Step 3: Verify the component builds**
```bash
npm run build --prefix frontend
# Expected: zero errors, zero warnings
```

- [ ] **Step 4: Commit**
```bash
git add frontend/src/tabs/CVManager/index.jsx frontend/src/store/index.js
git commit -m "feat(cv): CV Manager UI with streaming, diff view, copy, download"
```

---

## Self-Review

**Spec coverage:**
- #019a (paste CV + JD UI) — Task 3 two-panel grid ✓
- #019b (Claude streaming) — Task 1 tailorCV + Task 2 SSE route + Task 3 ReadableStream consumer ✓
- #019c (diff view) — Task 3 `DiffView` + `computeLineDiff` ✓
- #019d (copy + download) — Task 3 copy/download buttons ✓

**Placeholder scan:** No TBD, no "add appropriate handling". All code is complete.

**Gotchas respected:**
- `claude-sonnet-4-6` used in `CLAUDE_MODEL` constant ✓
- JD capped at 3000 chars both in UI and server-side in `tailorCV` ✓
- `isMounted` guard via `isMountedRef` ✓
- `readerRef.cancel()` on unmount ✓
- API key stays backend-only ✓
- SSE newline escaping: `\n` → `\\n` on write, `\\n` → `\n` on read ✓
- Zustand `setTailoredCv` needs functional update support — fixed in Step 2 ✓
