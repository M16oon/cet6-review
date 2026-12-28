/* 六级 · 翻译小窗（阅读 / 写作里随时查词、查句） */
(function () {
  'use strict';
  const A = window.__app;
  if (!A) return;

  const SHOW_ON = { read: 1, write: 1 };
  let built = false;
  let fab = null, win = null, input = null, res = null, goBtn = null;
  let pos = { left: 0, top: 0, dragged: false };
  let busy = false;

  function on() { return A.db.set.trWin !== false; }

  /* ---------- 缓存 ---------- */
  const CACHE_KEY = 'cet6.trcache';
  let mem = null;
  function cache() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; }
    catch (e) { mem = {}; }
    return mem;
  }
  function cacheGet(k) {
    const c = cache()[k];
    if (!c) return null;
    if (Date.now() - c.t > 30 * 86400000) { delete cache()[k]; return null; }
    return c.v;
  }
  function cachePut(k, v) {
    const c = cache();
    c[k] = { v: v, t: Date.now() };
    const ks = Object.keys(c);
    if (ks.length > 300) ks.slice(0, ks.length - 300).forEach(function (x) { delete c[x]; });
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch (e) { }
  }

  /* ---------- DOM ---------- */
  function build() {
    if (built) return;
    built = true;

    fab = document.createElement('button');
    fab.id = 'trFab';
    fab.className = 'tr-tab';
    fab.type = 'button';
    fab.title = '翻译小窗';
    fab.setAttribute('aria-label', '翻译小窗');
    fab.textContent = '翻译';
    fab.onclick = function () {
      if (win && !win.hidden) close();
      else open();
    };
    document.body.appendChild(fab);

    win = document.createElement('div');
    win.id = 'trWin';
    win.className = 'tr-win';
    win.hidden = true;
    win.innerHTML =
      '<div class="tr-head" id="trHead">' +
      '<span class="tr-title">翻译小窗</span>' +
      '<span class="tr-tip">中英互译</span>' +
      '<button class="tr-close" id="trClose" aria-label="关闭">×</button>' +
      '</div>' +
      '<div class="tr-body">' +
      '<div class="tr-row">' +
      '<input id="trInput" class="tr-input" type="text" placeholder="输入英文或中文…" ' +
      'autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">' +
      '<button id="trGo" class="tr-go">翻译</button>' +
      '</div>' +
      '<div class="tr-hint">Enter 翻译 · 拖标题栏可以挪动</div>' +
      '<div class="tr-res" id="trRes"></div>' +
      '</div>';
    document.body.appendChild(win);

    input = win.querySelector('#trInput');
    res = win.querySelector('#trRes');
    goBtn = win.querySelector('#trGo');

    win.querySelector('#trClose').onclick = function (e) { e.stopPropagation(); close(); };
    goBtn.onclick = function () { translate(); };
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); translate(); }
      if (e.key === 'Escape') close();
    });

    bindDrag();
    place();
    keepVisible();
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () {
        if (win && !win.hidden) keepVisible();
      });
    }
    input.addEventListener('focus', function () { setTimeout(keepVisible, 260); });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && win && !win.hidden) close();
    });
  }

  /* 手机上弹出键盘时，把窗口挪到还看得见的地方 */
  function keepVisible() {
    if (!win || win.hidden) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const rect = win.getBoundingClientRect();
    const bottom = vv.offsetTop + vv.height;
    if (rect.bottom > bottom - 4) {
      win.style.bottom = 'auto';
      win.style.top = Math.max(8, bottom - win.offsetHeight - 10) + 'px';
    }
  }

  function place() {
    const h = 0;
    win.style.left = '';
    win.style.top = '';
    win.style.right = '14px';
    win.style.bottom = 'calc(var(--tabbar-h) + var(--safe-b) + 74px)';
  }

  function bindDrag() {
    const head = win.querySelector('#trHead');
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    head.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.tr-close')) return;
      const r = win.getBoundingClientRect();
      dragging = true;
      sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
      win.style.right = 'auto';
      win.style.bottom = 'auto';
      win.style.left = ox + 'px';
      win.style.top = oy + 'px';
      win.classList.add('dragging');
      try { head.setPointerCapture(e.pointerId); } catch (err) { }
      e.preventDefault();
    });
    head.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      const w = win.offsetWidth, h = win.offsetHeight;
      let l = ox + (e.clientX - sx);
      let t = oy + (e.clientY - sy);
      l = Math.max(6, Math.min(window.innerWidth - w - 6, l));
      t = Math.max(44, Math.min(window.innerHeight - h - 70, t));
      win.style.left = l + 'px';
      win.style.top = t + 'px';
      pos.dragged = true;
    });
    function end(e) {
      if (!dragging) return;
      dragging = false;
      win.classList.remove('dragging');
      try { head.releasePointerCapture(e.pointerId); } catch (err) { }
    }
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }

  /* ---------- 显隐 ---------- */
  function allowed() {
    const active = document.querySelector('.screen.active');
    const name = active ? active.id.replace('screen-', '') : '';
    return on() && !!SHOW_ON[name];
  }

  function sync() {
    build();
    const show = allowed();
    if (!show && win) win.hidden = true;
    fab.hidden = !show || (win && !win.hidden);
  }

  function open() {
    if (!on()) return;
    build();
    win.hidden = false;
    fab.hidden = true;
    if (window.__lookup) window.__lookup.close();
    const sel = String(window.getSelection ? window.getSelection() : '').trim().slice(0, 200);
    if (sel && /[A-Za-z\u4e00-\u9fff]/.test(sel)) input.value = sel;
    setTimeout(function () { input.focus(); keepVisible(); }, 60);
  }

  function close() {
    if (!win) return;
    win.hidden = true;
    fab.hidden = !allowed();
  }

  function decodeEntities(s) {
    const d = document.createElement('textarea');
    d.innerHTML = String(s || '');
    return d.value;
  }

  /* ---------- 翻译 ---------- */
  function esc(s) { return A.esc(s); }

  function chinese(s) { return /[\u4e00-\u9fff]/.test(s); }

  function setRes(html) { res.innerHTML = html; }

  function loading() {
    setRes('<div class="tr-loading">正在翻译…</div>');
  }

  function showResult(o) {
    let html = '';
    if (o.word) {
      html += '<div class="tr-word">' + esc(o.word) + '</div>';
      if (o.phon) html += '<div class="tr-phon">/' + esc(o.phon) + '/</div>';
    } else {
      html += '<div class="tr-src">' + esc(o.q) + '</div>';
    }
    if (o.lines && o.lines.length) {
      html += '<div class="tr-lines">' + o.lines.map(function (l) {
        return '<div class="tr-line">' + esc(l) + '</div>';
      }).join('') + '</div>';
    }
    if (o.tr) html += '<div class="tr-tr"><span class="tr-tag">译</span>' + esc(o.tr) + '</div>';
    if (o.note) html += '<div class="tr-note">' + esc(o.note) + '</div>';
    if (!o.lines.length && !o.tr) html += '<div class="tr-note">没查到这个，换个词试试</div>';
    if (o.word) {
      html += '<div class="tr-acts"><button id="trPlay">🔊 发音</button></div>';
    }
    setRes(html);
    const play = document.getElementById('trPlay');
    if (play) play.onclick = function () { A.speak(o.word); };
  }

  function localDict(q) {
    const w = String(q).trim().toLowerCase().replace(/^[^a-z]+|[^a-z']+$/g, '');
    if (!w || w.indexOf(' ') >= 0) return null;
    const d = A.INFO.get(w);
    if (!d) return null;
    return { word: d[0], phon: d[1] || '', lines: d[2] || [] };
  }

  function fetchJson(url, ms) {
    const ctrl = window.AbortController ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) { } }, ms || 12000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) {
      if (timer) clearTimeout(timer);
      throw e;
    });
  }

  function dictLookup(word) {
    return fetchJson('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word.toLowerCase()), 12000)
      .then(function (j) {
        const arr = Array.isArray(j) ? j : [];
        const entry = arr[0] || {};
        const out = [];
        (entry.meanings || []).slice(0, 2).forEach(function (m) {
          (m.definitions || []).slice(0, 2).forEach(function (d) {
            if (d.definition) out.push((m.partOfSpeech ? '[' + m.partOfSpeech + '] ' : '') + d.definition);
          });
        });
        return out.slice(0, 3);
      }).catch(function () { return []; });
  }

  function mmTranslate(q, to) {
    const pair = to === 'zh' ? 'en|zh-CN' : 'zh-CN|en';
    const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q) +
      '&langpair=' + encodeURIComponent(pair);
    return fetchJson(url, 12000).then(function (j) {
      const st = String(((j || {}).responseStatus) || '');
      const t = (((j || {}).responseData) || {}).translatedText || '';
      if (st !== '200' || !t) throw new Error('no result');
      return decodeEntities(String(t)).trim();
    });
  }

  function translate() {
    if (busy) return;
    const q = String(input.value || '').trim();
    if (!q) { input.focus(); return; }
    if (q.length > 300) { A.toast('太长了，一次最多 300 个字符'); return; }
    const to = chinese(q) ? 'en' : 'zh';
    const key = to + '|' + q.toLowerCase();
    const hit = cacheGet(key);
    if (hit) { showResult(hit); return; }

    busy = true;
    goBtn.disabled = true;
    loading();

    const oneWord = /^[A-Za-z][A-Za-z'\-]*$/.test(q) ? q : '';
    const word = to === 'zh' ? localDict(q) : null;

    const mm = mmTranslate(q, to).then(function (v) { return v; }, function () { return ''; });
    const dd = oneWord ? dictLookup(oneWord) : Promise.resolve([]);

    Promise.all([mm, dd]).then(function (arr) {
      const tr = arr[0] || '';
      const explains = arr[1] || [];
      const lines = explains.length ? explains : (word ? word.lines : []);
      if (!tr && !lines.length) {
        setRes('<div class="tr-note">在线翻译没连上。词库里的词可以直接点文章里的单词查。</div>');
        return;
      }
      const o = {
        q: q,
        word: word ? word.word : oneWord,
        phon: word ? word.phon : '',
        lines: lines,
        tr: tr,
        note: tr && lines.length ? '在线词典 + 在线翻译'
          : (tr ? '在线翻译 · MyMemory' : '在线词典')
      };
      cachePut(key, o);
      showResult(o);
    }).then(function () {
      busy = false;
      goBtn.disabled = false;
    }, function () {
      busy = false;
      goBtn.disabled = false;
    });
  }

  window.__trwin = {
    onScreen: sync,
    refresh: sync,
    open: open,
    close: close,
    translate: translate
  };

  /* 页面切回来时也要跟着显隐 */
  sync();
})();
