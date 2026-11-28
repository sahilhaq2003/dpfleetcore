/**
 * Local LLM benchmark for SMS extraction (MDP §3 "do not assume a model is accurate without benchmarking").
 *
 *   OLLAMA_BASE_URL=http://localhost:11434 node services/local-ai/benchmark.ts qwen2.5:7b-instruct mistral:7b-instruct
 *
 * For each model and each fixture it runs: rule engine → Ollama structured output → guarded merge,
 * and reports schema-valid rate, grounded rate, fields filled, hallucinations rejected, and latency.
 * STATUS: written, not executed — no Ollama instance was available in the build session.
 */
import { readFileSync } from 'node:fs';
import { extractSms } from '../../packages/shared/src/sms/extract.ts';
import { buildLlmMessages, LLM_JSON_SCHEMA, mergeLlmOutput, validateLlmOutput } from '../../packages/shared/src/sms/llm-merge.ts';

const base = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
const models = process.argv.slice(2);
if (!models.length) {
  console.error('usage: node services/local-ai/benchmark.ts <model> [model...]');
  process.exit(2);
}
const fixtures = JSON.parse(readFileSync(new URL('../../packages/shared/test/fixtures/sms-examples.json', import.meta.url), 'utf8')) as Record<string, string>;

for (const model of models) {
  let valid = 0, filled = 0, rejected = 0, total = 0;
  const latencies: number[] = [];
  for (const [name, sms] of Object.entries(fixtures)) {
    total++;
    const t0 = performance.now();
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: buildLlmMessages(sms), format: LLM_JSON_SCHEMA, stream: false, options: { temperature: 0 } }),
      signal: AbortSignal.timeout(Number(process.env.AI_REQUEST_TIMEOUT_MS ?? 60000)),
    });
    latencies.push(performance.now() - t0);
    if (!res.ok) { console.log(model, name, 'HTTP', res.status); continue; }
    const body = (await res.json()) as { message?: { content?: string } };
    let parsed: unknown = null;
    try { parsed = JSON.parse(body.message?.content ?? ''); } catch { /* counted as invalid */ }
    const out = validateLlmOutput(parsed);
    if (!out) { console.log(model, name, 'INVALID_SCHEMA'); continue; }
    valid++;
    const { draft, rejected: rej } = mergeLlmOutput(extractSms(sms), out);
    filled += Object.values(draft).filter((v) => v && typeof v === 'object' && 'source' in v && (v as { source: string }).source === 'llm').length;
    rejected += rej.length;
    console.log(model, name, { filled: draft, rejected: rej });
  }
  latencies.sort((a, b) => a - b);
  console.table({ model, schemaValid: `${valid}/${total}`, llmFilledFields: filled, rejectedNotGroundedOrAlreadySet: rejected, p50ms: Math.round(latencies[Math.floor(latencies.length / 2)] ?? 0) });
}
