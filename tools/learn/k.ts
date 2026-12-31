// heavy maths for the trained player: y = x * w + b, and attention
export function mul(x: usize, rows: i32, n: i32, m: i32, w: usize, b: usize, y: usize): void {
  const mb = <usize>m << 2;
  for (let r = 0; r < rows; r++) {
    memory.copy(y, b, mb); let i = 0;
    for (; i + 8 <= n; i += 8) {
      const a0 = v128.load32_splat(x), a1 = v128.load32_splat(x, 4), a2 = v128.load32_splat(x, 8), a3 = v128.load32_splat(x, 12), a4 = v128.load32_splat(x, 16), a5 = v128.load32_splat(x, 20), a6 = v128.load32_splat(x, 24), a7 = v128.load32_splat(x, 28);
      let p0 = w + <usize>i * mb, p1 = p0 + mb, p2 = p1 + mb, p3 = p2 + mb, p4 = p3 + mb, p5 = p4 + mb, p6 = p5 + mb, p7 = p6 + mb;
      for (let j: usize = 0; j < mb; j += 16) {
        let s = v128.load(y + j);
        s = f32x4.add(s, f32x4.mul(a0, v128.load(p0 + j))); s = f32x4.add(s, f32x4.mul(a1, v128.load(p1 + j)));
        s = f32x4.add(s, f32x4.mul(a2, v128.load(p2 + j))); s = f32x4.add(s, f32x4.mul(a3, v128.load(p3 + j)));
        s = f32x4.add(s, f32x4.mul(a4, v128.load(p4 + j))); s = f32x4.add(s, f32x4.mul(a5, v128.load(p5 + j)));
        s = f32x4.add(s, f32x4.mul(a6, v128.load(p6 + j))); s = f32x4.add(s, f32x4.mul(a7, v128.load(p7 + j)));
        v128.store(y + j, s);
      }
      x += 32;
    }
    for (; i < n; i++) { const a = v128.load32_splat(x), p = w + <usize>i * mb; for (let j: usize = 0; j < mb; j += 16) v128.store(y + j, f32x4.add(v128.load(y + j), f32x4.mul(a, v128.load(p + j)))); x += 4; }
    y += mb;
  }
}
// scores for one head: s[i][j] = q_i . k_j ; stride is 3d floats
export function dots(q: usize, k: usize, T: i32, hd: i32, stride: usize, s: usize): void {
  for (let i = 0; i < T; i++) { let kk = k; for (let j = 0; j < T; j++) { let a = f32x4.splat(0); for (let e: usize = 0; e < (<usize>hd << 2); e += 16) a = f32x4.add(a, f32x4.mul(v128.load(q + e), v128.load(kk + e))); f32.store(s, f32x4.extract_lane(a, 0) + f32x4.extract_lane(a, 1) + f32x4.extract_lane(a, 2) + f32x4.extract_lane(a, 3)); s += 4; kk += stride; } q += stride; }
}
// out_i += sum_j s[i][j] * v_j
export function mix(s: usize, v: usize, T: i32, hd: i32, stride: usize, o: usize, os: usize): void {
  for (let i = 0; i < T; i++) { let vv = v; for (let j = 0; j < T; j++) { const a = v128.load32_splat(s); for (let e: usize = 0; e < (<usize>hd << 2); e += 16) v128.store(o + e, f32x4.add(v128.load(o + e), f32x4.mul(a, v128.load(vv + e)))); s += 4; vv += stride; } o += os; }
}
