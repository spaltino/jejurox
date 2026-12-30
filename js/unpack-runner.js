// 러너 전용 경량 .bin 언패커 (assets/runner/*/runner.bin, runner2.bin)
const uz = (z) => (z & 1 ? -((z + 1) >> 1) : z >> 1);

async function openBin(buf) {
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) {
    buf = await new Response(
      new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))
    ).arrayBuffer();
  }
  const len = new DataView(buf).getUint32(0, true);
  const J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
  let p = 4 + len;
  const S = J.s.map((n) => {
    const a = new Uint8Array(buf, p, n);
    p += n;
    return { a, p: 0 };
  });
  return { J, S };
}

const vi = (s) => {
  let x = 0,
    h = 0,
    b;
  do {
    b = s.a[s.p++];
    x |= (b & 127) << h;
    h += 7;
  } while (b > 127);
  return x >>> 0;
};

function links(nv, nt, known, [C, K, E]) {
  const cap = nt * 3 + 3;
  const v = new Int32Array(cap);
  const nx = new Int32Array(cap);
  const pv = new Int32Array(cap);
  const op = new Int32Array(cap);
  const al = new Uint8Array(cap);
  const sk = new Uint8Array(cap);
  const of = new Int32Array(nv).fill(-1);
  const st = [];
  const T = new Uint32Array(nt * 3);
  const pred = known ? null : new Int32Array(nv * 3).fill(-1);
  let nn = 0,
    hi = known ? nv : 0,
    la = 0,
    t = 0;

  const node = (x) => {
    v[nn] = x;
    nx[nn] = pv[nn] = op[nn] = -1;
    al[nn] = 1;
    return (of[x] = nn++);
  };
  const link = (a, b, o) => {
    nx[a] = b;
    pv[b] = a;
    op[a] = o;
    sk[a] = 0;
    st.push(a);
  };
  const nw = (a, b, c) => {
    pred[hi * 3] = a;
    pred[hi * 3 + 1] = b;
    pred[hi * 3 + 2] = c;
    return hi++;
  };
  const ex = () => {
    const x = vi(E);
    return (la = known ? la + uz(x) : hi - 1 - x);
  };

  while (t < nt) {
    let g = -1;
    while (st.length) {
      const q = st.pop();
      if (al[q] && !sk[q]) {
        g = q;
        break;
      }
    }
    const k = C.a[C.p++];
    const o = t * 3;
    if (g < 0) {
      const w = [];
      for (let i = 0; i < 3; i++) w.push(K.a[K.p++] ? ex() : nw(-1, -1, hi - 1));
      T[o] = w[0];
      T[o + 1] = w[1];
      T[o + 2] = w[2];
      t++;
      const a = node(w[0]),
        b = node(w[1]),
        c = node(w[2]);
      link(b, a, w[2]);
      link(a, c, w[1]);
      link(c, b, w[0]);
      continue;
    }
    if (k === 4) {
      sk[g] = 1;
      continue;
    }
    const h = nx[g],
      R = nx[h],
      P = pv[g],
      x = v[g],
      y = v[h];
    let c;
    if (k === 0) c = nw(x, y, op[g]);
    else c = k === 1 ? v[R] : k === 2 ? v[P] : ex();
    T[o] = x;
    T[o + 1] = y;
    T[o + 2] = c;
    t++;
    if (k === 0) {
      const n = node(c);
      link(n, h, x);
      link(g, n, y);
    } else if (k === 1) {
      al[h] = 0;
      if (R === P) {
        if (nx[R] === g) al[g] = al[R] = 0;
      } else link(g, R, y);
    } else if (k === 2) {
      al[g] = 0;
      link(P, h, x);
    } else {
      const q = of[c],
        n = node(c);
      if (q >= 0 && al[q] && q !== g && q !== h) {
        const p = pv[q],
          s = sk[p],
          u = op[p];
        nx[p] = n;
        pv[n] = p;
        op[p] = u;
        sk[p] = s;
        if (!s) st.push(p);
        link(n, h, x);
        link(g, q, y);
        of[c] = q;
      } else {
        link(n, h, x);
        link(g, n, y);
      }
    }
  }
  if (!known) for (let i = hi; i < nv; i++) pred[i * 3 + 2] = i - 1;
  return { T, pred };
}

function vals(nv, pred, K, mode, wide, sg, S) {
  const o = new Int32Array(nv * K);
  for (let k = 0; k < K; k++) {
    const l = S[wide ? k * 2 : k];
    const h = wide ? S[k * 2 + 1] : null;
    for (let i = 0; i < nv; i++) {
      const a = pred[i * 3],
        b = pred[i * 3 + 1],
        c = pred[i * 3 + 2];
      const g =
        a < 0
          ? c < 0
            ? 0
            : o[c * K + k]
          : mode === 0
          ? o[a * K + k] + o[b * K + k] - o[c * K + k]
          : mode === 1
          ? (o[a * K + k] + o[b * K + k]) >> 1
          : o[a * K + k];
      o[i * K + k] = wide
        ? g + uz(l.a[l.p++] | (h.a[h.p++] << 8))
        : sg
        ? g + ((l.a[l.p++] << 24) >> 24)
        : (g + l.a[l.p++]) & 255;
    }
  }
  return o;
}

const toIndex = (T, nv) => (nv > 65535 ? T : Uint16Array.from(T));
const W = 1024;
const TH = [0, 0.0019, 0.0035, 0.0065];
const KEEP = new Map();

function decodeFrames({ np, par, ctri, rest, rows, D, dp, da }, fr, S) {
  const N = new Float64Array(np * 3);
  const X = new Int32Array(np * 3);
  let o = 0;
  const s = S.map((x) => x.a);

  for (let q = 0; q < fr.length; q += 2) {
    const f = fr[q],
      ref = fr[q + 1];
    const r = ref < 0 ? null : dp[ref];
    const ra = ref < 0 ? null : da[ref];
    const P = (dp[f] = new Int16Array(np * 3));
    const A = (da[f] = new Uint8Array(np));
    const o0 = o;

    for (let i = 0; i < np; i++, o++) {
      const a = par[i * 2],
        b = par[i * 2 + 1];
      for (let c = 0; c < 3; c++) {
        const j = i * 3 + c;
        let g = r ? r[j] : 0;
        if (a >= 0) {
          const u = a * 3 + c;
          const da_ = P[u] - (r ? r[u] : 0);
          if (b >= 0) {
            const w = b * 3 + c;
            g += (da_ + P[w] - (r ? r[w] : 0)) >> 1;
          } else g += da_;
        }
        P[j] = g + uz(s[c][o] | (s[c + 3][o] << 8));
      }
      let g = ra ? ra[i] : 31;
      if (a >= 0) g += A[a] - (ra ? ra[a] : 31);
      A[i] = g + s[8][o];
    }

    N.fill(0);
    for (let i = 0; i < np * 3; i++) X[i] = rest[i] + P[i] * 10;
    for (let t = 0; t < ctri.length; t += 3) {
      const a = ctri[t] * 3,
        c = ctri[t + 1] * 3,
        e = ctri[t + 2] * 3;
      const ux = X[c] - X[a],
        uy = X[c + 1] - X[a + 1],
        uz_ = X[c + 2] - X[a + 2];
      const wx = X[e] - X[a],
        wy = X[e + 1] - X[a + 1],
        wz = X[e + 2] - X[a + 2];
      const nx = uy * wz - uz_ * wy;
      const ny = uz_ * wx - ux * wz;
      const nz = ux * wy - uy * wx;
      N[a] += nx;
      N[a + 1] += ny;
      N[a + 2] += nz;
      N[c] += nx;
      N[c + 1] += ny;
      N[c + 2] += nz;
      N[e] += nx;
      N[e + 1] += ny;
      N[e + 2] += nz;
    }

    for (let i = 0; i < np; i++) {
      let x = N[i * 3],
        y = N[i * 3 + 1],
        z = N[i * 3 + 2];
      let l = Math.abs(x) + Math.abs(y) + Math.abs(z);
      if (l === 0) z = l = 1;
      x /= l;
      y /= l;
      if (z < 0) {
        const tmp = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1);
        y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1);
        x = tmp;
      }
      const u = (Math.floor((x * 0.5 + 0.5) * 63 + 0.5) + uz(s[6][o0 + i])) & 63;
      const v = (Math.floor((y * 0.5 + 0.5) * 63 + 0.5) + uz(s[7][o0 + i])) & 63;
      const d = (f * rows * W + i) * 4;
      const ao = Math.round((A[i] * 255) / 31);
      const packC = (k) => Math.min(4095, Math.max(0, P[i * 3 + k] * 4 + 2048));
      D[d] = packC(0) | ((ao & 15) << 12);
      D[d + 1] = packC(1) | ((ao >> 4) << 12);
      D[d + 2] = packC(2);
      D[d + 3] = Math.round((u * 255) / 63) | (Math.round((v * 255) / 63) << 8);
    }
  }
}

export async function unpackRunner(buf, { id }) {
  const { J: M, S } = await openBin(buf);
  const J = M.J,
    F = M.F,
    geo = {};
  let p = 0;
  const take = (n) => S.slice(p, (p += n));
  let par, ctri, cidx, rest;
  const np = M.np;

  for (const n in M.g) {
    const [nv, th, tl, us] = M.g[n];
    const L = links(nv, th, false, take(3));
    const cl = n === 'cloth';
    const I = vals(nv, L.pred, 3, 0, 1, 0, take(6));
    const nr = vals(nv, L.pred, 3, 1, 0, 1, take(3));
    const uv = cl ? null : vals(nv, L.pred, 2, 0, 1, 0, take(4));
    const bi = vals(nv, L.pred, 4, 2, 0, 0, take(4));
    const bw = vals(nv, L.pred, 3, 1, 0, 0, take(3));
    const ac = vals(nv, L.pred, 4, 1, 0, 0, take(4));
    const ae = vals(nv, L.pred, 4, 1, 0, 0, take(4));
    const lo = links(nv, tl, true, take(3));

    const P = new Float32Array(nv * 3);
    const N = new Int8Array(nv * 4);
    const T = new Float32Array(nv * 2);
    const BW = new Uint8Array(nv * 4);
    for (let i = 0; i < nv * 3; i++) P[i] = I[i] * 1e-4;
    for (let i = 0; i < nv; i++) {
      for (let k = 0; k < 3; k++) {
        N[i * 4 + k] = Math.round((nr[i * 3 + k] * 127) / 63);
        BW[i * 4 + k] = bw[i * 3 + k];
      }
      BW[i * 4 + 3] = 255 - bw[i * 3] - bw[i * 3 + 1] - bw[i * 3 + 2];
    }

    if (cl) {
      const [ix, tk] = take(2);
      let m = 0;
      cidx = new Int32Array(nv);
      rest = new Int32Array(np * 3);
      for (let i = 0; i < nv; i++) {
        const x = vi(ix);
        const q = (cidx[i] = x ? m - x : m++);
        T[i * 2] = q;
        T[i * 2 + 1] = TH[tk.a[i]];
        for (let k = 0; k < 3; k++) rest[q * 3 + k] = I[i * 3 + k];
      }
      const c = [];
      for (let i = 0; i < L.T.length; i += 3) {
        if (tk.a[L.T[i]] < 2 && tk.a[L.T[i + 1]] < 2 && tk.a[L.T[i + 2]] < 2) {
          c.push(cidx[L.T[i]], cidx[L.T[i + 1]], cidx[L.T[i + 2]]);
        }
      }
      ctri = Int32Array.from(c);
      par = new Int32Array(np * 2).fill(-1);
      const addPar = (u, w) => {
        if (w < u) {
          const o = u * 2;
          if (par[o] < 0) par[o] = w;
          else if (par[o + 1] < 0 && par[o] !== w) par[o + 1] = w;
        }
      };
      for (let i = 0; i < c.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const u = c[i + k],
            w = c[i + ((k + 1) % 3)];
          addPar(u, w);
          addPar(w, u);
        }
      }
    } else {
      for (let i = 0; i < nv * 2; i++) T[i] = uv[i] / us;
    }

    geo[n] = {
      position: P,
      normal: N,
      uv: T,
      bi: Uint8Array.from(bi),
      bw: BW,
      ac: Uint8Array.from(ac),
      ae: Uint8Array.from(ae),
      hi: toIndex(L.T, nv),
      lo: toIndex(lo.T, nv),
    };
  }

  const clips = J.clips.map((c) => {
    const [l, h, r] = take(3);
    const q = new Int16Array(c.nf * 124);
    let o = 0;
    for (let k = 0; k < 124; k++) {
      let x = 0;
      for (let f = 0; f < c.nf; f++, o++) {
        q[f * 124 + k] = x = ((x + uz(l.a[o] | (h.a[o] << 8))) << 16) >> 16;
      }
    }
    return { q, r: new Float32Array(r.a.slice().buffer) };
  });

  const rows = Math.ceil(np / W);
  const nf = J.vat.nf;
  const D = new Uint16Array(W * rows * nf * 4);
  const state = { np, par, ctri, rest, rows, D, dp: [], da: [] };
  decodeFrames(state, M.f, take(9));
  KEEP.set(id, state);

  const has = new Set(M.f.filter((_, i) => !(i & 1)));
  const V = J.vat.clips;
  const R = rows * W * 4;
  const full = D.slice();
  for (const c in V) {
    for (let i = 0; i < V[c][1]; i++) {
      const f = V[c][0] + i;
      if (has.has(f)) continue;
      const g = c === 'fast' ? V.run[0] + (i % V.run[1]) : V.idle[0];
      full.copyWithin(f * R, g * R, g * R + R);
    }
  }
  return { J, F, geo, clips, rows, D: full };
}

export async function unpackRunner2(buf, { id }) {
  const state = KEEP.get(id);
  if (!state) return null;
  const { J, S } = await openBin(buf);
  KEEP.delete(id);
  decodeFrames(state, J.f, S);
  return { D: state.D };
}
