// AI provider calls for the report analysis. The key is entered in Settings (stored encrypted).
// Provider APIs are called server-side only; the key never reaches the browser.

export const PROVIDERS = {
  anthropic: { label: 'Anthropic (Claude)', models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'] },
  openai: { label: 'OpenAI', models: ['gpt-5', 'gpt-5-mini'] },
  gemini: { label: 'Google Gemini', models: ['gemini-2.5-pro', 'gemini-2.5-flash'] },
};

export const DEFAULT_PROMPT = 'Read all of this client\'s reports for the month. Write a 4–5 sentence summary of what we found, '
  + 'one key finding per report, and one recommended next move for next month. Plain English, no jargon, '
  + 'only figures that appear in the reports.';

// One prompt in, text out. Throws an Error with a readable message on failure.
export async function complete({ provider, model, key }, prompt, maxTokens = 800) {
  let res, body;
  if (provider === 'anthropic') {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
    });
    body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `Anthropic answered ${res.status}`);
    return (body.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim();
  }
  if (provider === 'openai') {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_completion_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
    });
    body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `OpenAI answered ${res.status}`);
    return String(body.choices?.[0]?.message?.content || '').trim();
  }
  if (provider === 'gemini') {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens } }),
    });
    body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `Gemini answered ${res.status}`);
    return (body.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  }
  throw new Error('Unknown AI provider.');
}
