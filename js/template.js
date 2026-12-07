// 내 템플릿(생성·불러오기·수정·삭제·내보내기·가져오기)과 스티커 서랍.
// 템플릿 = 지금 짤에서 사진과 가린 곳을 뺀 구도(문구·효과·스티커·말풍선·비율).
// - 식별자: 만들 때 한 번 정하는 고유 id. 배열 순서(인덱스)로 찾지 않는다.
// - 변경은 항상 "저장소에서 다시 읽기 → 바꾸기 → 저장" 순서. 실패하면 저장소는 그대로 둔다.
// - 가져온 JSON은 문법 → 필수 항목 → 값 정리 순서로 검사하고, 전부 통과해야 저장한다.
window.SC = window.SC || {};
SC.template = (function () {
  'use strict';
  var NS = window.SC_NS || 'safecaption.';
  var KEY = NS + 'templates.v1', MAX = 20;
  var STK_KEY = NS + 'stickers.v1', STK_MAX = 30;
  var FORMAT = 'filmcut-template', OLD_FORMATS = ['hancut-template'];
  var REQUIRED = ['format', 'v', 'name', 'ratio', 'style', 'texts'];
  var seq = 0;
  function uid(p) { return p + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); }
  function str(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').slice(0, max) : ''; }
  function num(v, a, b, d) { return (typeof v === 'number' && isFinite(v)) ? Math.min(Math.max(v, a), b) : d; }
  function oneOf(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }
  function pngData(v) {
    return (typeof v === 'string' && v.length <= 150000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)) ? v : null;
  }
  function caption(v) { return str(v, 80).replace(/\n{3,}/g, '\n\n'); }

  function cleanSticker(s) {
    if (!s || typeof s !== 'object') return null;
    var kind = s.kind === 'image' ? 'image' : 'emoji';
    var o = { id: uid('s'), kind: kind, x: num(s.x, 0, 1, 0.5), y: num(s.y, 0, 1, 0.5), s: num(s.s, 0.03, 0.8, 0.18), rot: num(s.rot, -180, 180, 0) };
    if (kind === 'emoji') {
      o.emoji = str(s.emoji, 16).replace(/\s/g, '');
      if (!o.emoji || /[<>&"']/.test(o.emoji)) return null;
    } else {
      o.src = pngData(s.src);
      if (!o.src) return null;
    }
    return o;
  }
  function cleanBubble(b) {
    if (!b || typeof b !== 'object') return null;
    return {
      id: uid('b'), kind: oneOf(b.kind === 'think' ? 'talk' : b.kind, ['talk', 'dark', 'shout', 'memo'], 'talk'), text: str(b.text, 60),
      x: num(b.x, 0, 1, 0.5), y: num(b.y, 0, 1, 0.3), tx: num(b.tx, 0, 1, 0.4), ty: num(b.ty, 0, 1, 0.55), size: num(b.size, 3, 10, 5)
    };
  }
  function cleanTexts(arr) {
    var byId = {};
    (Array.isArray(arr) ? arr : []).forEach(function (t) { if (t && (t.id === 'top' || t.id === 'bottom')) byId[t.id] = t; });
    return ['top', 'bottom'].map(function (id) {
      var t = byId[id] || {};
      return { id: id, text: caption(t.text), x: num(t.x, 0, 1, 0.5), y: num(t.y, 0, 1, id === 'top' ? 0.08 : 0.92) };
    });
  }
  // 값 정리: 이상한 값은 허용 범위로 돌리거나 버린다
  function clean(t) {
    if (!t || typeof t !== 'object') return null;
    var A = SC.storage.ALLOWED, st = t.style || {};
    return {
      format: FORMAT, v: 1,
      id: (typeof t.id === 'string' && /^[\w-]{1,40}$/.test(t.id)) ? t.id : uid('t'),
      name: str(t.name, 30).replace(/\n/g, ' ').trim() || 'template',
      createdAt: num(t.createdAt, 0, 4e12, Date.now()),
      updatedAt: num(t.updatedAt, 0, 4e12, num(t.createdAt, 0, 4e12, Date.now())),
      ratio: oneOf(t.ratio, A.ratio, '1:1'),
      layout: oneOf(t.layout, ['single', 'grid', 'strip'], 'single'),
      style: {
        font: oneOf(st.font, A.font, 'gothic'), size: Math.round(num(st.size, 4, 18, 10)), color: SC.storage.isColor(st.color) ? st.color : '#FFFFFF',
        stroke: typeof st.stroke === 'boolean' ? st.stroke : true, fit: typeof st.fit === 'boolean' ? st.fit : true, effect: oneOf(st.effect, A.effect, 'subtitle')
      },
      texts: cleanTexts(t.texts),
      film: SC.storage.cleanFilm(t.film),
      bubbles: (Array.isArray(t.bubbles) ? t.bubbles : []).slice(0, 8).map(cleanBubble).filter(Boolean),
      stickers: (Array.isArray(t.stickers) ? t.stickers : []).slice(0, 20).map(cleanSticker).filter(Boolean)
    };
  }

  /* ---------- 가져오기 검사 ---------- */
  function missingFields(o) {
    var A = SC.storage.ALLOWED, miss = [];
    if (o.format !== FORMAT && OLD_FORMATS.indexOf(o.format) < 0) miss.push('format');
    if (o.v !== 1) miss.push('v');
    if (typeof o.name !== 'string' || !o.name.trim()) miss.push('name');
    if (A.ratio.indexOf(o.ratio) < 0) miss.push('ratio');
    if (!o.style || typeof o.style !== 'object' || Array.isArray(o.style)) miss.push('style');
    if (!Array.isArray(o.texts)) miss.push('texts');
    return miss;
  }
  // 결과: { ok:true, template } | { ok:false, code:'syntax'|'notObject'|'missing'|'tooBig', missing?, detail? }
  function parseImport(text) {
    if (typeof text !== 'string' || text.length > 2 * 1024 * 1024) return { ok: false, code: 'tooBig' };
    var o;
    try { o = JSON.parse(text); } catch (e) { return { ok: false, code: 'syntax', detail: String(e.message || e).slice(0, 120) }; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, code: 'notObject' };
    var miss = missingFields(o);
    if (miss.length) return { ok: false, code: 'missing', missing: miss };
    var t = clean(o);
    t.id = uid('t');               // 가져온 것은 새 템플릿: 기존 것과 id가 겹치지 않게
    t.createdAt = t.updatedAt = Date.now();
    return { ok: true, template: t };
  }
  function toExport(t) {
    var o = clean(t);
    return JSON.stringify(o, null, 2);
  }

  /* ---------- 장면 ↔ 템플릿 ---------- */
  function layoutOf(scene) {
    return { ratio: scene.ratio, layout: scene.layout || 'single', style: scene.style, texts: scene.texts, bubbles: scene.bubbles, stickers: scene.stickers, film: scene.film };
  }
  function fromScene(scene, name) {
    return clean(Object.assign({ name: name, createdAt: Date.now() }, layoutOf(scene)));
  }
  function applyTo(scene, t) {
    scene.ratio = t.ratio;
    scene.layout = t.layout || 'single';
    scene.style = Object.assign({}, t.style);
    scene.texts = t.texts.map(function (x) { return Object.assign({}, x); });
    scene.film = Object.assign({}, t.film || SC.storage.cleanFilm(null));
    scene.bubbles = t.bubbles.map(function (b) { return Object.assign({}, b, { id: uid('b') }); });
    scene.stickers = t.stickers.map(function (s) { return Object.assign({}, s, { id: uid('s') }); });
  }

  /* ---------- 저장소 CRUD (항상 저장소 기준) ---------- */
  function list() { return SC.storage.loadList(KEY, clean, MAX); }
  function saveAll(arr) { return SC.storage.saveList(KEY, arr.slice(0, MAX)); }
  function get(id) { return list().filter(function (t) { return t.id === id; })[0] || null; }
  function create(scene, name) {
    var all = list();
    if (all.length >= MAX) return { ok: false, code: 'full' };
    var t = fromScene(scene, name);
    all.unshift(t);
    return saveAll(all) ? { ok: true, template: t } : { ok: false, code: 'store' };
  }
  // patch: { name?, layout?: scene } — 이름만 바꾸거나, 지금 구도로 덮어쓴다
  function update(id, patch) {
    var all = list(), i = -1;
    all.forEach(function (t, k) { if (t.id === id) i = k; });
    if (i < 0) return { ok: false, code: 'notFound' };
    var cur = all[i], next = Object.assign({}, cur);
    if (patch.layout) Object.assign(next, layoutOf(patch.layout));
    if (typeof patch.name === 'string' && patch.name.trim()) next.name = patch.name;
    next.id = cur.id;
    next.createdAt = cur.createdAt;
    next.updatedAt = Date.now();
    all[i] = clean(next);
    return saveAll(all) ? { ok: true, template: all[i] } : { ok: false, code: 'store' };
  }
  function remove(id) {
    var all = list(), next = all.filter(function (t) { return t.id !== id; });
    if (next.length === all.length) return { ok: false, code: 'notFound' };
    return saveAll(next) ? { ok: true } : { ok: false, code: 'store' };
  }
  // 가져오기: 검사를 모두 통과해야만 저장한다. 실패하면 저장소는 손대지 않는다.
  function importText(text) {
    var r = parseImport(text);
    if (!r.ok) return r;
    var all = list();
    if (all.length >= MAX) return { ok: false, code: 'full' };
    all.unshift(r.template);
    return saveAll(all) ? { ok: true, template: r.template } : { ok: false, code: 'store' };
  }

  function stickers() { return SC.storage.loadList(STK_KEY, pngData, STK_MAX); }
  function saveStickers(arr) { return SC.storage.saveList(STK_KEY, arr.slice(0, STK_MAX)); }

  return {
    KEY: KEY, STK_KEY: STK_KEY, MAX: MAX, STK_MAX: STK_MAX, FORMAT: FORMAT, REQUIRED: REQUIRED,
    uid: uid, pngData: pngData, clean: clean, cleanSticker: cleanSticker, cleanBubble: cleanBubble,
    parseImport: parseImport, toExport: toExport, fromScene: fromScene, applyTo: applyTo,
    list: list, get: get, saveAll: saveAll, create: create, update: update, remove: remove, importText: importText,
    stickers: stickers, saveStickers: saveStickers
  };
})();
