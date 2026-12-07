// 설정 저장. 사진은 절대 저장하지 않고, 화면 설정과 글자 스타일만 남긴다.
// 저장된 값이 깨졌거나 누군가 고쳐 넣었더라도, 허용된 값만 받아들이고 나머지는 기본값으로 되돌린다.
window.SC = window.SC || {};
SC.storage = (function () {
  'use strict';
  var NS = window.SC_NS || 'safecaption.'; // ?test 일 때는 'safecaption.test.'
  var KEY = NS + 'settings.v1';
  var DEFAULTS = { lang: null, theme: null, ratio: '1:1', font: 'gothic', size: 6, color: '#FFFFFF', stroke: true, fit: true, effect: 'subtitle', format: 'png' };
  var ALLOWED = {
    lang: ['ko', 'en', 'zh', 'ja'],
    theme: ['light', 'dark'],
    ratio: ['1:1', '4:5', '9:16', '16:9'],
    font: ['gothic', 'impact', 'serif'],
    color: ['#FFFFFF', '#111111', '#FFD866', '#FF9E80', '#A68CFF'],
    effect: ['subtitle', 'memo', 'label', 'outline', 'typewriter', 'basic'],
    format: ['png', 'jpeg']
  };

  // 필름 모드 설정: 허용된 값만 받아들인다 (날짜 도장 글자는 숫자·공백·몇몇 기호만)
  function cleanFilm(f) {
    var d = { on: false, preset: 'golden', tone: 'warm', quality: 'normal', flash: false, leak: true, grain: 35, vignette: true, stamp: true, date: '', stampPos: 'right' };
    if (!f || typeof f !== 'object') return d;
    return {
      on: f.on === true,
      preset: ['golden', 'green', 'mono', 'disposable', 'cinema', 'vintage', 'custom'].indexOf(f.preset) >= 0 ? f.preset : 'golden',
      tone: ['warm', 'cool', 'mono', 'tungsten', 'faded', 'none'].indexOf(f.tone) >= 0 ? f.tone : 'warm',
      quality: ['sharp', 'normal', 'soft'].indexOf(f.quality) >= 0 ? f.quality : 'normal',
      flash: f.flash === true,
      leak: f.leak !== false,
      grain: (typeof f.grain === 'number' && isFinite(f.grain)) ? Math.min(100, Math.max(0, Math.round(f.grain))) : 40,
      vignette: f.vignette !== false,
      stamp: f.stamp !== false,
      date: typeof f.date === 'string' ? f.date.replace(/[^\d' .\-/:]/g, '').slice(0, 14) : '',
      stampPos: f.stampPos === 'left' ? 'left' : 'right'
    };
  }
  DEFAULTS.film = cleanFilm(null);

  // 글자색: 기본 5색 또는 사진에서 뽑은 색(#RRGGBB)
  function isColor(v) { return ALLOWED.color.indexOf(v) >= 0 || (typeof v === 'string' && /^#[0-9A-F]{6}$/.test(v)); }
  function clean(raw) {
    var s = {};
    Object.keys(DEFAULTS).forEach(function (k) { s[k] = DEFAULTS[k]; });
    if (!raw || typeof raw !== 'object') return s;
    Object.keys(ALLOWED).forEach(function (k) { if (ALLOWED[k].indexOf(raw[k]) >= 0) s[k] = raw[k]; });
    if (isColor(raw.color)) s.color = raw.color;
    if (typeof raw.size === 'number' && isFinite(raw.size) && raw.size >= 4 && raw.size <= 18) s.size = Math.round(raw.size);
    if (typeof raw.stroke === 'boolean') s.stroke = raw.stroke;
    if (typeof raw.fit === 'boolean') s.fit = raw.fit;
    s.film = cleanFilm(raw.film);
    return s;
  }
  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return clean(null); }
  }
  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(clean(s))); return true; } catch (e) { return false; }
  }
  // 목록(템플릿, 스티커) 저장: 읽을 때마다 항목 하나하나를 검사해 이상한 값은 버린다
  function loadList(key, sanitize, max) {
    try {
      var raw = JSON.parse(localStorage.getItem(key));
      if (!Array.isArray(raw)) return [];
      return raw.map(sanitize).filter(Boolean).slice(0, max);
    } catch (e) { return []; }
  }
  function saveList(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  return { NS: NS, KEY: KEY, DEFAULTS: DEFAULTS, ALLOWED: ALLOWED, isColor: isColor, clean: clean, cleanFilm: cleanFilm, load: load, save: save, loadList: loadList, saveList: saveList };
})();
