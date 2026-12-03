// 첫 화면이 그려지기 전에 저장된 테마를 적용해 깜빡임을 막는다. (CSP 때문에 인라인 스크립트 대신 파일로 둔다)
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('safecaption.settings.v1') || '{}');
    if (s && (s.theme === 'light' || s.theme === 'dark')) document.documentElement.setAttribute('data-theme', s.theme);
  } catch (e) { /* 저장소를 못 쓰면 시스템 테마를 따른다 */ }
})();
