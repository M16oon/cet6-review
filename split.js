/* 六级 · 左右分屏 / 题目浮层（中间那条可以拖着调） */
(function () {
  'use strict';
  const A = window.__app;
  if (!A) return;

  /* 位置：22%~86%，太窄了字会挤成一列 */
  const MIN = 22, MAX = 86;

  function st() {
    const s = A.db.set;
    if (!s.split || typeof s.split !== 'object') s.split = {};
    if (typeof s.split.pct !== 'number' || !(s.split.pct >= MIN && s.split.pct <= MAX)) {
      s.split.pct = 52;
    }
    if (s.split.mode !== 'over') s.split.mode = 'side';
    return s.split;
  }

  function narrow() {
    return window.innerWidth < 760;
  }

  /* 第一次进来按屏幕宽窄选默认：手机上是浮层，电脑上左右并排 */
  function init() {
    if (A.db.set.splitInit) return;
    const s = st();
    s.mode = narrow() ? 'over' : 'side';
    s.pct = narrow() ? 58 : 52;
    A.db.set.splitInit = 1;
    A.save();
  }

  function header(cfg) {
    cfg = cfg || {};
    return '<div class="split-hd">' +
      '<span class="split-t">' + (cfg.title || '') + '</span>' +
      '<span class="split-sub">' + (cfg.sub || '') + '</span>' +
      (cfg.btn || '') +
      '</div>';
  }

  function html(cfg) {
    init();
    const s = st();
    return '<div class="split" data-mode="' + s.mode + '" style="--sp:' + s.pct + '">' +
      '<div class="split-a">' + header(cfg.a) +
      '<div class="split-bd" data-pane="a">' + (cfg.a.html || '') + '</div></div>' +
      '<div class="split-bar" role="separator" aria-label="拖动调整"><i></i></div>' +
      '<div class="split-b">' + header(cfg.b) +
      '<div class="split-bd" data-pane="b">' + (cfg.b.html || '') + '</div></div>' +
      '</div>';
  }

  function modeLabel(mode) {
    return mode === 'side' ? '⇄ 浮层' : '⇄ 并排';
  }

  /* 拖完 / 切完再落盘 */
  function mount(scope, cfg) {
    const box = (scope || document).querySelector('.split');
    if (!box) return;
    const s = st();
    const bar = box.querySelector('.split-bar');
    const btn = box.querySelector('.split-mode-btn');

    if (btn) {
      btn.textContent = modeLabel(s.mode);
      btn.onclick = function () {
        s.mode = s.mode === 'side' ? 'over' : 'side';
        box.dataset.mode = s.mode;
        if (s.mode === 'over' && s.pct < 48) s.pct = 62;
        if (s.mode === 'side' && s.pct > 78) s.pct = 52;
        box.style.setProperty('--sp', s.pct);
        btn.textContent = modeLabel(s.mode);
        A.save();
      };
    }

    if (!bar) return;

    let drag = false;

    function setPct(p) {
      p = Math.max(MIN, Math.min(MAX, p));
      s.pct = Math.round(p);
      box.style.setProperty('--sp', s.pct);
    }

    function at(ev) {
      const r = box.getBoundingClientRect();
      if (s.mode === 'over') return (r.bottom - ev.clientY) / r.height * 100;
      return (ev.clientX - r.left) / r.width * 100;
    }

    bar.addEventListener('pointerdown', function (ev) {
      drag = true;
      box.classList.add('dragging');
      try { bar.setPointerCapture(ev.pointerId); } catch (e) { }
      ev.preventDefault();
    });
    bar.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      setPct(at(ev));
      ev.preventDefault();
    });
    function end(ev) {
      if (!drag) return;
      drag = false;
      box.classList.remove('dragging');
      try { bar.releasePointerCapture(ev.pointerId); } catch (e) { }
      A.saveSoon();
    }
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);

    /* 双击回中 */
    bar.addEventListener('dblclick', function () {
      setPct(s.mode === 'over' ? 62 : 52);
      A.saveSoon();
    });
  }

  window.__split = { html: html, mount: mount, pct: function () { return st().pct; } };
})();
