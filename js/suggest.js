// 빈 곳 자동 추천: 사진을 작은 밝기 지도로 줄인 뒤, 글자 한 줄이 들어갈 가로 띠마다
// "얼마나 복잡한가(밝기 변화량 + 밝기 편차)"를 재서 가장 조용한 곳을 고른다.
// 위 문구는 위쪽 절반, 아래 문구는 아래쪽 절반에서 찾고, 고른 곳의 평균 밝기로 글자색을 정한다.
window.SC = window.SC || {};
SC.suggest = (function () {
  'use strict';
  var GRID_W = 120;

  function lumaMap(scene) {
    var wh = SC.canvas.size(scene.ratio), W = wh[0], H = wh[1];
    var w = GRID_W, h = Math.max(8, Math.round(H * w / W));
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.scale(w / W, h / H);
    // 사진만 그린다 (글자·스티커·말풍선 없이)
    SC.canvas.render(x, W, H, { bitmap: scene.bitmap, pan: scene.pan, ratio: scene.ratio, style: scene.style, texts: [], stickers: [], bubbles: [], redactions: [] }, {});
    var d = x.getImageData(0, 0, w, h).data, L = new Float32Array(w * h);
    for (var i = 0; i < w * h; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    return { L: L, w: w, h: h, W: W, H: H };
  }

  function bandCost(m, y0, y1) {
    var x0 = Math.round(m.w * 0.05), x1 = Math.round(m.w * 0.95), e = 0, n = 0, s = 0, s2 = 0;
    for (var y = y0; y < y1; y++) {
      for (var x = x0; x < x1; x++) {
        var i = y * m.w + x, v = m.L[i];
        s += v; s2 += v * v;
        if (x + 1 < m.w) e += Math.abs(m.L[i + 1] - v);
        if (y + 1 < m.h) e += Math.abs(m.L[i + m.w] - v);
        n++;
      }
    }
    var mean = s / n, sd = Math.sqrt(Math.max(0, s2 / n - mean * mean));
    return { cost: e / n + sd * 0.5, mean: mean };
  }

  function best(m, lo, hi, hh, bias) {
    var pick = null;
    for (var yc = Math.max(lo, hh); yc <= Math.min(hi, m.h - hh); yc++) {
      var r = bandCost(m, yc - hh, yc + hh);
      var c = r.cost + bias(yc) * 0.01; // 비슷하면 가장자리(밈의 관례 자리)를 조금 더 선호
      if (!pick || c < pick.c) pick = { yc: yc, c: c, mean: r.mean };
    }
    return pick;
  }

  function analyze(scene) {
    if (!scene || !scene.bitmap) return null;
    var m = lumaMap(scene);
    var fsGrid = Math.min(m.W, m.H) * scene.style.size / 100 * (m.w / m.W);
    var hh = Math.max(2, Math.round(fsGrid * 0.75));
    var mid = Math.round(m.h / 2);
    var top = best(m, 0, mid, hh, function (y) { return y / m.h; });
    var bottom = best(m, mid, m.h, hh, function (y) { return (m.h - y) / m.h; });
    if (!top || !bottom) return null;
    var lum = (top.mean + bottom.mean) / 2;
    return {
      top: { y: top.yc / m.h, lum: top.mean },
      bottom: { y: bottom.yc / m.h, lum: bottom.mean },
      color: lum > 0.62 ? '#111111' : '#FFFFFF'
    };
  }

  return { analyze: analyze };
})();
