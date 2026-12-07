// 필름한컷 자동 검사. 과제 통과 기준 번호(T03-Cxx)와 극단 입력 번호(E01~E12)로 묶어 보여 준다.
// 실제 편집기(index.html?test)를 보이지 않는 틀 안에 띄워, 화면과 같은 함수·같은 이벤트로 검사한다.
(async function () {
  'use strict';
  var host = document.getElementById('results'), pass = 0, fail = 0, rows = [], group = null;
  var NS = 'safecaption.test.';

  /* ---------- 결과 표시 ---------- */
  function section(title) {
    var h = document.createElement('h2'); h.textContent = title; host.appendChild(h);
    group = document.createElement('ol'); group.className = 'results'; host.appendChild(group);
  }
  function report(id, name, ok, info) {
    var li = document.createElement('li');
    li.className = ok ? 'pass' : 'fail';
    var tag = document.createElement('span'); tag.className = 'id'; tag.textContent = id;
    li.appendChild(tag);
    li.appendChild(document.createTextNode((ok ? 'PASS · ' : 'FAIL · ') + name));
    if (info) { var s = document.createElement('small'); s.textContent = info; li.appendChild(s); }
    group.appendChild(li);
    rows.push({ id: id, name: name, ok: ok, info: info || '' });
    if (ok) pass++; else fail++;
  }
  // 검사 함수는 true, 또는 { ok, info }(실제 결과를 함께 남김), 또는 실패 이유 문자열을 돌려준다
  async function test(id, name, fn) {
    try {
      var r = await fn();
      if (r === true) report(id, name, true, '');
      else if (r && typeof r === 'object' && 'ok' in r) report(id, name, !!r.ok, r.info);
      else report(id, name, false, String(r));
    } catch (e) { report(id, name, false, '오류: ' + (e && e.message)); }
  }
  function clearTestStorage() {
    Object.keys(localStorage).filter(function (k) { return k.indexOf(NS) === 0; }).forEach(function (k) { localStorage.removeItem(k); });
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------- 검사용 파일 (모두 이 페이지가 직접 그림 = 본인 제작, 메타데이터 없음) ---------- */
  function canvasOf(w, h, paint) { var c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); return c; }
  function scenery(x, w, h) {
    var g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8EC5E8'); g.addColorStop(1, '#F2E3C6');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#7A5A3A'; x.fillRect(0, h * 0.7, w, h * 0.3);
    x.fillStyle = '#C83F3F'; x.fillRect(w * 0.6, h * 0.45, w * 0.2, h * 0.25);
    x.fillStyle = '#222222'; x.beginPath(); x.arc(w * 0.3, h * 0.6, Math.min(w, h) * 0.12, 0, 7); x.fill();
  }
  function blobOf(c, type, q) { return new Promise(function (r) { c.toBlob(r, type, q || 0.92); }); }
  async function fileOf(c, type, name) { var b = await blobOf(c, type); return new File([b], name, { type: type }); }
  function bytesFile(arr, name, type) { return new File([new Uint8Array(arr)], name, { type: type || '' }); }
  function b64bytes(s) { var bin = atob(s), a = []; for (var i = 0; i < bin.length; i++) a.push(bin.charCodeAt(i)); return a; }

  var F = {};
  F.png = await fileOf(canvasOf(900, 700, scenery), 'image/png', 'photo.png');
  F.jpg = await fileOf(canvasOf(1200, 800, scenery), 'image/jpeg', 'photo.jpg');
  F.tall = await fileOf(canvasOf(600, 1600, scenery), 'image/png', 'tall.png');
  F.wide = await fileOf(canvasOf(1600, 400, scenery), 'image/jpeg', 'wide.jpg');
  F.transparent = await fileOf(canvasOf(800, 800, function (x, w, h) { scenery(x, w, h); x.clearRect(0, 0, w, h / 2); }), 'image/png', 'transparent.png');
  F.gif = bytesFile(b64bytes('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), 'anim.gif', 'image/gif');
  F.webp = bytesFile([0x52, 0x49, 0x46, 0x46, 0x1A, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 0, 0, 0, 0], 'photo.webp', 'image/webp');
  F.svg = new File(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'], 'icon.svg', { type: 'image/svg+xml' });
  F.fakePng = new File(['안녕하세요, 저는 사진이 아니라 글자 파일이에요.'], 'fake.png', { type: 'image/png' });
  F.empty = new File([], 'empty.png', { type: 'image/png' });
  F.big = new File([new Uint8Array(SC.files.MAX_BYTES + 1)], 'huge.png', { type: 'image/png' });
  F.bomb = bytesFile([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x4E, 0x20, 0, 0, 0x4E, 0x20, 8, 6, 0, 0, 0, 0, 0, 0, 0], 'bomb.png', 'image/png');
  F.pngAsJpg = new File([await blobOf(canvasOf(500, 500, scenery), 'image/png')], 'really-png.jpg', { type: 'image/jpeg' });

  /* ---------- 편집기 띄우기 ---------- */
  var frame = document.getElementById('appFrame');
  function openApp() {
    return new Promise(function (res) {
      frame.onload = function () { res(frame.contentWindow); };
      frame.src = 'index.html?test&r=' + Date.now();
    });
  }
  // 앱이 예약한 다시 그리기가 끝날 때까지 기다린다 (화면 갱신 2번 또는 타이머 중 먼저 오는 것)
  function frames2(w) {
    return new Promise(function (r) {
      var done = false;
      function fin() { if (!done) { done = true; r(); } }
      w.requestAnimationFrame(function () { w.requestAnimationFrame(fin); });
      setTimeout(fin, 120);
    });
  }
  function pvData(w) { var pv = w.document.getElementById('preview'); return pv.getContext('2d').getImageData(0, 0, pv.width, pv.height).data; }
  var lastMax = 0;
  function diffCount(a, b) {
    lastMax = 0;
    if (a.length !== b.length) { lastMax = 255; return Infinity; }
    var n = 0;
    for (var i = 0; i < a.length; i += 4) {
      var d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (d) { n++; if (d > lastMax) lastMax = d; }
    }
    return n;
  }
  function setVal(w, id, v) { var e = w.document.getElementById(id); e.value = v; e.dispatchEvent(new w.Event('input', { bubbles: true })); }
  function pick(w, sel) { w.document.querySelector(sel).click(); }
  function visible(w, id) { var e = w.document.getElementById(id); return !!(e && e.offsetParent !== null && e.getBoundingClientRect().width > 0); }
  function msg(w, id) { var m = w.document.getElementById(id || 'loadMsg'); return m.hidden ? '' : m.textContent; }
  async function decodeBlob(blob) {
    var bmp = await createImageBitmap(blob), c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, data: x.getImageData(0, 0, bmp.width, bmp.height).data, ctx: x };
  }
  // 미리보기 캔버스(화면에 보이는 것)와 저장 파일(내려받는 것)을 픽셀 단위로 비교
  async function previewVsFile(w, fmt) {
    w.SC.app.select(null);
    w.SC.app.draw();
    var pv = w.document.getElementById('preview'), a = pvData(w);
    var blob = await w.SC.canvas.exportBlob(w.SC.app.scene, fmt || 'png');
    var f = await decodeBlob(blob);
    var want = w.SC.canvas.size(w.SC.app.scene.ratio);
    var dc = diffCount(a, f.data), max = lastMax, big = null;
    if (dc && dc !== Infinity) { // 큰 차이(색 차이 20 넘음)가 난 영역을 찾아 기록
      var W = pv.width, minx = 1e9, miny = 1e9, maxx = -1, maxy = -1, n = 0;
      for (var i = 0; i < a.length; i += 4) {
        if (Math.max(Math.abs(a[i] - f.data[i]), Math.abs(a[i + 1] - f.data[i + 1]), Math.abs(a[i + 2] - f.data[i + 2])) > 20) {
          var px = (i / 4) % W, py = Math.floor(i / 4 / W); n++;
          if (px < minx) minx = px; if (px > maxx) maxx = px; if (py < miny) miny = py; if (py > maxy) maxy = py;
        }
      }
      if (n) big = n + '개, 영역 (' + minx + ',' + miny + ')-(' + maxx + ',' + maxy + ')';
    }
    return { pw: pv.width, ph: pv.height, fw: f.w, fh: f.h, want: want, diff: dc, max: max, big: big, file: f };
  }
  function textBox(scene, id) {
    var wh = SC.canvas.size(scene.ratio), c = document.createElement('canvas');
    c.width = wh[0]; c.height = wh[1];
    var r = SC.canvas.render(c.getContext('2d'), wh[0], wh[1], scene, {});
    return { box: r.boxes.texts[id], W: wh[0], H: wh[1], fs: Math.min(wh[0], wh[1]) * scene.style.size / 100 };
  }
  function lineCount(t) { return t.box ? Math.round((t.box.h - t.fs * 0.3) / (t.fs * 1.18)) : 0; }

  clearTestStorage();
  var w = await openApp();
  var A = w.SC.app;

  /* ===================== 카드 1 ===================== */
  section('카드 1 · 편집과 미리보기');
  await test('T03-C03', '이미지 편집 도구와 문구 편집 도구가 첫 화면에 보인다', function () {
    var need = { '사진 불러오기': 'pickBtn', '예시 사진': 'sampleBtn', '미리보기': 'preview', '위 문구': 'textTop', '아래 문구': 'textBottom', '글자 크기': 'sizeRange', '글꼴': 'fontSel' };
    var miss = Object.keys(need).filter(function (k) { return !visible(w, need[k]); });
    var colors = w.document.querySelectorAll('input[name="color"]').length;
    return { ok: !miss.length && colors >= 5 && !w.document.getElementById('viewEdit').hidden, info: miss.length ? '안 보임: ' + miss.join(', ') : '첫 화면에서 사진 불러오기·예시 사진·미리보기·문구·크기·글꼴·색 5종이 모두 보임' };
  });
  await test('T03-C04', 'PNG 이미지를 불러올 수 있다', async function () {
    var r = await A.loadFile(F.png);
    return { ok: r.ok && r.kind === 'png' && A.scene.bitmap.width === 900, info: '결과 ' + JSON.stringify(r) + ' · 안내: ' + msg(w) };
  });
  setVal(w, 'textTop', '위치 크기 색 검사');
  await frames2(w);
  await test('T03-C06', '문구 위치 변경이 미리보기에 즉시 반영된다 (미리보기 위 끌기)', async function () {
    var before = pvData(w), y0 = A.scene.texts[0].y;
    var pv = w.document.getElementById('preview'), r = pv.getBoundingClientRect();
    var t = A.scene.texts[0], sx = r.left + r.width * t.x, sy = r.top + r.height * Math.max(t.y, 0.06);
    function ev(type, x, y) { pv.dispatchEvent(new w.PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true })); }
    ev('pointerdown', sx, sy); ev('pointermove', sx, sy + r.height * 0.3); ev('pointerup', sx, sy + r.height * 0.3);
    await frames2(w);
    var d = diffCount(before, pvData(w));
    return { ok: A.scene.texts[0].y > y0 + 0.2 && d > 1000, info: '세로 위치 ' + y0.toFixed(2) + ' → ' + A.scene.texts[0].y.toFixed(2) + ', 다음 프레임에 바뀐 픽셀 ' + d + '개' };
  });
  await test('T03-C07', '문구 크기 변경이 미리보기에 즉시 반영된다', async function () {
    var before = pvData(w);
    setVal(w, 'sizeRange', '16');
    await frames2(w);
    var d = diffCount(before, pvData(w));
    return { ok: A.scene.style.size === 16 && d > 1000, info: '크기 10 → ' + A.scene.style.size + ', 다음 프레임에 바뀐 픽셀 ' + d + '개' };
  });
  await test('T03-C08', '문구 색상 변경이 미리보기에 즉시 반영된다', async function () {
    var before = pvData(w);
    pick(w, 'input[name="color"][value="#FFD866"]');
    await frames2(w);
    var d = diffCount(before, pvData(w));
    return { ok: A.scene.style.color === '#FFD866' && d > 500, info: '색 → ' + A.scene.style.color + ', 다음 프레임에 바뀐 픽셀 ' + d + '개' };
  });
  await test('T03-C05', 'JPEG 이미지를 불러올 수 있다 (문구는 그대로)', async function () {
    var r = await A.loadFile(F.jpg);
    return { ok: r.ok && r.kind === 'jpeg' && A.scene.bitmap.width === 1200 && A.scene.texts[0].text === '위치 크기 색 검사', info: '결과 ' + JSON.stringify(r) + ' · 안내: ' + msg(w) };
  });
  await test('T03-C09', '지원하지 않는 형식(GIF)을 불러와도 기존 작업 내용이 유지된다', async function () {
    var bmp = A.scene.bitmap, text = A.scene.texts[0].text, size = A.scene.style.size, color = A.scene.style.color;
    var r = await A.loadFile(F.gif);
    var kept = A.scene.bitmap === bmp && A.scene.texts[0].text === text && A.scene.style.size === size && A.scene.style.color === color;
    return { ok: !r.ok && kept, info: '거부 코드 ' + r.code + ' · 사진·문구·크기·색 유지: ' + kept };
  });
  await test('T03-C10', '지원하지 않는 형식을 거부한 이유가 화면에 표시된다', function () {
    var m = msg(w);
    return { ok: /GIF/.test(m) && /PNG/.test(m) && /그대로/.test(m) && visible(w, 'loadMsg'), info: '표시된 문구: ' + m };
  });

  /* ===================== 카드 2 ===================== */
  section('카드 2 · 미리보기와 다운로드 파일 일치');
  await A.loadFile(F.png);
  setVal(w, 'textTop', '가장자리 끝까지 닿는 아주 긴 검사용 문구 WWWWWWWWWWWWWW 줄바꿈 확인\n둘째 줄 *강조*');
  setVal(w, 'textBottom', '아래 문구도 길게 길게 길게 써서 가장자리 확인');
  var RATIOS = [['T03-C11', '1:1'], ['T03-C12', '4:5'], ['T03-C13', '9:16']];
  for (var ri = 0; ri < RATIOS.length; ri++) {
    await test(RATIOS[ri][0], RATIOS[ri][1] + ' 비율에서 미리보기와 다운로드 파일의 잘림·문구 위치·줄바꿈이 일치한다', async function () {
      var ratio = RATIOS[ri][1];
      pick(w, 'input[name="ratio"][value="' + ratio + '"]');
      await frames2(w);
      var r = await previewVsFile(w, 'png');
      return { ok: r.pw === r.want[0] && r.ph === r.want[1] && r.fw === r.pw && r.fh === r.ph && r.diff === 0, info: '미리보기 ' + r.pw + '×' + r.ph + ' / 파일 ' + r.fw + '×' + r.fh + ' / 다른 픽셀 ' + r.diff + '개' + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
    });
  }

  /* ===================== 카드 3 ===================== */
  section('카드 3 · 극단 입력 12건 (T03-C14, C15, C16)');
  pick(w, 'input[name="ratio"][value="1:1"]');
  pick(w, 'input[name="color"][value="#FFFFFF"]');
  setVal(w, 'sizeRange', '10');
  setVal(w, 'textBottom', '');
  await test('E01', '긴 한글 문구(띄어쓰기 없이 80자) → 가로 안에서 여러 줄로 나뉘고 미리보기=파일', async function () {
    var s = '오늘아침출근길에지하철을놓쳐서회사까지있는힘껏뛰어갔는데도결국지각해버린나의슬픈월요일아침이야기를누가좀들어줄사람어디없나요진짜로요';
    setVal(w, 'textTop', s.slice(0, 80));
    var t = textBox(A.scene, 'top'), r = await previewVsFile(w);
    var inside = t.box.x >= -0.5 && t.box.x + t.box.w <= t.W + 0.5;
    return { ok: inside && lineCount(t) >= 2 && r.diff === 0, info: '글자 수 ' + Array.from(s.slice(0, 80)).length + ', 줄 수 ' + lineCount(t) + ', 가로 안: ' + inside + ', 다른 픽셀 ' + r.diff + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
  });
  await test('E02', '한글·영문 혼합 문구 → 단어 단위로 나뉘고 잘리지 않음', async function () {
    setVal(w, 'textTop', 'Monday 아침 coffee 한 잔 please 제발 wake up 출근 time 이에요 OK');
    var t = textBox(A.scene, 'top'), r = await previewVsFile(w);
    var inside = t.box.x >= -0.5 && t.box.x + t.box.w <= t.W + 0.5;
    return { ok: inside && r.diff === 0, info: '줄 수 ' + lineCount(t) + ', 가로 안: ' + inside + ', 다른 픽셀 ' + r.diff + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
  });
  await test('E03', '줄바꿈 문구(Enter 두 번) → 세 줄로 그려짐  [대표 결함]', async function () {
    setVal(w, 'textTop', '첫 줄\n둘째 줄\n셋째 줄');
    var t = textBox(A.scene, 'top'), r = await previewVsFile(w);
    return { ok: lineCount(t) === 3 && r.diff === 0, info: '입력 "첫 줄⏎둘째 줄⏎셋째 줄" → 그려진 줄 수 ' + lineCount(t) + ' (기대 3), 다른 픽셀 ' + r.diff };
  });
  await test('E04', '이모지(피부색·가족 결합 이모지 포함) → 컬러 이모지가 그려지고 미리보기=파일', async function () {
    setVal(w, 'textTop', '출근 😭🔥 👍🏻 👨‍👩‍👧');
    var t = textBox(A.scene, 'top'), r = await previewVsFile(w);
    var b = t.box, colorful = 0, d = r.file.ctx.getImageData(Math.max(0, b.x), Math.max(0, b.y), Math.min(b.w, r.fw), Math.min(b.h, r.fh)).data;
    for (var i = 0; i < d.length; i += 4) { var mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx - mn > 80) colorful++; }
    return { ok: colorful > 200 && r.diff === 0, info: '문구 영역의 컬러 픽셀 ' + colorful + '개, 다른 픽셀 ' + r.diff };
  });
  await test('E05', '빈 문구(공백·줄바꿈만) → 아무것도 안 그려지고 다른 편집은 유지', async function () {
    setVal(w, 'textTop', '   \n  \n ');
    setVal(w, 'textBottom', '아래 문구는 그대로');
    var top = textBox(A.scene, 'top'), bot = textBox(A.scene, 'bottom'), r = await previewVsFile(w);
    return { ok: !top.box && !!bot.box && r.diff === 0, info: '위 문구 상자: ' + (top.box ? '있음' : '없음') + ', 아래 문구: ' + (bot.box ? '있음' : '없음') + ', 다른 픽셀 ' + r.diff + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
  });
  await test('E06', '세로형 이미지(600×1600 PNG) → 1:1로 가운데가 잘리고 미리보기=파일', async function () {
    var lr = await A.loadFile(F.tall);
    setVal(w, 'textTop', '세로 사진');
    var r = await previewVsFile(w);
    return { ok: lr.ok && r.fw === 1080 && r.fh === 1080 && r.diff === 0, info: '불러오기 ' + lr.ok + ', 파일 ' + r.fw + '×' + r.fh + ', 다른 픽셀 ' + r.diff + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
  });
  await test('E07', '가로형 이미지(1600×400 JPEG) → 9:16에서도 미리보기=파일', async function () {
    var lr = await A.loadFile(F.wide);
    pick(w, 'input[name="ratio"][value="9:16"]');
    var r = await previewVsFile(w);
    pick(w, 'input[name="ratio"][value="1:1"]');
    return { ok: lr.ok && r.fw === 1080 && r.fh === 1920 && r.diff === 0, info: '불러오기 ' + lr.ok + ', 파일 ' + r.fw + '×' + r.fh + ', 다른 픽셀 ' + r.diff + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
  });
  await test('E08', '투명 PNG → 투명 부분은 흰 배경, 미리보기=파일', async function () {
    var lr = await A.loadFile(F.transparent);
    var r = await previewVsFile(w);
    var p = r.file.ctx.getImageData(540, 200, 1, 1).data;
    return { ok: lr.ok && p[0] === 255 && p[1] === 255 && p[2] === 255 && r.diff === 0, info: '투명 자리 색 ' + [p[0], p[1], p[2]].join(',') + ', 다른 픽셀 ' + r.diff + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
  });
  await test('E09', '지원하지 않는 형식 4종(GIF·WEBP·SVG·이름만 .png인 글자 파일) → 이유 표시, 작업 유지  [C16]', async function () {
    setVal(w, 'textTop', '지켜져야 할 문구');
    var bmp = A.scene.bitmap, out = [];
    var list = [['GIF', F.gif, /GIF/], ['WEBP', F.webp, /WEBP/], ['SVG', F.svg, /SVG/], ['가짜 PNG', F.fakePng, /사진 파일이 아니/]];
    for (var i = 0; i < list.length; i++) {
      var r = await A.loadFile(list[i][1]);
      out.push(list[i][0] + ': ' + (r.ok ? '열림(틀림)' : r.code) + (list[i][2].test(msg(w)) ? ' / 이유 표시' : ' / 이유 없음'));
      if (r.ok || !list[i][2].test(msg(w)) || !/그대로/.test(msg(w))) return { ok: false, info: out.join('\n') };
    }
    var kept = A.scene.bitmap === bmp && A.scene.texts[0].text === '지켜져야 할 문구';
    return { ok: kept, info: out.join('\n') + '\n사진·문구 유지: ' + kept };
  });
  await test('E10', '빈 파일·40MB 초과·해상도 폭탄(머리글 20000×20000) → 열기 전에 거부, 작업 유지  [C16]', async function () {
    var bmp = A.scene.bitmap, out = [];
    var list = [['0바이트', F.empty, 'empty'], ['40MB 초과', F.big, 'big'], ['해상도 폭탄', F.bomb, 'pixels']];
    for (var i = 0; i < list.length; i++) {
      var r = await A.loadFile(list[i][1]);
      out.push(list[i][0] + ': ' + r.code + ' / ' + msg(w));
      if (r.ok || r.code !== list[i][2] || !/그대로/.test(msg(w))) return { ok: false, info: out.join('\n') };
    }
    return { ok: A.scene.bitmap === bmp && A.scene.texts[0].text === '지켜져야 할 문구', info: out.join('\n') };
  });
  await test('E11', '이름은 .jpg인데 내용은 PNG → 내용 기준 PNG로 열고 알려 줌', async function () {
    var r = await A.loadFile(F.pngAsJpg);
    return { ok: r.ok && r.kind === 'png' && r.mismatch && /PNG/.test(msg(w)), info: JSON.stringify(r) + ' · ' + msg(w) };
  });
  await test('E12', 'HTML·스크립트 문구와 짝 안 맞는 별표 → 글자로만 그려지고 화면에 태그가 생기지 않음', async function () {
    var evil = '<img src=x onerror=alert(1)> *별 하나';
    setVal(w, 'textTop', evil);
    var r = await previewVsFile(w);
    var runs = SC.canvas.parseRuns('*별 하나');
    var tr = A.createTemplate('<b>굵게?</b>');
    var nm = w.document.querySelector('#tplList li .nm');
    var injected = w.document.querySelectorAll('img[src="x"], #tplList b').length;
    if (tr.ok) A.deleteTemplate(tr.template.id);
    return { ok: injected === 0 && nm && nm.textContent === '<b>굵게?</b>' && runs.length === 1 && !runs[0].em && r.diff === 0, info: '만들어진 태그 ' + injected + '개, 템플릿 이름 표시 "' + (nm && nm.textContent) + '", 별표 해석 ' + JSON.stringify(runs) + ', 다른 픽셀 ' + r.diff + (r.diff ? '(최대 색 차이 ' + r.max + (r.big ? ', 큰 차이 ' + r.big : '') + ')' : '') };
  });

  /* ===================== 카드 4 ===================== */
  section('카드 4 · 템플릿 CRUD와 새로고침');
  clearTestStorage();
  w = await openApp(); A = w.SC.app;
  await A.loadFile(F.png);
  var ids = {};
  await test('T03-C17', '템플릿을 3개 이상 만들 수 있다', function () {
    var specs = [['월요병', '월요일 *아침*의 나', '1:1'], ['시험 끝', '시험 끝!\n이제 잔다', '4:5'], ['동아리 공지', '이번 주 모임은 금요일', '9:16']];
    specs.forEach(function (s) {
      setVal(w, 'textTop', s[1]);
      pick(w, 'input[name="ratio"][value="' + s[2] + '"]');
      setVal(w, 'tplName', s[0]);
      pick(w, '#tplSave');
    });
    var list = A.templates();
    list.forEach(function (t) { ids[t.name] = t.id; });
    var uniq = Object.keys(ids).length === 3 && new Set(list.map(function (t) { return t.id; })).size === 3;
    return { ok: list.length === 3 && uniq && w.document.querySelectorAll('#tplList li[data-id]').length === 3, info: list.map(function (t) { return t.name + '(' + t.id + ', ' + t.ratio + ')'; }).join(' / ') };
  });
  await test('T03-C18', '만든 템플릿을 다시 불러올 수 있다', function () {
    setVal(w, 'textTop', '다른 내용으로 바꿔 둠');
    var li = w.document.querySelector('#tplList li[data-id="' + ids['시험 끝'] + '"]');
    li.querySelector('.row button').click(); // 불러오기
    return { ok: A.scene.texts[0].text === '시험 끝!\n이제 잔다' && A.scene.ratio === '4:5' && w.document.getElementById('textTop').value === '시험 끝!\n이제 잔다', info: '불러온 문구 "' + A.scene.texts[0].text.replace('\n', '⏎') + '", 비율 ' + A.scene.ratio };
  });
  await test('T03-C19', '만든 템플릿을 수정할 수 있다 (다른 템플릿은 그대로)', function () {
    var before = A.templates().filter(function (t) { return t.id !== ids['동아리 공지']; }).map(function (t) { return JSON.stringify(t); });
    var li = w.document.querySelector('#tplList li[data-id="' + ids['동아리 공지'] + '"]');
    li.querySelectorAll('.row button')[1].click(); // 수정
    var row = w.document.querySelector('#tplList li[data-id="' + ids['동아리 공지'] + '"] .editrow');
    row.querySelector('input[type="text"]').value = '동아리 공지(수정)';
    setVal(w, 'textTop', '모임은 토요일로 바뀜');
    row = w.document.querySelector('#tplList li[data-id="' + ids['동아리 공지'] + '"] .editrow');
    row.querySelector('input[type="checkbox"]').checked = true;
    row.querySelector('.row button').click(); // 수정 저장
    var t = A.templates().filter(function (x) { return x.id === ids['동아리 공지']; })[0];
    var others = A.templates().filter(function (x) { return x.id !== ids['동아리 공지']; }).map(function (x) { return JSON.stringify(x); });
    return { ok: t && t.name === '동아리 공지(수정)' && t.texts[0].text === '모임은 토요일로 바뀜' && JSON.stringify(others) === JSON.stringify(before), info: t ? '이름 "' + t.name + '", 문구 "' + t.texts[0].text + '", id 그대로 ' + (t.id === ids['동아리 공지']) + ', 다른 2개 변화 없음 ' + (JSON.stringify(others) === JSON.stringify(before)) : '없음' };
  });
  await test('T03-C20', '만든 템플릿을 삭제할 수 있다 (지정한 것만)', function () {
    var li = w.document.querySelector('#tplList li[data-id="' + ids['월요병'] + '"]');
    var btns = li.querySelectorAll('.row button');
    btns[btns.length - 1].click(); // 지우기
    var list = A.templates();
    return { ok: list.length === 2 && !list.some(function (t) { return t.id === ids['월요병']; }), info: '남은 템플릿: ' + list.map(function (t) { return t.name; }).join(', ') };
  });
  await test('T03-C21', '새로고침 후에도 생성·수정·삭제 결과가 유지된다', async function () {
    w = await openApp(); A = w.SC.app;
    var list = A.templates(), names = list.map(function (t) { return t.name; }).sort();
    var shown = w.document.querySelectorAll('#tplList li[data-id]').length;
    var edited = list.filter(function (t) { return t.id === ids['동아리 공지']; })[0];
    return { ok: list.length === 2 && shown === 2 && names.join('|') === '동아리 공지(수정)|시험 끝' && edited && edited.texts[0].text === '모임은 토요일로 바뀜', info: '새로고침 뒤 목록: ' + names.join(', ') + ' (화면에 ' + shown + '개)' };
  });

  /* ===================== 카드 5 ===================== */
  section('카드 5 · JSON 가져오기와 완성본');
  await A.loadFile(F.png);
  var goodJson = SC.template.toExport(w.SC.template.get(ids['시험 끝']));
  await test('T03-C22', '정상 JSON을 가져오면 템플릿이 복원된다 (원본과 픽셀까지 같은 결과)', async function () {
    var n0 = A.templates().length;
    var r = A.importTemplateText(goodJson);
    if (!r.ok) return { ok: false, info: JSON.stringify(r) };
    A.loadTemplate(ids['시험 끝']);
    var a = (await previewVsFile(w)).file.data;
    A.loadTemplate(r.template.id);
    var b = (await previewVsFile(w)).file.data;
    var d = diffCount(a, b);
    return { ok: A.templates().length === n0 + 1 && r.template.id !== ids['시험 끝'] && d === 0, info: '개수 ' + n0 + ' → ' + A.templates().length + ', 새 id ' + r.template.id + ', 원본과 다른 픽셀 ' + d + '개' };
  });
  await test('T03-C23', '구문 오류 JSON은 저장 전에 거부되고 기존 템플릿이 유지된다', function () {
    var before = localStorage.getItem(SC.template.KEY), n0 = A.templates().length;
    var r = A.importTemplateText('{ "format": "filmcut-template", "v": 1, "name": "깨진 파일", ');
    return { ok: !r.ok && r.code === 'syntax' && localStorage.getItem(SC.template.KEY) === before && A.templates().length === n0 && /문법/.test(msg(w, 'tplMsg')), info: '코드 ' + r.code + ', 개수 ' + n0 + ' → ' + A.templates().length + ', 안내: ' + msg(w, 'tplMsg') };
  });
  await test('T03-C24', '필수 항목이 빠진 JSON은 저장 전에 거부되고 기존 템플릿이 유지된다', function () {
    var before = localStorage.getItem(SC.template.KEY), n0 = A.templates().length;
    var r = A.importTemplateText(JSON.stringify({ format: 'filmcut-template', v: 1, name: '필수 빠짐' }));
    return { ok: !r.ok && r.code === 'missing' && r.missing.join(',') === 'ratio,style,texts' && localStorage.getItem(SC.template.KEY) === before && A.templates().length === n0, info: '빠진 항목 ' + (r.missing || []).join(', ') + ', 개수 ' + n0 + ' → ' + A.templates().length + ', 안내: ' + msg(w, 'tplMsg') };
  });

  var SAMPLES = ['docs/samples/sample-1-1x1.png', 'docs/samples/sample-2-4x5.jpg', 'docs/samples/sample-3-9x16.png'];
  var sampleInfo = [];
  await test('T03-C25/26', '서로 다른 문구·비율의 완성 이미지 3개가 있고 각각 정상적으로 열린다', async function () {
    for (var i = 0; i < SAMPLES.length; i++) {
      var res = await fetch(SAMPLES[i], { cache: 'no-store' });
      if (!res.ok) return { ok: false, info: SAMPLES[i] + ' 없음 (' + res.status + ')' };
      var buf = await res.arrayBuffer(), f = await decodeBlob(new Blob([buf]));
      sampleInfo.push({ path: SAMPLES[i], w: f.w, h: f.h, buf: buf, bytes: buf.byteLength });
    }
    var sizes = sampleInfo.map(function (s) { return s.w + '×' + s.h; });
    return { ok: new Set(sizes).size === 3, info: sampleInfo.map(function (s) { return s.path + ' ' + s.w + '×' + s.h + ' ' + Math.round(s.bytes / 1024) + 'KB'; }).join('\n') };
  });

  // 공개되는 파일 목록 (배포 사이트에 올라가는 것 전부)
  var PUBLIC_IMAGES = SAMPLES.concat(['docs/samples/example-grid-4x5.jpg', 'docs/samples/example-strip-9x16.jpg', 'assets/sample-sea.jpg', 'assets/sample-daisy.jpg', 'assets/sample-river.jpg', 'og-image.png', 'favicon.svg']);
  var PUBLIC_TEXT = ['index.html', 'tests.html', 'README.md', 'css/style.css', 'css/tests.css', 'js/app.js', 'js/canvas.js', 'js/exif.js', 'js/files.js', 'js/i18n.js',
    'js/storage.js', 'js/suggest.js', 'js/cutout.js', 'js/template.js', 'js/tests.js', 'js/test-ns.js', 'js/theme-init.js', 'docs/기획서.html', 'docs/검사표.md', 'favicon.svg'];
  async function fetchText(p) { var r = await fetch(encodeURI(p), { cache: 'no-store' }); return r.ok ? r.text() : null; }
  await test('T03-C28', '공개 이미지의 위치 정보 메타데이터가 0건이다', async function () {
    var out = [], bad = 0;
    for (var i = 0; i < PUBLIC_IMAGES.length; i++) {
      var res = await fetch(PUBLIC_IMAGES[i], { cache: 'no-store' });
      if (!res.ok) { out.push(PUBLIC_IMAGES[i] + ': 없음'); bad++; continue; }
      var buf = await res.arrayBuffer(), m = SC.exif.parse(buf), txt = '';
      if (/\.svg$/.test(PUBLIC_IMAGES[i])) txt = new TextDecoder().decode(buf);
      var leak = !!m.gps || m.hasExif || m.textChunks > 0 || /<metadata|exif|gps/i.test(txt);
      if (leak) bad++;
      out.push(PUBLIC_IMAGES[i] + ': 위치 ' + (m.gps ? '있음' : '없음') + ', EXIF ' + (m.hasExif ? '있음' : '없음'));
    }
    return { ok: bad === 0, info: out.join('\n') };
  });
  await test('T03-C29', '공개 화면·배포 파일에 개인정보(이메일·전화번호·주민번호)가 0건이다', async function () {
    var hits = [];
    var pats = [[/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi, '이메일'], [/01[016789][- .]?\d{3,4}[- .]?\d{4}/g, '휴대폰'], [/\d{6}-[1-4]\d{6}/g, '주민번호']];
    for (var i = 0; i < PUBLIC_TEXT.length; i++) {
      var t = await fetchText(PUBLIC_TEXT[i]);
      if (t === null) { hits.push(PUBLIC_TEXT[i] + ': 파일 없음'); continue; }
      pats.forEach(function (p) { (t.match(p[0]) || []).forEach(function (m) { hits.push(PUBLIC_TEXT[i] + ': ' + p[1] + ' ' + m); }); });
    }
    var screen = w.document.body.innerText;
    pats.forEach(function (p) { (screen.match(p[0]) || []).forEach(function (m) { hits.push('편집기 화면: ' + p[1] + ' ' + m); }); });
    return { ok: hits.length === 0, info: hits.length ? hits.join('\n') : PUBLIC_TEXT.length + '개 파일과 편집기 화면에서 0건' };
  });
  await test('T03-C30', '공개 화면·배포 파일에 비밀값 원문이 0건이다', async function () {
    var hits = [];
    var pats = [
      [/(api[_-]?key|secret|access[_-]?token|auth[_-]?token|passw(or)?d|private[_-]?key)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/gi, '비밀값 대입'],
      [/AKIA[0-9A-Z]{16}/g, 'AWS 키'], [/gh[pousr]_[A-Za-z0-9]{30,}/g, 'GitHub 토큰'], [/sk-[A-Za-z0-9]{20,}/g, 'API 키'],
      [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, '개인 키'], [/AIza[0-9A-Za-z_-]{35}/g, 'Google 키']
    ];
    for (var i = 0; i < PUBLIC_TEXT.length; i++) {
      var t = await fetchText(PUBLIC_TEXT[i]);
      if (t === null) continue;
      pats.forEach(function (p) { (t.match(p[0]) || []).forEach(function (m) { hits.push(PUBLIC_TEXT[i] + ': ' + p[1]); }); });
    }
    var keys = Object.keys(localStorage).filter(function (k) { return /token|secret|key|password/i.test(k); });
    keys.forEach(function (k) { hits.push('저장소 키 이름: ' + k); });
    return { ok: hits.length === 0, info: hits.length ? hits.join('\n') : PUBLIC_TEXT.length + '개 파일, 저장소에서 0건' };
  });
  await test('저장본', '저장(내려받기) 파일 자체에도 숨은 정보가 0건이다 (PNG·JPEG)', async function () {
    var out = [];
    for (var f of ['png', 'jpeg']) {
      var blob = await SC.canvas.exportBlob(Object.assign({}, A.scene), f);
      var r = SC.exif.inspectOutput(await blob.arrayBuffer());
      out.push(f + ' 숨은 정보 ' + r.leftovers + '건');
      if (!r.clean) return { ok: false, info: out.join(', ') };
    }
    return { ok: true, info: out.join(', ') };
  });

  /* ===================== 기존 기능 회귀 검사 ===================== */
  section('기존 기능 회귀 검사');
  function buildTiff(thumb, le) {
    var buf = new ArrayBuffer(1024 + thumb.length), v = new DataView(buf), u8 = new Uint8Array(buf);
    v.setUint16(0, le ? 0x4949 : 0x4D4D); v.setUint16(2, 42, le); v.setUint32(4, 8, le);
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
    var latOff = rats([[37, 1], [33, 1], [5940, 100]]), lngOff = rats([[126, 1], [58, 1], [4000, 100]]);
    var ifd1 = data, n1 = 2; data = ifd1 + 2 + n1 * 12 + 4;
    var thumbOff = data; u8.set(thumb, thumbOff); data += thumb.length;
    v.setUint16(ifd0, n0, le);
    entry(ifd0 + 2, 0x010F, 2, 8, makeOff); entry(ifd0 + 14, 0x0110, 2, 5, modelOff); entry(ifd0 + 26, 0x0112, 3, 1, 6); entry(ifd0 + 38, 0x8825, 4, 1, gps);
    v.setUint32(ifd0 + 2 + n0 * 12, ifd1, le);
    v.setUint16(gps, nG, le);
    entry(gps + 2, 1, 2, 2, 'N'); entry(gps + 14, 2, 5, 3, latOff); entry(gps + 26, 3, 2, 2, 'E'); entry(gps + 38, 4, 5, 3, lngOff);
    v.setUint32(gps + 2 + nG * 12, 0, le);
    v.setUint16(ifd1, n1, le);
    entry(ifd1 + 2, 0x0201, 4, 1, thumbOff); entry(ifd1 + 14, 0x0202, 4, 1, thumb.length);
    v.setUint32(ifd1 + 2 + n1 * 12, 0, le);
    return new Uint8Array(buf, 0, data);
  }
  function withExif(jpegBuf, tiff) {
    var src = new Uint8Array(jpegBuf), len = 2 + 6 + tiff.length;
    var out = new Uint8Array(12 + tiff.length + src.length - 2);
    out[0] = 0xFF; out[1] = 0xD8; out[2] = 0xFF; out[3] = 0xE1; out[4] = len >> 8; out[5] = len & 255;
    out.set([0x45, 0x78, 0x69, 0x66, 0, 0], 6); out.set(tiff, 12); out.set(src.subarray(2), 12 + tiff.length);
    return out.buffer;
  }
  var plainJpeg = await (await blobOf(canvasOf(400, 300, scenery), 'image/jpeg')).arrayBuffer();
  var thumb = new Uint8Array(await (await blobOf(canvasOf(80, 60, scenery), 'image/jpeg')).arrayBuffer());
  var gpsJpeg = withExif(plainJpeg, buildTiff(thumb, true));
  await test('R01', 'EXIF: GPS 좌표·기기·내장 썸네일을 읽는다 (리틀·빅 엔디언)', function () {
    var a = SC.exif.parse(gpsJpeg), b = SC.exif.parse(withExif(plainJpeg, buildTiff(thumb, false)));
    var ok = a.gps && Math.abs(a.gps.lat - 37.5665) < 1e-4 && b.gps && Math.abs(b.gps.lng - 126.977778) < 1e-4 && a.make === 'TestCam' && a.thumb && a.thumb.length === thumb.length;
    return ok || JSON.stringify(a.gps);
  });
  await test('R02', 'GPS가 든 사진을 불러와 저장해도 저장 파일엔 위치 정보가 없다', async function () {
    var r = await A.loadFile(new File([gpsJpeg], 'gps.jpg', { type: 'image/jpeg' }));
    var blob = await SC.canvas.exportBlob(Object.assign({}, A.scene), 'jpeg');
    var out = SC.exif.inspectOutput(await blob.arrayBuffer());
    return { ok: r.ok && /GPS/.test(w.document.getElementById('metaMemo').textContent) && out.clean, info: '편집기 안내: ' + w.document.getElementById('metaMemo').textContent + ' / 저장 파일 숨은 정보 ' + out.leftovers + '건' };
  });
  await test('R03', '잘린·엉뚱한 파일에서도 EXIF 파서가 멈추지 않는다', function () {
    for (var n = 0; n < 200; n += 7) SC.exif.parse(gpsJpeg.slice(0, n));
    var bad = gpsJpeg.slice(0); new DataView(bad).setUint32(16, 0xFFFFFF00, true);
    return !SC.exif.parse(bad).gps;
  });
  await test('R04', '가림은 글자·스티커·말풍선보다 위에 그려지고 단색이다', async function () {
    var s = { bitmap: A.scene.bitmap, ratio: '1:1', pan: { x: 0.5, y: 0.5 }, style: { font: 'gothic', size: 12, color: '#FFFFFF', stroke: true, effect: 'basic' },
      texts: [{ id: 'top', text: '가림 아래', x: 0.5, y: 0.5 }, { id: 'bottom', text: '', x: 0.5, y: 0.9 }],
      stickers: [{ id: 's', kind: 'emoji', emoji: '🔥', x: 0.5, y: 0.5, s: 0.3, rot: 0 }],
      bubbles: [{ id: 'b', kind: 'talk', text: '가려짐', x: 0.5, y: 0.5, tx: 0.5, ty: 0.9, size: 6 }], redactions: [] };
    var img = SC.canvas.imageRect(s, 1080, 1080);
    s.redactions = [{ x: (0 - img.dx) / img.dw, y: (378 - img.dy) / img.dh, w: 1080 / img.dw, h: 324 / img.dh }];
    var f = await decodeBlob(await SC.canvas.exportBlob(s, 'png'));
    var d = f.ctx.getImageData(10, 400, 1060, 280).data;
    for (var i = 0; i < d.length; i += 4) if (d[i] !== 17 || d[i + 1] !== 17) return '가림 위로 다른 색';
    return true;
  });
  await test('R05', '자막 효과 6종·말풍선 4종이 오류 없이 그려진다', async function () {
    for (var e of SC.canvas.EFFECTS) for (var k of SC.canvas.BUBBLES) {
      var s = { bitmap: A.scene.bitmap, ratio: '4:5', pan: { x: 0.5, y: 0.5 }, style: { font: 'gothic', size: 10, color: '#FFFFFF', stroke: true, effect: e },
        texts: [{ id: 'top', text: '그날의 *바다*\n둘째 줄', x: 0.5, y: 0.1 }, { id: 'bottom', text: '', x: 0.5, y: 0.9 }], stickers: [],
        bubbles: [{ id: 'b', kind: k, text: '대사', x: 0.5, y: 0.4, tx: 0.3, ty: 0.7, size: 5 }], redactions: [] };
      var blob = await SC.canvas.exportBlob(s, 'png');
      if (!blob || blob.size < 1000) return e + '/' + k + ' 실패';
    }
    return true;
  });
  await test('R06', '템플릿 값 정리: 수상한 값은 허용 범위로 돌리거나 버린다', function () {
    var t = SC.template.clean({ name: '<img src=x>'.repeat(9), ratio: '3:2', style: { size: 1e9, color: 'red' }, texts: [{ id: 'top', text: 42 }],
      stickers: [{ kind: 'image', src: 'javascript:alert(1)' }, { kind: 'emoji', emoji: '<script>' }, { kind: 'emoji', emoji: '🔥', s: 99 }], bubbles: new Array(50).fill({ kind: 'x' }) });
    return (t.name.length <= 30 && t.ratio === '1:1' && t.style.size === 18 && t.style.color === '#FFFFFF' && t.texts[0].text === '' && t.stickers.length === 1 && t.stickers[0].s === 0.8 && t.bubbles.length === 8) || JSON.stringify(t).slice(0, 200);
  });
  await test('R07', '망가진 설정 값은 기본값으로 되돌린다', function () {
    var s = SC.storage.clean({ lang: '<x>', ratio: '3:2', size: 999, color: 'red', format: 'gif' }), d = SC.storage.DEFAULTS;
    return (s.ratio === d.ratio && s.size === d.size && s.color === d.color && s.format === d.format && s.lang === d.lang) || JSON.stringify(s);
  });

  /* ---------- 새 기능: 네컷·필름 스트립, 사진에서 색 뽑기, 되돌리기 ---------- */
  section('새 기능 · 네컷·필름 스트립, 사진에서 색 뽑기, 되돌리기');
  await test('R08', '네컷·필름 스트립: 네 비율 모두 칸 4개, 빈 칸이 있어도 미리보기와 저장 파일이 픽셀까지 같다', async function () {
    var b = A.scene.bitmap, notes = [];
    for (var lay of ['grid', 'strip']) for (var ratio of ['1:1', '4:5', '9:16', '16:9']) {
      var s = { bitmap: b, cells: [null, b, null, b], layout: lay, ratio: ratio, pan: { x: 0.5, y: 0.5 }, style: { font: 'gothic', size: 8, color: '#FFFFFF', stroke: true, effect: 'subtitle' },
        texts: [{ id: 'top', text: '그날의 *바다*', x: 0.5, y: 0.1 }, { id: 'bottom', text: '', x: 0.5, y: 0.9 }], stickers: [], bubbles: [], redactions: [],
        film: SC.storage.cleanFilm({ on: true, stamp: true }) };
      var wh = SC.canvas.size(ratio), L = SC.canvas.cellRects(s, wh[0], wh[1]);
      if (L.frames.length !== 4) return lay + ' ' + ratio + ': 칸 ' + L.frames.length + '개';
      var inside = L.frames.every(function (f) { return f.x >= 0 && f.y >= 0 && f.x + f.w <= wh[0] + 0.5 && f.y + f.h <= wh[1] + 0.5 && f.w > 50 && f.h > 50; });
      if (!inside) return lay + ' ' + ratio + ': 칸이 그림 밖으로 나감';
      var blob = await SC.canvas.exportBlob(s, 'png'), cmp = await SC.canvas.compareWithFile(s, blob);
      if (!cmp.sameSize || cmp.diffPixels !== 0) return lay + ' ' + ratio + ': 다른 픽셀 ' + cmp.diffPixels + '개';
      // 틀 색: 네컷은 종이색, 필름 스트립은 검은 필름
      var px = cmp.saved.getContext('2d').getImageData(2, 2, 1, 1).data;
      if (lay === 'grid' ? px[0] < 240 : px[0] > 40) return lay + ' ' + ratio + ': 틀 색이 다름 ' + px[0];
      notes.push(lay + ' ' + ratio + ' 0');
    }
    return { ok: true, info: '8가지 모두 칸 4개, 다른 픽셀 0개 (' + notes.join(', ') + ')' };
  });
  await test('R09', '사진에서 색 뽑기: 빨강·파랑 반반 사진에서 두 색을 뽑고, 고른 색은 템플릿·설정에도 남는다', async function () {
    var c = canvasOf(300, 200, function (x) { x.fillStyle = '#D23C3C'; x.fillRect(0, 0, 150, 200); x.fillStyle = '#2850C8'; x.fillRect(150, 0, 150, 200); });
    var r = await A.loadFile(new File([await blobOf(c, 'image/png')], 'two.png', { type: 'image/png' }));
    var pal = A.palette();
    function near(hex, rgb) { var v = parseInt(hex.slice(1), 16); return Math.abs((v >> 16) - rgb[0]) + Math.abs(((v >> 8) & 255) - rgb[1]) + Math.abs((v & 255) - rgb[2]) < 30; }
    var hasRed = pal.some(function (h) { return near(h, [210, 60, 60]); }), hasBlue = pal.some(function (h) { return near(h, [40, 80, 200]); });
    var keepT = SC.template.clean({ name: 'x', ratio: '1:1', style: { color: pal[0] }, texts: [] }).style.color === pal[0];
    var keepS = SC.storage.clean({ color: pal[0] }).color === pal[0];
    var swatches = w.document.querySelectorAll('#paletteRow input').length;
    return { ok: r.ok && hasRed && hasBlue && keepT && keepS && swatches === pal.length, info: '뽑은 색 ' + pal.join(' ') + ' · 화면 색 버튼 ' + swatches + '개 · 템플릿 유지 ' + keepT + ' · 설정 유지 ' + keepS };
  });
  await test('R10', '되돌리기·다시 하기: 문구와 색을 바꾼 뒤 Ctrl+Z로 차례로 돌아가고, 다시 하기로 앞으로 간다 (사진은 그대로)', async function () {
    var d = w.document, S = A.scene, bmp = S.bitmap;
    A.histCommit();
    var t0 = S.texts[0].text, c0 = S.style.color;
    var ta = d.getElementById('textTop'); ta.value = '되돌리기 확인'; ta.dispatchEvent(new w.Event('input', { bubbles: true })); A.draw(); A.histCommit();
    d.querySelector('input[name="color"][value="#FFD866"]').click(); A.draw(); A.histCommit();
    function key(shift) { d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: !!shift, bubbles: true })); }
    key(); var s1 = [A.scene.texts[0].text, A.scene.style.color];
    key(); var s2 = [A.scene.texts[0].text, A.scene.style.color, d.getElementById('textTop').value];
    key(true); var s3 = [A.scene.texts[0].text];
    var ok = s1[0] === '되돌리기 확인' && s1[1] === c0 && s2[0] === t0 && s2[2] === t0 && s3[0] === '되돌리기 확인' && A.scene.bitmap === bmp;
    return { ok: ok, info: '1번 되돌림 → 색 ' + s1[1] + ' · 2번 → 문구 "' + s2[0] + '" · 다시 하기 → "' + s3[0] + '" · 사진 그대로 ' + (A.scene.bitmap === bmp) };
  });

  /* ---------- 마무리 ---------- */
  clearTestStorage();
  frame.src = 'about:blank';
  var sum = document.getElementById('summary');
  sum.textContent = (pass + fail) + '개 중 ' + pass + '개 통과' + (fail ? ', ' + fail + '개 실패' : '');
  sum.className = 'summary ' + (fail ? 'fail' : 'pass');
  window.__results = rows;
})();
