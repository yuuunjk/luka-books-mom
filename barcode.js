/* =========================================================
   Code 128 바코드 — 외부 라이브러리 없이 순수 JS (r6)
   · 숫자만 & 짝수 자리 → Code 128C (2자리씩 묶어 인코딩)
   · 그 밖(영문·기호·홀수 자리 숫자) → Code 128B (ASCII 32~126)
   · 체크섬 = (Start + Σ 값×자리) mod 103 → 표준 규격 그대로
   · SVG 는 모듈(가장 좁은 바) 폭 단위 좌표로 그리고, 좌우에 quiet zone 10모듈
   ========================================================= */
(function (root) {
  'use strict';

  /* 표준 Code 128 패턴표 — 값 0~105 는 6개 폭(바·스페이스 교대),
     106(Stop)만 7개 폭. 각 폭의 합은 11(Stop 은 13) */
  var PATTERNS = [
    '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
  ];

  var START_A = 103, START_B = 104, START_C = 105, STOP = 106;
  var QUIET = 10;          /* 좌우 조용한 여백(모듈 수) — 표준 최소 10 */

  var DIGITS = /^[0-9]+$/;
  var ASCII_B = /^[\x20-\x7e]+$/;

  /* 카드 번호 정리 — 공백만 지운다(하이픈은 뜻이 있을 수 있어 남긴다) */
  function cleanNumber(v) {
    return String(v == null ? '' : v).replace(/\s+/g, '');
  }

  /* 어떤 규격으로 인코딩할지 — 'C' | 'B' | ''(불가) */
  function pickMode(text) {
    var s = cleanNumber(text);
    if (!s) return '';
    if (DIGITS.test(s) && s.length >= 2 && s.length % 2 === 0) return 'C';
    if (ASCII_B.test(s)) return 'B';
    return '';
  }

  /* 값 배열(Start · 데이터 · 체크섬 · Stop) 만들기 */
  function encode(text) {
    var s = cleanNumber(text);
    var mode = pickMode(s);
    if (!mode) {
      var bad = new Error('unsupported_characters');
      bad.code = 'unsupported_characters';
      throw bad;
    }
    var codes = [];
    if (mode === 'C') {
      codes.push(START_C);
      for (var i = 0; i < s.length; i += 2) codes.push(parseInt(s.substr(i, 2), 10));
    } else {
      codes.push(START_B);
      for (var j = 0; j < s.length; j++) codes.push(s.charCodeAt(j) - 32);
    }
    var sum = codes[0];
    for (var k = 1; k < codes.length; k++) sum += codes[k] * k;
    var check = sum % 103;
    codes.push(check);
    codes.push(STOP);
    return { mode: mode, text: s, codes: codes, check: check };
  }

  /* 패턴 → SVG rect 문자열 (조용한 여백 포함 폭 반환) */
  function build(text) {
    var enc = encode(text);
    var rects = [];
    var x = QUIET;
    for (var i = 0; i < enc.codes.length; i++) {
      var pat = PATTERNS[enc.codes[i]];
      if (!pat) throw new Error('bad_pattern:' + enc.codes[i]);
      var bar = true;
      for (var p = 0; p < pat.length; p++) {
        var w = +pat[p];
        if (bar) rects.push({ x: x, w: w });
        x += w;
        bar = !bar;
      }
    }
    var width = x + QUIET;
    enc.width = width;
    enc.rects = rects;
    enc.modules = width;
    enc.quiet = QUIET;
    return enc;
  }

  /* SVG 문자열 — 높이는 CSS 로 정하고(보존 비율 없이), x 는 모듈 단위 */
  function svg(text, opts) {
    opts = opts || {};
    var enc = build(text);
    var h = opts.height || 100;
    var bars = '';
    for (var i = 0; i < enc.rects.length; i++) {
      var r = enc.rects[i];
      bars += '<rect x="' + r.x + '" y="0" width="' + r.w + '" height="' + h + '"/>';
    }
    return '<svg class="bc-svg" viewBox="0 0 ' + enc.width + ' ' + h + '" preserveAspectRatio="none" ' +
      'shape-rendering="crispEdges" role="img" aria-label="회원증 바코드 ' + escAttr(enc.text) + '" ' +
      'data-mode="' + enc.mode + '" data-len="' + enc.text.length + '">' +
      '<rect class="bc-bg" x="0" y="0" width="' + enc.width + '" height="' + h + '" fill="#FFFFFF"/>' +
      '<g fill="#000000">' + bars + '</g></svg>';
  }

  function escAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* 화면에 읽기 쉽게 — 숫자만이면 4자리씩 끊어 보여 준다 */
  function digitsLabel(text) {
    var s = cleanNumber(text);
    if (!DIGITS.test(s)) return s;
    return s.replace(/(.{4})(?=.)/g, '$1 ');
  }

  root.Code128 = {
    PATTERNS: PATTERNS,
    QUIET: QUIET,
    cleanNumber: cleanNumber,
    pickMode: pickMode,
    encode: encode,
    build: build,
    svg: svg,
    digitsLabel: digitsLabel
  };
})(typeof window !== 'undefined' ? window : globalThis);
