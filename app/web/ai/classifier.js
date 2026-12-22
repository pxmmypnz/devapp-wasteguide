/* In-browser classifier: MobileCLIP-S0 zero-shot over the text prompts in config.json,
   plus nearest-neighbour matching against examples staff have taught. Runs fully offline. */
// The vendored transformers.js (v3.7.1), its WASM runtime and the MobileCLIP model live in public/vendor and are served
// as-is, not bundled by Vite. A dynamic import that Vite leaves alone loads the same file the page always used.
// It must be a full URL: the Vite dev server rewrites imports starting with '/' (adds ?import) and then refuses public files.
const TRANSFORMERS_URL = '/vendor/transformers/transformers.min.js';
let RawImage;
async function loadTransformers() {
  const T = await import(/* @vite-ignore */ new URL(TRANSFORMERS_URL, location.href).href);
  T.env.allowRemoteModels = false;
  T.env.allowLocalModels = true;
  T.env.localModelPath = '/vendor/models/';
  T.env.backends.onnx.wasm.wasmPaths = '/vendor/transformers/';
  RawImage = T.RawImage;
  return T;
}

const NONE = '_none';
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const norm = v => { const n = Math.sqrt(dot(v, v)) || 1; return Float32Array.from(v, x => x / n); };

export async function createClassifier(cfg) {
  const { AutoTokenizer, CLIPTextModelWithProjection, AutoProcessor, CLIPVisionModelWithProjection } = await loadTransformers();
  const id = cfg.model;
  const [tokenizer, textModel, processor, visionModel] = await Promise.all([
    AutoTokenizer.from_pretrained(id),
    CLIPTextModelWithProjection.from_pretrained(id, { dtype: 'q8' }),
    AutoProcessor.from_pretrained(id),
    CLIPVisionModelWithProjection.from_pretrained(id, { dtype: 'fp32' })
  ]);

  // Text side: one embedding per prompt, computed once.
  const prompts = [], owner = [];
  for (const [key, it] of Object.entries(cfg.items)) for (const p of it.prompts || []) { prompts.push('a photo of ' + p); owner.push(key); }
  for (const p of cfg.background_prompts || []) { prompts.push('a photo of ' + p); owner.push(NONE); }
  // Bin prompts (config.bins[].check_prompts) go in the same text pass, for the "is this the right bin?" photo.
  const binOwner = [], binTexts = [];
  for (const [key, b] of Object.entries(cfg.bins)) for (const p of b.check_prompts || []) { binTexts.push('a photo of ' + p); binOwner.push(key); }
  const { text_embeds } = await textModel(tokenizer([...prompts, ...binTexts], { padding: 'max_length', truncation: true }));
  const all = text_embeds.normalize().tolist().map(r => Float32Array.from(r));
  const T = all.slice(0, prompts.length), TB = all.slice(prompts.length);
  await textModel.dispose?.();

  let examples = [];
  const work = document.createElement('canvas');

  /** Draw a source (video/image) into the work canvas. crop: fraction of the short side, centred. */
  function grab(src, crop = 1) {
    const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    const side = Math.min(w, h) * crop, sx = (w - side) / 2, sy = (h - side) / 2;
    work.width = work.height = 320;
    work.getContext('2d', { willReadFrequently: true }).drawImage(src, sx, sy, side, side, 0, 0, 320, 320);
    return work;
  }

  async function embed(canvas) {
    const img = RawImage.fromCanvas(canvas);
    const { image_embeds } = await visionModel(await processor(img));
    return Float32Array.from(image_embeds.normalize().tolist()[0]);
  }

  function score(v) {
    const logits = T.map(t => 100 * dot(t, v));
    const m = Math.max(...logits), ex = logits.map(l => Math.exp(l - m)), Z = ex.reduce((a, b) => a + b, 0);
    const per = {}, bestPrompt = {};
    ex.forEach((e, i) => {
      const k = owner[i], p = e / Z;
      per[k] = (per[k] || 0) + p;
      if (!bestPrompt[k] || p > bestPrompt[k].p) bestPrompt[k] = { p, text: prompts[i].slice(11) };
    });
    const none = per[NONE] || 0; delete per[NONE];
    const ranked = Object.entries(per).map(([item, p]) => ({ item, p, label: bestPrompt[item].text })).sort((a, b) => b.p - a.p);
    let best = ranked[0] && ranked[0].p > none ? { ...ranked[0] } : null;

    // Taught examples win when the object is very close to one staff confirmed.
    let taught = null;
    for (const e of examples) { const s = dot(e.v, v); if (!taught || s > taught.sim) taught = { item: e.item, sim: s, id: e.id }; }
    if (taught && taught.sim >= cfg.teach_similarity && cfg.items[taught.item]) {
      const zs = per[taught.item] || 0, thr = cfg.teach_similarity;
      best = { item: taught.item, p: Math.max(zs, 0.75 + 0.25 * (taught.sim - thr) / (1 - thr)), label: 'taught example #' + taught.id, taught: true };
    }
    return { best, ranked: ranked.slice(0, 4), none, taught };
  }

  async function classify(src, crop) {
    const canvas = grab(src, crop);
    const v = await embed(canvas);
    return { ...score(v), embedding: Array.from(v), canvas };
  }

  /** Which bin is in the photo: { bin, p, ranked } over the bins in config, or null when config has no bin prompts. */
  async function classifyBin(src, crop = 1) {
    if (!TB.length) return null;
    const v = await embed(grab(src, crop));
    const logits = TB.map(t => 100 * dot(t, v));
    const m = Math.max(...logits), ex = logits.map(l => Math.exp(l - m)), Z = ex.reduce((a, b) => a + b, 0);
    const per = {};
    ex.forEach((e, i) => { per[binOwner[i]] = (per[binOwner[i]] || 0) + e / Z; });
    const ranked = Object.entries(per).map(([bin, p]) => ({ bin, p })).sort((a, b) => b.p - a.p);
    return { bin: ranked[0].bin, p: ranked[0].p, ranked };
  }

  function thumb(canvas, size = 200) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(canvas, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.72);
  }

  function setExamples(list) { examples = list.map(e => ({ id: e.id, item: e.item, v: norm(e.embedding) })); }

  return { classify, classifyBin, thumb, setExamples, get exampleCount() { return examples.length; }, backend: 'wasm' };
}
