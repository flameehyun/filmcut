// 브라우저 테스트: GPS·기기·썸네일이 든 가짜 JPEG를 직접 만들어 파서와 저장 과정을 검사한다.
(async function () {
  'use strict';
  var list = document.getElementById('results'), pass = 0, fail = 0;

  function report(name, ok, info) {
    var li = document.createElement('li');
    li.className = ok ? 'pass' : 'fail';
    li.textContent = (ok ? '통과 · ' : '실패 · ') + name;
    if (info) { var s = document.createElement('small'); s.textContent = info; li.appendChild(s); }
    list.appendChild(li);
    if (ok) pass++; else fail++;
  }
  async function test(name, fn) {
    try { var r = await fn(); report(name, r === true, r === true ? '' : String(r)); }
    catch (e) { report(name, false, e && e.message); }
  }
  function near(a, b, eps) { return Math.abs(a - b) < (eps || 1e-4); }

  /* ---------- 테스트용 파일 만들기 ---------- */
  // 회색 바탕, (0.6,0.5)~(0.8,0.65)에 검은 사각형이 있는 사진
  function makeCanvas(w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d');
    x.fillStyle = '#9AA0A8'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#000000'; x.fillRect(w * 0.6, h * 0.5, w * 0.2, h * 0.15);
    return c;
  }
  function toBuf(c, type) {
    return new Promise(function (res) { c.toBlob(function (b) { b.arrayBuffer().then(res); }, type, 0.92); });
  }

  // TIFF(EXIF 본문): IFD0(제조사, 모델, 방향, GPS 포인터) → GPS IFD → IFD1(썸네일)
  function buildTiff(thumb, le) {
    var buf = new ArrayBuffer(1024 + thumb.length), v = new DataView(buf), u8 = new Uint8Array(buf);
    v.setUint16(0, le ? 0x4949 : 0x4D4D);
    v.setUint16(2, 42, le);
    v.setUint32(4, 8, le);
    var ifd0 = 8, n0 = 4, data = ifd0 + 2 + n0 * 12 + 4;
    function ascii(s) { var o = data; for (var i = 0; i < s.length; i++) u8[o + i] = s.charCodeAt(i); u8[o + s.length] = 0; data += s.length + 1; if (data % 2) data++; return o; }
    function rats(r) { var o = data; r.forEach(function (p, i) { v.setUint32(o + i * 8, p[0], le); v.setUint32(o + i * 8 + 4, p[1], le); }); data += r.length * 8; return o; }
    function entry(at, tag, type, count, value) {
      v.setUint16(at, tag, le); v.setUint16(at + 2, type, le); v.setUint32(at + 4, count, le);
      if (type === 3 && count === 1) v.setUint16(at + 8, value, le);
      else if (type === 2 && count <= 4) { for (var i = 0; i < value.length; i++) u8[at + 8 + i] = value.charCodeAt(i); }
      else v.setUint32(at + 8, value, le);
    }
    var makeOff = ascii('TestCam'), modelOff = ascii('SC-1');
    var gps = data, nG = 4; data = gps + 2 + nG * 12 + 4;
    var latOff = rats([[37, 1], [33, 1], [5940, 100]]);
    var lngOff = rats([[126, 1], [58, 1], [4000, 100]]);
    var ifd1 = data, n1 = 2; data = ifd1 + 2 + n1 * 12 + 4;
    var thumbOff = data; u8.set(thumb, thumbOff); data += thumb.length;

    v.setUint16(ifd0, n0, le);
    entry(ifd0 + 2, 0x010F, 2, 8, makeOff);
    entry(ifd0 + 14, 0x0110, 2, 5, modelOff);
    entry(ifd0 + 26, 0x0112, 3, 1, 6);
    entry(ifd0 + 38, 0x8825, 4, 1, gps);
    v.setUint32(ifd0 + 2 + n0 * 12, ifd1, le);

    v.setUint16(gps, nG, le);
    entry(gps + 2, 1, 2, 2, 'N');
    entry(gps + 14, 2, 5, 3, latOff);
    entry(gps + 26, 3, 2, 2, 'E');
    entry(gps + 38, 4, 5, 3, lngOff);
    v.setUint32(gps + 2 + nG * 12, 0, le);

    v.setUint16(ifd1, n1, le);
    entry(ifd1 + 2, 0x0201, 4, 1, thumbOff);
    entry(ifd1 + 14, 0x0202, 4, 1, thumb.length);
    v.setUint32(ifd1 + 2 + n1 * 12, 0, le);
    return new Uint8Array(buf, 0, data);
  }
  // JPEG 시작(FFD8) 바로 뒤에 APP1 Exif 세그먼트를 끼워 넣는다
  function withExif(jpegBuf, tiff) {
    var src = new Uint8Array(jpegBuf), len = 2 + 6 + tiff.length;
    var out = new Uint8Array(12 + tiff.length + src.length - 2);
    out[0] = 0xFF; out[1] = 0xD8; out[2] = 0xFF; out[3] = 0xE1; out[4] = len >> 8; out[5] = len & 255;
    out.set([0x45, 0x78, 0x69, 0x66, 0, 0], 6);
    out.set(tiff, 12);
    out.set(src.subarray(2), 12 + tiff.length);
    return out.buffer;
  }

  var plainJpeg = await toBuf(makeCanvas(400, 300), 'image/jpeg');
  var thumb = new Uint8Array(await toBuf(makeCanvas(80, 60), 'image/jpeg'));
  var gpsJpegLE = withExif(plainJpeg, buildTiff(thumb, true));
  var gpsJpegBE = withExif(plainJpeg, buildTiff(thumb, false));
  var plainPng = await toBuf(makeCanvas(40, 30), 'image/png');

  /* ---------- EXIF 파서 ---------- */
  await test('GPS 좌표를 읽는다 (리틀 엔디언)', function () {
    var m = SC.exif.parse(gpsJpegLE);
    return (m.gps && near(m.gps.lat, 37.5665) && near(m.gps.lng, 126.977778)) || JSON.stringify(m.gps);
  });
  await test('GPS 좌표를 읽는다 (빅 엔디언)', function () {
    var m = SC.exif.parse(gpsJpegBE);
    return (m.gps && near(m.gps.lat, 37.5665) && near(m.gps.lng, 126.977778)) || JSON.stringify(m.gps);
  });
  await test('기기 정보와 사진 방향을 읽는다', function () {
    var m = SC.exif.parse(gpsJpegLE);
    return (m.make === 'TestCam' && m.model === 'SC-1' && m.orientation === 6) || [m.make, m.model, m.orientation].join(',');
  });
  await test('파일 안 내장 썸네일을 찾아 꺼낸다', async function () {
    var m = SC.exif.parse(gpsJpegLE);
    if (!m.thumb || m.thumb.length !== thumb.length) return 'thumb=' + JSON.stringify(m.thumb);
    var b = new Uint8Array(await SC.exif.thumbBlob(gpsJpegLE, m).arrayBuffer());
    return (b[0] === 0xFF && b[1] === 0xD8 && b.length === thumb.length) || '썸네일 바이트가 다름';
  });
  await test('EXIF 없는 JPEG은 깨끗하다고 판단한다', function () {
    var m = SC.exif.parse(plainJpeg);
    return (m.type === 'jpeg' && !m.hasExif && !m.gps) || JSON.stringify(m);
  });
  await test('EXIF 없는 PNG은 깨끗하다고 판단한다', function () {
    var m = SC.exif.parse(plainPng);
    return (m.type === 'png' && !m.hasExif && m.textChunks === 0) || JSON.stringify(m);
  });
  await test('잘린 파일에서도 멈추지 않는다', function () {
    for (var n = 0; n < 200; n += 7) {
      var m = SC.exif.parse(gpsJpegLE.slice(0, n));
      if (n < 120 && m.gps) return n + '바이트에서 좌표를 잘못 읽음';
    }
    return true;
  });
  await test('엉뚱한 오프셋을 가진 파일에서도 멈추지 않는다', function () {
    var bad = gpsJpegLE.slice(0);
    var v = new DataView(bad);
    v.setUint32(12 + 4, 0xFFFFFF00, true); // IFD0 위치를 파일 밖으로
    var m = SC.exif.parse(bad);
    return (m.hasExif && !m.gps) || JSON.stringify(m);
  });

  /* ---------- 저장 과정 ---------- */
  var bitmap = await createImageBitmap(new Blob([gpsJpegLE], { type: 'image/jpeg' }), { imageOrientation: 'none' });
  function sceneWith(extra) {
    var s = { bitmap: bitmap, ratio: '1:1', pan: { x: 0.5, y: 0.5 },
      style: { font: 'gothic', size: 10, color: '#FFFFFF', stroke: true, effect: 'basic' },
      texts: [{ id: 'top', text: '테스트', x: 0.5, y: 0.08 }, { id: 'bottom', text: '', x: 0.5, y: 0.92 }],
      stickers: [], bubbles: [], redactions: [] };
    Object.keys(extra || {}).forEach(function (k) { s[k] = extra[k]; });
    return s;
  }
  async function pixels(blob) {
    var b = await createImageBitmap(blob), c = document.createElement('canvas');
    c.width = b.width; c.height = b.height;
    var x = c.getContext('2d'); x.drawImage(b, 0, 0);
    return { ctx: x, w: b.width, h: b.height };
  }

  await test('PNG 저장본에 숨은 정보가 없다', async function () {
    var blob = await SC.canvas.exportBlob(sceneWith(), 'png');
    var r = SC.exif.inspectOutput(await blob.arrayBuffer());
    return r.clean || '남은 정보 ' + r.leftovers + '건';
  });
  await test('JPG 저장본에 숨은 정보가 없다', async function () {
    var blob = await SC.canvas.exportBlob(sceneWith(), 'jpeg');
    var r = SC.exif.inspectOutput(await blob.arrayBuffer());
    return r.clean || '남은 정보 ' + r.leftovers + '건';
  });
  var box = { x: 0.6, y: 0.5, w: 0.2, h: 0.15 };
  await test('가린 영역의 픽셀이 모두 같은 단색이다', async function () {
    var blob = await SC.canvas.exportBlob(sceneWith({ redactions: [box] }), 'png');
    var p = await pixels(blob), img = SC.canvas.imageRect(sceneWith(), p.w, p.h), rr = SC.canvas.redactRect(box, img);
    var d = p.ctx.getImageData(Math.ceil(rr.x) + 1, Math.ceil(rr.y) + 1, Math.floor(rr.w) - 2, Math.floor(rr.h) - 2).data;
    for (var i = 0; i < d.length; i += 4) if (d[i] !== 17 || d[i + 1] !== 17 || d[i + 2] !== 17 || d[i + 3] !== 255) return '다른 픽셀 발견: ' + [d[i], d[i + 1], d[i + 2], d[i + 3]].join(',');
    return true;
  });
  await test('비율을 바꿔도 가림이 같은 내용 위에 남는다', async function () {
    var ratios = ['1:1', '16:9', '9:16'];
    for (var k = 0; k < ratios.length; k++) {
      var s = sceneWith({ ratio: ratios[k], pan: { x: 0.3, y: 0.7 }, redactions: [box], texts: [] });
      var blob = await SC.canvas.exportBlob(s, 'png');
      var p = await pixels(blob), img = SC.canvas.imageRect(s, p.w, p.h);
      // 원본 사진의 검은 사각형 한가운데가 어디로 갔는지 계산해 그 자리를 본다
      var cx = Math.round(img.dx + 0.7 * img.dw), cy = Math.round(img.dy + 0.575 * img.dh);
      if (cx < 0 || cy < 0 || cx >= p.w || cy >= p.h) continue; // 잘려 나간 경우
      var d = p.ctx.getImageData(cx, cy, 1, 1).data;
      if (d[0] !== 17) return ratios[k] + ' 비율에서 가림이 비켜감 (' + d[0] + ')';
    }
    return true;
  });
  await test('가림은 글자보다 위에 그려진다', async function () {
    var s = sceneWith({ texts: [{ id: 'top', text: '가림 아래 글자', x: 0.5, y: 0.5 }], redactions: [{ x: 0, y: 0.4, w: 1, h: 0.2 }], style: { font: 'gothic', size: 14, color: '#FFFFFF', stroke: true } });
    var blob = await SC.canvas.exportBlob(s, 'png');
    var p = await pixels(blob), d = p.ctx.getImageData(0, Math.round(p.h * 0.45), p.w, Math.round(p.h * 0.1)).data;
    for (var i = 0; i < d.length; i += 4) if (d[i] !== 17) return '가림 위로 다른 색이 보임';
    return true;
  });

  /* ---------- 2단계: 효과·말풍선·스티커·템플릿 ---------- */
  await test('강조 문법: *아침*만 강조로 나뉜다', function () {
    var r = SC.canvas.parseRuns('월요일 *아침*의 나');
    return (r.length === 3 && r[1].t === '아침' && r[1].em && !r[0].em && !r[2].em) || JSON.stringify(r);
  });
  await test('강조 문법: 별표가 하나뿐이면 그냥 글자로 둔다', function () {
    var r = SC.canvas.parseRuns('별점 5*');
    return (r.length === 1 && r[0].t === '별점 5*' && !r[0].em) || JSON.stringify(r);
  });
  await test('자막 효과 5종이 모두 오류 없이 그려진다', async function () {
    var effects = SC.canvas.EFFECTS;
    for (var i = 0; i < effects.length; i++) {
      var s = sceneWith({ style: { font: 'gothic', size: 10, color: '#FFFFFF', stroke: true, effect: effects[i] } });
      s.texts[0].text = '월요일 *아침*의 아주 아주 길고 긴 문장이 여러 줄로 나뉘어야 해요';
      var blob = await SC.canvas.exportBlob(s, 'png');
      if (!blob || blob.size < 1000) return effects[i] + ' 결과가 비어 있음';
    }
    return true;
  });
  await test('말풍선 3종이 그려지고 가운데는 흰색이다', async function () {
    var kinds = SC.canvas.BUBBLES;
    for (var i = 0; i < kinds.length; i++) {
      var s = sceneWith({ texts: [], bubbles: [{ id: 'b1', kind: kinds[i], text: ' ', x: 0.5, y: 0.5, tx: 0.2, ty: 0.9, size: 6 }] });
      var p = await pixels(await SC.canvas.exportBlob(s, 'png'));
      var d = p.ctx.getImageData(Math.round(p.w / 2), Math.round(p.h / 2), 1, 1).data;
      if (d[0] !== 255 || d[1] !== 255 || d[2] !== 255) return kinds[i] + ' 가운데 색 ' + [d[0], d[1], d[2]].join(',');
    }
    return true;
  });
  await test('가림은 스티커와 말풍선보다도 위에 그려진다', async function () {
    var s = sceneWith({
      texts: [],
      stickers: [{ id: 's1', kind: 'emoji', emoji: '🔥', x: 0.5, y: 0.5, s: 0.4, rot: 0 }],
      bubbles: [{ id: 'b1', kind: 'talk', text: '가려져야 함', x: 0.5, y: 0.5, tx: 0.5, ty: 0.9, size: 6 }],
      redactions: [{ x: 0, y: 0.3, w: 1, h: 0.4 }]
    });
    var p = await pixels(await SC.canvas.exportBlob(s, 'png'));
    var d = p.ctx.getImageData(0, Math.round(p.h * 0.35), p.w, Math.round(p.h * 0.3)).data;
    for (var i = 0; i < d.length; i += 4) if (d[i] !== 17) return '가림 위로 다른 색이 보임';
    return true;
  });
  await test('그림 스티커가 저장본에 들어간다', async function () {
    var c = document.createElement('canvas'); c.width = 20; c.height = 20;
    var x = c.getContext('2d'); x.fillStyle = '#FF0000'; x.fillRect(0, 0, 20, 20);
    var src = c.toDataURL('image/png');
    var s = sceneWith({ texts: [], stickers: [{ id: 's1', kind: 'image', src: src, x: 0.5, y: 0.5, s: 0.3, rot: 0 }] });
    var p = await pixels(await SC.canvas.exportBlob(s, 'png'));
    var d = p.ctx.getImageData(Math.round(p.w / 2), Math.round(p.h / 2), 1, 1).data;
    return (d[0] === 255 && d[1] === 0 && d[2] === 0) || '가운데 색 ' + [d[0], d[1], d[2]].join(',');
  });
  await test('템플릿: 저장 → 다시 읽기 → 적용이 그대로 이어진다', function () {
    var s = sceneWith({
      ratio: '9:16',
      style: { font: 'serif', size: 12, color: '#FFD866', stroke: false, effect: 'marker' },
      stickers: [{ id: 's1', kind: 'emoji', emoji: '😴', x: 0.2, y: 0.4, s: 0.2, rot: -12 }],
      bubbles: [{ id: 'b1', kind: 'shout', text: '아악', x: 0.6, y: 0.3, tx: 0.4, ty: 0.5, size: 6 }],
      redactions: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }]
    });
    s.texts[1].text = '출근까지 D-0';
    var t = SC.template.clean(JSON.parse(JSON.stringify(SC.template.fromScene(s, '월요병'))));
    var target = sceneWith();
    SC.template.applyTo(target, t);
    var ok = t.name === '월요병' && target.ratio === '9:16' && target.style.effect === 'marker' && target.style.font === 'serif' &&
      target.texts[1].text === '출근까지 D-0' && target.stickers.length === 1 && target.stickers[0].emoji === '😴' &&
      target.bubbles.length === 1 && target.bubbles[0].kind === 'shout' && target.redactions.length === 0 && !('redactions' in t) && !('bitmap' in t);
    return ok || JSON.stringify(t);
  });
  await test('템플릿: 수상한 파일 내용은 걸러낸다', function () {
    var evil = {
      name: '<img src=x onerror=alert(1)>'.repeat(5), ratio: '1:1; DROP', id: '../../etc',
      style: { font: 'comic', size: 1e9, color: 'javascript:alert(1)', stroke: 'yes', effect: 'blink' },
      texts: [{ id: 'top', text: 42, x: -5, y: 99 }, { id: '__proto__', text: 'x' }],
      stickers: [
        { kind: 'image', src: 'javascript:alert(1)' },
        { kind: 'image', src: 'data:image/svg+xml;base64,PHN2Zz4=' },
        { kind: 'emoji', emoji: '<script>' },
        { kind: 'emoji', emoji: '🔥', x: 5, s: 99, rot: 9999 }
      ],
      bubbles: new Array(50).fill({ kind: 'evil', text: 'a'.repeat(500) })
    };
    var t = SC.template.clean(evil);
    var ok = t.name.length <= 30 && t.ratio === '1:1' && /^[\w-]+$/.test(t.id) && t.id !== '../../etc' &&
      t.style.font === 'gothic' && t.style.size === 18 && t.style.color === '#FFFFFF' && t.style.stroke === true && t.style.effect === 'basic' &&
      t.texts.length === 2 && t.texts[0].text === '' && t.texts[0].x === 0 && t.texts[0].y === 1 &&
      t.stickers.length === 1 && t.stickers[0].emoji === '🔥' && t.stickers[0].x === 1 && t.stickers[0].s === 0.8 && t.stickers[0].rot === 180 &&
      t.bubbles.length === 8 && t.bubbles[0].kind === 'talk' && t.bubbles[0].text.length === 60;
    return ok || JSON.stringify(t).slice(0, 300);
  });
  await test('템플릿: 객체가 아닌 값은 거부한다', function () {
    return [null, 42, 'x', [], undefined].every(function (v) { var r = SC.template.clean(v); return r === null || (Array.isArray(v) && r && r.texts.length === 2); }) || '거부 실패';
  });

  /* ---------- 3단계: 빈 곳 추천·여러 크기 ---------- */
  await test('빈 곳 추천: 무늬 없는 띠를 글자 자리로 고른다', async function () {
    // 바둑판 무늬 사진에 무늬 없는 띠 두 개(0.30~0.45, 0.75~0.90)를 만든다
    var c = document.createElement('canvas'); c.width = 400; c.height = 400;
    var x = c.getContext('2d');
    for (var yy = 0; yy < 400; yy += 20) for (var xx = 0; xx < 400; xx += 20) { x.fillStyle = ((xx + yy) / 20) % 2 ? '#111111' : '#EEEEEE'; x.fillRect(xx, yy, 20, 20); }
    x.fillStyle = '#F4F4F4'; x.fillRect(0, 120, 400, 60); x.fillRect(0, 300, 400, 60);
    var s = sceneWith({ bitmap: await createImageBitmap(c), style: { font: 'gothic', size: 8, color: '#FFFFFF', stroke: true, effect: 'basic' } });
    var r = SC.suggest.analyze(s);
    var ok = r && r.top.y >= 0.3 && r.top.y <= 0.45 && r.bottom.y >= 0.75 && r.bottom.y <= 0.9 && r.color === '#111111';
    return ok || JSON.stringify(r);
  });
  await test('여러 크기 저장: 썸네일(16:9)에서도 글자가 화면을 넘치지 않는다', function () {
    var s = sceneWith({ ratio: '16:9', style: { font: 'gothic', size: 18, color: '#FFFFFF', stroke: true, effect: 'basic' } });
    var c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
    var r = SC.canvas.render(c.getContext('2d'), 1920, 1080, s, {});
    var b = r.boxes.texts.top;
    return (b && b.h < 1080 * 0.35 && b.y > -0.5) || JSON.stringify(b);
  });
  await test('여러 크기 저장: 네 가지 비율이 모두 정확한 크기로 나온다', async function () {
    var ratios = ['1:1', '4:5', '9:16', '16:9'];
    for (var i = 0; i < ratios.length; i++) {
      var p = await pixels(await SC.canvas.exportBlob(sceneWith({ ratio: ratios[i] }), 'png'));
      var want = SC.canvas.size(ratios[i]);
      if (p.w !== want[0] || p.h !== want[1]) return ratios[i] + ' → ' + p.w + '×' + p.h;
    }
    return true;
  });

  /* ---------- 설정 저장 ---------- */
  await test('망가진 설정 값은 기본값으로 되돌린다', function () {
    var s = SC.storage.clean({ lang: '<script>', theme: 'neon', ratio: '3:2', font: 'comic', size: 999, color: 'red', stroke: 'yes', format: 'gif' });
    var d = SC.storage.DEFAULTS;
    return (s.lang === d.lang && s.theme === d.theme && s.ratio === d.ratio && s.font === d.font && s.size === d.size && s.color === d.color && s.stroke === d.stroke && s.format === d.format) || JSON.stringify(s);
  });
  await test('올바른 설정 값은 그대로 둔다', function () {
    var s = SC.storage.clean({ lang: 'en', theme: 'dark', ratio: '9:16', font: 'serif', size: 12, color: '#FFD866', stroke: false, format: 'jpeg' });
    return (s.lang === 'en' && s.theme === 'dark' && s.ratio === '9:16' && s.font === 'serif' && s.size === 12 && s.color === '#FFD866' && s.stroke === false && s.format === 'jpeg') || JSON.stringify(s);
  });

  var sum = document.getElementById('summary');
  sum.textContent = (pass + fail) + '개 중 ' + pass + '개 통과' + (fail ? ', ' + fail + '개 실패' : '');
  sum.className = 'summary ' + (fail ? 'fail' : 'pass');
})();
