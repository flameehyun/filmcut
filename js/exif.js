// 사진 파일 안의 숨은 정보(EXIF)를 라이브러리 없이 직접 읽는다.
// JPEG: APP1 "Exif\0\0" 세그먼트 → TIFF 헤더 → IFD0(기기·방향), Exif IFD(촬영 시각), GPS IFD(좌표), IFD1(내장 썸네일)
// PNG : eXIf 청크와 텍스트 청크(tEXt/iTXt/zTXt)
// 파일은 외부에서 온 데이터이므로 모든 오프셋을 범위 검사하고, 망가진 파일에서도 예외 없이 끝낸다.
window.SC = window.SC || {};
SC.exif = (function () {
  'use strict';
  var TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  var PNG_META = ['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'];

  function emptyResult() {
    return { type: 'unknown', hasExif: false, gps: null, make: null, model: null, dateTime: null, software: null,
      orientation: 1, thumb: null, exifBytes: 0, textChunks: 0 };
  }

  function readTiff(v, start, end, out) {
    var len = end - start;
    if (len < 8) return;
    var bo = v.getUint16(start);
    var le = bo === 0x4949;
    if (!le && bo !== 0x4D4D) return;
    function ok(o, n) { return o >= 0 && n >= 0 && o + n <= len; }
    function u16(o) { return v.getUint16(start + o, le); }
    function u32(o) { return v.getUint32(start + o, le); }
    if (u16(2) !== 42) return;

    function readIfd(off) {
      if (!ok(off, 2)) return null;
      var n = u16(off), list = [];
      if (n > 500) return null;
      for (var i = 0; i < n; i++) {
        var e = off + 2 + i * 12;
        if (!ok(e, 12)) break;
        list.push({ tag: u16(e), type: u16(e + 2), count: u32(e + 4), at: e + 8 });
      }
      var nextAt = off + 2 + n * 12;
      return { list: list, next: ok(nextAt, 4) ? u32(nextAt) : 0 };
    }
    function dataOff(en) {
      var size = (TYPE_SIZE[en.type] || 1) * en.count;
      return size <= 4 ? en.at : u32(en.at);
    }
    function ascii(en) {
      var o = dataOff(en);
      if (!ok(o, en.count) || en.count > 4096) return null;
      var s = '';
      for (var i = 0; i < en.count; i++) {
        var c = v.getUint8(start + o + i);
        if (c === 0) break;
        s += String.fromCharCode(c);
      }
      s = s.trim();
      return s || null;
    }
    function num(en) { return en.type === 3 ? u16(en.at) : u32(en.at); }
    function rationals(en) {
      var o = dataOff(en), r = [];
      for (var i = 0; i < en.count; i++) {
        if (!ok(o + i * 8, 8)) return null;
        var a = u32(o + i * 8), b = u32(o + i * 8 + 4);
        r.push(b ? a / b : 0);
      }
      return r;
    }

    var ifd0 = readIfd(u32(4));
    if (!ifd0) return;
    var gpsOff = 0, exifOff = 0;
    ifd0.list.forEach(function (en) {
      switch (en.tag) {
        case 0x010F: out.make = ascii(en); break;
        case 0x0110: out.model = ascii(en); break;
        case 0x0131: out.software = ascii(en); break;
        case 0x0132: if (!out.dateTime) out.dateTime = ascii(en); break;
        case 0x0112: out.orientation = num(en) || 1; break;
        case 0x8825: gpsOff = num(en); break;
        case 0x8769: exifOff = num(en); break;
      }
    });

    if (exifOff) {
      var ex = readIfd(exifOff);
      if (ex) ex.list.forEach(function (en) { if (en.tag === 0x9003) { var s = ascii(en); if (s) out.dateTime = s; } });
    }

    if (gpsOff) {
      var g = readIfd(gpsOff);
      if (g) {
        var latRef = 'N', lngRef = 'E', lat = null, lng = null;
        g.list.forEach(function (en) {
          if (en.tag === 1) latRef = ascii(en) || 'N';
          else if (en.tag === 2) lat = rationals(en);
          else if (en.tag === 3) lngRef = ascii(en) || 'E';
          else if (en.tag === 4) lng = rationals(en);
        });
        if (lat && lng && lat.length === 3 && lng.length === 3) {
          var la = lat[0] + lat[1] / 60 + lat[2] / 3600;
          var lo = lng[0] + lng[1] / 60 + lng[2] / 3600;
          if (latRef === 'S') la = -la;
          if (lngRef === 'W') lo = -lo;
          if (isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0)) out.gps = { lat: la, lng: lo };
        }
      }
    }

    if (ifd0.next) {
      var i1 = readIfd(ifd0.next);
      if (i1) {
        var to = 0, tl = 0;
        i1.list.forEach(function (en) {
          if (en.tag === 0x0201) to = num(en);
          if (en.tag === 0x0202) tl = num(en);
        });
        if (to && tl && ok(to, tl)) out.thumb = { offset: start + to, length: tl };
      }
    }
  }

  function parse(buf) {
    var out = emptyResult();
    if (!buf || !buf.byteLength) return out;
    var v = new DataView(buf);
    try {
      if (v.byteLength >= 4 && v.getUint16(0) === 0xFFD8) {
        out.type = 'jpeg';
        var off = 2;
        while (off + 4 <= v.byteLength) {
          if (v.getUint8(off) !== 0xFF) break;
          var marker = v.getUint8(off + 1);
          if (marker === 0xFF) { off++; continue; }           // 채움 바이트
          if (marker === 0xD9 || marker === 0xDA) break;        // 이미지 끝 / 픽셀 데이터 시작
          var segLen = v.getUint16(off + 2);
          if (segLen < 2) break;
          var segEnd = Math.min(off + 2 + segLen, v.byteLength);
          if (marker === 0xE1 && off + 10 <= v.byteLength && v.getUint32(off + 4) === 0x45786966 && v.getUint16(off + 8) === 0) {
            out.hasExif = true;
            out.exifBytes += segLen + 2;
            readTiff(v, off + 10, segEnd, out);
          }
          off += 2 + segLen;
        }
      } else if (v.byteLength >= 8 && v.getUint32(0) === 0x89504E47 && v.getUint32(4) === 0x0D0A1A0A) {
        out.type = 'png';
        var p = 8;
        while (p + 12 <= v.byteLength) {
          var clen = v.getUint32(p);
          var ctype = String.fromCharCode(v.getUint8(p + 4), v.getUint8(p + 5), v.getUint8(p + 6), v.getUint8(p + 7));
          if (p + 12 + clen > v.byteLength) break;
          if (ctype === 'eXIf') {
            out.hasExif = true;
            out.exifBytes += clen;
            readTiff(v, p + 8, p + 8 + clen, out);
          } else if (PNG_META.indexOf(ctype) >= 0) {
            out.textChunks++;
          }
          if (ctype === 'IEND') break;
          p += 12 + clen;
        }
      } else if (v.byteLength >= 12 && v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
        out.type = 'webp';
      }
    } catch (e) {
      // 망가진 파일: 지금까지 읽은 것만 돌려준다
    }
    return out;
  }

  // 저장본 검사: 숨은 정보가 몇 건 남았는지 센다 (0이어야 정상)
  function inspectOutput(buf) {
    var r = parse(buf);
    var leftovers = (r.hasExif ? 1 : 0) + r.textChunks + (r.gps ? 1 : 0);
    return { clean: leftovers === 0, leftovers: leftovers, detail: r };
  }

  function thumbBlob(buf, meta) {
    if (!meta || !meta.thumb) return null;
    return new Blob([buf.slice(meta.thumb.offset, meta.thumb.offset + meta.thumb.length)], { type: 'image/jpeg' });
  }

  function formatGps(gps) {
    if (!gps) return '';
    return Math.abs(gps.lat).toFixed(4) + ' ' + (gps.lat >= 0 ? 'N' : 'S') + ' · ' + Math.abs(gps.lng).toFixed(4) + ' ' + (gps.lng >= 0 ? 'E' : 'W');
  }
  function formatDate(s) {
    var m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})/.exec(s || '');
    return m ? m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] : (s || '');
  }

  return { parse: parse, inspectOutput: inspectOutput, thumbBlob: thumbBlob, formatGps: formatGps, formatDate: formatDate };
})();
