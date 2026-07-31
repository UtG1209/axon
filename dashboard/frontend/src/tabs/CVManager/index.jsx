import { useEffect, useRef, useState } from 'react';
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
          {line.text || ' '}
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

  const [outputTab, setOutputTab] = useState('raw');
  const [copyLabel, setCopyLabel] = useState('Copy');
  const [parseState, setParseState] = useState({ loading: false, error: null, fileName: null });
  const isMountedRef = useRef(true);
  const readerRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (readerRef.current) {
        readerRef.current.cancel().catch(() => {});
        readerRef.current = null;
      }
    };
  }, []);

  const handlePdfUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseState({ loading: true, error: null, fileName: file.name });
    setRawCv('');

    const formData = new FormData();
    formData.append('pdf', file);

    try {
      const res = await fetch(`${API_BASE}/api/cv/parse`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setRawCv(data.text);
      setParseState({ loading: false, error: null, fileName: file.name });
    } catch (err) {
      setParseState({ loading: false, error: err.message, fileName: file.name });
      // Reset file input so the same file can be re-selected
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTailor = async () => {
    if (!rawCv.trim() || !jdText.trim() || isStreaming) return;
    if (readerRef.current) {
      readerRef.current.cancel().catch(() => {});
      readerRef.current = null;
    }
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
        buffer = parts.pop();

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice('data: '.length);
          if (payload === '[DONE]') break;
          if (payload === '[ERROR]') throw new Error('Streaming error from server');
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
    <section className="mx-auto max-w-7xl px-4 py-6">
      <h2 className="text-2xl font-semibold">CV Manager</h2>
      <p className="mt-1 text-sm text-slate-500">
        Upload your CV as a PDF, paste a job description, and let Claude tailor it in real time.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Left: PDF upload + extracted text */}
        <div className="flex flex-col gap-3">
          {/* Upload zone */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Upload CV (PDF)
            </label>
            <label
              className={[
                'flex cursor-pointer flex-col items-center justify-center gap-1 rounded border-2 border-dashed px-4 py-6 transition',
                parseState.loading
                  ? 'border-slate-300 bg-slate-50 cursor-wait'
                  : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50',
              ].join(' ')}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="sr-only"
                onChange={handlePdfUpload}
                disabled={parseState.loading || isStreaming}
              />
              {parseState.loading ? (
                <span className="text-sm text-slate-500">Parsing PDF…</span>
              ) : parseState.fileName && !parseState.error ? (
                <>
                  <span className="text-sm font-medium text-green-700">{parseState.fileName}</span>
                  <span className="text-xs text-slate-400">Click to replace</span>
                </>
              ) : (
                <>
                  <span className="text-sm text-slate-600">Click to upload PDF</span>
                  <span className="text-xs text-slate-400">Max 10 MB</span>
                </>
              )}
            </label>
            {parseState.error && (
              <p className="mt-1 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {parseState.error}
              </p>
            )}
          </div>

          {/* Extracted text — editable so user can fix any parsing issues */}
          <div className="flex flex-col gap-1">
            <label className="flex items-center justify-between text-sm font-medium text-slate-700">
              <span>Extracted CV Text</span>
              {rawCv && (
                <span className="text-xs font-normal text-slate-400">
                  {rawCv.split(/\s+/).filter(Boolean).length} words — edit if needed
                </span>
              )}
            </label>
            <textarea
              className="h-64 w-full rounded border border-slate-200 bg-white p-3 font-mono text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-400"
              placeholder="Extracted text will appear here after upload. You can also paste text directly."
              value={rawCv}
              onChange={(e) => setRawCv(e.target.value)}
              disabled={isStreaming}
            />
          </div>
        </div>

        {/* Right: JD input */}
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

      {/* Tailor button */}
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
          <span className="text-xs text-slate-400">Streaming — this takes ~15–30 seconds</span>
        )}
      </div>

      {/* Output */}
      {hasOutput && (
        <div className="mt-8">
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
