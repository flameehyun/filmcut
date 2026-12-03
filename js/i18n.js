// 한국어·영어 문구 사전. 화면의 [data-i18n]은 글자, [data-i18n-attr="속성:키;..."]는 속성을 바꾼다.
// 앱 이름은 'app.name' 한 줄만 바꾸면 화면 전체에 반영된다.
window.SC = window.SC || {};
SC.i18n = (function () {
  'use strict';
  var dict = {
    ko: {
      'app.name': '한컷공방',
      'steps.label': '진행 단계',
      'step.start': '시작', 'step.edit': '편집', 'step.check': '저장',
      'lang.label': '언어',
      'theme.label': '화면 테마 바꾸기', 'theme.toDark': '다크로', 'theme.toLight': '라이트로',

      'start.title': '오늘은 어떤 한 컷을 만들까요?',
      'start.sub': '사진에 글자를 얹고, 스티커와 말풍선으로 꾸며요.',
      'start.drop': '사진을 여기에 붙여 주세요',
      'start.dropLabel': '사진 고르기. 끌어다 놓거나 Ctrl+V로 붙여 넣을 수도 있어요.',
      'start.how1': '끌어다 놓거나', 'start.how2': ', 아니면', 'start.pick': '파일 고르기',
      'start.formats': 'JPG · PNG · WEBP · 최대 40MB',
      'start.sample': '예시 사진으로 해보기',
      'start.tplTitle': '내 템플릿으로 시작',
      'start.pending': '‘{name}’ 템플릿을 골랐어요. 사진을 넣으면 바로 입혀져요.',
      'start.pendingCancel': '취소',
      'promise.sticker': '스티커 직접 그려 붙이기', 'promise.bubble': '말풍선·예능 자막', 'promise.template': '내 템플릿으로 10초 만에',
      'sample.name': '예시 사진',

      'edit.tabs': '편집 도구',
      'edit.canvasLabel': '편집 중인 이미지. 글자, 스티커, 말풍선, 사진을 끌어서 옮길 수 있어요.',
      'edit.newPhoto': '다른 사진', 'edit.toCheck': '저장하러 가기 →',
      'tab.text': '문구', 'tab.bubble': '말풍선', 'tab.sticker': '스티커', 'tab.size': '사이즈', 'tab.redact': '가리기', 'tab.template': '템플릿',

      'text.top': '위 문구', 'text.bottom': '아래 문구',
      'text.topPh': '예: 월요일 *아침*의 나', 'text.bottomPh': '예: 출근까지 D-0',
      'text.emHint': '*별표*로 감싼 단어는 크고 다른 색으로 강조돼요.',
      'text.effect': '자막 효과',
      'effect.basic': '기본', 'effect.shadow': '그림자', 'effect.marker': '형광펜', 'effect.tilt': '기울임', 'effect.gradient': '그라데이션',
      'text.font': '글꼴', 'font.gothic': '굵은 고딕', 'font.impact': '임팩트', 'font.serif': '명조',
      'text.size': '크기', 'text.color': '글자 색', 'text.stroke': '외곽선',
      'color.white': '흰색', 'color.black': '검정', 'color.yellow': '노랑', 'color.peach': '복숭아', 'color.lav': '라벤더', 'color.sky': '하늘',
      'text.hint': '사진 위 글자를 끌어서 옮길 수 있어요.', 'text.reset': '글자 위치 처음으로',
      'text.suggest': '글자 자리 추천', 'text.compare': '문구 여러 개 비교',
      'suggest.done': '사진에서 비어 있는 곳으로 글자를 옮기고, 잘 보이는 색으로 바꿨어요',
      'suggest.noColor': '사진에서 비어 있는 곳으로 글자를 옮겼어요',
      'cmp.title': '문구 여러 개 비교', 'cmp.close': '닫기',
      'cmp.label': '한 줄에 하나씩 적어 주세요 (최대 6개)',
      'cmp.ph': '월요일 *아침*의 나\n출근 5분 전의 나\n알람 다섯 번 끈 나',
      'cmp.target': '바꿀 문구', 'cmp.run': '나란히 보기', 'cmp.pick': '이걸로 할래요',
      'cmp.empty': '비교할 문구를 한 줄 이상 적어 주세요.',
      'cmp.picked': '문구를 골랐어요',

      'bubble.add': '말풍선 붙이기', 'bubble.talk': '대화', 'bubble.think': '생각', 'bubble.shout': '외침',
      'bubble.text': '대사', 'bubble.size': '글자 크기', 'bubble.kind': '모양', 'bubble.delete': '이 말풍선 지우기',
      'bubble.default': '여기에 대사',
      'bubble.item': '말풍선 {n}',
      'bubble.hint': '말풍선을 끌어서 옮기고, 꼬리 끝 동그라미를 끌어 말하는 사람을 가리켜요.',

      'sticker.emoji': '이모지', 'sticker.size': '크기', 'sticker.rot': '회전', 'sticker.delete': '이 스티커 떼기',
      'sticker.drawer': '내 스티커 서랍', 'sticker.draw': '직접 그리기',
      'sticker.padLabel': '스티커 그림판. 끌어서 그려요.',
      'sticker.pen': '펜', 'sticker.eraser': '지우개', 'sticker.brush': '굵기', 'sticker.clear': '비우기', 'sticker.save': '서랍에 넣고 붙이기',
      'sticker.drawerEmpty': '아직 만든 스티커가 없어요. 아래 ‘직접 그리기’로 만들어 보세요.',
      'sticker.quota': '{n} / {max}개 · 이 브라우저에만 보관',
      'sticker.use': '서랍 스티커 {n} 붙이기', 'sticker.remove': '서랍에서 스티커 {n} 빼기',
      'sticker.emptyPad': '그림판이 비어 있어요. 먼저 그려 주세요.',
      'sticker.full': '서랍이 가득 찼어요. 안 쓰는 스티커를 빼 주세요.',
      'sticker.saved': '서랍에 넣고 사진에 붙였어요',
      'sticker.cut': '사진에서 오려내기', 'sticker.cutLabel': '오려내기 판. 오려낼 부분을 둘러 그려요.',
      'sticker.cutHint': '오려낼 부분을 한 바퀴 둘러 그려요. 오려낸 스티커는 이 브라우저의 서랍에만 저장돼요.',
      'sticker.cutReset': '다시 그리기',
      'sticker.cutEmpty': '오려낼 부분을 조금 더 크게 둘러 그려 주세요.',

      'size.title': '비율', 'ratio.1:1': '피드', 'ratio.4:5': '세로', 'ratio.9:16': '스토리', 'ratio.16:9': '썸네일',
      'size.pan': '사진을 끌어서 보이는 부분을 고를 수 있어요.', 'size.center': '사진 가운데로',

      'redact.hint': '사진 위에서 끌어서 가릴 곳을 덮어요.',
      'redact.why': '단색으로 덮어 원래 내용을 되살릴 수 없어요.',
      'redact.empty': '아직 가린 곳이 없어요',
      'redact.item': '가림 {n}', 'redact.delete': '지우기', 'redact.deleteLabel': '가림 {n} 지우기',
      'redact.clear': '모두 지우기',

      'tpl.name': '템플릿 이름', 'tpl.namePh': '예: 월요병 시리즈', 'tpl.save': '지금 구도 저장',
      'tpl.what': '문구 자리, 자막 효과, 스티커, 말풍선, 비율을 저장해요. 사진과 가린 곳은 저장하지 않아요.',
      'tpl.empty': '저장한 템플릿이 없어요. 마음에 드는 구도를 만들고 저장해 보세요.',
      'tpl.apply': '적용', 'tpl.use': '이 템플릿으로', 'tpl.export': '파일로', 'tpl.delete': '지우기',
      'tpl.import': '템플릿 파일 가져오기',
      'tpl.meta': '{date} · {ratio} · 스티커 {s} · 말풍선 {b}',
      'tpl.defaultName': '템플릿 {n}',
      'tpl.saved': '‘{name}’ 템플릿을 저장했어요',
      'tpl.applied': '‘{name}’ 템플릿을 입혔어요',
      'tpl.full': '템플릿은 {max}개까지 저장돼요. 안 쓰는 템플릿을 지워 주세요.',
      'tpl.imported': '‘{name}’ 템플릿을 가져왔어요',
      'tpl.bad': '템플릿 파일을 읽지 못했어요. 한컷공방에서 내보낸 파일인지 확인해 주세요.',
      'tpl.storeFail': '저장 공간이 부족해서 저장하지 못했어요.',

      'meta.gps': '이 사진엔 촬영 위치가 들어 있어요',
      'meta.gpsSub': '저장할 때 자동으로 빠져요',
      'caption': '{name} · {ratio}',

      'check.title': '이대로 저장할까요?',
      'check.auto': '사진 속 촬영 위치 같은 숨은 정보는 저장할 때 자동으로 빠져요.',
      'check.inspect': '올리기 전 점검 (선택)',
      'check.inspectCount': '확인할 것 {n}개',
      'check.inspectNone': '모두 깨끗해요',
      'check.gps': '촬영 위치', 'check.found': '발견 · 저장 시 삭제', 'check.none': '없음',
      'check.device': '기기·촬영 정보',
      'check.thumb': '파일 안 작은 미리보기',
      'check.thumbText': '자르거나 가리기 전 원본이 남아 있을 수 있어요. 저장본에서는 함께 지워져요.',
      'check.thumbAlt': '원본 파일 안에 들어 있던 미리보기 이미지',
      'check.redact': '가린 영역', 'check.redactN': '{n}곳 · 단색',
      'check.redactHint': '송장, 차량 번호처럼 가릴 곳이 없는지 한 번 더 봐 주세요.',
      'check.redactOk': '덮은 곳은 저장본에서 되살릴 수 없어요.',
      'check.notJpeg': '이 형식은 위치 정보를 직접 읽지 않아요. 숨은 정보는 저장할 때 모두 빠져요.',
      'check.format': '저장 형식', 'check.png': 'PNG (선명하게)', 'check.jpg': 'JPG (가볍게)',
      'check.sizes': '저장할 크기 (여러 개 골라도 돼요)',
      'check.sizesHint': '글자, 스티커, 말풍선은 크기마다 알맞게 다시 놓여요.',
      'check.back': '편집으로 돌아가기', 'check.save': '저장하기', 'check.saving': '저장하는 중…',
      'check.saveN': '{n}장 저장하기',
      'done.title': '저장했어요',
      'done.files': '{n}장 저장했어요',
      'done.file': '{name} · {size}',
      'done.clean': '저장본을 다시 검사했어요. 숨은 정보 0건.',
      'done.dirty': '저장본에서 숨은 정보가 {n}건 발견됐어요. 이 파일은 올리지 말아 주세요.',
      'done.again': '새 사진으로 시작', 'done.edit': '계속 편집하기',

      'privacy.badge': '외부 전송 0건',
      'privacy.text': '사진은 이 브라우저 밖으로 나가지 않아요.',
      'privacy.test': '직접 시험해 보기',
      'privacy.testing': '바깥 주소로 요청을 보내 보는 중…',
      'privacy.blocked': '막혔어요. 보안 정책이 바깥 주소로 가는 요청을 차단했어요.',
      'privacy.failed': '요청이 실패했어요. 네트워크가 꺼져 있어도 이렇게 보여요.',
      'privacy.sent': '요청이 나갔어요. 보안 정책을 확인해야 해요.',

      'drop.overlay': '여기에 놓으면 붙여요',
      'toast.loaded': '사진을 붙였어요',
      'err.type': '이미지 파일만 붙일 수 있어요. JPG, PNG, WEBP를 넣어 주세요.',
      'err.big': '40MB보다 큰 사진은 열 수 없어요.',
      'err.decode': '이 사진을 열 수 없어요. 다른 형식으로 저장해서 다시 넣어 주세요.',
      'err.save': '저장하지 못했어요. 다시 시도해 주세요.'
    },
    en: {
      'app.name': 'Hancut Studio',
      'steps.label': 'Progress',
      'step.start': 'Start', 'step.edit': 'Edit', 'step.check': 'Save',
      'lang.label': 'Language',
      'theme.label': 'Change theme', 'theme.toDark': 'Dark', 'theme.toLight': 'Light',

      'start.title': 'What will you make today?',
      'start.sub': 'Put words on a photo and dress it up with stickers and speech bubbles.',
      'start.drop': 'Drop your photo here',
      'start.dropLabel': 'Choose a photo. You can also drag it here or paste with Ctrl+V.',
      'start.how1': 'Drag it in or paste with', 'start.how2': ', or', 'start.pick': 'Choose a file',
      'start.formats': 'JPG · PNG · WEBP · up to 40MB',
      'start.sample': 'Try a sample photo',
      'start.tplTitle': 'Start from my template',
      'start.pending': 'Template “{name}” is ready. Add a photo and it will be applied.',
      'start.pendingCancel': 'Cancel',
      'promise.sticker': 'Draw your own stickers', 'promise.bubble': 'Speech bubbles and TV captions', 'promise.template': 'Reuse your templates in seconds',
      'sample.name': 'Sample photo',

      'edit.tabs': 'Editing tools',
      'edit.canvasLabel': 'Image being edited. Drag text, stickers, bubbles or the photo to move them.',
      'edit.newPhoto': 'Another photo', 'edit.toCheck': 'Go to save →',
      'tab.text': 'Text', 'tab.bubble': 'Bubble', 'tab.sticker': 'Sticker', 'tab.size': 'Size', 'tab.redact': 'Cover', 'tab.template': 'Template',

      'text.top': 'Top text', 'text.bottom': 'Bottom text',
      'text.topPh': 'e.g. Me on Monday *morning*', 'text.bottomPh': 'e.g. Work starts now',
      'text.emHint': 'Wrap a word in *stars* to make it bigger and colored.',
      'text.effect': 'Caption style',
      'effect.basic': 'Basic', 'effect.shadow': 'Shadow', 'effect.marker': 'Highlighter', 'effect.tilt': 'Tilt', 'effect.gradient': 'Gradient',
      'text.font': 'Font', 'font.gothic': 'Bold sans', 'font.impact': 'Impact', 'font.serif': 'Serif',
      'text.size': 'Size', 'text.color': 'Text color', 'text.stroke': 'Outline',
      'color.white': 'White', 'color.black': 'Black', 'color.yellow': 'Yellow', 'color.peach': 'Peach', 'color.lav': 'Lavender', 'color.sky': 'Sky',
      'text.hint': 'Drag the text on the photo to move it.', 'text.reset': 'Reset text position',
      'text.suggest': 'Suggest text spots', 'text.compare': 'Compare captions',
      'suggest.done': 'Moved the text to empty areas of the photo and picked a color that stands out',
      'suggest.noColor': 'Moved the text to empty areas of the photo',
      'cmp.title': 'Compare captions', 'cmp.close': 'Close',
      'cmp.label': 'One caption per line (up to 6)',
      'cmp.ph': 'Me on Monday *morning*\nMe 5 minutes before work\nMe after snoozing five times',
      'cmp.target': 'Caption to change', 'cmp.run': 'Show side by side', 'cmp.pick': 'Use this one',
      'cmp.empty': 'Write at least one caption to compare.',
      'cmp.picked': 'Caption chosen',

      'bubble.add': 'Add a speech bubble', 'bubble.talk': 'Talk', 'bubble.think': 'Think', 'bubble.shout': 'Shout',
      'bubble.text': 'Line', 'bubble.size': 'Text size', 'bubble.kind': 'Shape', 'bubble.delete': 'Remove this bubble',
      'bubble.default': 'Your line here',
      'bubble.item': 'Bubble {n}',
      'bubble.hint': 'Drag a bubble to move it. Drag the circle at the tail tip to point at the speaker.',

      'sticker.emoji': 'Emoji', 'sticker.size': 'Size', 'sticker.rot': 'Rotate', 'sticker.delete': 'Remove this sticker',
      'sticker.drawer': 'My sticker drawer', 'sticker.draw': 'Draw your own',
      'sticker.padLabel': 'Sticker drawing pad. Drag to draw.',
      'sticker.pen': 'Pen', 'sticker.eraser': 'Eraser', 'sticker.brush': 'Brush', 'sticker.clear': 'Clear', 'sticker.save': 'Save and stick',
      'sticker.drawerEmpty': 'No stickers yet. Make one with “Draw your own” below.',
      'sticker.quota': '{n} / {max} · kept in this browser only',
      'sticker.use': 'Add drawer sticker {n}', 'sticker.remove': 'Remove sticker {n} from the drawer',
      'sticker.emptyPad': 'The pad is empty. Draw something first.',
      'sticker.full': 'The drawer is full. Remove a sticker you no longer use.',
      'sticker.saved': 'Saved to the drawer and added to the photo',
      'sticker.cut': 'Cut from the photo', 'sticker.cutLabel': 'Cutting board. Draw around the part to cut out.',
      'sticker.cutHint': 'Draw a loop around the part to cut out. Cut-out stickers are kept only in this browser’s drawer.',
      'sticker.cutReset': 'Draw again',
      'sticker.cutEmpty': 'Draw a slightly bigger loop around the part to cut out.',

      'size.title': 'Ratio', 'ratio.1:1': 'Feed', 'ratio.4:5': 'Portrait', 'ratio.9:16': 'Story', 'ratio.16:9': 'Thumbnail',
      'size.pan': 'Drag the photo to choose what shows.', 'size.center': 'Center the photo',

      'redact.hint': 'Drag on the photo to cover what should stay private.',
      'redact.why': 'A solid cover cannot be reversed.',
      'redact.empty': 'Nothing covered yet',
      'redact.item': 'Cover {n}', 'redact.delete': 'Remove', 'redact.deleteLabel': 'Remove cover {n}',
      'redact.clear': 'Remove all',

      'tpl.name': 'Template name', 'tpl.namePh': 'e.g. Monday blues series', 'tpl.save': 'Save this layout',
      'tpl.what': 'Saves text positions, caption style, stickers, bubbles and ratio. The photo and covered areas are not saved.',
      'tpl.empty': 'No templates yet. Make a layout you like and save it.',
      'tpl.apply': 'Apply', 'tpl.use': 'Use this', 'tpl.export': 'Export', 'tpl.delete': 'Delete',
      'tpl.import': 'Import a template file',
      'tpl.meta': '{date} · {ratio} · {s} stickers · {b} bubbles',
      'tpl.defaultName': 'Template {n}',
      'tpl.saved': 'Saved template “{name}”',
      'tpl.applied': 'Applied template “{name}”',
      'tpl.full': 'You can keep up to {max} templates. Delete one you no longer use.',
      'tpl.imported': 'Imported template “{name}”',
      'tpl.bad': 'This template file could not be read. Make sure it was exported from Hancut Studio.',
      'tpl.storeFail': 'Not enough storage space to save.',

      'meta.gps': 'This photo contains the place it was taken',
      'meta.gpsSub': 'It is removed automatically when you save',
      'caption': '{name} · {ratio}',

      'check.title': 'Save it like this?',
      'check.auto': 'Hidden data such as the photo location is removed automatically when you save.',
      'check.inspect': 'Check before posting (optional)',
      'check.inspectCount': '{n} to review',
      'check.inspectNone': 'All clean',
      'check.gps': 'Location', 'check.found': 'Found · removed on save', 'check.none': 'None',
      'check.device': 'Camera details',
      'check.thumb': 'Hidden preview inside the file',
      'check.thumbText': 'It may still show the photo before you cropped or covered it. The saved file will not include it.',
      'check.thumbAlt': 'Preview image found inside the original file',
      'check.redact': 'Covered areas', 'check.redactN': '{n} · solid',
      'check.redactHint': 'Take one more look for parcel labels or license plates.',
      'check.redactOk': 'Covered areas cannot be recovered from the saved file.',
      'check.notJpeg': 'Location is not read for this format. All hidden data is still removed on save.',
      'check.format': 'Format', 'check.png': 'PNG (sharp)', 'check.jpg': 'JPG (small)',
      'check.sizes': 'Sizes to save (pick as many as you like)',
      'check.sizesHint': 'Text, stickers and bubbles are placed again to fit each size.',
      'check.back': 'Back to editing', 'check.save': 'Save', 'check.saving': 'Saving…',
      'check.saveN': 'Save {n} images',
      'done.title': 'Saved',
      'done.files': 'Saved {n} images',
      'done.file': '{name} · {size}',
      'done.clean': 'We checked the saved file again. Hidden data: 0.',
      'done.dirty': 'The saved file still has {n} hidden item(s). Please do not post it.',
      'done.again': 'Start with a new photo', 'done.edit': 'Keep editing',

      'privacy.badge': '0 uploads',
      'privacy.text': 'Your photo never leaves this browser.',
      'privacy.test': 'Test it yourself',
      'privacy.testing': 'Trying to send a request outside…',
      'privacy.blocked': 'Blocked. The security policy stopped the request to an outside address.',
      'privacy.failed': 'The request failed. This also happens when you are offline.',
      'privacy.sent': 'The request went out. The security policy needs checking.',

      'drop.overlay': 'Drop to add the photo',
      'toast.loaded': 'Photo added',
      'err.type': 'Only image files work here. Try a JPG, PNG or WEBP.',
      'err.big': 'Photos larger than 40MB cannot be opened.',
      'err.decode': 'This photo could not be opened. Save it in another format and try again.',
      'err.save': 'Saving failed. Please try again.'
    }
  };
  var lang = 'ko';

  function t(key, vars) {
    var s = (dict[lang] && dict[lang][key]);
    if (s === undefined) s = dict.ko[key];
    if (s === undefined) s = key;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m; });
    return s;
  }
  function apply(root) {
    root = root || document;
    root.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    root.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
      el.getAttribute('data-i18n-attr').split(';').forEach(function (pair) {
        var i = pair.indexOf(':');
        if (i > 0) el.setAttribute(pair.slice(0, i).trim(), t(pair.slice(i + 1).trim()));
      });
    });
  }
  function set(l) { if (dict[l]) lang = l; }
  function get() { return lang; }
  return { t: t, apply: apply, set: set, get: get, dict: dict };
})();
