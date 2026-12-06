// 1) 주소에 ?test가 있으면 저장 공간을 테스트용으로 분리한다 (평소 쓰던 템플릿·스티커를 건드리지 않음)
// 2) 첫 화면이 그려지기 전에 저장된 테마를 적용해 깜빡임을 막는다. (CSP 때문에 인라인 스크립트 대신 파일로 둔다)
(function () {
  if (/[?&]test\b/.test(location.search)) window.SC_NS = 'safecaption.test.';
  var ns = window.SC_NS || 'safecaption.';
  try {
    var s = JSON.parse(localStorage.getItem(ns + 'settings.v1') || '{}');
    if (s && (s.theme === 'light' || s.theme === 'dark')) document.documentElement.setAttribute('data-theme', s.theme);
  } catch (e) { /* 저장소를 못 쓰면 시스템 테마를 따른다 */ }
})();
