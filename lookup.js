/* 六级 · 点词查义（听力原文 / 写作范文 / 题目里的任意英文单词） */
(function () {
  'use strict';
  const A = window.__app;
  if (!A) return;
  const esc = A.esc;

  /* 哪些区域里的单词可以点 */
  const SEL = [
    '.ly-line',        // 听力原文
    '.rd-passage',     // 阅读文章
    '.rd-stem',        // 阅读题干
    '.tw-prompt-en',   // 写作题目
    '.tw-essay-en',    // 参考范文
    '.tw-ans-en',      // 翻译参考译文
    '.tw-sent',        // 翻译填词句子
    '.qz-prompt',      // 测试题干
    '.ex-en',          // 卡片例句
    '.real-text'       // 卡片真题句
  ].join(',');

  /* 词库索引（小写 -> 原词） */
  const LOWER = new Map();
  A.INFO.forEach(function (d, w) { LOWER.set(w.toLowerCase(), w); });

  const STEMS = [
    [/ies$/, ['y']],
    [/ves$/, ['f', 'fe']],
    [/es$/, ['']],
    [/s$/, ['']],
    [/ied$/, ['y']],
    [/ed$/, ['', 'e']],
    [/ing$/, ['', 'e']],
    [/ly$/, ['']],
    [/er$/, ['', 'e']],
    [/est$/, ['', 'e']]
  ];

  // 词形还原：先原形，再试几条常见后缀
  function localWord(k) {
    if (LOWER.has(k)) return { word: LOWER.get(k), stem: false };
    for (let i = 0; i < STEMS.length; i++) {
      const re = STEMS[i][0], subs = STEMS[i][1];
      if (!re.test(k)) continue;
      for (let j = 0; j < subs.length; j++) {
        const base = k.replace(re, subs[j]);
        if (base.length > 2 && LOWER.has(base)) return { word: LOWER.get(base), stem: true };
        if (base.length > 2 && (base + 'e') !== k && LOWER.has(base + 'e')) return { word: LOWER.get(base + 'e'), stem: true };
      }
    }
    // 双写辅音：stopped -> stop
    const dbl = k.replace(/([bcdfglmnprst])\1(ed|ing|er|est)$/, '$1');
    if (dbl !== k && LOWER.has(dbl)) return { word: LOWER.get(dbl), stem: true };
    return null;
  }

  /* 从点击位置取单词 */
  function wordAt(x, y) {
    let range = null;
    try {
      if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(x, y);
      else if (document.webkitCaretRangeFromPoint) range = document.webkitCaretRangeFromPoint(x, y);
      else if (document.caretPositionFromPoint) {
        const p = document.caretPositionFromPoint(x, y);
        if (p) { range = document.createRange(); range.setStart(p.offsetNode, p.offset); range.collapse(true); }
      }
    } catch (e) { return ''; }
    if (!range || !range.startContainer || range.startContainer.nodeType !== 3) return '';
    const text = range.startContainer.data;
    let i = Math.min(range.startOffset, text.length);
    const isWord = function (c) { return c && /[A-Za-z'\-]/.test(c); };
    if (!isWord(text[i]) && !isWord(text[i - 1])) return '';
    if (!isWord(text[i])) i--;
    let s = i, e = i + 1;
    while (s > 0 && isWord(text[s - 1])) s--;
    while (e < text.length && isWord(text[e])) e++;
    let w = text.slice(s, e).replace(/^['\-]+/, '').replace(/['\-]+$/, '');
    w = w.replace(/'s$/i, '');   // China's -> China
    if (!w || w.length < 2) return '';
    return w;
  }

  /* ---------------- 弹层 ---------------- */
  let mask = null;

  function close() {
    if (!mask) return;
    const el = mask;
    mask = null;
    el.classList.remove('on');
    setTimeout(function () { el.remove(); }, 300);
  }

  function openShell(word) {
    close();
    const el = document.createElement('div');
    el.className = 'sheet-mask lk-mask';
    el.innerHTML =
      '<div class="sheet lk-sheet">' +
      '<div class="sheet-drag"></div>' +
      '<div class="lk-top"><div class="sheet-word" id="lkWord">' + esc(word) + '</div>' +
      '<button class="lk-play" id="lkPlay" aria-label="发音">🔊</button></div>' +
      '<div class="sheet-phon" id="lkPhon"></div>' +
      '<div class="sheet-mean" id="lkMean"></div>' +
      '<div class="lk-extra" id="lkExtra"></div>' +
      '<div class="sheet-actions" id="lkActs"></div>' +
      '</div>';
    document.body.appendChild(el);
    mask = el;
    requestAnimationFrame(function () { el.classList.add('on'); });
    el.addEventListener('click', function (e) {
      if (e.target === el) close();
    });
    el.querySelector('#lkPlay').onclick = function () { A.speak(word); };
    return el;
  }

  function actsHtml(word, isLocal) {
    let html = '';
    if (isLocal) html += '<button data-a="mark">标记不认识</button>';
    html += '<button data-a="youdao">有道网页</button>';
    return html;
  }

  function bindActs(el, word, isLocal) {
    const acts = el.querySelector('#lkActs');
    if (!acts) return;
    acts.innerHTML = actsHtml(word, isLocal);
    acts.querySelectorAll('button').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.a === 'mark') {
          const st = A.db.st[word];
          const rec = st || (A.db.st[word] = { e: 2.5, i: 0, r: 0, l: 0, due: 0, s: 'learn' });
          if (rec.s === 'new') { rec.s = 'learn'; rec.due = Date.now(); }
          rec.c = 'unknown';
          A.save();
          b.textContent = '已标记';
          b.disabled = true;
          A.toast('「' + word + '」已放进不认识词库');
        } else if (b.dataset.a === 'youdao') {
          window.open('https://dict.youdao.com/result?word=' + encodeURIComponent(word) + '&lang=en', '_blank');
        }
      };
    });
  }

  function showLocal(hit, shown) {
    const el = openShell(shown);
    const d = A.INFO.get(hit.word);
    el.querySelector('#lkWord').textContent = shown;
    el.querySelector('#lkPhon').textContent = d[1] ? '/' + d[1] + '/' : '';
    const senses = d[2].map(function (s) {
      const m = s.match(/^([a-z]+\.)\s*(.*)$/);
      return '<div class="sense">' + (m ? '<span class="pos">' + esc(m[1]) + '</span>' + esc(m[2]) : esc(s)) + '</div>';
    }).join('');
    const note = hit.stem ? '<div class="lk-note">词形变化，原形 <b>' + esc(hit.word) + '</b></div>' : '';
    el.querySelector('#lkMean').innerHTML = note + senses;
    el.querySelector('#lkExtra').innerHTML = extraHtml(hit.word);
    bindActs(el, hit.word, true);
  }

  function extraHtml(word) {
    const ex = (window.EXAMPLES || {})[word];
    const r = (window.REAL || {})[word];
    let extra = '';
    if (ex && ex[0]) {
      extra += '<div class="ex-block"><div class="ex-en">' + esc(ex[0]) + '</div>' +
        (ex[1] ? '<div class="ex-cn">' + esc(ex[1]) + '</div>' : '') + '</div>';
    }
    if (r && r[0]) {
      extra += '<div class="real-box"><div class="real-label">真题 · ' + esc(r[1]) + '</div>' +
        '<div class="real-text">' + esc(r[0]) + '</div>' +
        (r[2] ? '<div class="real-cn">' + esc(r[2]) + '</div>' : '') + '</div>';
    }
    return extra;
  }

  function showRemote(word) {
    const el = openShell(word);
    const meanEl = el.querySelector('#lkMean');
    meanEl.innerHTML = '<div class="lk-loading">词库里没有，正在查在线词典…</div>';
    bindActs(el, word, false);
    fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word.toLowerCase()))
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        const arr = Array.isArray(j) ? j : [];
        const entry = arr[0] || {};
        const lines = [];
        (entry.meanings || []).slice(0, 2).forEach(function (m) {
          (m.definitions || []).slice(0, 2).forEach(function (d) {
            if (d.definition) lines.push((m.partOfSpeech ? '[' + m.partOfSpeech + '] ' : '') + d.definition);
          });
        });
        if (!lines.length) throw new Error('empty');
        meanEl.innerHTML =
          '<div class="lk-src">在线词典 · 词库未收录</div>' +
          lines.map(function (l) { return '<div class="sense">' + esc(l) + '</div>'; }).join('');
      })
      .catch(function () {
        meanEl.innerHTML = '<div class="lk-src">在线词典也没查到</div>' +
          '<div class="sense">点下面「有道网页」可以直接去查这个词。</div>';
      });
  }

  function lookup(raw) {
    const k = raw.toLowerCase();
    const hit = localWord(k);
    if (hit) {
      if (!window.EXAMPLES) {
        A.ensureExamples(function () {
          const box = document.getElementById('lkExtra');
          if (mask && box) box.innerHTML = extraHtml(hit.word);
        });
      }
      showLocal(hit, raw);
      return;
    }
    showRemote(raw);
  }

  /* 点词 */
  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;
    if (A.db.set.tapLookup === false) return;
    if (e.target.closest('button,input,textarea,a,select,.tw-blank,.lk-sheet')) return;
    const host = e.target.closest(SEL);
    if (!host) return;
    const w = wordAt(e.clientX, e.clientY);
    if (!w) return;
    e.stopPropagation();
    lookup(w);
  }, true);

  window.__lookup = { show: lookup, close: close };
})();
