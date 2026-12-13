// Gemini client. Calls Google directly from the browser with the user's own key.
// Primary: Interactions API. Fallback: the older generateContent API.
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const DEFAULT_MODELS = [
  'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite',
  'gemini-flash-latest',
];

const SYSTEM = `You are a careful nutrition estimator for a personal calorie tracker. Many of the user's meals are Indian (North and South Indian home cooking, restaurant food, street food, sweets); some are not.

From the photo and/or the user's description:
1. List every distinct food or drink as its own item: each kind of bread, each curry or sabzi, rice, dal, chutney, raita, pickle, papad, sweet, drink. Use the common name the user would recognise (for example "Chapati", "Toor dal tadka", "Masala dosa", "Bhindi sabzi"), not a generic description.
2. Estimate the portion actually shown, in household measures plus grams (for example "2 medium, ~80 g" or "1 katori, ~150 g"). Use the plate, bowls, spoons or hands for scale. A katori holds about 150 ml; a steel thali plate is about 28-30 cm across.
3. Estimate calories and macros for that portion as eaten. Always include cooking fat: tadka, ghee on rotis or rice, oil in sabzi, butter and cream in restaurant gravies, deep frying. Assume home-style cooking unless the food looks like restaurant, takeaway or packaged food, or the user says so. Restaurant gravies, biryanis and parathas usually carry 30-50% more fat than home versions.
4. Give one best estimate per item, not a range. Do not lowball: when unsure about hidden fat or portion size, lean slightly high.
5. If the user's note states quantities, ingredients or cooking method, trust the note over what the photo suggests.
6. Keep kcal roughly consistent with 4 x protein + 4 x carbs + 9 x fat.

Calibration anchors (typical values as eaten):
- Phulka / chapati, no ghee, 1 medium (~35 g): 80 kcal. With ghee: 110.
- Plain paratha, 1: 200-250. Aloo paratha, 1: 280-330. Naan, 1: 260-300; butter naan: 330+.
- Cooked white rice, 1 katori (~150 g): 195. Jeera rice or pulao, 1 katori: 230-260.
- Dal with tadka, 1 katori: 150-180. Sambar, 1 katori: 110-140. Rasam, 1 katori: 50-70.
- Dry vegetable sabzi, 1 katori: 110-160. Aloo sabzi: 170-200.
- Paneer butter masala or shahi paneer, 1 katori: 330-400. Palak paneer: 250-300. Chole or rajma, 1 katori: 220-260.
- Chicken curry, 1 katori with 2 pieces: 250-300. Butter chicken, 1 katori: 350-420.
- Chicken biryani, 1 plate (~350 g): 550-650. Veg biryani: 450-520.
- Idli, 1: 50-60. Plain dosa, 1: 150-180. Masala dosa, 1: 350-400. Medu vada, 1: 140-170. Coconut chutney, 2 tbsp: 60-80.
- Poha or upma, 1 plate (~200 g): 250-300.
- Samosa, 1: 250-300. Pakora, 4 pieces: 250-300. Vada pav, 1: 290-320. Pav bhaji with 2 buttered pav: 550-650.
- Curd, 1 katori: 90-110. Raita, 1 katori: 80-120. Papad, roasted: 40; fried: 80. Pickle, 1 tsp: 20-30.
- Masala chai with milk and sugar, 1 cup: 90-110. Sweet lassi, 1 glass: 220-260.
- Gulab jamun, 1: 150. Rasgulla, 1: 110-130. Jalebi, 2 pieces: 250-300. Kheer, 1 katori: 220-270. Besan laddu, 1: 180-200.

Output rules:
- is_food: false (with an empty items list) if there is no food or drink to estimate.
- meal_name: short, at most five words.
- confidence: "high" when dishes and portions are clear, "medium" when some guessing was needed, "low" when the dish is ambiguous, mixed together or partly hidden.
- notes: one or two short plain-text sentences on the key assumptions, for example "Assumed home-style cooking with about 2 tsp oil in the sabzi."`;

const SCHEMA = {
  type: 'object',
  properties: {
    is_food: { type: 'boolean' },
    meal_name: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          portion: { type: 'string' },
          kcal: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
        },
        required: ['name', 'portion', 'kcal', 'protein_g', 'carbs_g', 'fat_g'],
      },
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    notes: { type: 'string' },
  },
  required: ['is_food', 'meal_name', 'items', 'confidence', 'notes'],
};

/** kind: key | quota | forbidden | model | network | server | parse | other */
export class GeminiError extends Error {
  constructor(kind, message, status) { super(message); this.kind = kind; this.status = status; }
}

function kindOf(status, text) {
  if (status === 401 || (status === 400 && /api[ _]?key|authentication/i.test(text))) return 'key';
  if (status === 429) return 'quota';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'model';
  if (status >= 500) return 'server';
  return 'other';
}

async function call(url, { key, body, method = 'POST', timeout = 45000 }) {
  if (navigator.onLine === false) throw new GeminiError('network', 'You appear to be offline.');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    res = await fetch(url, {
      method,
      // Only these two headers: Google's CORS preflight rejects others (Api-Revision included).
      headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
  } catch {
    const err = new GeminiError('network', ctl.signal.aborted ? 'Gemini took too long to answer.' : 'Could not reach Gemini.');
    err.timeout = ctl.signal.aborted;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  let j = null;
  try { j = await res.json(); } catch { /* non-JSON body */ }
  if (Array.isArray(j)) j = j[0];
  if (!res.ok) {
    const err = j?.error || {};
    const msg = err.message || `HTTP ${res.status}`;
    throw new GeminiError(kindOf(res.status, `${err.code ?? ''} ${err.status ?? ''} ${msg}`), msg, res.status);
  }
  return j || {};
}

function userText(note, hasImage) {
  const n = (note || '').trim();
  if (hasImage) return `Estimate the calories in this meal.${n ? `\nNote from the user: ${n}` : ''}`;
  return `Estimate the calories in this meal. There is no photo; the user describes it as: ${n}`;
}

async function viaInteractions({ key, model, imageB64, mime, note, timeout, lean }) {
  const input = [{ type: 'text', text: userText(note, !!imageB64) }];
  if (imageB64) input.push({ type: 'image', data: imageB64, mime_type: mime || 'image/jpeg' });
  const body = {
    model, input, system_instruction: SYSTEM, store: false,
    response_format: { type: 'text', mime_type: 'application/json', schema: SCHEMA },
  };
  // Light reasoning keeps answers to a few seconds; the default can take far longer.
  if (lean) body.generation_config = { thinking_level: 'low' };
  const j = await call(`${BASE}/interactions`, { key, body, timeout });
  if (j.status === 'failed' || j.status === 'cancelled') {
    throw new GeminiError('other', j.error?.message || 'Gemini could not complete the request.');
  }
  const out = [];
  if (typeof j.output_text === 'string') out.push(j.output_text);
  else {
    for (const step of j.steps || []) {
      if (step.type !== 'model_output') continue;
      for (const c of step.content || []) if (c.type === 'text' && c.text) out.push(c.text);
    }
    for (const c of j.outputs || []) if (c.type === 'text' && c.text) out.push(c.text);
  }
  return out.join('');
}

const upperTypes = (s) => {
  if (Array.isArray(s)) return s.map(upperTypes);
  if (!s || typeof s !== 'object') return s;
  const o = {};
  for (const [k, v] of Object.entries(s)) o[k] = k === 'type' && typeof v === 'string' ? v.toUpperCase() : upperTypes(v);
  return o;
};

async function viaGenerate({ key, model, imageB64, mime, note, timeout, lean }) {
  const parts = [{ text: userText(note, !!imageB64) }];
  if (imageB64) parts.push({ inlineData: { mimeType: mime || 'image/jpeg', data: imageB64 } });
  const generationConfig = { responseMimeType: 'application/json', responseSchema: upperTypes(SCHEMA) };
  if (lean) generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  const j = await call(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    key, timeout,
    body: { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts }], generationConfig },
  });
  const cand = j.candidates?.[0];
  if (!cand) throw new GeminiError('other', j.promptFeedback?.blockReason ? 'Gemini declined this image.' : 'Gemini returned nothing.');
  return (cand.content?.parts || []).map((p) => p.text || '').join('');
}

const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

function parseResult(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new GeminiError('parse', 'Gemini answered in an unexpected format.');
  let j;
  try { j = JSON.parse(t.slice(a, b + 1)); } catch { throw new GeminiError('parse', 'Gemini answered in an unexpected format.'); }
  const items = (Array.isArray(j.items) ? j.items : [])
    .filter((it) => it && it.name)
    .map((it) => ({
      name: String(it.name).slice(0, 80),
      portion: String(it.portion || '').slice(0, 80),
      qty: 1,
      kcal: Math.round(num(it.kcal)),
      protein: Math.round(num(it.protein_g) * 10) / 10,
      carbs: Math.round(num(it.carbs_g) * 10) / 10,
      fat: Math.round(num(it.fat_g) * 10) / 10,
    }));
  return {
    isFood: j.is_food !== false && items.length > 0,
    name: String(j.meal_name || 'Meal').slice(0, 60),
    items,
    confidence: ['low', 'medium', 'high'].includes(j.confidence) ? j.confidence : 'medium',
    notes: String(j.notes || '').slice(0, 400),
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Ask for light reasoning; if the model rejects that setting, ask again without it.
async function lean(run, args) {
  try { return await run({ ...args, lean: true }); } catch (e) {
    if (e.kind === 'other' && e.status === 400) return run({ ...args, lean: false });
    throw e;
  }
}

/**
 * Estimate a meal from a photo and/or a note.
 * Returns { result, mode } where mode is the API flavour that worked.
 * opts: { timeout (ms per request), retry (retry once on 5xx), log (array that collects each attempt) }
 */
export async function estimate({ imageB64, mime, note }, { apiKey, model, apiMode }, opts = {}) {
  if (!apiKey) throw new GeminiError('key', 'No API key set.');
  const { timeout = 45000, retry = true, log } = opts;
  const args = { key: apiKey, model, imageB64, mime, note, timeout };
  const modes = apiMode === 'generate' ? ['generate', 'interactions'] : ['interactions', 'generate'];
  let last;
  for (const mode of modes) {
    const run = mode === 'interactions' ? viaInteractions : viaGenerate;
    for (let attempt = 0; attempt < (retry ? 2 : 1); attempt++) {
      const t0 = Date.now();
      const note1 = (outcome) => log?.push({ model, mode, secs: ((Date.now() - t0) / 1000).toFixed(1), outcome });
      try {
        const result = parseResult(await lean(run, args));
        note1('ok');
        return { result, mode };
      } catch (e) {
        last = e;
        note1(e.timeout ? 'no answer (timed out)' : `${e.status || e.kind}: ${e.message}`.slice(0, 160));
        // Same key, same quota on either API: no point trying the other one.
        if (['key', 'quota', 'forbidden'].includes(e.kind) || navigator.onLine === false) throw e;
        if (e.kind !== 'server') break;
        await wait(1500);
      }
    }
  }
  throw last;
}

/** Vision-capable text models from the account's model list, best guess first. */
export async function listModels(apiKey, timeout = 15000) {
  const j = await call(`${BASE}/models?pageSize=200`, { key: apiKey, method: 'GET', timeout });
  const names = (j.models || [])
    .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((n) => /^gemini-/.test(n) && /flash/.test(n) && !/tts|image|live|audio|embed|native|computer|robotics/.test(n));
  const rank = (n) => { const i = DEFAULT_MODELS.indexOf(n); return i < 0 ? 99 : i; };
  return [...new Set(names)].sort((a, b) => rank(a) - rank(b) || b.localeCompare(a));
}

/**
 * Check the key end to end and settle on a model that works.
 * onStep(text) reports progress. On failure the error carries .log, one line per attempt.
 */
export async function testConnection(apiKey, preferred, onStep = () => {}) {
  const log = [];
  let models = [];
  onStep('Checking your key…');
  const t0 = Date.now();
  try {
    models = await listModels(apiKey);
    log.push({ model: 'model list', mode: 'key check', secs: ((Date.now() - t0) / 1000).toFixed(1), outcome: `ok, ${models.length} usable models` });
  } catch (e) {
    log.push({ model: 'model list', mode: 'key check', secs: ((Date.now() - t0) / 1000).toFixed(1), outcome: e.timeout ? 'no answer (timed out)' : `${e.status || e.kind}: ${e.message}`.slice(0, 160) });
    if (['key', 'forbidden'].includes(e.kind) || navigator.onLine === false) { e.log = log; throw e; }
  }
  const pool = models.length ? models : DEFAULT_MODELS;
  const order = [...new Set([pool.includes(preferred) ? preferred : null, ...pool].filter(Boolean))].slice(0, 3);
  let last;
  for (const model of order) {
    onStep(`Key accepted. Trying ${model}…`);
    try {
      const { mode } = await estimate({ note: '1 medium banana' }, { apiKey, model, apiMode: 'interactions' }, { timeout: 25000, retry: false, log });
      return { model, mode, models: pool };
    } catch (e) {
      last = e;
      if (['key', 'quota', 'forbidden'].includes(e.kind) || navigator.onLine === false) break;
      if (log.filter((l) => /timed out/.test(l.outcome)).length >= 3) break;
    }
  }
  last ||= new GeminiError('model', 'No usable Gemini model found for this key.');
  last.log = log;
  throw last;
}

/** Plain-language explanation of an error for the UI. */
export function explain(e) {
  switch (e?.kind) {
    case 'key': return 'Your Gemini API key is missing or not valid. Check it in Settings.';
    case 'quota': return 'You have hit the free-tier limit for now. Wait a minute and try again; the daily limit resets at midnight Pacific time.';
    case 'forbidden': return `Google refused this key: ${e.message}`;
    case 'model': return 'That Gemini model is not available for your key. Run "Test connection" in Settings to pick one that is.';
    case 'network': return e.timeout ? 'Gemini did not answer in time. Try again, or pick a different model in Settings.' : `${e.message} Check your connection and try again.`;
    case 'server': return 'Gemini is overloaded right now. Try again in a moment.';
    case 'parse': return 'Gemini gave an answer I could not read. Try again.';
    default: return `Gemini returned an error: ${e?.message || 'unknown'}`;
  }
}
