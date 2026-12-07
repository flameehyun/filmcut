// 장면(scene)을 캔버스에 그린다. 미리보기와 저장본이 같은 함수를 쓰므로 보이는 그대로 저장된다.
// 그리는 순서: 사진 → 스티커 → 문구 → 말풍선 → 가리기. 가리기는 항상 맨 마지막이라 무엇도 그 위를 덮지 못한다.
// 문구·스티커·말풍선 좌표는 프레임 기준(0~1), 가린 영역은 사진 기준(0~1)이다.
window.SC = window.SC || {};
SC.canvas = (function () {
  'use strict';
  var RATIOS = { '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920], '16:9': [1920, 1080] };
  var FAMILIES = {
    gothic: ['900', '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'],
    gothicSub: ['700', '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Microsoft YaHei", "Yu Gothic", sans-serif'],
    serifSub: ['400', 'Batang, AppleMyungjo, "Noto Serif KR", serif'],
    impact: ['400', 'Impact, "Arial Black", "Malgun Gothic", sans-serif'],
    serif: ['700', 'Batang, AppleMyungjo, "Noto Serif KR", serif'],
    mono: ['700', '"Courier New", Consolas, "D2Coding", "Malgun Gothic", monospace']
  };
  var EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  var BUBBLE_FAMILY = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  var EFFECTS = ['subtitle', 'memo', 'label', 'outline', 'typewriter', 'basic'];
  var BUBBLES = ['talk', 'dark', 'shout', 'memo'];
  var REDACT = '#111111';
  var EM_SCALE = 1.4;

  function size(ratio) { return RATIOS[ratio] || RATIOS['1:1']; }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
  function font(key, px) { var f = FAMILIES[key] || FAMILIES.gothic; return f[0] + ' ' + Math.round(px) + 'px ' + f[1]; }
  // 사진에서 뽑은 색처럼 정해진 5색이 아닌 글자색도 받으므로, 어두운 색인지는 밝기로 판단한다
  function isDarkColor(c) {
    var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || '');
    if (!m) return false;
    return (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 < 0.42;
  }
  function accentFor(color) { return color === '#FFD866' ? '#FF9E80' : isDarkColor(color) ? '#6C4CE0' : '#FFD866'; }
  function secondFor(color) { return color === '#FF9E80' ? '#A68CFF' : '#FF9E80'; }

  /* ---------- 강조 문법: *단어* ---------- */
  // 별표가 홀수 개면 마지막 별표는 그냥 글자로 둔다
  function parseRuns(str) {
    var parts = String(str).split('*');
    if (parts.length % 2 === 0) { var last = parts.pop(); parts[parts.length - 1] += '*' + last; }
    return parts.map(function (t, i) { return { t: t, em: i % 2 === 1 }; }).filter(function (r) { return r.t; });
  }
  function toWords(runs) {
    var words = [], cur = [];
    function push(ch, em) { var l = cur[cur.length - 1]; if (l && l.em === em) l.t += ch; else cur.push({ t: ch, em: em }); }
    runs.forEach(function (r) {
      Array.from(r.t).forEach(function (ch) {
        if (/\s/.test(ch)) { if (cur.length) { words.push({ segs: cur, glue: false }); cur = []; } }
        else push(ch, r.em);
      });
    });
    if (cur.length) words.push({ segs: cur, glue: false });
    return words;
  }
  function layoutText(ctx, str, fs, fontKey, maxW, emScale) {
    var es = emScale || EM_SCALE;
    var base = font(fontKey, fs), em = font(fontKey, fs * es);
    function m(t, isEm) { ctx.font = isEm ? em : base; return ctx.measureText(t).width; }
    function wordW(w) { return w.segs.reduce(function (a, s) { return a + m(s.t, s.em); }, 0); }
    var space = m(' ', false), lines = [], broke = false;
    // Enter로 나눈 문단마다 따로 줄을 짠다 (빈 문단은 빈 줄로 남긴다)
    String(str).split('\n').forEach(function (para) {
      var r = wrapParagraph(para);
      if (r.broke) broke = true;
      if (r.lines.length) lines = lines.concat(r.lines); else lines.push({ words: [], w: 0 });
    });
    lines.forEach(function (l) {
      var big = l.words.some(function (w) { return w.segs.some(function (s) { return s.em; }); });
      l.size = big ? fs * es : fs;
      l.h = l.size * 1.18;
    });
    return {
      lines: lines, base: base, em: em, space: space, broke: broke,
      width: lines.reduce(function (a, l) { return Math.max(a, l.w); }, 0),
      height: lines.reduce(function (a, l) { return a + l.h; }, 0)
    };

    // 어절(띄어쓰기 단위)로 줄을 나누고, 한 어절이 폭보다 길 때만 글자 단위로 자른다(broke = true)
    function wrapParagraph(para) {
    var words = [], cut = false;
    toWords(parseRuns(para)).forEach(function (w) {
      if (wordW(w) <= maxW) { words.push(w); return; }
      cut = true;
      // 한 단어가 너무 길면 글자 단위로 잘라 붙인다
      var chunk = { segs: [], glue: w.glue }, cw = 0;
      w.segs.forEach(function (s) {
        Array.from(s.t).forEach(function (ch) {
          var chw = m(ch, s.em);
          if (cw + chw > maxW && cw > 0) { words.push(chunk); chunk = { segs: [], glue: true }; cw = 0; }
          var l = chunk.segs[chunk.segs.length - 1];
          if (l && l.em === s.em) l.t += ch; else chunk.segs.push({ t: ch, em: s.em });
          cw += chw;
        });
      });
      if (chunk.segs.length) words.push(chunk);
    });
    var out = [], line = { words: [], w: 0 };
    words.forEach(function (w) {
      var ww = wordW(w), add = (line.words.length && !w.glue ? space : 0) + ww;
      if (line.words.length && line.w + add > maxW) { out.push(line); line = { words: [w], w: ww }; }
      else { line.words.push(w); line.w += add; }
    });
    if (line.words.length) out.push(line);
    return { lines: out, broke: cut };
    }
  }

  // 자막 효과마다: 글꼴, 크기 비율, 강조 배율, 정렬
  var EFFECT_LOOK = {
    subtitle:   { font: 'sub', size: 1, em: 1.15, align: 'center' },  // 영화 자막
    memo:       { font: 'serif', size: 0.92, em: 1.12, align: 'left' }, // 필름 메모
    label:      { font: 'sub', size: 0.86, em: 1.1, align: 'center' },  // 라벨(둥근 띠)
    outline:    { font: 'own', size: 1.05, em: 1.15, align: 'center' }, // 속이 빈 윤곽선
    typewriter: { font: 'mono', size: 0.84, em: 1.1, align: 'left' },  // 타자기
    basic:      { font: 'own', size: 1, em: EM_SCALE, align: 'center' } // 밈 테두리
  };

  function drawTextBlock(ctx, W, H, t, st, reserveBottom) {
    reserveBottom = reserveBottom || 0;
    var str = (t.text || '').trim();
    if (!str) return null;
    var eff = EFFECTS.indexOf(st.effect) >= 0 ? st.effect : 'subtitle';
    var look = EFFECT_LOOK[eff];
    var fontKey = look.font === 'own' ? st.font : look.font === 'sub' ? (FAMILIES[st.font + 'Sub'] ? st.font + 'Sub' : st.font) : look.font;
    // 크기는 짧은 변 기준: 피드·스토리·썸네일 어디서나 같은 비중으로 보인다
    var baseFs = Math.max(8, Math.min(W, H) * st.size / 100 * look.size), fs = baseFs, L;
    // 긴 문구 자동 맞춤: 어절이 잘리거나 문구가 화면 높이의 1/3을 넘으면 글자를 조금씩 줄인다(최소 45%)
    var fit = st.fit !== false, maxH = H * 0.34, maxW = W * (eff === 'label' ? 0.82 : 0.9);
    for (var k = 0; k < 14; k++) {
      L = layoutText(ctx, str, fs, fontKey, maxW, look.em);
      if (!fit || (!L.broke && L.height <= maxH) || fs <= baseFs * 0.45) break;
      fs = Math.max(baseFs * 0.45, fs * 0.92);
    }
    if (!L.lines.length) return null;
    var padX = eff === 'label' ? fs * 0.45 : fs * 0.15, padY = eff === 'label' ? fs * 0.12 : fs * 0.15;
    var halfW = L.width / 2 + padX, halfH = L.height / 2 + padY;
    var edge = W * 0.035; // 사진 가장자리에 붙지 않게 여백
    var cx = clamp(t.x * W, halfW + edge, W - halfW - edge);
    var cy = clamp(t.y * H, halfH, H - halfH - reserveBottom);
    var dark = isDarkColor(st.color);
    var fill = st.color, accent = accentFor(st.color);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    var top = -L.height / 2;
    L.lines.forEach(function (line) {
      var baseY = top + line.h / 2 + line.size * 0.36;
      var x = look.align === 'left' ? -L.width / 2 : -line.w / 2;
      if (eff === 'label' && line.w > 0) {
        // 줄마다 둥근 반투명 띠 (스토리 텍스트처럼)
        var bar = new Path2D();
        roundRectPath(bar, x - padX, top + line.h * 0.04, line.w + padX * 2, line.h * 0.96, line.h * 0.28);
        ctx.fillStyle = dark ? 'rgba(255,255,255,0.88)' : 'rgba(17,17,17,0.62)';
        ctx.fill(bar);
      }
      line.words.forEach(function (w, wi) {
        if (wi > 0 && !w.glue) x += L.space;
        w.segs.forEach(function (s) {
          ctx.font = s.em ? L.em : L.base;
          var sw = ctx.measureText(s.t).width;
          ctx.save();
          if (eff === 'subtitle') {
            // 굵은 테두리 대신 아주 얇은 반투명 윤곽 + 부드러운 그림자
            ctx.strokeStyle = 'rgba(0,0,0,0.4)';
            ctx.lineWidth = Math.max(1.5, fs * 0.06);
            ctx.strokeText(s.t, x, baseY);
            ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = fs * 0.24; ctx.shadowOffsetY = fs * 0.03;
            ctx.fillStyle = s.em ? '#FFE08A' : fill;
            ctx.fillText(s.t, x, baseY);
          } else if (eff === 'memo') {
            ctx.strokeStyle = 'rgba(0,0,0,0.38)'; ctx.lineWidth = Math.max(1.5, fs * 0.07); ctx.strokeText(s.t, x, baseY);
            ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = fs * 0.4; ctx.shadowOffsetY = fs * 0.04;
            ctx.fillStyle = s.em ? '#FFE08A' : (st.color === '#FFFFFF' ? '#FBF6EC' : fill);
            ctx.fillText(s.t, x, baseY);
          } else if (eff === 'label') {
            ctx.fillStyle = s.em ? (dark ? '#6C4CE0' : '#FFE08A') : fill;
            ctx.fillText(s.t, x, baseY);
          } else if (eff === 'outline') {
            ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = fs * 0.18;
            ctx.strokeStyle = s.em ? '#FFE08A' : fill;
            ctx.lineWidth = Math.max(1.5, fs * 0.045);
            ctx.strokeText(s.t, x, baseY);
          } else if (eff === 'typewriter') {
            ctx.strokeStyle = 'rgba(30,15,0,0.5)'; ctx.lineWidth = Math.max(1.5, fs * 0.08); ctx.strokeText(s.t, x, baseY);
            ctx.shadowColor = 'rgba(255,150,60,0.8)'; ctx.shadowBlur = fs * 0.3;
            ctx.fillStyle = s.em ? '#FF9E5E' : (st.color === '#FFFFFF' ? '#FFF1D6' : fill);
            ctx.fillText(s.t, x, baseY);
          } else {
            // 밈 테두리: 굵은 외곽선 (외곽선 스위치로 끌 수 있음)
            if (st.stroke) {
              ctx.strokeStyle = dark ? '#FFFFFF' : '#111111';
              ctx.lineWidth = Math.max(2, fs * 0.16 * (s.em ? look.em : 1));
              ctx.strokeText(s.t, x, baseY);
            }
            ctx.fillStyle = s.em ? accent : fill;
            ctx.fillText(s.t, x, baseY);
          }
          ctx.restore();
          x += sw;
        });
      });
      top += line.h;
    });
    ctx.restore();
    return { x: cx - halfW, y: cy - halfH, w: halfW * 2, h: halfH * 2, scale: fs / baseFs, lines: L.lines.length };
  }

  /* ---------- 말풍선 ---------- */
  function wrapPlain(ctx, text, maxW) {
    var out = [];
    String(text).split('\n').forEach(function (para) {
      var words = para.split(/\s+/).filter(Boolean), line = '';
      if (!words.length) { out.push(''); return; }
      words.forEach(function (w) {
        var test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width <= maxW) { line = test; return; }
        if (line) out.push(line);
        if (ctx.measureText(w).width <= maxW) { line = w; return; }
        var part = '';
        Array.from(w).forEach(function (ch) {
          if (part && ctx.measureText(part + ch).width > maxW) { out.push(part); part = ch; } else part += ch;
        });
        line = part;
      });
      if (line) out.push(line);
    });
    return out.length ? out : [''];
  }
  function roundRectPath(p, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    p.moveTo(x + r, y);
    p.arcTo(x + w, y, x + w, y + h, r);
    p.arcTo(x + w, y + h, x, y + h, r);
    p.arcTo(x, y + h, x, y, r);
    p.arcTo(x, y, x + w, y, r);
    p.closePath();
  }
  // 말풍선 모양마다 색·글꼴·모서리 (외곽선 없이 면으로만)
  var BUBBLE_LOOK = {
    talk:  { fill: 'rgba(255,255,255,0.94)', ink: '#1D1D22', weight: '600', family: BUBBLE_FAMILY, radius: 1.1, padX: 1.8, padY: 1.3, tail: 'soft' },
    dark:  { fill: 'rgba(22,22,26,0.88)', ink: '#F2EFEA', weight: '600', family: BUBBLE_FAMILY, radius: 1.1, padX: 1.8, padY: 1.3, tail: 'soft' },
    shout: { fill: '#FF8A3D', ink: '#1A0E05', weight: '800', family: BUBBLE_FAMILY, radius: 0.35, padX: 1.6, padY: 1.1, tail: 'sharp', scale: 1.12 },
    memo:  { fill: '#F6F1E6', ink: '#4A3C2E', weight: '400', family: 'Batang, AppleMyungjo, "Noto Serif KR", serif', radius: 0.12, padX: 2.2, padY: 1.8, tail: null, tilt: -2.5 }
  };
  function bubbleKind(k) { return k === 'think' ? 'talk' : (BUBBLES.indexOf(k) >= 0 ? k : 'talk'); } // 예전 '생각' 말풍선은 대화로
  function bubbleLayout(ctx, W, H, b) {
    var look = BUBBLE_LOOK[bubbleKind(b.kind)];
    var fs = Math.max(8, Math.min(W, H) * clamp(b.size || 5, 3, 10) / 100) * (look.scale || 1);
    ctx.font = look.weight + ' ' + Math.round(fs) + 'px ' + look.family;
    var lines = wrapPlain(ctx, (b.text || '').trim() || ' ', W * 0.42);
    var tw = Math.max(fs * 1.6, lines.reduce(function (a, l) { return Math.max(a, ctx.measureText(l).width); }, 0));
    var lh = fs * 1.3, th = lines.length * lh;
    var bw = tw + fs * look.padX, bh = th + fs * look.padY;
    var cx = clamp(b.x * W, bw / 2 + 6, W - bw / 2 - 6), cy = clamp(b.y * H, bh / 2 + 6, H - bh / 2 - 6);
    return { look: look, fs: fs, lines: lines, lh: lh, th: th, bw: bw, bh: bh, cx: cx, cy: cy, tx: b.tx * W, ty: b.ty * H };
  }
  function drawBubble(ctx, W, H, b) {
    var L = bubbleLayout(ctx, W, H, b), look = L.look;
    var cx = L.cx, cy = L.cy, bw = L.bw, bh = L.bh;
    var dx = L.tx - cx, dy = L.ty - cy, dist = Math.hypot(dx, dy) || 1, ux = dx / dist, uy = dy / dist, px = -uy, py = ux;
    var a = bw / 2, bb = bh / 2;
    var edge = 1 / Math.sqrt((ux / a) * (ux / a) + (uy / bb) * (uy / bb)); // 몸통 가장자리까지 거리(타원 근사)
    var hasTail = !!look.tail && dist > edge * 1.05;
    // 몸통과 꼬리를 한 경로에 담아 한 번에 칠한다 → 반투명이어도 겹친 곳이 진해지지 않음
    var shape = new Path2D();
    roundRectPath(shape, cx - bw / 2, cy - bh / 2, bw, bh, look.radius * L.fs);
    if (hasTail) {
      var inset = edge * 0.55, hw = Math.min(bw, bh) * (look.tail === 'soft' ? 0.2 : 0.17);
      var bx = cx + ux * inset, by = cy + uy * inset;
      // 꼬리를 몸통과 같은 방향(시계 방향)으로 그려야 겹친 곳이 구멍으로 빠지지 않는다
      if ((L.tx - (bx + px * hw)) * (-2 * py * hw) - (L.ty - (by + py * hw)) * (-2 * px * hw) < 0) { px = -px; py = -py; }
      var x1 = bx + px * hw, y1 = by + py * hw, x2 = bx - px * hw, y2 = by - py * hw;
      var tail = new Path2D();
      tail.moveTo(x1, y1);
      if (look.tail === 'soft') {
        // 메신저 말풍선처럼 살짝 휘며 가늘어지는 꼬리
        var mx = (bx + L.tx) / 2, my = (by + L.ty) / 2;
        tail.quadraticCurveTo(mx + px * hw * 0.15, my + py * hw * 0.15, L.tx, L.ty);
        tail.quadraticCurveTo(mx - px * hw * 0.55, my - py * hw * 0.55, x2, y2);
      } else {
        tail.lineTo(L.tx, L.ty);
        tail.lineTo(x2, y2);
      }
      tail.closePath();
      shape.addPath(tail);
    }
    ctx.save();
    if (look.tilt) { ctx.translate(cx, cy); ctx.rotate(look.tilt * Math.PI / 180); ctx.translate(-cx, -cy); }
    ctx.fillStyle = look.fill;
    ctx.fill(shape, 'nonzero');
    if (look.tilt) {
      // 쪽지: 위에 반투명 종이테이프 한 조각
      ctx.fillStyle = 'rgba(232,96,28,0.32)';
      var tw2 = Math.min(bw * 0.38, L.fs * 3.2), th2 = L.fs * 0.7;
      ctx.translate(cx, cy - bh / 2);
      ctx.rotate(4 * Math.PI / 180);
      ctx.fillRect(-tw2 / 2, -th2 / 2, tw2, th2);
      ctx.rotate(-4 * Math.PI / 180);
      ctx.translate(-cx, -(cy - bh / 2));
    }
    ctx.fillStyle = look.ink;
    ctx.font = look.weight + ' ' + Math.round(L.fs) + 'px ' + look.family;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    L.lines.forEach(function (ln, i) { ctx.fillText(ln, cx, cy - L.th / 2 + L.lh * (i + 0.5)); });
    ctx.restore();
    return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, tail: look.tail ? { x: L.tx, y: L.ty } : null, handle: Math.max(14, L.fs * 0.6) };
  }

  /* ---------- 스티커 ---------- */
  var imgCache = new Map(), onImageReady = null;
  function getImage(src) {
    var e = imgCache.get(src);
    if (e) return e;
    var img = new Image();
    e = { img: img, ready: false, sil: null };
    e.promise = new Promise(function (resolve) {
      img.onload = function () {
        // 칼선 스티커처럼 흰 테두리를 두르기 위해 흰 실루엣을 미리 만들어 둔다
        var c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        var x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = '#FFFFFF';
        x.fillRect(0, 0, c.width, c.height);
        e.sil = c;
        e.ready = true;
        resolve(true);
        if (onImageReady) onImageReady();
      };
      img.onerror = function () { resolve(false); };
    });
    img.src = src;
    imgCache.set(src, e);
    return e;
  }
  function preload(scene) {
    return Promise.all((scene.stickers || []).filter(function (s) { return s.kind === 'image'; }).map(function (s) { return getImage(s.src).promise; }));
  }
  function drawSticker(ctx, W, H, s) {
    var sz = clamp(s.s, 0.03, 0.8) * Math.min(W, H), w = sz, h = sz;
    ctx.save();
    ctx.translate(s.x * W, s.y * H);
    ctx.rotate((s.rot || 0) * Math.PI / 180);
    if (s.kind === 'emoji') {
      ctx.font = Math.round(sz * 0.86) + 'px ' + EMOJI_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.emoji, 0, sz * 0.04);
    } else {
      var e = getImage(s.src);
      if (e.ready) {
        h = sz * e.img.naturalHeight / e.img.naturalWidth;
        var o = Math.max(3, sz * 0.045); // 인스타 스티커처럼 도톰한 흰 테두리
        for (var k = 0; k < 16; k++) {
          var ang = k * Math.PI / 8;
          ctx.drawImage(e.sil, -w / 2 + Math.cos(ang) * o, -h / 2 + Math.sin(ang) * o, w, h);
        }
        ctx.drawImage(e.img, -w / 2, -h / 2, w, h);
      }
    }
    ctx.restore();
    var r = Math.max(w, h) / 2;
    return { x: s.x * W - r, y: s.y * H - r, w: r * 2, h: r * 2 };
  }

  /* ---------- 필름 사진 효과 ---------- */
  // 미리보기와 저장 파일이 똑같이 나오도록, 입자 무늬는 고정된 씨앗으로 한 번만 만들어 둔다
  var grainTile = null;
  function getGrain() {
    if (grainTile) return grainTile;
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var x = c.getContext('2d'), img = x.createImageData(256, 256), s = 20261206;
    for (var i = 0; i < img.data.length; i += 4) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      var v = 64 + ((s >>> 24) >> 1); // 64~191: 가운데 회색 근처의 잔잔한 잡음
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    grainTile = c;
    return c;
  }
  function filmDate() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return "'" + String(d.getFullYear()).slice(2) + ' ' + p(d.getMonth() + 1) + ' ' + p(d.getDate());
  }
  // 사진 위에만 입히는 필름 색감·빛샘·비네팅·입자 (문구·스티커·말풍선은 그 위에 선명하게)
  function drawFilm(ctx, W, H, f) {
    // 화질: 지금까지 그린 사진을 작게 줄였다가 다시 키워 일회용 카메라처럼 흐릿하게 (확대·축소된 캔버스에서도 맞게 실제 픽셀 기준)
    var q = f.quality === 'soft' ? 0.35 : f.quality === 'normal' ? 0.7 : 1;
    if (q < 1) {
      var cw = ctx.canvas.width, ch = ctx.canvas.height, tmp = document.createElement('canvas');
      tmp.width = Math.max(1, Math.round(cw * q)); tmp.height = Math.max(1, Math.round(ch * q));
      var tx = tmp.getContext('2d');
      tx.imageSmoothingQuality = 'high';
      tx.drawImage(ctx.canvas, 0, 0, tmp.width, tmp.height);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tmp, 0, 0, cw, ch);
      ctx.restore();
    }
    ctx.save();
    if (f.tone === 'mono') {
      ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,236,210,0.3)'; ctx.fillRect(0, 0, W, H);
    } else if (f.tone === 'warm') {
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,160,70,0.38)'; ctx.fillRect(0, 0, W, H);
    } else if (f.tone === 'cool') {
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(60,170,165,0.34)'; ctx.fillRect(0, 0, W, H);
    } else if (f.tone === 'tungsten') { // 밤거리 영화 필름: 푸른 그림자
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(40,100,200,0.42)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'color-dodge'; ctx.fillStyle = 'rgba(40,10,0,0.25)'; ctx.fillRect(0, 0, W, H);
    } else if (f.tone === 'faded') { // 오래된 앨범: 누렇게 바램
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(235,200,110,0.5)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = 'rgba(80,66,40,0.32)'; ctx.fillRect(0, 0, W, H);
    }
    if (f.tone !== 'none') { // 바랜 느낌: 어두운 곳을 살짝 들어 올림
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = 'rgba(46,34,40,0.22)'; ctx.fillRect(0, 0, W, H);
    }
    if (f.flash) { // 일회용 카메라 플래시: 가운데가 하얗게 번쩍, 가장자리는 어둡게
      var fl = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.55);
      fl.addColorStop(0, 'rgba(255,255,255,0.38)'); fl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = fl; ctx.fillRect(0, 0, W, H);
    }
    if (f.leak && f.tone !== 'mono') {
      var g = ctx.createRadialGradient(W * 0.96, H * 0.04, 0, W * 0.96, H * 0.04, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(255,118,46,0.6)'); g.addColorStop(0.5, 'rgba(255,80,40,0.18)'); g.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (f.vignette) {
      var v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.38, W / 2, H / 2, Math.hypot(W, H) / 2);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }
    if (f.grain > 0) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = Math.min(1, f.grain / 100) * 0.55;
      ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }
  // 필름 카메라처럼 사진 귀퉁이에 찍히는 주황색 날짜
  function drawStamp(ctx, W, H, f) {
    var s = Math.max(12, Math.min(W, H) * 0.042), m = Math.min(W, H) * 0.05, txt = (f.date || '').trim() || filmDate();
    ctx.save();
    ctx.font = '700 ' + Math.round(s) + 'px Consolas, "Courier New", ui-monospace, monospace';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = f.stampPos === 'left' ? 'left' : 'right';
    var x = f.stampPos === 'left' ? m : W - m, y = H - m;
    ctx.shadowColor = 'rgba(255,100,20,0.95)'; ctx.shadowBlur = s * 0.45;
    ctx.fillStyle = '#FF7A2E'; ctx.fillText(txt, x, y);
    ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,214,170,0.92)'; ctx.fillText(txt, x, y);
    ctx.restore();
  }

  /* ---------- 여러 컷 레이아웃 (네컷 · 필름 스트립) ---------- */
  // single: 사진 한 장, grid: 2×2 네컷 사진, strip: 구멍 뚫린 필름 띠에 네 컷
  var LAYOUTS = ['single', 'grid', 'strip'];
  var STRIP_INK = '#17140F', STRIP_HOLE = '#EFE6D5', GRID_PAPER = '#FBF8F2';
  function layoutKind(scene) { return LAYOUTS.indexOf(scene && scene.layout) >= 0 ? scene.layout : 'single'; }
  // 띠 하나(가로·세로)에 구멍 줄과 컷 칸을 나눈다
  function stripParts(x, y, w, h, vertical, n) {
    var across = vertical ? w : h, along = vertical ? h : w;
    var band = across * (n > 2 ? 0.12 : 0.14), pad = band * 0.32;
    var fa = across - band * 2, fl = (along - pad * (n + 1)) / n;
    var frames = [], holes = [];
    for (var i = 0; i < n; i++) {
      var o = pad + i * (fl + pad);
      frames.push(vertical ? { x: x + band, y: y + o, w: fa, h: fl } : { x: x + o, y: y + band, w: fl, h: fa });
    }
    var hs = band * 0.38, hl = hs * 1.3, step = hl * 2.1, count = Math.floor((along - step * 0.4) / step);
    var start = (along - (count - 1) * step) / 2, inset = (band - hs) / 2;
    for (var k = 0; k < count; k++) {
      var c = start + k * step;
      [inset, across - band + inset].forEach(function (a) {
        holes.push(vertical ? { x: x + a, y: y + c - hl / 2, w: hs, h: hl } : { x: x + c - hl / 2, y: y + a, w: hl, h: hs });
      });
    }
    return { frames: frames, holes: holes };
  }
  function cellRects(scene, W, H) {
    var kind = layoutKind(scene), m, g;
    if (kind === 'grid') {
      m = Math.round(Math.min(W, H) * 0.045); g = Math.round(Math.min(W, H) * 0.022);
      var cw = (W - m * 2 - g) / 2, ch = (H - m * 2 - g) / 2, out = [];
      for (var r = 0; r < 2; r++) for (var c = 0; c < 2; c++) out.push({ x: m + c * (cw + g), y: m + r * (ch + g), w: cw, h: ch });
      return { kind: kind, frames: out, holes: [], seams: [] };
    }
    if (kind === 'strip') {
      var a = W / H, parts;
      if (a < 0.7) { parts = stripParts(0, 0, W, H, true, 4); return { kind: kind, frames: parts.frames, holes: parts.holes, seams: [] }; }
      if (a > 1.4) { parts = stripParts(0, 0, W, H, false, 4); return { kind: kind, frames: parts.frames, holes: parts.holes, seams: [] }; }
      // 정사각·세로 4:5는 필름 띠 두 줄을 나란히 (인화 전 밀착 인화지처럼)
      var half = W / 2, p1 = stripParts(0, 0, half, H, true, 2), p2 = stripParts(half, 0, half, H, true, 2);
      return { kind: kind, frames: p1.frames.concat(p2.frames), holes: p1.holes.concat(p2.holes), seams: [half] };
    }
    return { kind: 'single', frames: [{ x: 0, y: 0, w: W, h: H }], holes: [], seams: [] };
  }
  function cellBitmap(scene, i) { return i === 0 ? scene.bitmap : (scene.cells && scene.cells[i]) || null; }
  // 칸 안에 사진을 꽉 채우고(cover) 넘치는 부분은 pan 비율만큼 잘라 낸다
  function coverRect(b, cell, pan) {
    if (!b) return { dx: cell.x, dy: cell.y, dw: cell.w, dh: cell.h, cw: cell.w, ch: cell.h };
    var s = Math.max(cell.w / b.width, cell.h / b.height), dw = b.width * s, dh = b.height * s;
    pan = pan || { x: 0.5, y: 0.5 };
    return { dx: cell.x + (cell.w - dw) * pan.x, dy: cell.y + (cell.h - dh) * pan.y, dw: dw, dh: dh, cw: cell.w, ch: cell.h };
  }
  // 몇 번째 칸을 눌렀는지 (칸 밖이면 -1)
  function cellAt(scene, W, H, p) {
    var fr = cellRects(scene, W, H).frames;
    for (var i = 0; i < fr.length; i++) { var f = fr[i]; if (p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h) return i; }
    return -1;
  }
  function framePath(ctx, frames) {
    ctx.beginPath();
    frames.forEach(function (f) { ctx.rect(f.x, f.y, f.w, f.h); });
  }
  function drawLayoutBase(ctx, W, H, scene, L, opts) {
    var strip = L.kind === 'strip';
    ctx.fillStyle = strip ? STRIP_INK : GRID_PAPER;
    ctx.fillRect(0, 0, W, H);
    if (strip) {
      ctx.fillStyle = STRIP_HOLE;
      L.holes.forEach(function (h) { var p = new Path2D(); roundRectPath(p, h.x, h.y, h.w, h.h, Math.min(h.w, h.h) * 0.22); ctx.fill(p); });
      ctx.fillStyle = 'rgba(239,230,213,0.16)';
      L.seams.forEach(function (sx) { ctx.fillRect(sx - 1, 0, 2, H); });
      // 필름 가장자리 인쇄: 컷 번호
      ctx.font = '700 ' + Math.round(Math.min(W, H) * 0.022) + 'px Consolas, "Courier New", monospace';
      ctx.fillStyle = 'rgba(255,138,61,0.85)'; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      if (L.frames[1].y > L.frames[0].y) L.frames.forEach(function (f, i) { ctx.fillText(String(i + 1) + (i % 2 ? 'A' : ''), f.x + f.w * 0.03, f.y + f.h + Math.min(W, H) * 0.004); });
    }
    L.frames.forEach(function (f, i) {
      var b = cellBitmap(scene, i);
      ctx.save();
      ctx.beginPath(); ctx.rect(f.x, f.y, f.w, f.h); ctx.clip();
      if (b) {
        var r = coverRect(b, f, i === 0 ? scene.pan : null);
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(b, r.dx, r.dy, r.dw, r.dh);
      } else {
        ctx.fillStyle = strip ? '#2E2924' : '#E6DED0';
        ctx.fillRect(f.x, f.y, f.w, f.h);
        if (opts.ui) { // 편집 중에만: 비어 있는 칸에 + 표시 (저장본에는 그리지 않음)
          var s = Math.min(f.w, f.h) * 0.12, cx = f.x + f.w / 2, cy = f.y + f.h / 2;
          ctx.strokeStyle = strip ? 'rgba(239,230,213,0.55)' : 'rgba(43,38,33,0.4)';
          ctx.lineWidth = Math.max(3, s * 0.12); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy); ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s); ctx.stroke();
        }
      }
      ctx.restore();
    });
  }

  /* ---------- 장면 ---------- */
  // 사진 기준 좌표(가리기·스티커 따기)는 언제나 첫 번째 사진 기준이다
  function imageRect(scene, W, H) {
    var L = cellRects(scene, W, H), f = L.frames[0], b = scene.bitmap;
    if (L.kind === 'single') {
      if (!b) return { dx: 0, dy: 0, dw: W, dh: H, cw: W, ch: H };
      var s = Math.max(W / b.width, H / b.height);
      var dw = b.width * s, dh = b.height * s;
      return { dx: (W - dw) * scene.pan.x, dy: (H - dh) * scene.pan.y, dw: dw, dh: dh, cw: W, ch: H };
    }
    return coverRect(b, f, scene.pan);
  }
  function redactRect(r, img) {
    return { x: img.dx + r.x * img.dw, y: img.dy + r.y * img.dh, w: r.w * img.dw, h: r.h * img.dh };
  }
  function dashed(ctx, b, W, color) {
    if (!b) return;
    ctx.save();
    var lw = Math.max(2, W / 300);
    ctx.lineWidth = lw;
    ctx.setLineDash([lw * 4, lw * 3]);
    ctx.strokeStyle = color || '#A68CFF';
    ctx.strokeRect(b.x - lw * 2, b.y - lw * 2, b.w + lw * 4, b.h + lw * 4);
    ctx.restore();
  }

  function render(ctx, W, H, scene, opts) {
    opts = opts || {};
    var img = imageRect(scene, W, H);
    var boxes = { texts: {}, stickers: {}, bubbles: {} };
    var L = cellRects(scene, W, H), multi = L.kind !== 'single';
    var anyPhoto = L.frames.some(function (f, i) { return !!cellBitmap(scene, i); });
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (multi) {
      drawLayoutBase(ctx, W, H, scene, L, opts);
    } else {
      ctx.fillStyle = scene.bitmap ? '#FFFFFF' : (opts.placeholder || '#FFFFFF');
      ctx.fillRect(0, 0, W, H);
      if (scene.bitmap) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(scene.bitmap, img.dx, img.dy, img.dw, img.dh);
      }
    }
    var film = scene.film && scene.film.on ? scene.film : null;
    if (film && anyPhoto) {
      // 여러 컷이면 필름 색감은 사진 칸 안에만 (틀·구멍은 그대로)
      if (multi) { ctx.save(); framePath(ctx, L.frames); ctx.clip(); drawFilm(ctx, W, H, film); ctx.restore(); }
      else drawFilm(ctx, W, H, film);
    }
    (scene.stickers || []).forEach(function (s) { boxes.stickers[s.id] = drawSticker(ctx, W, H, s); });
    // 날짜 도장을 찍으면 문구가 도장 자리(아래 가장자리)를 비켜 가도록 아래 여백을 둔다
    var reserve = film && film.stamp && !multi ? Math.min(W, H) * 0.075 : 0;
    (scene.texts || []).forEach(function (t) { boxes.texts[t.id] = drawTextBlock(ctx, W, H, t, scene.style, reserve); });
    (scene.bubbles || []).forEach(function (b) { boxes.bubbles[b.id] = drawBubble(ctx, W, H, b); });
    if (film && film.stamp) {
      if (multi) { // 마지막 컷 귀퉁이에 도장
        var lf = L.frames[L.frames.length - 1];
        ctx.save(); ctx.translate(lf.x, lf.y); drawStamp(ctx, lf.w, lf.h, film); ctx.restore();
      } else drawStamp(ctx, W, H, film);
    }

    // 가리기: 항상 맨 위, 완전히 불투명한 단색 (여러 컷이면 첫 컷 안에서만)
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = REDACT;
    if (multi) { ctx.save(); ctx.beginPath(); ctx.rect(L.frames[0].x, L.frames[0].y, L.frames[0].w, L.frames[0].h); ctx.clip(); }
    (scene.redactions || []).forEach(function (r) { var rr = redactRect(r, img); ctx.fillRect(rr.x, rr.y, rr.w, rr.h); });
    if (multi) ctx.restore();

    // 편집 중 표시 (저장본에는 그리지 않음)
    if (opts.ui) {
      var sel = opts.sel || {};
      if (opts.activeText) dashed(ctx, boxes.texts[opts.activeText], W);
      if (sel.type === 'sticker') dashed(ctx, boxes.stickers[sel.id], W, '#5CC2BC');
      if (sel.type === 'redact' && scene.redactions[sel.index]) dashed(ctx, redactRect(scene.redactions[sel.index], img), W, '#FFD866');
      if (sel.type === 'bubble' && boxes.bubbles[sel.id] && boxes.bubbles[sel.id].tail) {
        var bb = boxes.bubbles[sel.id];
        dashed(ctx, bb, W, '#FF9E80');
        ctx.save();
        ctx.beginPath();
        ctx.arc(bb.tail.x, bb.tail.y, bb.handle, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,158,128,0.9)';
        ctx.fill();
        ctx.lineWidth = Math.max(2, W / 360);
        ctx.strokeStyle = '#111111';
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
    return { boxes: boxes, img: img };
  }

  // 저장본: 새 캔버스에 한 장으로 그린 뒤 다시 인코딩한다. 원본 파일의 숨은 정보는 이 과정에서 따라오지 않는다.
  async function exportBlob(scene, format, quality) {
    await preload(scene);
    var wh = size(scene.ratio);
    var c = document.createElement('canvas');
    c.width = wh[0];
    c.height = wh[1];
    render(c.getContext('2d', { willReadFrequently: true }), wh[0], wh[1], scene, {});
    var type = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    return new Promise(function (resolve, reject) {
      c.toBlob(function (b) { if (b) resolve(b); else reject(new Error('toBlob failed')); }, type, quality || 0.92);
    });
  }

  // 저장한 파일을 다시 열어, 같은 장면을 같은 크기로 그린 미리보기와 픽셀 단위로 비교한다
  async function compareWithFile(scene, blob) {
    var wh = size(scene.ratio), W = wh[0], H = wh[1];
    await preload(scene);
    var exp = document.createElement('canvas');
    exp.width = W; exp.height = H;
    var ex = exp.getContext('2d', { willReadFrequently: true });
    render(ex, W, H, scene, {});
    var bmp = await createImageBitmap(blob);
    var got = document.createElement('canvas');
    got.width = bmp.width; got.height = bmp.height;
    var gx = got.getContext('2d', { willReadFrequently: true });
    gx.drawImage(bmp, 0, 0);
    var sameSize = bmp.width === W && bmp.height === H, diff = 0, sum = 0, n = W * H;
    if (sameSize) {
      var a = ex.getImageData(0, 0, W, H).data, b = gx.getImageData(0, 0, W, H).data;
      for (var i = 0; i < a.length; i += 4) {
        var d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        if (d) diff++;
        sum += d / 3;
      }
    }
    return { expectedW: W, expectedH: H, w: bmp.width, h: bmp.height, sameSize: sameSize, diffPixels: sameSize ? diff : n, mean: sameSize ? sum / n : 255, expected: exp, saved: got };
  }

  return {
    RATIOS: RATIOS, REDACT: REDACT, EFFECTS: EFFECTS, BUBBLES: BUBBLES, LAYOUTS: LAYOUTS,
    size: size, imageRect: imageRect, cellRects: cellRects, cellAt: cellAt, isDarkColor: isDarkColor, redactRect: redactRect, render: render, exportBlob: exportBlob, compareWithFile: compareWithFile,
    parseRuns: parseRuns, preload: preload, getImage: getImage, filmDate: filmDate,
    onImageReady: function (fn) { onImageReady = fn; }
  };
})();
