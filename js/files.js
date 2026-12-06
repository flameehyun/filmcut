// 불러올 파일 검사. 확장자나 브라우저가 알려 준 형식은 믿지 않고, 파일 앞부분의 실제 바이트(시그니처)로 판단한다.
// 지원: PNG, JPEG. 그 밖의 형식·빈 파일·너무 큰 파일·해상도 폭탄은 사진을 열기 전에 거부한다.
window.SC = window.SC || {};
SC.files = (function () {
  'use strict';
  var MAX_BYTES = 40 * 1024 * 1024;   // 파일 크기 상한
  var MAX_PIXELS = 100 * 1000 * 1000; // 해상도 상한(1억 화소). 넘으면 열기 전에 거부(압축 폭탄 방지)
  var MAX_SIDE = 4096;                // 이보다 큰 사진은 열 때 줄여서 쓴다

  function startsWith(b, sig, at) {
    at = at || 0;
    if (b.length < at + sig.length) return false;
    for (var i = 0; i < sig.length; i++) if (b[at + i] !== sig[i]) return false;
    return true;
  }
  function ascii(b, from, to) { var s = ''; for (var i = from; i < Math.min(to, b.length); i++) s += String.fromCharCode(b[i]); return s; }

  // 실제 형식 알아내기
  function sniff(b) {
    if (startsWith(b, [0xFF, 0xD8, 0xFF])) return 'jpeg';
    if (startsWith(b, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'png';
    if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return 'gif';
    if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && ascii(b, 8, 12) === 'WEBP') return 'webp';
    if (startsWith(b, [0x42, 0x4D])) return 'bmp';
    if (ascii(b, 4, 8) === 'ftyp') return /hei|hev|mif|avi/.test(ascii(b, 8, 12)) ? 'heic' : 'video';
    var head = ascii(b, 0, 256).replace(/^﻿/, '').trim().toLowerCase();
    if (head.indexOf('<svg') === 0 || (head.indexOf('<?xml') === 0 && head.indexOf('<svg') > 0)) return 'svg';
    if (startsWith(b, [0x25, 0x50, 0x44, 0x46])) return 'pdf';
    return 'unknown';
  }

  // 사진을 풀기 전에 머리글에서 가로·세로를 읽는다
  function readSize(b, kind) {
    if (kind === 'png' && b.length >= 24 && ascii(b, 12, 16) === 'IHDR') {
      var v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      return { w: v.getUint32(16), h: v.getUint32(20) };
    }
    if (kind === 'jpeg') {
      var o = 2;
      while (o + 9 < b.length) {
        if (b[o] !== 0xFF) { o++; continue; }
        var m = b[o + 1];
        if (m === 0xFF) { o++; continue; }
        if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { o += 2; continue; }
        var len = (b[o + 2] << 8) | b[o + 3];
        if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
          return { h: (b[o + 5] << 8) | b[o + 6], w: (b[o + 7] << 8) | b[o + 8] };
        }
        if (m === 0xDA || len < 2) break;
        o += 2 + len;
      }
    }
    return null;
  }

  function declared(file) {
    var n = (file.name || '').toLowerCase();
    if (/\.(jpe?g)$/.test(n)) return 'jpeg';
    if (/\.png$/.test(n)) return 'png';
    return null;
  }

  // 결과: { ok, code, kind, size, mismatch }
  async function inspect(file) {
    if (!file) return { ok: false, code: 'none' };
    if (file.size === 0) return { ok: false, code: 'empty' };
    if (file.size > MAX_BYTES) return { ok: false, code: 'big' };
    var head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
    var kind = sniff(head);
    if (kind === 'unknown') return { ok: false, code: 'notImage' };
    if (kind !== 'png' && kind !== 'jpeg') return { ok: false, code: 'unsupported', kind: kind };
    var size = readSize(head, kind);
    if (size && (size.w === 0 || size.h === 0)) return { ok: false, code: 'broken', kind: kind };
    if (size && size.w * size.h > MAX_PIXELS) return { ok: false, code: 'pixels', kind: kind, size: size };
    var d = declared(file);
    return { ok: true, kind: kind, size: size, mismatch: !!(d && d !== kind) };
  }

  function fitSize(w, h) {
    var s = Math.min(1, MAX_SIDE / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), scaled: s < 1 };
  }

  // 검사를 통과한 파일만 연다. 세로 사진 방향(EXIF)은 맞춰서 열고, 너무 크면 줄인다.
  async function decode(file) {
    var bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { bmp = await createImageBitmap(file); }
    var f = fitSize(bmp.width, bmp.height);
    if (f.scaled) {
      var small = await createImageBitmap(bmp, { resizeWidth: f.w, resizeHeight: f.h, resizeQuality: 'high' });
      if (bmp.close) bmp.close();
      bmp = small;
    }
    return { bitmap: bmp, scaled: f.scaled };
  }

  return { MAX_BYTES: MAX_BYTES, MAX_PIXELS: MAX_PIXELS, MAX_SIDE: MAX_SIDE, sniff: sniff, readSize: readSize, inspect: inspect, fitSize: fitSize, decode: decode };
})();
