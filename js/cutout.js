/* 사진에서 스티커 자동 따기 — 라이브러리·AI 모델 없이 색 분포로 대상과 배경을 나눈다.
   1) 대충 둘러 그린 올가미: 올가미 밖은 배경, 깊은 안쪽은 대상으로 보고 가장자리를 색으로 다듬는다.
   2) 한 번 눌러 따기: 누른 곳 주변을 대상, 사진 가장자리를 배경으로 보고 이어진 영역을 고른다.
   결과는 판 크기(w×h)의 알파 마스크(0~255)와 감싸는 상자. */
(function () {
  'use strict';
  var SC = window.SC = window.SC || {};
  var NB = 4096; // 색 상자: 채널마다 16단계

  function binsOf(d, n) {
    var b = new Uint16Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) b[i] = ((d[j] >> 4) << 8) | ((d[j + 1] >> 4) << 4) | (d[j + 2] >> 4);
    return b;
  }

  // 가중 색 분포를 만들고 이웃 색 상자로 살짝 번지게 해서, 표본에 없던 비슷한 색도 확률을 받게 한다
  function histogram(bins, weight, n) {
    var h = new Float32Array(NB), tot = 0, i;
    for (i = 0; i < n; i++) if (weight[i] > 0) { h[bins[i]] += weight[i]; tot += weight[i]; }
    var s = new Float32Array(NB);
    for (var r = 0; r < 16; r++) for (var g = 0; g < 16; g++) for (var b = 0; b < 16; b++) {
      var acc = 0;
      for (var dr = -1; dr <= 1; dr++) { var rr = r + dr; if (rr < 0 || rr > 15) continue;
        for (var dg = -1; dg <= 1; dg++) { var gg = g + dg; if (gg < 0 || gg > 15) continue;
          for (var db = -1; db <= 1; db++) { var bb = b + db; if (bb < 0 || bb > 15) continue;
            acc += h[(rr << 8) | (gg << 4) | bb] * (dr || dg || db ? 0.35 : 1);
          } } }
      s[(r << 8) | (g << 4) | b] = acc;
    }
    var norm = tot * 3.5 + NB * 0.02;
    for (i = 0; i < NB; i++) s[i] = (s[i] + 0.02) / norm;
    return s;
  }

  // 가로·세로로 나눠 하는 상자 흐림 (공간적으로 매끈하게)
  function blur(a, w, h, r) {
    var t = new Float32Array(a.length), x, y, acc, i;
    for (y = 0; y < h; y++) {
      var o = y * w; acc = 0;
      for (x = -r; x <= r; x++) acc += a[o + Math.min(w - 1, Math.max(0, x))];
      for (x = 0; x < w; x++) {
        t[o + x] = acc / (2 * r + 1);
        acc += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    for (x = 0; x < w; x++) {
      acc = 0;
      for (y = -r; y <= r; y++) acc += t[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (y = 0; y < h; y++) {
        a[y * w + x] = acc / (2 * r + 1);
        acc += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x];
      }
    }
    return a;
  }

  // 안쪽 픽셀이 가장자리에서 얼마나 떨어져 있는지 (3-4 챔퍼 거리)
  function distanceInside(inside, w, h) {
    var d = new Float32Array(w * h), BIG = 1e9, x, y, i;
    for (i = 0; i < d.length; i++) d[i] = inside[i] ? BIG : 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x; if (!d[i]) continue;
      var v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + 3); else v = Math.min(v, 3);
      if (y > 0) { v = Math.min(v, d[i - w] + 3); if (x > 0) v = Math.min(v, d[i - w - 1] + 4); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 4); } else v = Math.min(v, 3);
      d[i] = v;
    }
    for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) {
      i = y * w + x; if (!d[i]) continue;
      var u = d[i];
      if (x < w - 1) u = Math.min(u, d[i + 1] + 3); else u = Math.min(u, 3);
      if (y < h - 1) { u = Math.min(u, d[i + w] + 3); if (x < w - 1) u = Math.min(u, d[i + w + 1] + 4); if (x > 0) u = Math.min(u, d[i + w - 1] + 4); } else u = Math.min(u, 3);
      d[i] = u;
    }
    for (i = 0; i < d.length; i++) d[i] /= 3;
    return d;
  }

  // 이어진 덩어리 번호 매기기 (4방향)
  function components(m, w, h) {
    var lab = new Int32Array(w * h), sizes = [0], q = new Int32Array(w * h), n = 0;
    for (var s = 0; s < m.length; s++) {
      if (!m[s] || lab[s]) continue;
      n++; var head = 0, tail = 0, cnt = 0; q[tail++] = s; lab[s] = n;
      while (head < tail) {
        var i = q[head++], x = i % w; cnt++;
        if (x > 0 && m[i - 1] && !lab[i - 1]) { lab[i - 1] = n; q[tail++] = i - 1; }
        if (x < w - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = n; q[tail++] = i + 1; }
        if (i >= w && m[i - w] && !lab[i - w]) { lab[i - w] = n; q[tail++] = i - w; }
        if (i < m.length - w && m[i + w] && !lab[i + w]) { lab[i + w] = n; q[tail++] = i + w; }
      }
      sizes.push(cnt);
    }
    return { lab: lab, sizes: sizes };
  }

  // 대상 안의 구멍(테두리와 이어지지 않은 빈 곳)을 메운다
  function fillHoles(m, w, h) {
    var inv = new Uint8Array(m.length), i;
    for (i = 0; i < m.length; i++) inv[i] = m[i] ? 0 : 1;
    var c = components(inv, w, h), touch = new Uint8Array(c.sizes.length);
    for (var x = 0; x < w; x++) { touch[c.lab[x]] = 1; touch[c.lab[(h - 1) * w + x]] = 1; }
    for (var y = 0; y < h; y++) { touch[c.lab[y * w]] = 1; touch[c.lab[y * w + w - 1]] = 1; }
    for (i = 0; i < m.length; i++) if (inv[i] && !touch[c.lab[i]]) m[i] = 1;
  }

  // 색 분포로 대상 확률을 몇 번 고쳐 가며 맞춘다 (GrabCut을 단순하게 흉내)
  function refine(bins, n, w, h, prior, fixed, fgW, bgW) {
    var p = new Float32Array(n), i, it;
    for (it = 0; it < 4; it++) {
      var hf = histogram(bins, fgW, n), hb = histogram(bins, bgW, n);
      for (i = 0; i < n; i++) {
        if (fixed[i] === 1) { p[i] = 0; continue; }
        if (fixed[i] === 2) { p[i] = 1; continue; }
        var l = Math.log(hf[bins[i]]) - Math.log(hb[bins[i]]) + prior[i];
        p[i] = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, l))));
      }
      blur(p, w, h, 2); blur(p, w, h, 2);
      for (i = 0; i < n; i++) {
        if (fixed[i] === 1) { fgW[i] = 0; continue; } // 확실한 배경은 처음 준 무게(가까운 배경일수록 큼)를 유지
        if (fixed[i] === 2) { fgW[i] = 1; bgW[i] = 0; continue; }
        fgW[i] = p[i] > 0.5 ? p[i] : 0;
        bgW[i] = p[i] <= 0.5 ? 1 - p[i] : 0;
      }
    }
    return p;
  }

  function finish(p, w, h, keep) {
    var n = w * h, m = new Uint8Array(n), i;
    for (i = 0; i < n; i++) m[i] = p[i] > 0.5 ? 1 : 0;
    var c = components(m, w, h), ok = keep(c);
    for (i = 0; i < n; i++) m[i] = ok[c.lab[i]] ? 1 : 0;
    fillHoles(m, w, h);
    // 가장자리를 살짝 안으로 당기고 부드럽게 (배경 테두리 남는 것 방지)
    var f = new Float32Array(n);
    for (i = 0; i < n; i++) f[i] = m[i];
    blur(f, w, h, 1);
    var a = new Uint8ClampedArray(n), area = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (i = 0; i < n; i++) {
      var v = Math.max(0, Math.min(1, (f[i] - 0.3) / 0.6));
      a[i] = Math.round(v * 255);
      if (a[i] > 20) {
        area++;
        var x = i % w, y = (i - x) / w;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (!area) return null;
    return { alpha: a, w: w, h: h, area: area, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
  }

  // 1) 올가미 다듬기: inside = 올가미 안쪽(1/0)
  function fromLasso(img, inside) {
    var w = img.width, h = img.height, n = w * h, i;
    var bins = binsOf(img.data, n), d = distanceInside(inside, w, h), maxD = 0, insideArea = 0;
    for (i = 0; i < n; i++) { if (d[i] > maxD) maxD = d[i]; if (inside[i]) insideArea++; }
    if (maxD < 3) return null;
    var prior = new Float32Array(n), fixed = new Uint8Array(n), fgW = new Float32Array(n), bgW = new Float32Array(n);
    var core = maxD * 0.45, out = new Uint8Array(n);
    for (i = 0; i < n; i++) out[i] = inside[i] ? 0 : 1;
    var dOut = distanceInside(out, w, h), near = Math.max(8, maxD * 2);
    for (i = 0; i < n; i++) {
      if (!inside[i]) { fixed[i] = 1; bgW[i] = dOut[i] < near ? 1 : 0.15; continue; }
      prior[i] = Math.max(-1, Math.min(0.8, -1 + 1.8 * d[i] / core));
      if (d[i] > core) fgW[i] = 1;
    }
    var p = refine(bins, n, w, h, prior, fixed, fgW, bgW);
    var r = finish(p, w, h, function (c) {
      var big = 0, ok = new Uint8Array(c.sizes.length), k;
      for (k = 1; k < c.sizes.length; k++) big = Math.max(big, c.sizes[k]);
      for (k = 1; k < c.sizes.length; k++) ok[k] = c.sizes[k] >= big * 0.15 ? 1 : 0;
      return ok;
    });
    // 다듬은 결과가 올가미에 비해 너무 작으면 대상을 못 찾은 것 → null (올가미 그대로 쓰게)
    if (!r || r.area < insideArea * 0.08) return null;
    return r;
  }

  // 2) 한 번 눌러 따기: (px, py) = 누른 곳
  function fromTap(img, px, py) {
    var w = img.width, h = img.height, n = w * h, i, x, y;
    px = Math.max(0, Math.min(w - 1, Math.round(px)));
    py = Math.max(0, Math.min(h - 1, Math.round(py)));
    var bins = binsOf(img.data, n), m = Math.min(w, h);
    var r0 = Math.max(4, m * 0.03), band = Math.max(3, Math.round(m * 0.025)), reach = Math.hypot(w, h) * 0.5;
    var prior = new Float32Array(n), fixed = new Uint8Array(n), fgW = new Float32Array(n), bgW = new Float32Array(n);
    var D = img.data, cr = 0, cg = 0, cb = 0, cn = 0;
    for (y = Math.max(0, py - 2); y <= Math.min(h - 1, py + 2); y++) for (x = Math.max(0, px - 2); x <= Math.min(w - 1, px + 2); x++) {
      i = (y * w + x) * 4; cr += D[i]; cg += D[i + 1]; cb += D[i + 2]; cn++;
    }
    cr /= cn; cg /= cn; cb /= cn;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x;
      var dist = Math.hypot(x - px, y - py), j = i * 4;
      var cd = Math.hypot(D[j] - cr, D[j + 1] - cg, D[j + 2] - cb);
      prior[i] = 0.3 - 2.4 * dist / reach;
      if (dist <= r0 && cd < 60) { fixed[i] = 2; fgW[i] = 1; }
      else if (x < band || y < band || x >= w - band || (y >= h - band && cd > 35)) { fixed[i] = 1; bgW[i] = 1; }
      else if (y >= h - band) bgW[i] = 0.5;
    }
    fixed[py * w + px] = 2; fgW[py * w + px] = 1;
    var p = refine(bins, n, w, h, prior, fixed, fgW, bgW);
    var seed = Math.round(py) * w + Math.round(px);
    var r = finish(p, w, h, function (c) {
      var ok = new Uint8Array(c.sizes.length);
      ok[c.lab[seed]] = 1;
      return ok;
    });
    // 사진 거의 전체가 골라졌으면 대상과 배경을 못 나눈 것
    if (!r || r.area > n * 0.92 || r.area < n * 0.004) return null;
    return r;
  }

  SC.cutout = { fromLasso: fromLasso, fromTap: fromTap };
})();
