// 내 템플릿과 스티커 서랍.
// 템플릿 = 지금 짤에서 사진과 가린 곳을 뺀 구도(문구 자리·효과·스티커·말풍선·비율).
// 가져온 템플릿 파일과 저장소 값은 외부 데이터로 보고, 모든 필드를 허용된 형태로 다시 만든다.
window.SC = window.SC || {};
SC.template = (function () {
  'use strict';
  var KEY = 'safecaption.templates.v1', MAX = 20;
  var STK_KEY = 'safecaption.stickers.v1', STK_MAX = 30;
  var seq = 0;
  function uid(p) { return p + Date.now().toString(36) + (seq++).toString(36); }
  function str(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').slice(0, max) : ''; }
  function num(v, a, b, d) { return (typeof v === 'number' && isFinite(v)) ? Math.min(Math.max(v, a), b) : d; }
  function oneOf(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }
  function pngData(v) {
    return (typeof v === 'string' && v.length <= 150000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)) ? v : null;
  }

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
      id: uid('b'), kind: oneOf(b.kind, ['talk', 'think', 'shout'], 'talk'), text: str(b.text, 60),
      x: num(b.x, 0, 1, 0.5), y: num(b.y, 0, 1, 0.3), tx: num(b.tx, 0, 1, 0.4), ty: num(b.ty, 0, 1, 0.55), size: num(b.size, 3, 10, 5)
    };
  }
  function cleanTexts(arr) {
    var byId = {};
    (Array.isArray(arr) ? arr : []).forEach(function (t) { if (t && (t.id === 'top' || t.id === 'bottom')) byId[t.id] = t; });
    return ['top', 'bottom'].map(function (id) {
      var t = byId[id] || {};
      return { id: id, text: str(t.text, 40).replace(/\n/g, ' '), x: num(t.x, 0, 1, 0.5), y: num(t.y, 0, 1, id === 'top' ? 0.08 : 0.92) };
    });
  }
  function clean(t) {
    if (!t || typeof t !== 'object') return null;
    var A = SC.storage.ALLOWED, st = t.style || {};
    return {
      v: 1,
      id: (typeof t.id === 'string' && /^[\w-]{1,40}$/.test(t.id)) ? t.id : uid('t'),
      name: str(t.name, 30).replace(/\n/g, ' ').trim() || 'template',
      createdAt: num(t.createdAt, 0, 4e12, Date.now()),
      ratio: oneOf(t.ratio, A.ratio, '1:1'),
      style: {
        font: oneOf(st.font, A.font, 'gothic'), size: Math.round(num(st.size, 4, 18, 10)), color: oneOf(st.color, A.color, '#FFFFFF'),
        stroke: typeof st.stroke === 'boolean' ? st.stroke : true, effect: oneOf(st.effect, A.effect, 'basic')
      },
      texts: cleanTexts(t.texts),
      bubbles: (Array.isArray(t.bubbles) ? t.bubbles : []).slice(0, 8).map(cleanBubble).filter(Boolean),
      stickers: (Array.isArray(t.stickers) ? t.stickers : []).slice(0, 20).map(cleanSticker).filter(Boolean)
    };
  }
  function fromScene(scene, name) {
    return clean({ name: name, createdAt: Date.now(), ratio: scene.ratio, style: scene.style, texts: scene.texts, bubbles: scene.bubbles, stickers: scene.stickers });
  }
  function applyTo(scene, t) {
    scene.ratio = t.ratio;
    scene.style = Object.assign({}, t.style);
    scene.texts = t.texts.map(function (x) { return Object.assign({}, x); });
    scene.bubbles = t.bubbles.map(function (b) { return Object.assign({}, b, { id: uid('b') }); });
    scene.stickers = t.stickers.map(function (s) { return Object.assign({}, s, { id: uid('s') }); });
  }

  function list() { return SC.storage.loadList(KEY, clean, MAX); }
  function saveAll(arr) { return SC.storage.saveList(KEY, arr.slice(0, MAX)); }
  function stickers() { return SC.storage.loadList(STK_KEY, pngData, STK_MAX); }
  function saveStickers(arr) { return SC.storage.saveList(STK_KEY, arr.slice(0, STK_MAX)); }

  return {
    MAX: MAX, STK_MAX: STK_MAX, uid: uid, pngData: pngData,
    clean: clean, cleanSticker: cleanSticker, cleanBubble: cleanBubble,
    fromScene: fromScene, applyTo: applyTo, list: list, saveAll: saveAll, stickers: stickers, saveStickers: saveStickers
  };
})();
