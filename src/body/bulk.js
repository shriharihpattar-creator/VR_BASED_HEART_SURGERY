// How much each muscle is thickened for the athlete's build (metres, along the surface). Shared by BodyScene and
// tools/bake_body_ao.mjs (plain JS so Node can import it).
/** Peak thickening at the middle of the muscle's belly. @param {string} n part name @returns {number} */
export function muscleBulk(n) {
        if (/tendon|aponeuros|retinacul|fascia|ligament|linea alba|iliotibial|galea|epicranial/i.test(n)) return 0.0005;
        if (/deltoid/i.test(n)) return 0.032;                                    // capped shoulders
        if (/pectoralis major/i.test(n)) return 0.028;                           // a full chest
        if (/biceps brachii/i.test(n)) return 0.03;
        if (/triceps brachii/i.test(n)) return 0.028;
        if (/trapezius/i.test(n)) return 0.025;
        if (/latissimus/i.test(n)) return 0.024;                                 // the V-taper
        if (/rectus femoris|vastus/i.test(n)) return 0.022;
        if (/gastrocnemius/i.test(n)) return 0.019;
        if (/gluteus maximus/i.test(n)) return 0.012;
        if (/teres major|infraspinatus|brachialis/i.test(n)) return 0.016;
        if (/masseter/i.test(n)) return 0.008;                                   // the jawline
        if (/rectus abdominis/i.test(n)) return 0.0075;                          // the six-pack
        if (/brachioradialis|extensor carpi|flexor carpi|pronator teres|extensor digitorum|flexor digitorum superficialis/i.test(n)) return 0.014;   // gym forearms
        if (/serratus anterior|abdominal oblique|soleus|sternocleidomastoid|sartorius|adductor longus|gracilis|extensor carpi|flexor carpi|tibialis anterior|teres minor|rhomboid|gluteus medius|biceps femoris|semitendinosus|semimembranosus/i.test(n)) return 0.0095;
        if (/temporalis|zygomaticus|buccinator/i.test(n)) return 0.0015;
        return 0.0018;
}

/** Per-vertex thickening: each muscle swells most in the middle of its belly and least at its edges and ends, as
 *  trained muscle does, so neighbouring muscles keep a groove between them instead of merging into one balloon.
 *  Long, round muscles (biceps, thigh) swell all the way round; flat ones (chest, back, shoulder) dome in the middle.
 *  @param {ArrayLike<number>} pos vertex positions (x, y, z) @param {ArrayLike<number>} part part index per vertex
 *  @param {string[]} names part names @returns {Float32Array} */
export function bulkField(pos, part, names) {
  const nv = part.length, np = names.length, M = new Float64Array(np * 10);
  for (let v = 0; v < nv; v++) { const k = part[v] * 10, x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    M[k]++; M[k + 1] += x; M[k + 2] += y; M[k + 3] += z; M[k + 4] += x * x; M[k + 5] += x * y; M[k + 6] += x * z; M[k + 7] += y * y; M[k + 8] += y * z; M[k + 9] += z * z; }
  const ax1 = new Float64Array(np * 3), ax2 = new Float64Array(np * 3), mean = new Float64Array(np * 3), flat = new Float64Array(np);
  const mul = (c, a) => [c[0] * a[0] + c[1] * a[1] + c[2] * a[2], c[1] * a[0] + c[3] * a[1] + c[4] * a[2], c[2] * a[0] + c[4] * a[1] + c[5] * a[2]];
  const top = (c, a) => { for (let it = 0; it < 16; it++) { const b = mul(c, a), L = Math.hypot(b[0], b[1], b[2]) || 1; a = [b[0] / L, b[1] / L, b[2] / L]; } const b = mul(c, a); return [a, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]]; };
  for (let i = 0; i < np; i++) { const k = i * 10, n = Math.max(1, M[k]), mx = M[k + 1] / n, my = M[k + 2] / n, mz = M[k + 3] / n;
    const c = [M[k + 4] / n - mx * mx, M[k + 5] / n - mx * my, M[k + 6] / n - mx * mz, M[k + 7] / n - my * my, M[k + 8] / n - my * mz, M[k + 9] / n - mz * mz];
    const [a, l1] = top(c, [0.2, 1, 0.1]);
    const d = [c[0] - l1 * a[0] * a[0], c[1] - l1 * a[0] * a[1], c[2] - l1 * a[0] * a[2], c[3] - l1 * a[1] * a[1], c[4] - l1 * a[1] * a[2], c[5] - l1 * a[2] * a[2]];
    const [b, l2] = top(d, [a[1] - a[2], a[2] - a[0], a[0] - a[1]]);
    const l3 = Math.max(1e-12, c[0] + c[3] + c[5] - l1 - l2);
    flat[i] = Math.min(1, Math.max(0, (Math.sqrt(Math.max(l2, 0) / l3) - 1.6) / 1.6));   // 0 round, 1 flat
    ax1.set(a, i * 3); ax2.set(b, i * 3); mean.set([mx, my, mz], i * 3); }
  const lo1 = new Float64Array(np).fill(1e9), hi1 = new Float64Array(np).fill(-1e9), lo2 = new Float64Array(np).fill(1e9), hi2 = new Float64Array(np).fill(-1e9);
  const p1 = new Float32Array(nv), p2 = new Float32Array(nv);
  for (let v = 0; v < nv; v++) { const i = part[v], dx = pos[v * 3] - mean[i * 3], dy = pos[v * 3 + 1] - mean[i * 3 + 1], dz = pos[v * 3 + 2] - mean[i * 3 + 2];
    const s = dx * ax1[i * 3] + dy * ax1[i * 3 + 1] + dz * ax1[i * 3 + 2], t = dx * ax2[i * 3] + dy * ax2[i * 3 + 1] + dz * ax2[i * 3 + 2];
    p1[v] = s; p2[v] = t; if (s < lo1[i]) lo1[i] = s; if (s > hi1[i]) hi1[i] = s; if (t < lo2[i]) lo2[i] = t; if (t > hi2[i]) hi2[i] = t; }
  const peak = names.map((n) => muscleBulk(n)), out = new Float32Array(nv);
  for (let v = 0; v < nv; v++) { const i = part[v];
    const u = 2 * (p1[v] - lo1[i]) / Math.max(1e-6, hi1[i] - lo1[i]) - 1, w = 2 * (p2[v] - lo2[i]) / Math.max(1e-6, hi2[i] - lo2[i]) - 1;
    const along = Math.pow(Math.max(0, 1 - u * u), 0.6), across = Math.pow(Math.max(0, 1 - w * w), 0.45);
    const dome = along * (1 - flat[i] + flat[i] * across);
    out[v] = (peak[i] ?? 0.0018) * (0.22 + 0.78 * dome); }
  return out;
}
