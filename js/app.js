// 화면 연결: 편집(첫 화면) → 저장. 사진은 메모리에만 두고, 어디에도 저장하거나 보내지 않는다.
// 사용자 입력(파일 이름, 문구, 템플릿 이름)은 항상 textContent로만 화면에 넣는다.
(function () {
  'use strict';
  var I = SC.i18n, ST = SC.storage, CV = SC.canvas, EX = SC.exif, TP = SC.template, FL = SC.files;
  // 한 줄(8칸)씩 묶음: 표정 · 하트 2줄 · 동물 2줄 · 바다와 자연 · 책갈피와 문구 · 기타
  var EMOJIS = [
    '😂', '🥹', '😴', '🤯', '😎', '🥲', '😡', '🙄',
    '❤️', '🧡', '💛', '💚', '💙', '💜', '🤎', '🖤',
    '🤍', '💕', '💞', '💓', '💗', '💖', '💘', '💝',
    '🐶', '🐱', '🐰', '🐻', '🐼', '🦊', '🐹', '🐨',
    '🐥', '🐧', '🐬', '🐳', '🦭', '🐢', '🦋', '🐟',
    '🌊', '🐚', '🌴', '☀️', '🌙', '⭐', '🌸', '🍀',
    '🔖', '📑', '📚', '📖', '✏️', '📌', '🎞️', '📷',
    '👍', '🔥', '💯', '✨', '💦', '☕', '🎉', '🎈'];
  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

  var settings = ST.load();
  var DEFAULT_POS = { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.86 } };
  var scene = {
    bitmap: null,
    ratio: settings.ratio,
    pan: { x: 0.5, y: 0.5 },
    style: { font: settings.font, size: settings.size, color: settings.color, stroke: settings.stroke, fit: settings.fit, effect: settings.effect },
    texts: [
      { id: 'top', text: '', x: DEFAULT_POS.top.x, y: DEFAULT_POS.top.y },
      { id: 'bottom', text: '', x: DEFAULT_POS.bottom.x, y: DEFAULT_POS.bottom.y }
    ],
    stickers: [],
    bubbles: [],
    redactions: [],
    film: Object.assign({}, settings.film),
    layout: 'single',
    cells: [null, null, null, null]
  };
  var photo = { name: '', meta: null, thumbUrl: null };
  // 사진마다 사용 권한 기록 (사진을 바꾸면 새로 기록). 사진과 마찬가지로 어디에도 보내지 않는다.
  var rights = { kind: '', url: '', basis: '', note: '' };
  var view = 'edit', tool = 'text', sel = { type: null }, drag = null, layout = { boxes: { texts: {}, stickers: {}, bubbles: {} }, img: null };
  var templates = TP.list(), drawer = TP.stickers(), editingTpl = null;

  var pv = $('#preview'), pctx = pv.getContext('2d', { willReadFrequently: true });
  var fileInput = $('#fileInput');

  /* ---------- 공통 ---------- */
  var toastTimer = 0;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }
  function saveSettings() { ST.save(settings); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // 포인터 잡기가 안 되는 환경에서도 끌기는 계속 되도록
  function capture(target, e) { try { target.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } }
  function button(cls, text, onClick, label) {
    var b = el('button', cls, text);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }
  function fmtBytes(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }
  function fmtDate(ms) { var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ---------- 언어·테마 ---------- */
  function setLang(l, persist) {
    I.set(l);
    document.documentElement.lang = l;
    document.title = I.t('app.name');
    I.apply(document);
    syncCutMode();
    albumLast = ''; if (typeof scene !== 'undefined' && scene) renderAlbum();
    // 지금 언어는 버튼에, 나머지 세 언어만 펼침 목록에
    $('#langCur').textContent = LANG_SHORT[l] || l.toUpperCase();
    $$('[data-lang]').forEach(function (b) { b.hidden = b.dataset.lang === l; });
    if (persist) { settings.lang = l; saveSettings(); }
    refresh();
  }
  function isDark() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t) return t === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function updateThemeBtn() {
    var btn = $('#themeBtn');
    btn.textContent = I.t(isDark() ? 'theme.toLight' : 'theme.toDark');
    btn.setAttribute('aria-pressed', String(isDark()));
  }
  var LANG_SHORT = { ko: 'KO', en: 'EN', zh: '中文', ja: '日本語' };
  var langBtn = $('#langBtn'), langMenu = $('#langMenu');
  function langOpen(open, focusBtn) {
    langMenu.hidden = !open;
    langBtn.setAttribute('aria-expanded', String(open));
    if (open) { var first = langMenu.querySelector('button:not([hidden])'); if (first) first.focus(); }
    else if (focusBtn) langBtn.focus();
  }
  langBtn.addEventListener('click', function () { langOpen(langMenu.hidden); });
  $$('[data-lang]').forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang, true); langOpen(false, true); }); });
  document.addEventListener('click', function (e) { if (!langMenu.hidden && !e.target.closest('.langpick')) langOpen(false); });
  $('.langpick').addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !langMenu.hidden) { e.preventDefault(); langOpen(false, true); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !langMenu.hidden) {
      var items = $$('#langMenu button:not([hidden])'), i = items.indexOf(document.activeElement);
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    }
  });
  $('.langpick').addEventListener('focusout', function (e) { if (!langMenu.hidden && !e.currentTarget.contains(e.relatedTarget)) langOpen(false); });
  $('#themeBtn').addEventListener('click', function () {
    var next = isDark() ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    settings.theme = next;
    saveSettings();
    updateThemeBtn();
    schedule(); // 빈 자리 색이 테마를 따라가도록 다시 그림
  });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateThemeBtn);

  /* ---------- 화면 전환 ---------- */
  var ORDER = ['edit', 'check'];
  function show(v) {
    view = v;
    $('#viewEdit').hidden = v !== 'edit';
    $('#viewCheck').hidden = v !== 'check';
    var cur = ORDER.indexOf(v);
    $$('.steps li').forEach(function (li) {
      var i = ORDER.indexOf(li.dataset.step);
      li.className = i === cur ? 'is-on' : (i < cur ? 'is-done' : '');
      if (i === cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    if (v === 'edit') draw();
  }

  // 화면에 계속 남는 안내(거부 이유 등). 토스트와 달리 사라지지 않아 놓치지 않는다.
  // 거부 이유 같은 경고는 다음 동작까지 남기고, 성공 안내는 잠깐 보여 준 뒤 접어 미리보기 자리를 넓힌다
  var msgTimers = {};
  function showMsg(id, text, ok) {
    var m = $(id);
    m.textContent = text || '';
    m.hidden = !text;
    m.className = 'loadmsg' + (ok ? ' ok' : '');
    clearTimeout(msgTimers[id]);
    if (ok && text) msgTimers[id] = setTimeout(function () { if (m.textContent === text) m.hidden = true; }, 6000);
  }
  var REJECT = { empty: 'err.empty', big: 'err.big', notImage: 'err.notImage', unsupported: 'err.unsupported', pixels: 'err.pixels', broken: 'err.decode', decode: 'err.decode' };
  function rejectReason(r) {
    var key = REJECT[r.code] || 'err.decode';
    var vars = { kind: (r.kind || '').toUpperCase(), w: r.size ? r.size.w : 0, h: r.size ? r.size.h : 0, max: Math.round(FL.MAX_BYTES / 1048576) };
    return I.t(key, vars) + ' ' + I.t('err.kept');
  }

  /* ---------- 사진 불러오기 ---------- */
  function setPhoto(bitmap, info) {
    if (scene.bitmap && scene.bitmap.close) scene.bitmap.close();
    if (photo.thumbUrl) URL.revokeObjectURL(photo.thumbUrl);
    photo = info;
    scene.bitmap = bitmap;
    scene.pan = { x: 0.5, y: 0.5 };
    scene.redactions = [];
    sel = { type: null };
    rights = info.rights || { kind: '', url: '', basis: '', note: '' };
    syncRights();
    $('#doneCard').hidden = true;
    lasso = [];
    show('edit');
    try { palette = extractPalette(bitmap); } catch (e) { palette = []; }
    renderPalette();
    refresh();
    drawCut();
    histReset(); // 사진이 바뀌면 가린 곳도 비우므로, 되돌리기 기록은 새 사진부터
  }
  // 파일 검사를 모두 통과한 뒤에만 사진을 바꾼다. 실패하면 지금 작업(사진·문구·스티커)은 그대로 두고 이유를 보여 준다.
  // cell: 여러 컷 레이아웃에서 2~4번째 칸(1~3)에 넣을 때. 0이거나 없으면 첫 사진(기준 사진)을 바꾼다.
  async function loadFile(f, cell) {
    if (!f) return { ok: false, code: 'none' };
    var r = await FL.inspect(f);
    if (!r.ok) { showMsg('#loadMsg', rejectReason(r)); return r; }
    var buf, dec;
    try {
      buf = await f.arrayBuffer();
      dec = await FL.decode(f);
    } catch (e) {
      r = { ok: false, code: 'decode', kind: r.kind };
      showMsg('#loadMsg', rejectReason(r));
      return r;
    }
    if (cell > 0) {
      setCell(cell, dec.bitmap);
      showMsg('#loadMsg', I.t('layout.added', { n: cell + 1 }), true);
      return { ok: true, kind: r.kind, cell: cell };
    }
    var meta = EX.parse(buf);
    var tb = EX.thumbBlob(buf, meta);
    setPhoto(dec.bitmap, { name: f.name || 'image', meta: meta, thumbUrl: tb ? URL.createObjectURL(tb) : null });
    var note = I.t('load.ok', { kind: r.kind.toUpperCase(), w: dec.bitmap.width, h: dec.bitmap.height });
    if (r.mismatch) note += ' ' + I.t('load.mismatch', { kind: r.kind.toUpperCase() });
    if (dec.scaled) note += ' ' + I.t('load.scaled', { max: FL.MAX_SIDE });
    showMsg('#loadMsg', note, true);
    return { ok: true, kind: r.kind, scaled: dec.scaled, mismatch: r.mismatch };
  }
  // 예시 사진 3장(직접 찍은 풍경, 메타데이터 제거한 JPEG). 버튼을 누를 때마다 다음 사진으로 넘어간다.
  var SAMPLES = [{ src: 'assets/sample-sea.jpg', key: 'sample.sea' }, { src: 'assets/sample-daisy.jpg', key: 'sample.daisy' }, { src: 'assets/sample-river.jpg', key: 'sample.river' }];
  var sampleIdx = 0;
  async function loadSample() {
    var s = SAMPLES[sampleIdx % SAMPLES.length];
    sampleIdx++;
    try {
      var res = await fetch(s.src);
      if (!res.ok) throw new Error('missing');
      var bitmap = await createImageBitmap(await res.blob());
      // 여러 컷이면 첫 칸이 차 있을 때 다음 빈 칸부터 채운다
      var slot = isMulti() && scene.bitmap ? nextEmptyCell() : -1;
      if (slot > 0) { setCell(slot, bitmap); showMsg('#loadMsg', I.t('layout.added', { n: slot + 1 }), true); return; }
      setPhoto(bitmap, { name: I.t(s.key), meta: EX.parse(new ArrayBuffer(0)), thumbUrl: null, rights: { kind: 'own', url: '', basis: '', note: I.t('rights.sampleNote') } });
      showMsg('#loadMsg', I.t('load.sampleOk', { n: ((sampleIdx - 1) % SAMPLES.length) + 1, total: SAMPLES.length }), true);
    } catch (e) { showMsg('#loadMsg', I.t('err.decode')); }
  }

  $('#pickBtn').addEventListener('click', function () { fileInput.click(); });
  $('#sampleBtn').addEventListener('click', loadSample);
  $('#pickBtn').addEventListener('click', function () { pendingCell = 0; }, true);
  fileInput.addEventListener('change', function () { var c = pendingCell; pendingCell = 0; loadFile(fileInput.files[0], c); fileInput.value = ''; });
  // 끌어다 놓기·붙여넣기: 여러 컷이고 첫 칸이 차 있으면 다음 빈 칸으로
  function dropTarget() { return isMulti() && scene.bitmap ? Math.max(0, nextEmptyCell()) : 0; }

  var dragDepth = 0;
  function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
  window.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    document.body.classList.add('is-dragging');
    $('#dropOverlay').hidden = false;
  });
  window.addEventListener('dragover', function (e) { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('dragleave', function (e) {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) { document.body.classList.remove('is-dragging'); $('#dropOverlay').hidden = true; }
  });
  window.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('is-dragging');
    $('#dropOverlay').hidden = true;
    loadFile(e.dataTransfer.files[0], dropTarget());
  });
  document.addEventListener('paste', function (e) {
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        e.preventDefault();
        loadFile(items[i].getAsFile(), dropTarget());
        return;
      }
    }
  });

  /* ---------- 미리보기 그리기 ---------- */
  var raf = 0;
  // 사진이 없을 때 빈 자리 색: 앨범 속지에 맞춰 테마마다 다르게
  function slotColor() { return getComputedStyle(document.documentElement).getPropertyValue('--album-slot').trim() || '#3A332C'; }
  function draw() {
    if (view !== 'edit') return;
    // 미리보기 캔버스는 저장 파일과 같은 픽셀 크기로 그린다(화면에서는 CSS로 줄여 보여 줌)
    var wh = CV.size(scene.ratio);
    if (pv.width !== wh[0] || pv.height !== wh[1]) { pv.width = wh[0]; pv.height = wh[1]; }
    layout = CV.render(pctx, wh[0], wh[1], scene, { ui: true, sel: sel, activeText: drag && drag.kind === 'text' ? drag.t.id : null, placeholder: slotColor() });
    $('#emptyHint').hidden = !!scene.bitmap || isMulti();
    renderAlbum();
    histNote();
    // 자동 맞춤으로 글자를 줄였으면 얼마나 줄였는지 알려 준다
    var parts = [];
    [['top', 'text.top'], ['bottom', 'text.bottom']].forEach(function (p) {
      var b = layout.boxes.texts[p[0]];
      if (b && b.scale < 0.995) parts.push(I.t(p[1]) + ' ' + Math.round(b.scale * 100) + '%');
    });
    $('#fitInfo').textContent = parts.length ? I.t('text.fitInfo', { list: parts.join(', ') }) : '';
  }
  // 다음 화면 갱신 때 다시 그린다. 화면 갱신이 멈춘 환경(숨겨진 탭 등)에서도 늦지 않게 짧은 타이머를 함께 건다.
  function schedule() {
    if (raf) return;
    var rafId = 0, tid = 0;
    function run() { if (!raf) return; raf = 0; cancelAnimationFrame(rafId); clearTimeout(tid); draw(); }
    raf = 1;
    rafId = requestAnimationFrame(run);
    tid = setTimeout(run, 50);
  }
  CV.onImageReady(schedule);

  /* ---------- 선택 ---------- */
  function findById(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function select(type, idOrIndex) {
    if (type === 'redact') sel = { type: 'redact', index: idOrIndex };
    else if (type) sel = { type: type, id: idOrIndex };
    else sel = { type: null };
    if (sel.type === 'bubble' && tool !== 'bubble') setTool('bubble');
    if (sel.type === 'sticker' && tool !== 'sticker') setTool('sticker');
    renderBubblePanel();
    renderStickerPanel();
    renderRedactList();
    schedule();
  }

  /* ---------- 캔버스 조작 ---------- */
  function pointOf(e) {
    var r = pv.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * pv.width, y: (e.clientY - r.top) / r.height * pv.height };
  }
  function toImage(p) {
    var img = layout.img;
    return { x: clamp((p.x - img.dx) / img.dw, 0, 1), y: clamp((p.y - img.dy) / img.dh, 0, 1) };
  }
  function inBox(p, b) { return b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; }

  function hitTest(p) {
    var bx = layout.boxes;
    if (sel.type === 'bubble' && bx.bubbles[sel.id] && bx.bubbles[sel.id].tail) {
      var tb = bx.bubbles[sel.id];
      if (Math.hypot(p.x - tb.tail.x, p.y - tb.tail.y) <= tb.handle * 1.6) return { type: 'tail', id: sel.id };
    }
    var i;
    for (i = scene.bubbles.length - 1; i >= 0; i--) if (inBox(p, bx.bubbles[scene.bubbles[i].id])) return { type: 'bubble', id: scene.bubbles[i].id };
    for (i = scene.texts.length - 1; i >= 0; i--) if (inBox(p, bx.texts[scene.texts[i].id])) return { type: 'text', id: scene.texts[i].id };
    for (i = scene.stickers.length - 1; i >= 0; i--) if (inBox(p, bx.stickers[scene.stickers[i].id])) return { type: 'sticker', id: scene.stickers[i].id };
    return { type: 'photo' };
  }

  pv.addEventListener('pointerdown', function (e) {
    if (!layout.img) return;
    if (tool === 'redact' && !scene.bitmap) return;
    var p = pointOf(e), W = pv.width, H = pv.height;
    capture(pv, e);
    pv.classList.add('dragging');
    if (tool === 'redact') {
      var ip = toImage(p), hit = -1;
      for (var i = scene.redactions.length - 1; i >= 0; i--) {
        var r = scene.redactions[i];
        if (ip.x >= r.x && ip.x <= r.x + r.w && ip.y >= r.y && ip.y <= r.y + r.h) { hit = i; break; }
      }
      if (hit >= 0) {
        var o = scene.redactions[hit];
        drag = { kind: 'moveBox', index: hit, start: ip, orig: { x: o.x, y: o.y } };
        select('redact', hit);
      } else {
        scene.redactions.push({ x: ip.x, y: ip.y, w: 0, h: 0 });
        drag = { kind: 'newBox', index: scene.redactions.length - 1, start: ip };
        select('redact', drag.index);
      }
      return;
    }
    var h = hitTest(p);
    if (h.type === 'tail') {
      drag = { kind: 'tail', b: findById(scene.bubbles, h.id) };
    } else if (h.type === 'bubble') {
      var b = findById(scene.bubbles, h.id);
      drag = { kind: 'move', obj: b, offX: p.x - b.x * W, offY: p.y - b.y * H };
      select('bubble', h.id);
    } else if (h.type === 'text') {
      var t = findById(scene.texts, h.id), tb = layout.boxes.texts[h.id];
      drag = { kind: 'text', t: t, offX: p.x - (tb.x + tb.w / 2), offY: p.y - (tb.y + tb.h / 2) };
    } else if (h.type === 'sticker') {
      var s = findById(scene.stickers, h.id);
      drag = { kind: 'move', obj: s, offX: p.x - s.x * W, offY: p.y - s.y * H };
      select('sticker', h.id);
    } else {
      // 여러 컷이면 첫 칸에서만 사진 위치를 옮긴다 (다른 칸은 눌러서 사진 넣기·바꾸기)
      if (!isMulti() || CV.cellAt(scene, W, H, p) === 0) drag = { kind: 'pan', start: p, orig: { x: scene.pan.x, y: scene.pan.y }, img: layout.img };
      else pv.classList.remove('dragging');
      if (sel.type) select(null);
    }
    schedule();
  });

  pv.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var p = pointOf(e), W = pv.width, H = pv.height;
    if (drag.kind === 'text') {
      drag.t.x = clamp((p.x - drag.offX) / W, 0, 1);
      drag.t.y = clamp((p.y - drag.offY) / H, 0, 1);
    } else if (drag.kind === 'move') {
      drag.obj.x = clamp((p.x - drag.offX) / W, 0, 1);
      drag.obj.y = clamp((p.y - drag.offY) / H, 0, 1);
    } else if (drag.kind === 'tail') {
      drag.b.tx = clamp(p.x / W, 0, 1);
      drag.b.ty = clamp(p.y / H, 0, 1);
    } else if (drag.kind === 'pan') {
      var spareX = (drag.img.cw || W) - drag.img.dw, spareY = (drag.img.ch || H) - drag.img.dh;
      if (spareX < -0.5) scene.pan.x = clamp(drag.orig.x + (p.x - drag.start.x) / spareX, 0, 1);
      if (spareY < -0.5) scene.pan.y = clamp(drag.orig.y + (p.y - drag.start.y) / spareY, 0, 1);
    } else if (drag.kind === 'newBox') {
      var ip = toImage(p), r = scene.redactions[drag.index];
      r.x = Math.min(drag.start.x, ip.x); r.y = Math.min(drag.start.y, ip.y);
      r.w = Math.abs(ip.x - drag.start.x); r.h = Math.abs(ip.y - drag.start.y);
    } else if (drag.kind === 'moveBox') {
      var ip2 = toImage(p), rb = scene.redactions[drag.index];
      rb.x = clamp(drag.orig.x + ip2.x - drag.start.x, 0, 1 - rb.w);
      rb.y = clamp(drag.orig.y + ip2.y - drag.start.y, 0, 1 - rb.h);
    }
    schedule();
  });

  function endDrag() {
    if (!drag) return;
    if (drag.kind === 'newBox') {
      var r = scene.redactions[drag.index];
      if (!r || r.w < 0.01 || r.h < 0.01) { scene.redactions.splice(drag.index, 1); sel = { type: null }; }
    }
    drag = null;
    pv.classList.remove('dragging');
    renderRedactList();
    schedule();
  }
  pv.addEventListener('pointerup', endDrag);
  pv.addEventListener('pointercancel', endDrag);
  pv.addEventListener('keydown', function (e) {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    if (sel.type === 'sticker') { e.preventDefault(); removeSticker(sel.id); }
    else if (sel.type === 'bubble') { e.preventDefault(); removeBubble(sel.id); }
    else if (sel.type === 'redact') { e.preventDefault(); removeRedaction(sel.index); }
  });

  /* ---------- 도구 탭 ---------- */
  var tabs = $$('.idx [role="tab"]');
  function setTool(t) {
    tool = t;
    $('#book').dataset.tool = t;
    tabs.forEach(function (b) {
      var on = b.dataset.tool === t;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      $('#' + b.getAttribute('aria-controls')).hidden = !on;
    });
    pv.classList.toggle('redact', t === 'redact');
    if (t === 'redact' && sel.type !== 'redact') sel = { type: null };
    if (t !== 'redact' && sel.type === 'redact') sel = { type: null };
    if (t === 'template') renderTemplateList();
    schedule();
  }
  tabs.forEach(function (b, i) {
    b.addEventListener('click', function () { setTool(b.dataset.tool); });
    b.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      n.focus();
      setTool(n.dataset.tool);
    });
  });

  /* ---------- 문구·효과 ---------- */
  function bindText(inputId, cntId, idx) {
    var inp = $(inputId), cnt = $(cntId);
    inp.addEventListener('input', function () {
      scene.texts[idx].text = inp.value;
      cnt.textContent = Array.from(inp.value).length + '/80';
      schedule();
    });
  }
  bindText('#textTop', '#cntTop', 0);
  bindText('#textBottom', '#cntBottom', 1);
  $('#fontSel').addEventListener('change', function (e) { scene.style.font = settings.font = e.target.value; saveSettings(); schedule(); });
  $('#sizeRange').addEventListener('input', function (e) {
    scene.style.size = settings.size = Number(e.target.value);
    $('#sizeOut').textContent = e.target.value;
    saveSettings(); schedule();
  });
  function setTextColor(c) { scene.style.color = settings.color = c; saveSettings(); schedule(); }
  $$('input[name="color"]').forEach(function (r) {
    r.addEventListener('change', function () { setTextColor(r.value); });
  });
  $$('input[name="effect"]').forEach(function (r) {
    r.addEventListener('change', function () { scene.style.effect = settings.effect = r.value; saveSettings(); schedule(); });
  });
  $('#strokeChk').addEventListener('change', function (e) { scene.style.stroke = settings.stroke = e.target.checked; saveSettings(); schedule(); });
  $('#fitChk').addEventListener('change', function (e) { scene.style.fit = settings.fit = e.target.checked; saveSettings(); schedule(); });

  /* ---------- 필름 모드 ---------- */
  // 필름 고르기: 실제 필름 카메라에서 필름을 고르듯 색감·화질·입자·분위기를 한 번에 정한다 (고른 뒤 세부 조절 가능)
  var FILM_STOCKS = [
    { id: 'golden', iso: 400, set: { tone: 'warm', quality: 'normal', grain: 35, leak: true, vignette: true, flash: false } },
    { id: 'green', iso: 200, set: { tone: 'cool', quality: 'sharp', grain: 20, leak: false, vignette: true, flash: false } },
    { id: 'mono', iso: 400, set: { tone: 'mono', quality: 'normal', grain: 60, leak: false, vignette: true, flash: false } },
    { id: 'disposable', iso: 800, set: { tone: 'warm', quality: 'soft', grain: 70, leak: true, vignette: true, flash: true } },
    { id: 'cinema', iso: '500T', set: { tone: 'tungsten', quality: 'sharp', grain: 45, leak: true, vignette: false, flash: false } },
    { id: 'vintage', iso: 100, set: { tone: 'faded', quality: 'soft', grain: 50, leak: false, vignette: true, flash: false } }
  ];
  function renderStocks() {
    var box = $('#filmStocks');
    box.textContent = '';
    FILM_STOCKS.forEach(function (s) {
      var on = scene.film.on && scene.film.preset === s.id;
      var b = el('button', 'stock stock-' + s.id);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(on));
      b.appendChild(el('span', 'can', String(s.iso)));
      var txt = el('span', 'txt');
      txt.appendChild(el('b', '', I.t('stock.' + s.id)));
      txt.appendChild(el('small', '', I.t('stock.' + s.id + '.mood')));
      b.appendChild(txt);
      b.addEventListener('click', function () { setFilm(Object.assign({ on: true, preset: s.id }, s.set)); });
      box.appendChild(b);
    });
  }
  // 필름 효과와 날짜 도장은 canvas.js가 사진에 직접 그린다 → 미리보기와 저장 파일이 같다
  function saveFilm() { settings.film = ST.cleanFilm(scene.film); saveSettings(); }
  function syncFilm() {
    var f = scene.film;
    $('#filmModeBtn').setAttribute('aria-pressed', String(f.on));
    document.body.classList.toggle('film-on', f.on);
    $('#filmOn').checked = f.on;
    $('#filmOpts').classList.toggle('off', !f.on);
    $('#filmTone').value = f.tone;
    $$('input[name="filmQuality"]').forEach(function (r) { r.checked = r.value === f.quality; });
    $('#filmFlash').checked = f.flash;
    renderStocks();
    $('#filmGrain').value = f.grain;
    $('#filmGrainOut').textContent = f.grain;
    $('#filmLeak').checked = f.leak;
    $('#filmVignette').checked = f.vignette;
    $('#filmStamp').checked = f.stamp;
    if (document.activeElement !== $('#filmDate')) $('#filmDate').value = f.date;
    $('#filmDate').placeholder = CV.filmDate();
    $$('input[name="filmPos"]').forEach(function (r) { r.checked = r.value === f.stampPos; });
  }
  function setFilm(patch) {
    scene.film = ST.cleanFilm(Object.assign({}, scene.film, patch));
    saveFilm();
    syncFilm();
    schedule();
  }
  $('#filmModeBtn').addEventListener('click', function () { setFilm({ on: !scene.film.on }); });
  $('#filmOn').addEventListener('change', function (e) { setFilm({ on: e.target.checked }); });
  // 세부 조절을 하면 '직접 조정'으로 바뀐다
  $('#filmTone').addEventListener('change', function (e) { setFilm({ tone: e.target.value, preset: 'custom' }); });
  $$('input[name="filmQuality"]').forEach(function (r) { r.addEventListener('change', function () { setFilm({ quality: r.value, preset: 'custom' }); }); });
  $('#filmGrain').addEventListener('input', function (e) { setFilm({ grain: Number(e.target.value), preset: 'custom' }); });
  $('#filmLeak').addEventListener('change', function (e) { setFilm({ leak: e.target.checked, preset: 'custom' }); });
  $('#filmVignette').addEventListener('change', function (e) { setFilm({ vignette: e.target.checked, preset: 'custom' }); });
  $('#filmFlash').addEventListener('change', function (e) { setFilm({ flash: e.target.checked, preset: 'custom' }); });
  $('#filmStamp').addEventListener('change', function (e) { setFilm({ stamp: e.target.checked }); });
  $('#filmDate').addEventListener('input', function (e) { setFilm({ date: e.target.value }); });
  $('#filmToday').addEventListener('click', function () { setFilm({ date: CV.filmDate() }); $('#filmDate').value = scene.film.date; });
  $$('input[name="filmPos"]').forEach(function (r) { r.addEventListener('change', function () { setFilm({ stampPos: r.value }); }); });

  /* ---------- 사진 사용 권한 기록 ---------- */
  function validUrl(u) { try { var x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:'; } catch (e) { return false; } }
  // 결과: { ok, text } — 화면·저장 화면·기록 복사에 같은 문장을 쓴다
  function rightsSummary() {
    if (rights.kind === 'own') return { ok: true, text: I.t('rights.okOwn', { note: rights.note ? ' (' + rights.note + ')' : '' }) };
    if (rights.kind === 'other') {
      if (!validUrl(rights.url)) return { ok: false, text: I.t('rights.needUrl') };
      if (!rights.basis) return { ok: false, text: I.t('rights.needBasis') };
      if (rights.basis === 'license' && !rights.note.trim()) return { ok: false, text: I.t('rights.needLicense') };
      return { ok: true, text: I.t('rights.okOther', { url: rights.url, basis: I.t('rights.' + rights.basis), note: rights.note ? ' · ' + rights.note : '' }) };
    }
    return { ok: false, text: I.t('rights.none') };
  }
  function syncRights() {
    $('#rightsBox').hidden = !scene.bitmap;
    $$('input[name="rightsKind"]').forEach(function (r) { r.checked = r.value === rights.kind; });
    $('#rightsOther').hidden = rights.kind !== 'other';
    $('#rightsUrl').value = rights.url;
    $('#rightsBasis').value = rights.basis;
    $('#rightsNote').value = rights.note;
    var s = rightsSummary(), st = $('#rightsStatus');
    st.textContent = s.text;
    st.className = 'rights-status' + (s.ok ? ' ok' : '');
  }
  $$('input[name="rightsKind"]').forEach(function (r) {
    r.addEventListener('change', function () { rights.kind = r.value; syncRights(); });
  });
  $('#rightsUrl').addEventListener('input', function (e) { rights.url = e.target.value.trim(); var s = rightsSummary(); $('#rightsStatus').textContent = s.text; $('#rightsStatus').className = 'rights-status' + (s.ok ? ' ok' : ''); });
  $('#rightsBasis').addEventListener('change', function (e) { rights.basis = e.target.value; syncRights(); });
  $('#rightsNote').addEventListener('input', function (e) { rights.note = e.target.value; var s = rightsSummary(); $('#rightsStatus').textContent = s.text; $('#rightsStatus').className = 'rights-status' + (s.ok ? ' ok' : ''); });
  $('#resetPosBtn').addEventListener('click', function () {
    scene.texts.forEach(function (t) { t.x = DEFAULT_POS[t.id].x; t.y = DEFAULT_POS[t.id].y; });
    schedule();
  });

  /* ---------- 빈 곳 자동 추천 ---------- */
  $('#suggestBtn').addEventListener('click', function () {
    var r = SC.suggest.analyze(scene);
    if (!r) { showMsg('#loadMsg', I.t('err.needPhoto')); return; }
    scene.texts[0].x = 0.5; scene.texts[0].y = r.top.y;
    scene.texts[1].x = 0.5; scene.texts[1].y = r.bottom.y;
    var changed = scene.style.color !== r.color && (r.color === '#111111' || scene.style.color === '#111111');
    if (changed) {
      scene.style.color = settings.color = r.color;
      saveSettings();
      syncControls();
    }
    toast(I.t(changed ? 'suggest.done' : 'suggest.noColor'));
    schedule();
  });

  /* ---------- 문구 여러 개 비교 ---------- */
  var dlg = $('#compareDlg');
  function cmpTarget() { return ($('input[name="cmpTarget"]:checked') || {}).value === 'bottom' ? 1 : 0; }
  function runCompare() {
    var grid = $('#cmpGrid');
    grid.textContent = '';
    var lines = $('#cmpLines').value.split('\n').map(function (s) { return s.trim().slice(0, 80); }).filter(Boolean).slice(0, 6);
    if (!lines.length) { grid.appendChild(el('li', 'ln', I.t('cmp.empty'))); return; }
    var idx = cmpTarget(), wh = CV.size(scene.ratio), scale = 360 / Math.max(wh[0], wh[1]);
    lines.forEach(function (line) {
      var texts = scene.texts.map(function (t, i) { return i === idx ? Object.assign({}, t, { text: line }) : t; });
      var c = el('canvas');
      c.width = Math.round(wh[0] * scale);
      c.height = Math.round(wh[1] * scale);
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', line);
      var x = c.getContext('2d');
      x.scale(scale, scale);
      CV.render(x, wh[0], wh[1], Object.assign({}, scene, { texts: texts }), {});
      var li = el('li');
      li.appendChild(c);
      li.appendChild(el('span', 'ln', line));
      li.appendChild(button('btn sm primary', I.t('cmp.pick'), function () {
        scene.texts[idx].text = line;
        syncControls();
        dlg.close();
        schedule();
        toast(I.t('cmp.picked'));
      }));
      grid.appendChild(li);
    });
  }
  $('#compareBtn').addEventListener('click', async function () {
    await CV.preload(scene);
    var idx = cmpTarget();
    if (!$('#cmpLines').value.trim() && scene.texts[idx].text.trim()) $('#cmpLines').value = scene.texts[idx].text.trim() + '\n';
    $('#cmpGrid').textContent = '';
    dlg.showModal();
    $('#cmpLines').focus();
    if ($('#cmpLines').value.trim()) runCompare();
  });
  $('#cmpRun').addEventListener('click', runCompare);
  $('#cmpClose').addEventListener('click', function () { dlg.close(); });
  $$('input[name="cmpTarget"]').forEach(function (r) { r.addEventListener('change', function () { if ($('#cmpLines').value.trim()) runCompare(); }); });

  /* ---------- 말풍선 ---------- */
  $$('[data-add-bubble]').forEach(function (b) {
    b.addEventListener('click', function () {
      var n = scene.bubbles.length;
      var bub = { id: TP.uid('b'), kind: b.dataset.addBubble, text: I.t('bubble.default'), x: 0.5 + (n % 3) * 0.06 - 0.06, y: 0.3 + (n % 3) * 0.05, tx: 0.42, ty: 0.55, size: 5 };
      scene.bubbles.push(bub);
      select('bubble', bub.id);
      var ta = $('#bubbleText');
      ta.focus();
      ta.select();
    });
  });
  function currentBubble() { return sel.type === 'bubble' ? findById(scene.bubbles, sel.id) : null; }
  function removeBubble(id) {
    scene.bubbles = scene.bubbles.filter(function (b) { return b.id !== id; });
    select(null);
  }
  function renderBubblePanel() {
    var list = $('#bubbleList');
    list.textContent = '';
    scene.bubbles.forEach(function (b, i) {
      var label = (b.text || '').trim() || I.t('bubble.item', { n: i + 1 });
      var btn = button('', label, function () { select('bubble', b.id); });
      btn.setAttribute('aria-pressed', String(sel.type === 'bubble' && sel.id === b.id));
      list.appendChild(btn);
    });
    var b = currentBubble(), box = $('#bubbleEdit');
    box.hidden = !b;
    if (!b) return;
    if (document.activeElement !== $('#bubbleText')) $('#bubbleText').value = b.text;
    $('#bubbleSize').value = b.size;
    $('#bubbleSizeOut').textContent = b.size;
    $$('input[name="bubbleKind"]').forEach(function (r) { r.checked = r.value === b.kind; });
  }
  $('#bubbleText').addEventListener('input', function (e) {
    var b = currentBubble(); if (!b) return;
    b.text = e.target.value.slice(0, 60);
    var btn = $('#bubbleList button[aria-pressed="true"]');
    if (btn) btn.textContent = b.text.trim() || I.t('bubble.item', { n: scene.bubbles.indexOf(b) + 1 });
    schedule();
  });
  $('#bubbleSize').addEventListener('input', function (e) {
    var b = currentBubble(); if (!b) return;
    b.size = Number(e.target.value);
    $('#bubbleSizeOut').textContent = e.target.value;
    schedule();
  });
  $$('input[name="bubbleKind"]').forEach(function (r) {
    r.addEventListener('change', function () { var b = currentBubble(); if (b) { b.kind = r.value; schedule(); } });
  });
  $('#bubbleDel').addEventListener('click', function () { var b = currentBubble(); if (b) removeBubble(b.id); });

  /* ---------- 스티커 ---------- */
  function addSticker(obj) {
    var n = scene.stickers.length;
    var s = Object.assign({ id: TP.uid('s'), x: 0.5 + ((n % 4) - 1.5) * 0.08, y: 0.5 + ((n % 3) - 1) * 0.06, s: 0.18, rot: 0 }, obj);
    scene.stickers.push(s);
    select('sticker', s.id);
  }
  EMOJIS.forEach(function (em) {
    $('#emojiGrid').appendChild(button('', em, function () { addSticker({ kind: 'emoji', emoji: em }); }));
  });
  function currentSticker() { return sel.type === 'sticker' ? findById(scene.stickers, sel.id) : null; }
  function removeSticker(id) {
    scene.stickers = scene.stickers.filter(function (s) { return s.id !== id; });
    select(null);
  }
  function renderStickerPanel() {
    var s = currentSticker();
    $('#stickerEdit').hidden = !s;
    if (!s) return;
    $('#stkSize').value = Math.round(s.s * 100);
    $('#stkSizeOut').textContent = Math.round(s.s * 100);
    $('#stkRot').value = Math.round(s.rot);
    $('#stkRotOut').textContent = Math.round(s.rot) + '°';
  }
  $('#stkSize').addEventListener('input', function (e) {
    var s = currentSticker(); if (!s) return;
    s.s = Number(e.target.value) / 100;
    $('#stkSizeOut').textContent = e.target.value;
    schedule();
  });
  $('#stkRot').addEventListener('input', function (e) {
    var s = currentSticker(); if (!s) return;
    s.rot = Number(e.target.value);
    $('#stkRotOut').textContent = e.target.value + '°';
    schedule();
  });
  $('#stkDel').addEventListener('click', function () { var s = currentSticker(); if (s) removeSticker(s.id); });

  function renderDrawer() {
    var box = $('#drawer');
    box.textContent = '';
    if (!drawer.length) box.appendChild(el('div', 'empty', I.t('sticker.drawerEmpty')));
    drawer.forEach(function (src, i) {
      var it = el('div', 'it');
      var use = button('use', null, function () { addSticker({ kind: 'image', src: src }); }, I.t('sticker.use', { n: i + 1 }));
      var img = el('img');
      img.src = src;
      img.alt = '';
      use.appendChild(img);
      it.appendChild(use);
      it.appendChild(button('x', '×', function () {
        drawer.splice(i, 1);
        TP.saveStickers(drawer);
        renderDrawer();
      }, I.t('sticker.remove', { n: i + 1 })));
      box.appendChild(it);
    });
    $('#drawerQuota').textContent = I.t('sticker.quota', { n: drawer.length, max: TP.STK_MAX });
  }

  // 그림판
  var pad = $('#pad'), padCtx = pad.getContext('2d'), padDraw = null;
  function padPoint(e) {
    var r = pad.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * pad.width, y: (e.clientY - r.top) / r.height * pad.height };
  }
  function padStyle() {
    var tool = ($('input[name="padTool"]:checked') || {}).value || 'pen';
    padCtx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    padCtx.strokeStyle = padCtx.fillStyle = ($('input[name="padColor"]:checked') || {}).value || '#2B2118';
    padCtx.lineWidth = Number($('#padSize').value);
    padCtx.lineCap = 'round';
    padCtx.lineJoin = 'round';
  }
  pad.addEventListener('pointerdown', function (e) {
    capture(pad, e);
    padStyle();
    var p = padPoint(e);
    padDraw = p;
    padCtx.beginPath();
    padCtx.arc(p.x, p.y, padCtx.lineWidth / 2, 0, Math.PI * 2);
    padCtx.fill();
  });
  pad.addEventListener('pointermove', function (e) {
    if (!padDraw) return;
    var p = padPoint(e);
    padCtx.beginPath();
    padCtx.moveTo(padDraw.x, padDraw.y);
    padCtx.lineTo(p.x, p.y);
    padCtx.stroke();
    padDraw = p;
  });
  function padEnd() { padDraw = null; }
  pad.addEventListener('pointerup', padEnd);
  pad.addEventListener('pointercancel', padEnd);
  $('#padSize').addEventListener('input', function (e) { $('#padSizeOut').textContent = e.target.value; });
  $('#padClear').addEventListener('click', function () { padCtx.clearRect(0, 0, pad.width, pad.height); });
  $('#padSave').addEventListener('click', function () {
    // 그린 부분만 남기도록 투명한 가장자리를 잘라낸다
    var d = padCtx.getImageData(0, 0, pad.width, pad.height).data, minX = pad.width, minY = pad.height, maxX = -1, maxY = -1;
    for (var y = 0; y < pad.height; y++) for (var x = 0; x < pad.width; x++) {
      if (d[(y * pad.width + x) * 4 + 3] > 8) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
    if (maxX < 0) { toast(I.t('sticker.emptyPad')); return; }
    var m = 2, w = maxX - minX + 1 + m * 2, h = maxY - minY + 1 + m * 2;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(pad, minX - m, minY - m, w, h, 0, 0, w, h);
    if (addToDrawer(c.toDataURL('image/png'))) padCtx.clearRect(0, 0, pad.width, pad.height);
  });
  function addToDrawer(src) {
    if (drawer.length >= TP.STK_MAX) { toast(I.t('sticker.full')); return false; }
    if (!TP.pngData(src)) { toast(I.t('tpl.storeFail')); return false; }
    drawer.unshift(src);
    if (!TP.saveStickers(drawer)) { drawer.shift(); toast(I.t('tpl.storeFail')); return false; }
    renderDrawer();
    addSticker({ kind: 'image', src: src, s: 0.25 });
    toast(I.t('sticker.saved'));
    return true;
  }

  // 사진에서 스티커 따기: 대상을 눌러 자동으로 고르거나, 둘러 그린 뒤 가장자리를 자동으로 다듬는다
  var cut = $('#cutCanvas'), cutCtx = cut.getContext('2d', { willReadFrequently: true }), lasso = [], lassoOn = false;
  var cutMask = null, cutOverlay = null;
  function cutMode() { var r = $('input[name="cutMode"]:checked'); return r ? r.value : 'tap'; }
  function cutMsg(key) { $('#cutMsg').textContent = key ? I.t(key) : ''; }
  function syncCutMode() {
    var tap = cutMode() === 'tap';
    $('#cutHint').textContent = I.t(tap ? 'sticker.tapHint' : 'sticker.cutHint');
    $('#cutAutoRow').hidden = tap;
    $('#cutReset').textContent = I.t(tap ? 'sticker.tapReset' : 'sticker.cutReset');
  }
  function clearCut() { lasso = []; cutMask = null; cutOverlay = null; cutMsg(''); }
  // 고른 부분 바깥은 어둡게, 경계는 흰 선으로 보여 줄 덮개를 만든다
  function makeOverlay(m) {
    var w = m.w, h = m.h, a = m.alpha, img = cutCtx.createImageData(w, h), d = img.data;
    for (var i = 0; i < w * h; i++) {
      if (a[i] >= 128) continue;
      var j = i * 4, x = i % w;
      var edge = (x > 0 && a[i - 1] >= 128) || (x < w - 1 && a[i + 1] >= 128) || (i >= w && a[i - w] >= 128) || (i < w * h - w && a[i + w] >= 128);
      if (edge) { d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = 255; }
      else { d[j] = 14; d[j + 1] = 12; d[j + 2] = 18; d[j + 3] = 165; }
    }
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').putImageData(img, 0, 0);
    return c;
  }
  function drawCut() {
    var b = scene.bitmap;
    if (!b || !$('#cutBox').open) return;
    var w = 480, h = Math.max(1, Math.round(480 * b.height / b.width));
    if (cut.width !== w || cut.height !== h) { cut.width = w; cut.height = h; clearCut(); }
    cutCtx.clearRect(0, 0, w, h);
    cutCtx.drawImage(b, 0, 0, w, h);
    if (cutOverlay) { cutCtx.drawImage(cutOverlay, 0, 0); return; }
    if (lasso.length > 1) {
      cutCtx.save();
      if (!lassoOn) {
        cutCtx.fillStyle = 'rgba(26,22,36,0.55)';
        cutCtx.fillRect(0, 0, w, h);
        cutCtx.beginPath();
        lasso.forEach(function (p, i) { if (i) cutCtx.lineTo(p.x, p.y); else cutCtx.moveTo(p.x, p.y); });
        cutCtx.closePath();
        cutCtx.clip();
        cutCtx.drawImage(b, 0, 0, w, h);
        cutCtx.restore();
        cutCtx.save();
      }
      cutCtx.beginPath();
      lasso.forEach(function (p, i) { if (i) cutCtx.lineTo(p.x, p.y); else cutCtx.moveTo(p.x, p.y); });
      if (!lassoOn) cutCtx.closePath();
      cutCtx.lineWidth = 3;
      cutCtx.setLineDash([8, 6]);
      cutCtx.strokeStyle = '#FFFFFF';
      cutCtx.stroke();
      cutCtx.restore();
    }
  }
  // 판에 사진만 다시 그려 픽셀을 읽는다 (덮개·올가미 선이 섞이지 않게)
  function cutPixels() {
    cutCtx.clearRect(0, 0, cut.width, cut.height);
    cutCtx.drawImage(scene.bitmap, 0, 0, cut.width, cut.height);
    return cutCtx.getImageData(0, 0, cut.width, cut.height);
  }
  function setMask(m) {
    cutMask = m;
    cutOverlay = m ? makeOverlay(m) : null;
    drawCut();
  }
  function cutPoint(e) {
    var r = cut.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width * cut.width, 0, cut.width), y: clamp((e.clientY - r.top) / r.height * cut.height, 0, cut.height) };
  }
  function tapCut(p) {
    cutMsg('sticker.working');
    // 안내 문구가 먼저 보이도록 한 박자 쉬고 계산
    setTimeout(function () {
      var m = SC.cutout.fromTap(cutPixels(), p.x, p.y);
      setMask(m);
      cutMsg(m ? 'sticker.tapDone' : 'sticker.tapNone');
    }, 30);
  }
  function lassoCut() {
    var w = cut.width, h = cut.height, c = document.createElement('canvas');
    c.width = w; c.height = h;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.beginPath();
    lasso.forEach(function (p, i) { if (i) x.lineTo(p.x, p.y); else x.moveTo(p.x, p.y); });
    x.closePath();
    x.fill();
    var d = x.getImageData(0, 0, w, h).data, inside = new Uint8Array(w * h);
    for (var i = 0; i < inside.length; i++) inside[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    cutMsg('sticker.working');
    setTimeout(function () {
      var m = SC.cutout.fromLasso(cutPixels(), inside);
      setMask(m);
      cutMsg(m ? 'sticker.autoDone' : 'sticker.autoNone');
    }, 30);
  }
  cut.addEventListener('pointerdown', function (e) {
    if (!scene.bitmap) return;
    var p = cutPoint(e);
    if (cutMode() === 'tap') { cutMask = null; cutOverlay = null; tapCut(p); return; }
    capture(cut, e);
    cutMask = null; cutOverlay = null; cutMsg('');
    lasso = [p];
    lassoOn = true;
    drawCut();
  });
  cut.addEventListener('pointermove', function (e) {
    if (!lassoOn) return;
    var p = cutPoint(e), l = lasso[lasso.length - 1];
    if (Math.hypot(p.x - l.x, p.y - l.y) > 2) { lasso.push(p); drawCut(); }
  });
  function cutEnd() {
    if (!lassoOn) return;
    lassoOn = false;
    drawCut();
    if (lasso.length >= 3 && $('#cutAuto').checked) lassoCut();
  }
  cut.addEventListener('pointerup', cutEnd);
  cut.addEventListener('pointercancel', cutEnd);
  $('#cutBox').addEventListener('toggle', function () { syncCutMode(); drawCut(); });
  $$('input[name="cutMode"]').forEach(function (r) { r.addEventListener('change', function () { clearCut(); syncCutMode(); drawCut(); }); });
  $('#cutAuto').addEventListener('change', function () {
    if (!$('#cutAuto').checked) { cutMask = null; cutOverlay = null; cutMsg(''); drawCut(); }
    else if (lasso.length >= 3) lassoCut();
  });
  $('#cutReset').addEventListener('click', function () { clearCut(); drawCut(); });
  $('#cutSave').addEventListener('click', function () {
    var b = scene.bitmap;
    if (!b) return;
    var k = b.width / cut.width; // 판 좌표 → 원본 사진 좌표
    var bx, by, bw, bh, paint;
    if (cutMask) {
      // 자동으로 고른 마스크로 자른다 (가장자리가 부드럽게 남음)
      var m = cutMask, mc = document.createElement('canvas');
      mc.width = m.w; mc.height = m.h;
      var mx = mc.getContext('2d'), id = mx.createImageData(m.w, m.h);
      for (var i = 0; i < m.alpha.length; i++) id.data[i * 4 + 3] = m.alpha[i];
      mx.putImageData(id, 0, 0);
      var bx0 = Math.max(0, m.box.x - 1), by0 = Math.max(0, m.box.y - 1);
      var bw0 = Math.min(m.w - bx0, m.box.w + 2), bh0 = Math.min(m.h - by0, m.box.h + 2);
      bx = bx0 * k; by = by0 * k; bw = bw0 * k; bh = bh0 * k;
      paint = function (x, c) {
        x.drawImage(b, bx, by, bw, bh, 0, 0, c.width, c.height);
        x.globalCompositeOperation = 'destination-in';
        x.drawImage(mc, bx0, by0, bw0, bh0, 0, 0, c.width, c.height);
      };
    } else {
      if (cutMode() === 'tap') { toast(I.t('sticker.tapFirst')); return; }
      // 다듬기를 끈 경우: 둘러 그린 선 그대로 자른다
      var xs = lasso.map(function (p) { return p.x; }), ys = lasso.map(function (p) { return p.y; });
      var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
      if (lasso.length < 3 || maxX - minX < 8 || maxY - minY < 8) { toast(I.t('sticker.cutEmpty')); return; }
      bx = minX * k; by = minY * k; bw = (maxX - minX) * k; bh = (maxY - minY) * k;
      paint = function (x, c) {
        var s = c.width / bw;
        x.beginPath();
        lasso.forEach(function (p, i) {
          var px = (p.x * k - bx) * s, py = (p.y * k - by) * s;
          if (i) x.lineTo(px, py); else x.moveTo(px, py);
        });
        x.closePath();
        x.clip();
        x.drawImage(b, bx, by, bw, bh, 0, 0, c.width, c.height);
      };
    }
    var side = 240, src = null;
    // 서랍 한 칸 크기 제한(약 150KB) 안에 들어갈 때까지 크기를 줄여 본다
    for (var tries = 0; tries < 5 && !src; tries++) {
      var s = Math.min(1, side / Math.max(bw, bh)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bw * s));
      c.height = Math.max(1, Math.round(bh * s));
      paint(c.getContext('2d'), c);
      src = TP.pngData(c.toDataURL('image/png'));
      side = Math.round(side * 0.75);
    }
    if (!src) { toast(I.t('tpl.storeFail')); return; }
    if (addToDrawer(src)) { clearCut(); drawCut(); }
  });

  /* ---------- 사이즈 ---------- */
  $$('input[name="ratio"]').forEach(function (r) {
    r.addEventListener('change', function () { scene.ratio = settings.ratio = r.value; saveSettings(); refreshCaption(); schedule(); });
  });
  $('#centerBtn').addEventListener('click', function () { scene.pan = { x: 0.5, y: 0.5 }; schedule(); });

  /* ---------- 컷 구성: 한 컷 · 네컷 · 필름 스트립 ---------- */
  // 첫 칸은 scene.bitmap(가리기·스티커 따기 기준 사진), 나머지 칸 사진은 scene.cells[1~3]
  var pendingCell = 0;
  function isMulti() { return scene.layout === 'grid' || scene.layout === 'strip'; }
  function cellPhoto(i) { return i === 0 ? scene.bitmap : scene.cells[i]; }
  function nextEmptyCell() { for (var i = 1; i < 4; i++) if (!scene.cells[i]) return i; return -1; }
  function pickForCell(i) {
    if (i === 0) { $('#pickBtn').click(); return; }
    pendingCell = i;
    fileInput.click();
  }
  function setCell(i, bitmap) {
    var old = scene.cells[i];
    if (old && old.close && old !== bitmap) old.close();
    scene.cells[i] = bitmap;
    renderCells();
    schedule();
  }
  function renderCells() {
    $('#cellBox').hidden = !isMulti();
    $$('input[name="layout"]').forEach(function (r) { r.checked = r.value === (scene.layout || 'single'); });
    var list = $('#cellList');
    list.textContent = '';
    if (!isMulti()) return;
    for (var i = 0; i < 4; i++) (function (i) {
      var has = !!cellPhoto(i), li = el('li', 'cell-item' + (has ? ' is-full' : ''));
      li.appendChild(el('b', '', I.t('layout.cell', { n: i + 1 })));
      li.appendChild(el('span', 'cell-state', I.t(has ? 'layout.filled' : 'layout.empty')));
      li.appendChild(button('btn sm', I.t(has ? 'layout.change' : 'layout.add'), function () { pickForCell(i); }));
      if (i > 0 && has) li.appendChild(button('btn sm ghost', I.t('layout.remove'), function () { setCell(i, null); }));
      list.appendChild(li);
    })(i);
  }
  $$('input[name="layout"]').forEach(function (r) {
    r.addEventListener('change', function () {
      scene.layout = r.value;
      renderCells();
      refreshCaption();
      schedule();
    });
  });

  /* ---------- 사진에서 색 뽑기 ---------- */
  // 사진을 48×48로 줄여 k-평균으로 대표 색 5개를 뽑는다 (너무 비슷한 색은 하나로)
  function hex2(n) { return ('0' + Math.round(n).toString(16)).slice(-2); }
  function extractPalette(bitmap) {
    var N = 48, c = document.createElement('canvas');
    c.width = N; c.height = N;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bitmap, 0, 0, N, N);
    var d = x.getImageData(0, 0, N, N).data, px = [];
    for (var i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    px.sort(function (a, b) { return (a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11) - (b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11); });
    var K = 6, cen = [], k, j;
    for (k = 0; k < K; k++) cen.push(px[Math.floor((k + 0.5) / K * px.length)].slice());
    var cnt = [];
    for (var it = 0; it < 8; it++) {
      var sum = cen.map(function () { return [0, 0, 0]; }); cnt = cen.map(function () { return 0; });
      for (j = 0; j < px.length; j++) {
        var p = px[j], best = 0, bd = Infinity;
        for (k = 0; k < K; k++) { var dr = p[0] - cen[k][0], dg = p[1] - cen[k][1], db = p[2] - cen[k][2], dd = dr * dr + dg * dg + db * db; if (dd < bd) { bd = dd; best = k; } }
        sum[best][0] += p[0]; sum[best][1] += p[1]; sum[best][2] += p[2]; cnt[best]++;
      }
      for (k = 0; k < K; k++) if (cnt[k]) cen[k] = [sum[k][0] / cnt[k], sum[k][1] / cnt[k], sum[k][2] / cnt[k]];
    }
    var order = cen.map(function (c, k) { return { c: c, n: cnt[k] }; }).filter(function (o) { return o.n > 0; }).sort(function (a, b) { return b.n - a.n; });
    var out = [];
    order.forEach(function (o) {
      if (out.length >= 5) return;
      var near = out.some(function (q) { return Math.hypot(q.c[0] - o.c[0], q.c[1] - o.c[1], q.c[2] - o.c[2]) < 38; });
      if (!near) out.push(o);
    });
    return out.map(function (o) { return ('#' + hex2(o.c[0]) + hex2(o.c[1]) + hex2(o.c[2])).toUpperCase(); });
  }
  var palette = [];
  function renderPalette() {
    var row = $('#paletteRow');
    row.textContent = '';
    $('#paletteBox').hidden = !palette.length;
    palette.forEach(function (hex, i) {
      var lb = el('label', 'swatch'), inp = document.createElement('input'), dot = el('span', 'dot');
      inp.type = 'radio'; inp.name = 'color'; inp.value = hex; inp.checked = scene.style.color === hex;
      inp.addEventListener('change', function () { setTextColor(hex); });
      dot.style.background = hex; // CSSOM으로 색 지정 (인라인 style 속성은 CSP로 막혀 있음)
      lb.appendChild(inp); lb.appendChild(dot); lb.appendChild(el('span', 'sr', I.t('color.pick', { n: i + 1 }) + ' ' + hex));
      row.appendChild(lb);
    });
  }

  /* ---------- 되돌리기 · 다시 하기 ---------- */
  // 편집 상태(사진 픽셀 제외)를 글자로 찍어 두고, 바뀔 때마다 잠깐 기다렸다가 한 단계로 쌓는다 (글자 입력은 한 덩어리로)
  var hist = [], hi = -1, histTimer = 0, HIST_MAX = 60;
  function snapshot() {
    return JSON.stringify({ ratio: scene.ratio, layout: scene.layout, pan: scene.pan, style: scene.style, texts: scene.texts, stickers: scene.stickers, bubbles: scene.bubbles, redactions: scene.redactions, film: scene.film });
  }
  function histButtons() { $('#undoBtn').disabled = hi <= 0; $('#redoBtn').disabled = hi >= hist.length - 1; }
  function histReset() { clearTimeout(histTimer); histTimer = 0; hist = [snapshot()]; hi = 0; histButtons(); }
  function histCommit() {
    clearTimeout(histTimer); histTimer = 0;
    var s = snapshot();
    if (s === hist[hi]) return;
    hist = hist.slice(0, hi + 1);
    hist.push(s);
    if (hist.length > HIST_MAX) hist.shift();
    hi = hist.length - 1;
    histButtons();
  }
  function histNote() {
    if (drag || hi < 0) return;
    if (snapshot() === hist[hi]) { clearTimeout(histTimer); histTimer = 0; return; }
    clearTimeout(histTimer);
    histTimer = setTimeout(histCommit, 400);
  }
  function histGo(step) {
    if (histTimer) histCommit();
    var to = hi + step;
    if (to < 0 || to >= hist.length) return;
    hi = to;
    var s = JSON.parse(hist[hi]);
    ['ratio', 'layout', 'pan', 'style', 'texts', 'stickers', 'bubbles', 'redactions', 'film'].forEach(function (k) { scene[k] = s[k]; });
    sel = { type: null };
    syncControls();
    renderCells();
    refresh();
    histButtons();
    toast(I.t(step < 0 ? 'edit.undone' : 'edit.redone'));
  }
  $('#undoBtn').addEventListener('click', function () { histGo(-1); });
  $('#redoBtn').addEventListener('click', function () { histGo(1); });
  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || view !== 'edit') return;
    var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (typing && t.type !== 'radio' && t.type !== 'checkbox' && t.type !== 'range') return; // 글자 칸 안에서는 브라우저 기본 되돌리기
    var k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); histGo(-1); }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); histGo(1); }
  });

  /* ---------- 가리기 ---------- */
  function removeRedaction(i) {
    scene.redactions.splice(i, 1);
    select(null);
  }
  function renderRedactList() {
    var ul = $('#rlist');
    ul.textContent = '';
    if (!scene.redactions.length) { ul.appendChild(el('li', 'empty', I.t('redact.empty'))); return; }
    scene.redactions.forEach(function (r, i) {
      var li = el('li', sel.type === 'redact' && sel.index === i ? 'sel' : '');
      var name = el('span', 'name');
      name.appendChild(el('span', 'sq'));
      name.appendChild(el('span', '', I.t('redact.item', { n: i + 1 })));
      li.appendChild(name);
      li.appendChild(button('btn sm', I.t('redact.delete'), function () { removeRedaction(i); }, I.t('redact.deleteLabel', { n: i + 1 })));
      ul.appendChild(li);
    });
  }
  $('#clearRedactBtn').addEventListener('click', function () { scene.redactions = []; select(null); });

  /* ---------- 템플릿 ---------- */
  function previewCanvas(t) {
    var wh = CV.size(t.ratio), c = el('canvas'), scale = 160 / Math.max(wh[0], wh[1]);
    c.width = Math.round(wh[0] * scale);
    c.height = Math.round(wh[1] * scale);
    c.setAttribute('aria-hidden', 'true');
    var x = c.getContext('2d');
    x.scale(scale, scale);
    CV.render(x, wh[0], wh[1], { bitmap: null, pan: { x: 0.5, y: 0.5 }, ratio: t.ratio, style: t.style, texts: t.texts, stickers: t.stickers, bubbles: t.bubbles, redactions: [] }, { placeholder: '#B9B2CC' });
    return c;
  }
  function templateItem(t, actions) {
    var li = el('li', 'tpl');
    li.appendChild(previewCanvas(t));
    li.appendChild(el('span', 'nm', t.name));
    var row = el('div', 'row');
    actions.forEach(function (a) { row.appendChild(a); });
    var meta = el('span', 'meta', I.t('tpl.meta', { date: fmtDate(t.createdAt), ratio: t.ratio, s: t.stickers.length, b: t.bubbles.length }));
    li.appendChild(meta);
    li.appendChild(row);
    return li;
  }
  // 템플릿 목록은 항상 저장소에서 다시 읽어 그린다(화면과 저장 데이터가 어긋나지 않도록)
  function reloadTemplates() { templates = TP.list(); renderTemplateList(); }
  var TPL_ERR = { syntax: 'tpl.errSyntax', missing: 'tpl.errMissing', notObject: 'tpl.errNotObject', tooBig: 'tpl.errTooBig', full: 'tpl.full', store: 'tpl.storeFail', notFound: 'tpl.errNotFound' };
  function tplFail(r) {
    var msg = I.t(TPL_ERR[r.code] || 'tpl.bad', { max: TP.MAX, fields: (r.missing || []).join(', '), detail: r.detail || '' });
    showMsg('#tplMsg', msg + ' ' + I.t('tpl.kept', { n: TP.list().length }));
  }
  function createTemplate(name) {
    var r = TP.create(scene, (name || '').trim() || I.t('tpl.defaultName', { n: TP.list().length + 1 }));
    if (!r.ok) { tplFail(r); return r; }
    reloadTemplates();
    showMsg('#tplMsg', I.t('tpl.saved', { name: r.template.name }), true);
    return r;
  }
  function loadTemplate(id) {
    var t = TP.get(id);
    if (!t) { tplFail({ code: 'notFound' }); return { ok: false }; }
    TP.applyTo(scene, t);
    syncControls();
    select(null);
    refreshCaption();
    showMsg('#tplMsg', I.t('tpl.applied', { name: t.name }), true);
    return { ok: true, template: t };
  }
  function updateTemplate(id, name, useLayout) {
    var r = TP.update(id, { name: name, layout: useLayout ? scene : null });
    if (!r.ok) { tplFail(r); return r; }
    editingTpl = null;
    reloadTemplates();
    showMsg('#tplMsg', I.t('tpl.updated', { name: r.template.name }), true);
    return r;
  }
  function deleteTemplate(id) {
    var t = TP.get(id);
    var r = TP.remove(id);
    if (!r.ok) { tplFail(r); return r; }
    if (editingTpl === id) editingTpl = null;
    reloadTemplates();
    showMsg('#tplMsg', I.t('tpl.deleted', { name: t ? t.name : '' }), true);
    return r;
  }
  function importTemplateText(text) {
    var r = TP.importText(text);
    if (!r.ok) { tplFail(r); return r; }
    reloadTemplates();
    showMsg('#tplMsg', I.t('tpl.imported', { name: r.template.name }), true);
    return r;
  }
  function editRow(t) {
    var box = el('div', 'editrow');
    var lab = el('label', '', I.t('tpl.newName'));
    var inp = el('input', 'input');
    inp.type = 'text';
    inp.maxLength = 30;
    inp.value = t.name;
    inp.id = 'tplEditName-' + t.id;
    lab.htmlFor = inp.id;
    var chkLab = el('label');
    var chk = el('input');
    chk.type = 'checkbox';
    chkLab.appendChild(chk);
    chkLab.appendChild(document.createTextNode(I.t('tpl.useLayout')));
    var row = el('div', 'row');
    row.appendChild(button('btn sm primary', I.t('tpl.saveEdit'), function () { updateTemplate(t.id, inp.value, chk.checked); }));
    row.appendChild(button('btn sm', I.t('tpl.cancel'), function () { editingTpl = null; renderTemplateList(); }));
    box.appendChild(lab);
    box.appendChild(inp);
    box.appendChild(chkLab);
    box.appendChild(row);
    setTimeout(function () { inp.focus(); }, 0);
    return box;
  }
  function renderTemplateList() {
    var ul = $('#tplList');
    ul.textContent = '';
    $('#tplCount').textContent = I.t('tpl.count', { n: templates.length, max: TP.MAX });
    if (!templates.length) { ul.appendChild(el('li', 'tpl empty', I.t('tpl.empty'))); return; }
    templates.forEach(function (t) {
      var li = templateItem(t, [
        button('btn sm primary', I.t('tpl.apply'), function () { loadTemplate(t.id); }),
        button('btn sm', I.t('tpl.edit'), function () { editingTpl = t.id; renderTemplateList(); }),
        button('btn sm', I.t('tpl.export'), function () {
          var blob = new Blob([TP.toExport(t)], { type: 'application/json' });
          download(blob, (t.name.replace(/[^\w가-힣-]+/g, '_') || 'template') + '.filmcut.json');
        }),
        button('btn sm', I.t('tpl.delete'), function () { deleteTemplate(t.id); })
      ]);
      li.dataset.id = t.id;
      if (editingTpl === t.id) li.appendChild(editRow(t));
      ul.appendChild(li);
    });
  }
  $('#tplSave').addEventListener('click', function () {
    if (createTemplate($('#tplName').value).ok) $('#tplName').value = '';
  });
  $('#tplImport').addEventListener('click', function () { $('#tplFile').click(); });
  $('#tplFile').addEventListener('change', async function (e) {
    var f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { tplFail({ code: 'tooBig' }); return; }
    importTemplateText(await f.text());
  });

  /* ---------- 숨은 정보 메모 ---------- */
  function refreshMeta() {
    var memo = $('#metaMemo'), m = photo.meta;
    if (!m || !m.gps) { memo.hidden = true; return; }
    memo.hidden = false;
    memo.className = 'memo warn';
    $('#metaTitle').textContent = I.t('meta.gps');
    var detail = $('#metaDetail');
    detail.textContent = '';
    detail.appendChild(el('span', 'dymo', 'GPS ' + EX.formatGps(m.gps)));
    detail.appendChild(document.createTextNode(' ' + I.t('meta.gpsSub')));
  }
  // 앨범 한 면: 번호는 필름 카운터처럼 저장할 때마다 한 칸씩, 날짜는 오늘(필름 도장을 켜면 도장 날짜), 제목은 쓴 문구
  var frameNo = 1, albumLast = '';
  var DATE_LOCALE = { ko: 'ko-KR', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' };
  function renderAlbum() {
    var lang = I.get(), d = new Date();
    // 필름 날짜 도장('26 08 14 꼴)을 켰으면 그 날짜로
    var m = scene.film && scene.film.on && scene.film.stamp ? /^'?(\d{2}|\d{4})[ .\-\/](\d{1,2})[ .\-\/](\d{1,2})$/.exec((scene.film.date || '').trim()) : null;
    if (m) { var yy = m[1].length === 2 ? 2000 + +m[1] : +m[1], dd = new Date(yy, +m[2] - 1, +m[3], 12); if (!isNaN(dd)) d = dd; }
    var date = '';
    try { date = new Intl.DateTimeFormat(DATE_LOCALE[lang] || 'ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }).format(d); } catch (e) { date = d.toISOString().slice(0, 10); }
    var raw = '';
    scene.texts.forEach(function (t) { if (!raw && t.text && t.text.trim()) raw = t.text; });
    var title = raw.replace(/\*/g, '').split('\n')[0].trim() || I.t('album.untitled');
    var no = 'No. ' + (frameNo < 10 ? '0' : '') + frameNo;
    var key = no + '|' + date + '|' + title;
    if (key === albumLast) return;
    albumLast = key;
    $('#albumNo').textContent = no;
    $('#albumDate').textContent = date;
    $('#albumTitle').textContent = title;
  }
  function refreshCaption() {
    $('#caption').textContent = photo.name ? I.t('caption', { name: photo.name, ratio: scene.ratio }) : '';
  }

  /* ---------- 저장 ---------- */
  function checkItem(title, badgeText, badgeKind, found) {
    var li = el('li', 'item' + (found ? ' found' : ''));
    li.appendChild(el('b', '', title));
    li.appendChild(el('span', 'badge ' + badgeKind, badgeText));
    return li;
  }
  function buildCheck() {
    var m = photo.meta || {}, ul = $('#checkItems'), warns = 0;
    ul.textContent = '';
    var gpsLi;
    if (m.gps) {
      warns++;
      gpsLi = checkItem(I.t('check.gps'), I.t('check.found'), 'warn', true);
      var d = el('span', 'detail');
      d.appendChild(el('span', 'dymo', 'GPS ' + EX.formatGps(m.gps)));
      gpsLi.appendChild(d);
    } else {
      gpsLi = checkItem(I.t('check.gps'), I.t('check.none'), 'ok', false);
      if (m.type === 'webp') gpsLi.appendChild(el('span', 'detail', I.t('check.notJpeg')));
    }
    ul.appendChild(gpsLi);
    var parts = [[m.make, m.model].filter(Boolean).join(' '), m.dateTime ? EX.formatDate(m.dateTime) : '', m.software].filter(Boolean);
    if (parts.length) {
      warns++;
      var dLi = checkItem(I.t('check.device'), I.t('check.found'), 'warn', true);
      var dd = el('span', 'detail');
      parts.forEach(function (p) { dd.appendChild(el('span', 'dymo', p)); });
      dLi.appendChild(dd);
      ul.appendChild(dLi);
    } else {
      ul.appendChild(checkItem(I.t('check.device'), I.t('check.none'), 'ok', false));
    }
    if (photo.thumbUrl) {
      warns++;
      var tLi = checkItem(I.t('check.thumb'), I.t('check.found'), 'warn', true);
      var line = el('div', 'thumbline');
      var img = el('img');
      img.src = photo.thumbUrl;
      img.alt = I.t('check.thumbAlt');
      line.appendChild(img);
      line.appendChild(el('span', '', I.t('check.thumbText')));
      tLi.appendChild(line);
      ul.appendChild(tLi);
    }
    var n = scene.redactions.length;
    var rLi = checkItem(I.t('check.redact'), n ? I.t('check.redactN', { n: n }) : I.t('check.none'), n ? 'ok' : 'note', false);
    rLi.appendChild(el('span', 'detail', n ? I.t('check.redactOk') : I.t('check.redactHint')));
    ul.appendChild(rLi);
    $('#inspectCount').textContent = warns ? I.t('check.inspectCount', { n: warns }) : I.t('check.inspectNone');

    var wh = CV.size(scene.ratio), c = $('#checkPreview');
    c.width = Math.round(wh[0] / 2);
    c.height = Math.round(wh[1] / 2);
    var cx = c.getContext('2d');
    cx.save();
    cx.scale(0.5, 0.5);
    CV.render(cx, wh[0], wh[1], scene, {});
    cx.restore();
    $('#checkCaption').textContent = wh[0] + ' × ' + wh[1];
    $('#checkNo').textContent = $('#albumNo').textContent;
    $('#checkDate').textContent = $('#albumDate').textContent;
    $('#checkTitle').textContent = $('#albumTitle').textContent;
    var rs = rightsSummary(), cr = $('#checkRights');
    cr.textContent = I.t('rights.label') + ': ' + rs.text;
    cr.className = 'rights-status' + (rs.ok ? ' ok' : '');
    $$('input[name="format"]').forEach(function (r) { r.checked = r.value === settings.format; });
    updateSaveLabel();
  }
  function chosenRatios() {
    var list = $$('input[name="saveRatio"]:checked').map(function (r) { return r.value; });
    return list.length ? list : [scene.ratio];
  }
  function updateSaveLabel() {
    var n = chosenRatios().length, sb = $('#saveBtn');
    if (!sb.disabled) sb.textContent = n > 1 ? I.t('check.saveN', { n: n }) : I.t('check.save');
  }
  $$('input[name="saveRatio"]').forEach(function (r) { r.addEventListener('change', updateSaveLabel); });
  pv.addEventListener('click', function (e) {
    if (isMulti()) {
      // 빈 칸을 누르면 그 칸에 사진 넣기 (글자·스티커·말풍선을 누른 경우는 제외)
      var p = pointOf(e), i = CV.cellAt(scene, pv.width, pv.height, p);
      if (i >= 0 && !cellPhoto(i) && hitTest(p).type === 'photo' && tool !== 'redact') pickForCell(i);
      return;
    }
    if (!scene.bitmap) $('#pickBtn').click();
  });
  $('#toCheckBtn').addEventListener('click', async function () {
    if (!scene.bitmap) { showMsg('#loadMsg', I.t('err.needPhoto')); return; }
    // 찰칵: 셔터를 누르면 미리보기가 하얗게 번쩍인 뒤 저장 화면으로 넘어간다
    var photoBox = $('#viewEdit .film-photo');
    photoBox.classList.remove('flash');
    void photoBox.offsetWidth;
    photoBox.classList.add('flash');
    await wait(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
    await CV.preload(scene);
    $('#doneCard').hidden = true;
    $$('input[name="saveRatio"]').forEach(function (r) { r.checked = r.value === scene.ratio; });
    buildCheck();
    show('check');
  });
  $('#backBtn').addEventListener('click', function () { show('edit'); });
  $$('input[name="format"]').forEach(function (r) {
    r.addEventListener('change', function () { settings.format = r.value; saveSettings(); });
  });
  function downloadName(fmt, ratio, many) {
    var base = photo.name.replace(/\.[^.]+$/, '').replace(/[^\w가-힣.-]+/g, '_').slice(0, 40) || 'image';
    return 'filmcut_' + base + (many ? '_' + ratio.replace(':', 'x') : '') + (fmt === 'jpeg' ? '.jpg' : '.png');
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  var lastReports = [];
  // 저장 파일 대조 결과: 비율마다 "미리보기 | 저장한 파일"을 나란히, 픽셀 차이와 함께
  function renderMatch(reports) {
    var box = $('#doneMatch');
    box.textContent = '';
    reports.forEach(function (x) {
      var r = x.report, pair = el('div', 'pair');
      [[r.expected, I.t('match.preview', { ratio: x.ratio, w: r.expectedW, h: r.expectedH })], [r.saved, I.t('match.file', { w: r.w, h: r.h })]].forEach(function (p) {
        var f = el('figure');
        var c = el('canvas');
        var s = 220 / Math.max(p[0].width, p[0].height);
        c.width = Math.round(p[0].width * s); c.height = Math.round(p[0].height * s);
        c.getContext('2d').drawImage(p[0], 0, 0, c.width, c.height);
        f.appendChild(c);
        f.appendChild(el('figcaption', '', p[1]));
        pair.appendChild(f);
      });
      var text;
      if (!r.sameSize) text = I.t('match.sizeDiff', { ratio: x.ratio });
      else if (r.diffPixels === 0) text = I.t('match.same', { ratio: x.ratio });
      else if (x.fmt === 'jpeg' && r.mean < 3) text = I.t('match.jpeg', { ratio: x.ratio, mean: r.mean.toFixed(2) });
      else text = I.t('match.diff', { ratio: x.ratio, n: r.diffPixels });
      box.appendChild(pair);
      box.appendChild(el('span', 'verdict', text));
    });
  }
  $('#saveBtn').addEventListener('click', async function () {
    var btn = $('#saveBtn');
    btn.disabled = true;
    btn.textContent = I.t('check.saving');
    try {
      var fmt = settings.format, ratios = chosenRatios(), many = ratios.length > 1, saved = [], leftovers = 0, reports = [];
      if (document.fonts && document.fonts.ready) await document.fonts.ready; // 글꼴 준비가 끝난 뒤 저장
      for (var i = 0; i < ratios.length; i++) {
        // 비율만 바꾼 복사본으로 저장: 글자·스티커·말풍선은 비율 좌표라 크기마다 다시 놓인다
        var shot = Object.assign({}, scene, { ratio: ratios[i] });
        var blob = await CV.exportBlob(shot, fmt, 0.92);
        var verify = EX.inspectOutput(await blob.arrayBuffer());
        leftovers += verify.leftovers;
        var name = downloadName(fmt, ratios[i], many);
        download(blob, name);
        saved.push(I.t('done.file', { name: name, size: fmtBytes(blob.size) }));
        reports.push({ ratio: ratios[i], fmt: fmt, report: await CV.compareWithFile(shot, blob) });
        if (i < ratios.length - 1) await wait(400); // 브라우저가 연속 내려받기를 처리할 틈
      }
      lastReports = reports;
      renderMatch(reports);
      frameNo = frameNo >= 99 ? 1 : frameNo + 1; // 한 컷 찍었으니 다음 칸으로
      $('#doneRights').textContent = I.t('rights.label') + ': ' + rightsSummary().text;
      var card = $('#doneCard');
      card.hidden = false;
      card.className = leftovers ? 'done bad' : 'done';
      var df = $('#doneFile');
      df.textContent = '';
      if (many) {
        df.appendChild(el('span', '', I.t('done.files', { n: saved.length })));
        var ul = el('ul');
        saved.forEach(function (s) { ul.appendChild(el('li', '', s)); });
        df.appendChild(ul);
      } else {
        df.textContent = saved[0];
      }
      $('#doneVerify').textContent = leftovers ? I.t('done.dirty', { n: leftovers }) : I.t('done.clean');
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (e) {
      toast(I.t('err.save'));
    } finally {
      btn.disabled = false;
      updateSaveLabel();
    }
  });
  $('#againBtn').addEventListener('click', function () { show('edit'); pendingCell = 0; fileInput.click(); });
  $('#editMoreBtn').addEventListener('click', function () { show('edit'); });
  $('#copyRightsBtn').addEventListener('click', function () {
    var text = [I.t('rights.label') + ': ' + rightsSummary().text].concat(
      $$('#doneFile li').length ? $$('#doneFile li').map(function (li) { return '- ' + li.textContent; }) : ['- ' + $('#doneFile').textContent]).join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast(I.t('rights.copied')); }, function () { toast(text); });
    else toast(text);
  });

  /* ---------- 외부 전송 시험 ---------- */
  $('#cspTestBtn').addEventListener('click', async function () {
    var out = $('#cspResult'), blocked = false, sent = false;
    function onViolation(e) { if (/^(connect-src|default-src)/.test(e.violatedDirective || e.effectiveDirective || '')) blocked = true; }
    out.className = 'cspresult';
    out.textContent = I.t('privacy.testing');
    document.addEventListener('securitypolicyviolation', onViolation);
    try {
      // 사진도 개인 정보도 담지 않은 빈 요청. 보안 정책이 정상이면 브라우저가 보내기 전에 막는다.
      await fetch('https://example.com/filmcut-csp-test', { mode: 'no-cors', cache: 'no-store', credentials: 'omit' });
      sent = true;
    } catch (e) { /* 막히면 여기로 온다 */ }
    setTimeout(function () {
      document.removeEventListener('securitypolicyviolation', onViolation);
      if (blocked) { out.className = 'cspresult ok'; out.textContent = I.t('privacy.blocked'); }
      else if (sent) { out.className = 'cspresult bad'; out.textContent = I.t('privacy.sent'); }
      else { out.textContent = I.t('privacy.failed'); }
    }, 120);
  });

  /* ---------- 화면 값 맞추기 ---------- */
  function syncControls() {
    $('#fontSel').value = scene.style.font;
    $('#sizeRange').value = scene.style.size;
    $('#sizeOut').textContent = scene.style.size;
    $('#strokeChk').checked = scene.style.stroke;
    $('#fitChk').checked = scene.style.fit !== false;
    syncFilm();
    $$('input[name="color"]').forEach(function (r) { r.checked = r.value === scene.style.color; });
    $$('input[name="effect"]').forEach(function (r) { r.checked = r.value === scene.style.effect; });
    $$('input[name="ratio"]').forEach(function (r) { r.checked = r.value === scene.ratio; });
    $('#textTop').value = scene.texts[0].text;
    $('#textBottom').value = scene.texts[1].text;
    $('#cntTop').textContent = Array.from(scene.texts[0].text).length + '/80';
    $('#cntBottom').textContent = Array.from(scene.texts[1].text).length + '/80';
  }
  function refresh() {
    updateThemeBtn();
    refreshCaption();
    refreshMeta();
    renderRedactList();
    renderBubblePanel();
    renderStickerPanel();
    renderDrawer();
    renderTemplateList();
    syncRights();
    syncFilm();
    renderCells();
    renderPalette();
    if (view === 'check') buildCheck();
    updateSaveLabel();
    schedule();
  }

  /* ---------- 시작 ---------- */
  syncControls();
  var nav = (navigator.language || 'ko').toLowerCase().slice(0, 2);
  var startLang = settings.lang || (['ko', 'zh', 'ja'].indexOf(nav) >= 0 ? nav : (nav === 'en' ? 'en' : 'ko'));
  setLang(startLang, false);
  show('edit');
  histReset();

  // 자동 테스트(tests.html)가 화면과 같은 경로로 기능을 부르기 위한 창구
  SC.app = {
    scene: scene, loadFile: loadFile, loadSample: loadSample, draw: draw, select: select,
    createTemplate: createTemplate, loadTemplate: loadTemplate, updateTemplate: updateTemplate, deleteTemplate: deleteTemplate,
    importTemplateText: importTemplateText, templates: function () { return templates.slice(); },
    lastReports: function () { return lastReports; },
    palette: function () { return palette.slice(); }, histCommit: histCommit
  };
})();
