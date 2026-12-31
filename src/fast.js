/* Runs the trained player's heavy maths on an ordinary processor with WebAssembly. Same answers as open-optcg's own code, several times faster.
   The small core was compiled from tools/learn/k.ts */
(function (root) {
'use strict';
const CORE = 'AGFzbQEAAAABFAJgB39/f39/f38AYAZ/f39/f38AAg8BA2VudgZtZW1vcnkCAAADBAMAAQAHHQQDbXVsAAAEZG90cwABA21peAACBm1lbW9yeQIACqIGA9kDAgx/CHsgA0ECdCEOA0AgASAISgRAIAYgBSAO/AoAAEEAIQcDQCAHQQhqIAJMBEAgAP0JAgAhGSAA/QkCBCEaIAD9CQIIIRMgAP0JAgwhFCAA/QkCECEVIAD9CQIUIRYgAP0JAhghFyAA/QkCHCEYIAQgByAObGoiDyAOaiIQIA5qIhEgDmoiEiAOaiIJIA5qIgogDmoiCyAOaiEMQQAhAwNAIAMgDkkEQCADIAZqIg0gDf0ABAAgGSADIA9q/QAEAP3mAf3kASAaIAMgEGr9AAQA/eYB/eQBIBMgAyARav0ABAD95gH95AEgFCADIBJq/QAEAP3mAf3kASAVIAMgCWr9AAQA/eYB/eQBIBYgAyAKav0ABAD95gH95AEgFyADIAtq/QAEAP3mAf3kASAYIAMgDGr9AAQA/eYB/eQB/QsEACADQRBqIQMMAQsLIABBIGohACAHQQhqIQcMAQsLA0AgAiAHSgRAIAD9CQIAIRMgBCAHIA5saiEJQQAhAwNAIAMgDkkEQCADIAZqIgogCv0ABAAgEyADIAlq/QAEAP3mAf3kAf0LBAAgA0EQaiEDDAELCyAAQQRqIQAgB0EBaiEHDAELCyAGIA5qIQYgCEEBaiEIDAELCwuyAQIEfwF7A0AgAiAJSgRAIAEhBkEAIQgDQCACIAhKBED9DAAAAAAAAAAAAAAAAAAAAAAhCkEAIQcDQCAHIANBAnRJBEAgCiAAIAdq/QAEACAGIAdq/QAEAP3mAf3kASEKIAdBEGohBwwBCwsgBSAK/R8AIAr9HwGSIAr9HwKSIAr9HwOSOAIAIAVBBGohBSAEIAZqIQYgCEEBaiEIDAELCyAAIARqIQAgCUEBaiEJDAELCwuQAQIFfwF7A0AgAiAKSgRAIAEhB0EAIQkDQCACIAlKBEAgAP0JAgAhDEEAIQgDQCAIIANBAnRJBEAgBSAIaiILIAv9AAQAIAwgByAIav0ABAD95gH95AH9CwQAIAhBEGohCAwBCwsgAEEEaiEAIAQgB2ohByAJQQFqIQkMAQsLIAUgBmohBSAKQQFqIQoMAQsLCw==';
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), PAGE = 65536, SCR = 48 * 1024 * 1024;
/* 0.5 x (1 + erf(x / √2)) from a fine table, because it is asked for hundreds of thousands of times per move */
const GN = 1 << 16, GR = 8, GT = new Float32Array(GN + 2); { const erf = x => { const s = x < 0 ? -1 : 1, t = 1 / (1 + .3275911 * Math.abs(x)); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x)); }; for (let i = 0; i <= GN + 1; i++) { const x = i / GN * 2 * GR - GR; GT[i] = .5 * x * (1 + erf(x / Math.SQRT2)); } }
const gelu = (a, from, to) => { const k = GN / (2 * GR); for (let i = from; i < to; i++) { const v = a[i]; if (v >= GR) continue; if (v <= -GR) { a[i] = 0; continue; } const f = (v + GR) * k, j = f | 0; a[i] = GT[j] + (f - j) * (GT[j + 1] - GT[j]); } };
async function make(model) {
  const mem = new WebAssembly.Memory({ initial: Math.ceil((SCR + 60 * 1024 * 1024) / PAGE), maximum: 8192 }), { instance } = await WebAssembly.instantiate(bytes(CORE), { env: { memory: mem, abort() { throw Error('wasm'); } } }), X = instance.exports; let F = new Float32Array(mem.buffer), top = 1024 + SCR; const at = new Map();
  const put = name => { let p = at.get(name); if (p == null) { const d = model.tensor(name).data, n = d.length * 4; if (top + n > mem.buffer.byteLength) { mem.grow(Math.ceil((top + n - mem.buffer.byteLength) / PAGE) + 256); F = new Float32Array(mem.buffer); } p = top; F.set(d, p >> 2); top += n + 16 - n % 16; at.set(name, p); } return p; };
  const lin = (name, x, rows, y) => { const [n, m] = model.tensor(name + '.w').shape, w = put(name + '.w'), b = put(name + '.b'); if (m % 4) { for (let r = 0; r < rows; r++) for (let j = 0; j < m; j++) { let s = F[(b >> 2) + j]; for (let i = 0; i < n; i++) s += F[(x >> 2) + r * n + i] * F[(w >> 2) + i * m + j]; F[(y >> 2) + r * m + j] = s; } } else X.mul(x, rows, n, m, w, b, y); return m; };
  const norm = (name, src, dst, T, d, mod, half) => { const g = put(name + '.weight') >> 2, b = put(name + '.bias') >> 2, o0 = half * 2 * d; for (let r = 0; r < T; r++) { const a = src + r * d, o = dst + r * d; let m = 0, v = 0; for (let i = 0; i < d; i++) m += F[a + i]; m /= d; for (let i = 0; i < d; i++) { const q = F[a + i] - m; v += q * q; } const k = 1 / Math.sqrt(v / d + 1e-5); if (mod) for (let i = 0; i < d; i++) F[o + i] = ((F[a + i] - m) * k * F[g + i] + F[b + i]) * (1 + mod[o0 + d + i]) + mod[o0 + i]; else for (let i = 0; i < d; i++) F[o + i] = (F[a + i] - m) * k * F[g + i] + F[b + i]; } };
  const { d, heads, layers } = model.config, hd = d / heads, sc = 1 / Math.sqrt(hd);
  function blocks(x, T, ad) {
    const n = T * d * 4, A = 1024, H = A + n, Q = H + n, S = Q + 4 * n, V = S + T * T * 4 + 16 - (T * T * 4) % 16, end = V + 4 * n; if (end > SCR) throw Error('too many cards'); F.set(x, A >> 2); const a = A >> 2;
    for (let l = 0; l < layers; l++) {
      const p = 'blocks.' + l, mod = ad && ad[l]; norm(p + '.norm1', a, H >> 2, T, d, mod, 0); lin(p + '.qkv', H, T, Q); F.fill(0, V >> 2, (V + n) >> 2);
      for (let h = 0; h < heads; h++) { X.dots(Q + h * hd * 4, Q + (d + h * hd) * 4, T, hd, 3 * d * 4, S); for (let i = 0; i < T; i++) { const o = (S >> 2) + i * T; let mx = -Infinity, s = 0; for (let j = 0; j < T; j++) if (F[o + j] > mx) mx = F[o + j]; for (let j = 0; j < T; j++) s += F[o + j] = Math.exp((F[o + j] - mx) * sc); s = 1 / s; for (let j = 0; j < T; j++) F[o + j] *= s; } X.mix(S, Q + (2 * d + h * hd) * 4, T, hd, 3 * d * 4, V + h * hd * 4, d * 4); }
      lin(p + '.out', V, T, H); for (let i = 0, h = H >> 2; i < T * d; i++) F[a + i] += F[h + i];
      norm(p + '.norm2', a, H >> 2, T, d, mod, 1); const m = lin(p + '.ff.layers.0', H, T, Q); gelu(F, Q >> 2, (Q >> 2) + T * m); lin(p + '.ff.layers.2', Q, T, V); for (let i = 0, h = V >> 2; i < T * d; i++) F[a + i] += F[h + i];
    }
    norm('norm', a, H >> 2, T, d); return F.slice(H >> 2, (H + n) >> 2);
  }
  return st => st.map(q => {
    if (q.blocks) { const o = new Float32Array(q.x.length); let b = 0; for (let t = 0; t < q.spans.length / 2; b++) { const s = q.spans[t * 2], e = q.spans[t * 2 + 1]; o.set(blocks(q.x.subarray(s * d, e * d), e - s, q.adaln && q.adaln.map(m => m.subarray(b * 4 * d, (b + 1) * 4 * d))), s * d); t = e; } return o; }
    let p = 1024, w = q.x.length / Math.max(1, q.rows), y = 1024 + (SCR >> 1); if (q.x.length * 4 > SCR / 2 - 4096) throw Error('too big'); F.set(q.x, p >> 2); for (const op of q.ops) { if (op === 'gelu') gelu(F, p >> 2, (p >> 2) + q.rows * w); else { w = lin(op.linear, p, q.rows, y); [p, y] = [y, p]; } } return F.slice(p >> 2, (p >> 2) + q.rows * w);
  });
}
root.Fast = { make };
})(typeof self !== 'undefined' ? self : this);
