// 화면 연결: 시작 → 편집 → 저장. 사진은 메모리에만 두고, 어디에도 저장하거나 보내지 않는다.
// 사용자 입력(파일 이름, 문구, 템플릿 이름)은 항상 textContent로만 화면에 넣는다.
(function () {
  'use strict';
  var I = SC.i18n, ST = SC.storage, CV = SC.canvas, EX = SC.exif, TP = SC.template;
  var MAX_BYTES = 40 * 1024 * 1024;
  var EMOJIS = ['😂', '🥹', '😴', '🤯', '😎', '🥲', '😡', '🙄', '👍', '🔥', '💯', '✨', '💦', '☕', '🎉', '❤️'];
  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

  var settings = ST.load();
  var DEFAULT_POS = { top: { x: 0.5, y: 0.08 }, bottom: { x: 0.5, y: 0.92 } };
  var scene = {
    bitmap: null,
    ratio: settings.ratio,
    pan: { x: 0.5, y: 0.5 },
    style: { font: settings.font, size: settings.size, color: settings.color, stroke: settings.stroke, effect: settings.effect },
    texts: [
      { id: 'top', text: '', x: DEFAULT_POS.top.x, y: DEFAULT_POS.top.y },
      { id: 'bottom', text: '', x: DEFAULT_POS.bottom.x, y: DEFAULT_POS.bottom.y }
    ],
    stickers: [],
    bubbles: [],
    redactions: []
  };
  var photo = { name: '', meta: null, thumbUrl: null };
  var view = 'start', tool = 'text', sel = { type: null }, drag = null, layout = { boxes: { texts: {}, stickers: {}, bubbles: {} }, img: null };
  var pendingTemplate = null;
  var templates = TP.list(), drawer = TP.stickers();

  var pv = $('#preview'), pctx = pv.getContext('2d');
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
    $$('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === l)); });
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
  $$('[data-lang]').forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang, true); }); });
  $('#themeBtn').addEventListener('click', function () {
    var next = isDark() ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    settings.theme = next;
    saveSettings();
    updateThemeBtn();
  });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateThemeBtn);

  /* ---------- 화면 전환 ---------- */
  var ORDER = ['start', 'edit', 'check'];
  function show(v) {
    view = v;
    $('#viewStart').hidden = v !== 'start';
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
    if (v === 'start') renderStartTemplates();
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
    if (pendingTemplate) {
      TP.applyTo(scene, pendingTemplate);
      toast(I.t('tpl.applied', { name: pendingTemplate.name }));
      pendingTemplate = null;
      syncControls();
    } else {
      toast(I.t('toast.loaded'));
    }
    $('#doneCard').hidden = true;
    lasso = [];
    renderPending();
    show('edit');
    refresh();
    drawCut();
  }
  async function loadFile(f) {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast(I.t('err.type')); return; }
    if (f.size > MAX_BYTES) { toast(I.t('err.big')); return; }
    var buf, bitmap;
    try {
      buf = await f.arrayBuffer();
      try { bitmap = await createImageBitmap(f, { imageOrientation: 'from-image' }); }
      catch (e) { bitmap = await createImageBitmap(f); }
    } catch (e) { toast(I.t('err.decode')); return; }
    var meta = EX.parse(buf);
    var tb = EX.thumbBlob(buf, meta);
    setPhoto(bitmap, { name: f.name || 'image', meta: meta, thumbUrl: tb ? URL.createObjectURL(tb) : null });
  }
  async function loadSample() {
    try {
      var img = new Image();
      img.src = 'assets/sample.svg';
      await img.decode();
      var c = document.createElement('canvas');
      c.width = 1200; c.height = 1200;
      c.getContext('2d').drawImage(img, 0, 0, 1200, 1200);
      var bitmap = await createImageBitmap(c);
      setPhoto(bitmap, { name: I.t('sample.name'), meta: EX.parse(new ArrayBuffer(0)), thumbUrl: null });
    } catch (e) { toast(I.t('err.decode')); }
  }

  $('#drop').addEventListener('click', function () { fileInput.click(); });
  $('#drop').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  $('#sampleBtn').addEventListener('click', loadSample);
  $('#newPhotoBtn').addEventListener('click', function () { fileInput.click(); });
  fileInput.addEventListener('change', function () { loadFile(fileInput.files[0]); fileInput.value = ''; });

  var dragDepth = 0;
  function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
  window.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    document.body.classList.add('is-dragging');
    if (view !== 'start') $('#dropOverlay').hidden = false;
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
    loadFile(e.dataTransfer.files[0]);
  });
  document.addEventListener('paste', function (e) {
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && /^image\//.test(items[i].type)) {
        e.preventDefault();
        loadFile(items[i].getAsFile());
        return;
      }
    }
  });

  /* ---------- 미리보기 그리기 ---------- */
  var raf = 0;
  function draw() {
    if (!scene.bitmap || view !== 'edit') return;
    var wh = CV.size(scene.ratio);
    if (pv.width !== wh[0] || pv.height !== wh[1]) { pv.width = wh[0]; pv.height = wh[1]; }
    layout = CV.render(pctx, wh[0], wh[1], scene, { ui: true, sel: sel, activeText: drag && drag.kind === 'text' ? drag.t.id : null });
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; draw(); }); }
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
    if (sel.type === 'bubble' && bx.bubbles[sel.id]) {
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
    if (!scene.bitmap || !layout.img) return;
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
      drag = { kind: 'pan', start: p, orig: { x: scene.pan.x, y: scene.pan.y }, img: layout.img };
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
      var spareX = W - drag.img.dw, spareY = H - drag.img.dh;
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
      cnt.textContent = Array.from(inp.value).length + '/40';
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
  $$('input[name="color"]').forEach(function (r) {
    r.addEventListener('change', function () { scene.style.color = settings.color = r.value; saveSettings(); schedule(); });
  });
  $$('input[name="effect"]').forEach(function (r) {
    r.addEventListener('change', function () { scene.style.effect = settings.effect = r.value; saveSettings(); schedule(); });
  });
  $('#strokeChk').addEventListener('change', function (e) { scene.style.stroke = settings.stroke = e.target.checked; saveSettings(); schedule(); });
  $('#resetPosBtn').addEventListener('click', function () {
    scene.texts.forEach(function (t) { t.x = DEFAULT_POS[t.id].x; t.y = DEFAULT_POS[t.id].y; });
    schedule();
  });

  /* ---------- 빈 곳 자동 추천 ---------- */
  $('#suggestBtn').addEventListener('click', function () {
    var r = SC.suggest.analyze(scene);
    if (!r) return;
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
    var lines = $('#cmpLines').value.split('\n').map(function (s) { return s.trim().slice(0, 40); }).filter(Boolean).slice(0, 6);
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
    if (!scene.bitmap) return;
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
      if (!scene.bitmap) return;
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
    if (!scene.bitmap) return;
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

  // 사진에서 오려내기: 사진 전체를 작게 보여 주고, 둘러 그린 올가미 안쪽만 잘라 스티커로 만든다
  var cut = $('#cutCanvas'), cutCtx = cut.getContext('2d'), lasso = [], lassoOn = false;
  function drawCut() {
    var b = scene.bitmap;
    if (!b || !$('#cutBox').open) return;
    var w = 480, h = Math.max(1, Math.round(480 * b.height / b.width));
    if (cut.width !== w || cut.height !== h) { cut.width = w; cut.height = h; }
    cutCtx.clearRect(0, 0, w, h);
    cutCtx.drawImage(b, 0, 0, w, h);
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
  function cutPoint(e) {
    var r = cut.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width * cut.width, 0, cut.width), y: clamp((e.clientY - r.top) / r.height * cut.height, 0, cut.height) };
  }
  cut.addEventListener('pointerdown', function (e) {
    if (!scene.bitmap) return;
    capture(cut, e);
    lasso = [cutPoint(e)];
    lassoOn = true;
    drawCut();
  });
  cut.addEventListener('pointermove', function (e) {
    if (!lassoOn) return;
    var p = cutPoint(e), l = lasso[lasso.length - 1];
    if (Math.hypot(p.x - l.x, p.y - l.y) > 2) { lasso.push(p); drawCut(); }
  });
  function cutEnd() { if (lassoOn) { lassoOn = false; drawCut(); } }
  cut.addEventListener('pointerup', cutEnd);
  cut.addEventListener('pointercancel', cutEnd);
  $('#cutBox').addEventListener('toggle', drawCut);
  $('#cutReset').addEventListener('click', function () { lasso = []; drawCut(); });
  $('#cutSave').addEventListener('click', function () {
    var b = scene.bitmap;
    if (!b) return;
    var xs = lasso.map(function (p) { return p.x; }), ys = lasso.map(function (p) { return p.y; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    if (lasso.length < 3 || maxX - minX < 8 || maxY - minY < 8) { toast(I.t('sticker.cutEmpty')); return; }
    var k = b.width / cut.width; // 오려내기 판 좌표 → 원본 사진 좌표
    var bx = minX * k, by = minY * k, bw = (maxX - minX) * k, bh = (maxY - minY) * k;
    var side = 200, src = null;
    // 서랍 한 칸 크기 제한(약 150KB) 안에 들어갈 때까지 크기를 줄여 본다
    for (var tries = 0; tries < 5 && !src; tries++) {
      var s = Math.min(1, side / Math.max(bw, bh));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bw * s));
      c.height = Math.max(1, Math.round(bh * s));
      var x = c.getContext('2d');
      x.beginPath();
      lasso.forEach(function (p, i) {
        var px = (p.x * k - bx) * s, py = (p.y * k - by) * s;
        if (i) x.lineTo(px, py); else x.moveTo(px, py);
      });
      x.closePath();
      x.clip();
      x.drawImage(b, bx, by, bw, bh, 0, 0, c.width, c.height);
      src = TP.pngData(c.toDataURL('image/png'));
      side = Math.round(side * 0.75);
    }
    if (!src) { toast(I.t('tpl.storeFail')); return; }
    if (addToDrawer(src)) { lasso = []; drawCut(); }
  });

  /* ---------- 사이즈 ---------- */
  $$('input[name="ratio"]').forEach(function (r) {
    r.addEventListener('change', function () { scene.ratio = settings.ratio = r.value; saveSettings(); refreshCaption(); schedule(); });
  });
  $('#centerBtn').addEventListener('click', function () { scene.pan = { x: 0.5, y: 0.5 }; schedule(); });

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
  function persistTemplates() {
    if (!TP.saveAll(templates)) { toast(I.t('tpl.storeFail')); templates = TP.list(); return false; }
    return true;
  }
  function renderTemplateList() {
    var ul = $('#tplList');
    ul.textContent = '';
    if (!templates.length) { ul.appendChild(el('li', 'tpl empty', I.t('tpl.empty'))); return; }
    templates.forEach(function (t) {
      ul.appendChild(templateItem(t, [
        button('btn sm primary', I.t('tpl.apply'), function () {
          TP.applyTo(scene, t);
          syncControls();
          select(null);
          refreshCaption();
          toast(I.t('tpl.applied', { name: t.name }));
        }),
        button('btn sm', I.t('tpl.export'), function () {
          var blob = new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' });
          download(blob, (t.name.replace(/[^\w가-힣-]+/g, '_') || 'template') + '.hancut.json');
        }),
        button('btn sm', I.t('tpl.delete'), function () {
          templates = templates.filter(function (x) { return x.id !== t.id; });
          persistTemplates();
          renderTemplateList();
        })
      ]));
    });
  }
  function renderStartTemplates() {
    var box = $('#tplStart'), ul = $('#tplStartList');
    box.hidden = !templates.length;
    ul.textContent = '';
    templates.forEach(function (t) {
      ul.appendChild(templateItem(t, [button('btn sm primary', I.t('tpl.use'), function () {
        pendingTemplate = t;
        renderPending();
      })]));
    });
  }
  function renderPending() {
    var box = $('#pendingTpl');
    box.hidden = !pendingTemplate;
    if (pendingTemplate) $('#pendingText').textContent = I.t('start.pending', { name: pendingTemplate.name });
  }
  $('#pendingCancel').addEventListener('click', function () { pendingTemplate = null; renderPending(); });
  $('#tplSave').addEventListener('click', function () {
    if (templates.length >= TP.MAX) { toast(I.t('tpl.full', { max: TP.MAX })); return; }
    var name = $('#tplName').value.trim() || I.t('tpl.defaultName', { n: templates.length + 1 });
    var t = TP.fromScene(scene, name);
    templates.unshift(t);
    if (!persistTemplates()) return;
    $('#tplName').value = '';
    renderTemplateList();
    toast(I.t('tpl.saved', { name: t.name }));
  });
  $('#tplImport').addEventListener('click', function () { $('#tplFile').click(); });
  $('#tplFile').addEventListener('change', async function (e) {
    var f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      if (f.size > 2 * 1024 * 1024) throw new Error('too big');
      var t = TP.clean(JSON.parse(await f.text()));
      if (!t) throw new Error('bad');
      if (templates.length >= TP.MAX) { toast(I.t('tpl.full', { max: TP.MAX })); return; }
      t.id = TP.uid('t');
      templates.unshift(t);
      if (!persistTemplates()) return;
      renderTemplateList();
      toast(I.t('tpl.imported', { name: t.name }));
    } catch (err) { toast(I.t('tpl.bad')); }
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
  $('#toCheckBtn').addEventListener('click', async function () {
    if (!scene.bitmap) return;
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
    return 'hancut_' + base + (many ? '_' + ratio.replace(':', 'x') : '') + (fmt === 'jpeg' ? '.jpg' : '.png');
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  $('#saveBtn').addEventListener('click', async function () {
    var btn = $('#saveBtn');
    btn.disabled = true;
    btn.textContent = I.t('check.saving');
    try {
      var fmt = settings.format, ratios = chosenRatios(), many = ratios.length > 1, saved = [], leftovers = 0;
      for (var i = 0; i < ratios.length; i++) {
        // 비율만 바꾼 복사본으로 저장: 글자·스티커·말풍선은 비율 좌표라 크기마다 다시 놓인다
        var blob = await CV.exportBlob(Object.assign({}, scene, { ratio: ratios[i] }), fmt, 0.92);
        var verify = EX.inspectOutput(await blob.arrayBuffer());
        leftovers += verify.leftovers;
        var name = downloadName(fmt, ratios[i], many);
        download(blob, name);
        saved.push(I.t('done.file', { name: name, size: fmtBytes(blob.size) }));
        if (i < ratios.length - 1) await wait(400); // 브라우저가 연속 내려받기를 처리할 틈
      }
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
  $('#againBtn').addEventListener('click', function () { show('start'); });
  $('#editMoreBtn').addEventListener('click', function () { show('edit'); });

  /* ---------- 외부 전송 시험 ---------- */
  $('#cspTestBtn').addEventListener('click', async function () {
    var out = $('#cspResult'), blocked = false, sent = false;
    function onViolation(e) { if (/^(connect-src|default-src)/.test(e.violatedDirective || e.effectiveDirective || '')) blocked = true; }
    out.className = 'cspresult';
    out.textContent = I.t('privacy.testing');
    document.addEventListener('securitypolicyviolation', onViolation);
    try {
      // 사진도 개인 정보도 담지 않은 빈 요청. 보안 정책이 정상이면 브라우저가 보내기 전에 막는다.
      await fetch('https://example.com/hancut-csp-test', { mode: 'no-cors', cache: 'no-store', credentials: 'omit' });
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
    $$('input[name="color"]').forEach(function (r) { r.checked = r.value === scene.style.color; });
    $$('input[name="effect"]').forEach(function (r) { r.checked = r.value === scene.style.effect; });
    $$('input[name="ratio"]').forEach(function (r) { r.checked = r.value === scene.ratio; });
    $('#textTop').value = scene.texts[0].text;
    $('#textBottom').value = scene.texts[1].text;
    $('#cntTop').textContent = Array.from(scene.texts[0].text).length + '/40';
    $('#cntBottom').textContent = Array.from(scene.texts[1].text).length + '/40';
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
    renderStartTemplates();
    renderPending();
    if (view === 'check') buildCheck();
    updateSaveLabel();
    schedule();
  }

  /* ---------- 시작 ---------- */
  syncControls();
  var startLang = settings.lang || ((navigator.language || 'ko').toLowerCase().indexOf('ko') === 0 ? 'ko' : 'en');
  setLang(startLang, false);
  show('start');

  // 테스트·시연용 읽기 전용 노출
  SC.app = { scene: scene, loadFile: loadFile, loadSample: loadSample };
})();
