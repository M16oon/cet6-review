/* 六级 · 翻译 / 写作（真题段落翻译逐句练 + 写作范文） */
(function () {
  'use strict';
  const A = window.__app;
  if (!A) return;
  const esc = A.esc;
  const $ = function (s) { return document.querySelector(s); };
  const $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  const root = document.getElementById('twScroll');
  const titleEl = document.getElementById('twTitle');
  const segEl = document.getElementById('twSeg');

  let loading = false, failed = false;
  const view = { tab: 'tr', mode: 'list', key: '' };

  function paras(t) {
    return String(t || '').split(/\n{2,}/).map(function (p) {
      return '<p>' + esc(p.replace(/\n/g, ' ')) + '</p>';
    }).join('');
  }

  /* ---------------- 数据 ---------------- */
  function data() { return window.TRANSWRITE || null; }

  function ensure(cb) {
    if (data() || failed) { cb(); return; }
    if (loading) { setTimeout(function () { ensure(cb); }, 200); return; }
    loading = true;
    const done = function (ok) { loading = false; if (!ok) failed = true; cb(); };
    if (window.__offline) {
      window.__offline.loadScript('transwrite', 'transwrite.js')
        .then(function () { done(true); }).catch(function () { done(false); });
      return;
    }
    const s = document.createElement('script');
    s.src = 'transwrite.js';
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }

  function trList() { return (data() || {}).tr || []; }
  function wrList() { return (data() || {}).wr || []; }
  function findTr(k) { return trList().filter(function (x) { return x.k === k; })[0]; }
  function findWr(k) { return wrList().filter(function (x) { return x.k === k; })[0]; }

  function dbx() { return A.db; }
  function saveTw() {
    const d = dbx();
    if (!d.tw) d.tw = { k: '', i: 0 };
    A.save();
  }
  function twPos() {
    const d = dbx();
    if (!d.tw || typeof d.tw !== 'object') d.tw = { k: '', i: 0 };
    return d.tw;
  }
  function doneMap() {
    const d = dbx();
    if (!d.twD || typeof d.twD !== 'object') d.twD = {};
    return d.twD;
  }
  function markDone(k, i) {
    const m = doneMap();
    if (!m[k]) m[k] = {};
    m[k][i] = 1;
    A.saveSoon();
  }
  function doneCount(k) { return Object.keys(doneMap()[k] || {}).length; }

  function paperLabel(it) {
    return it.y + ' 年 ' + it.m + ' 月 · 第 ' + (it.n || 1) + ' 套';
  }

  /* ---------------- 渲染入口 ---------------- */
  function render() {
    if (view.tab === 'hot') {
      root.className = 'tw-scroll';
      segEl.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('on', b.dataset.tab === view.tab);
      });
      titleEl.textContent = '热词';
      renderHot();
      return;
    }
    if (!data() && !failed) {
      root.className = 'tw-scroll';
      root.innerHTML = '<div class="empty"><span class="big">⏳</span>正在加载翻译/写作题库…</div>';
      ensure(render);
      return;
    }
    if (failed) {
      root.className = 'tw-scroll';
      root.innerHTML = '<div class="empty"><span class="big">📄</span>题库没加载出来，检查一下网络再进来。</div>';
      return;
    }
    segEl.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === view.tab);
    });
    if (view.mode !== 'detail') root.className = 'tw-scroll';
    titleEl.textContent = view.mode === 'detail'
      ? (view.tab === 'tr' ? '段落翻译' : '写作')
      : (view.tab === 'tr' ? '翻译' : '写作');
    if (view.mode === 'detail') {
      if (view.tab === 'tr') renderTrDetail(); else renderWrDetail();
    } else {
      if (view.tab === 'tr') renderTrList(); else renderWrList();
    }
  }

  /* ---------------- 列表 ---------------- */
  function listHtml(items, kind) {
    const byYear = {};
    items.forEach(function (x) { (byYear[x.y] = byYear[x.y] || []).push(x); });
    const years = Object.keys(byYear).sort(function (a, b) { return b - a; });
    let html = '';
    years.forEach(function (y) {
      html += '<div class="tw-year">' + y + ' 年</div>';
      byYear[y].forEach(function (x) {
        const n = kind === 'tr' ? x.cn.length : 0;
        const dn = kind === 'tr' ? doneCount(x.k) : 0;
        html += '<div class="tw-card" data-k="' + esc(x.k) + '">' +
          '<div class="tw-card-main">' +
          '<div class="tw-card-t">' + paperLabel(x) + '</div>' +
          '<div class="tw-card-s">' +
          (kind === 'tr'
            ? '<span>' + n + ' 句 · 汉译英</span>'
            : '<span>' + (x.h || '写作 · 150–200 词') + '</span>') +
          (dn ? '<span class="tw-badge">已练 ' + dn + '/' + n + '</span>' : '') +
          '</div></div><div class="tw-go">›</div></div>';
      });
    });
    return html;
  }

  function renderTrList() {
    const list = trList();
    root.innerHTML =
      '<p class="qz-lead">六级 Part IV 段落翻译：每套一句一句过。先看中文自己写英文，再对参考译文；「填词」模式把关键实词挖空，用词库里的词补回去。</p>' +
      '<div class="tw-toolbar">' +
      '<span class="tw-tool-t">共 ' + list.length + ' 套 · ' + trList().reduce(function (a, b) { return a + b.cn.length; }, 0) + ' 句</span>' +
      '<button class="tw-mode-btn" id="twModeSwitch">' + (twMode() === 'blank' ? '切换到逐句翻译' : '切换到填词模式') + '</button>' +
      '</div>' +
      listHtml(list, 'tr');
    const sw = document.getElementById('twModeSwitch');
    if (sw) sw.onclick = function () {
      A.db.set.twMode = twMode() === 'blank' ? 'sent' : 'blank';
      A.save();
      render();
    };
    bindCards();
  }

  function renderWrList() {
    const list = wrList();
    root.innerHTML =
      '<p class="qz-lead">六级 Part I 写作：先自己按题目写一遍，再看满分范文、中文译文和逐段点评。题目按最新在前面排。</p>' +
      listHtml(list, 'wr');
    bindCards();
  }

  function bindCards() {
    root.querySelectorAll('.tw-card').forEach(function (el) {
      el.onclick = function () {
        view.mode = 'detail';
        view.key = el.dataset.k;
        twPos();
        if (view.tab === 'tr') {
          const it = findTr(view.key);
          const p = twPos();
          p.k = view.key;
          if (!p.i || p.i >= (it ? it.cn.length : 0)) p.i = 0;
          saveTw();
        }
        root.scrollTop = 0;
        render();
      };
    });
  }

  function twMode() { return A.db.set.twMode === 'blank' ? 'blank' : 'sent'; }

  /* ---------------- 翻译详情 ---------------- */
  function topBar(extra) {
    return '<div class="tw-top">' +
      '<button class="tw-back" id="twBack">‹ 返回</button>' +
      '<span class="tw-top-r">' + (extra || '') + '</span></div>';
  }

  function bindBack() {
    const b = document.getElementById('twBack');
    if (b) b.onclick = function () {
      view.mode = 'list';
      view.key = '';
      root.scrollTop = 0;
      render();
    };
  }

  function renderTrDetail() {
    const it = findTr(view.key);
    if (!it) { view.mode = 'list'; render(); return; }
    const p = twPos();
    let i = Math.max(0, Math.min(it.cn.length - 1, Number(p.i) || 0));
    p.i = i;
    const total = it.cn.length;
    const mode = twMode();
    const doneN = doneCount(it.k);

    const body = mode === 'blank' ? blankHtml(it, i) : sentHtml(it, i);

    root.className = 'tw-scroll detail';
    root.innerHTML =
      '<div class="tw-detail-top">' +
      topBar(paperLabel(it)) +
      '<div class="tw-prog"><div class="bar"><i style="width:' + Math.round((i + 1) / total * 100) + '%"></i></div>' +
      '<span>第 ' + (i + 1) + ' / ' + total + ' 句 · 已练 ' + doneN + '</span></div>' +
      '<div class="tw-modebar">' +
      '<button class="tw-mode' + (mode === 'sent' ? ' on' : '') + '" data-m="sent">逐句翻译</button>' +
      '<button class="tw-mode' + (mode === 'blank' ? ' on' : '') + '" data-m="blank">填词</button>' +
      '<button class="tw-mode tw-skip" id="twSkip">跳过这句 ›</button>' +
      '</div></div>' +
      window.__split.html({
        a: {
          title: '中文原文',
          sub: total + ' 句',
          html: '<div class="tw-sent-list">' + it.cn.map(function (s, k) {
            return '<button class="tw-sent-item' + (k === i ? ' on' : '') + '" data-i="' + k + '">' +
              '<b>' + (k + 1) + '</b><span>' + esc(s) + '</span></button>';
          }).join('') + '</div>'
        },
        b: {
          title: mode === 'blank' ? '填词' : '你的译文',
          sub: '第 ' + (i + 1) + ' 句',
          btn: '<button class="split-btn split-mode-btn">⇄ 浮层</button>',
          html: '<div class="tw-pager">' +
            '<button id="twPrev"' + (i === 0 ? ' disabled' : '') + '>‹ 上一句</button>' +
            '<button id="twNext">' + (i === total - 1 ? '换下一套 ›' : '下一句 ›') + '</button>' +
            '</div>' + body
        }
      });
    window.__split.mount(root);

    bindBack();
    root.querySelectorAll('.tw-sent-item').forEach(function (b) {
      b.onclick = function () {
        const k = Number(b.dataset.i);
        if (k === p.i) return;
        p.i = k;
        saveTw();
        root.scrollTop = 0;
        render();
      };
    });
    root.querySelectorAll('.tw-mode[data-m]').forEach(function (b) {
      b.onclick = function () {
        A.db.set.twMode = b.dataset.m;
        A.save();
        render();
      };
    });

    if (mode === 'blank') bindBlank(it, i);
    else bindSent(it, i);

    const prev = document.getElementById('twPrev');
    if (prev) prev.onclick = function () {
      if (p.i > 0) { p.i--; saveTw(); root.scrollTop = 0; render(); }
    };
    const next = document.getElementById('twNext');
    if (next) next.onclick = function () { goNextSentence(it); };
    const skip = document.getElementById('twSkip');
    if (skip) skip.onclick = function () { goNextSentence(it, true); };
  }

  function goNextSentence(it, skip) {
    const p = twPos();
    if (p.i < it.cn.length - 1) {
      p.i++;
      saveTw();
      root.scrollTop = 0;
      render();
      return;
    }
    // 最后一句：跳到下一套（更早的一套）
    const list = trList();
    const idx = list.findIndex(function (x) { return x.k === it.k; });
    const nx = list[idx + 1];
    if (!nx) { A.toast('这一整套已经练完了，最早的一套到头了'); return; }
    if (!skip) A.toast('这一套练完了，换下一套');
    twPos().k = nx.k;
    twPos().i = 0;
    view.key = nx.k;
    saveTw();
    root.scrollTop = 0;
    render();
  }

  function sentHtml(it, i) {
    return '<div class="tw-cn">' + esc(it.cn[i]) + '</div>' +
      '<textarea class="tw-input" id="twInput" rows="4" placeholder="在这里写你的英文翻译…" ' +
      'autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>' +
      '<div class="tw-actions">' +
      '<button class="tw-primary" id="twShow">看参考译文</button>' +
      '</div>' +
      '<div class="tw-answer" id="twAnswer" hidden></div>';
  }

  function bindSent(it, i) {
    const btn = document.getElementById('twShow');
    const box = document.getElementById('twAnswer');
    if (!btn) return;
    btn.onclick = function () {
      if (btn.dataset.done) { goNextSentence(it); return; }
      box.hidden = false;
      box.innerHTML =
        '<div class="tw-ans-label">参考译文</div>' +
        '<div class="tw-ans-en">' + esc(it.en[i]) + '</div>' +
        '<div class="tw-ans-tip">对照一下：主干、时态、专有名词有没有对上。翻译没有唯一答案，意思对、句子通就算过。</div>';
      markDone(it.k, i);
      btn.dataset.done = '1';
      btn.textContent = '下一句 ›';
      setTimeout(function () { try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { } }, 60);
    };
  }

  /* ---------------- 填词 ---------------- */
  const STOP = {};
  ('the a an of in on at to for with by from as is are was were be been being that this these those it its their his her ' +
    'they he she we you i our your my me him them us and or but if while when which who whom whose what how why where ' +
    'not no nor so than then there here also very more most much many some any all both each other such only own same ' +
    'into about after before over under between during without within through because although though however therefore')
    .split(/\s+/).forEach(function (w) { STOP[w] = 1; });

  function blankTokens(sentence) {
    const re = /[A-Za-z][A-Za-z'\-]*/g;
    const toks = [];
    let m;
    while ((m = re.exec(sentence)) !== null) toks.push({ w: m[0], at: m.index });
    const cands = toks.filter(function (t) {
      const lw = t.w.toLowerCase();
      return t.w.length >= 4 && !STOP[lw] && t.at > 0;
    });
    // 去重，长的优先
    const seen = {};
    const uniq = [];
    cands.forEach(function (t) {
      const lw = t.w.toLowerCase();
      if (seen[lw]) return;
      seen[lw] = 1;
      uniq.push(t);
    });
    for (let i = uniq.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = uniq[i]; uniq[i] = uniq[j]; uniq[j] = t;
    }
    uniq.sort(function (a, b) { return b.w.length - a.w.length; });
    return uniq.slice(0, Math.min(3, Math.max(2, Math.round(sentence.split(' ').length / 9))));
  }

  let blankState = null;

  function blankHtml(it, i) {
    const sent = it.en[i];
    const picks = blankTokens(sent);
    if (!picks.length) {
      return '<div class="tw-cn">' + esc(it.cn[i]) + '</div>' +
        '<div class="tw-ans-en">' + esc(sent) + '</div>' +
        '<div class="tw-ans-tip">这句没法挖空，切回「逐句翻译」练吧。</div>';
    }
    picks.sort(function (a, b) { return a.at - b.at; });
    let html = '';
    let cur = 0;
    picks.forEach(function (t, k) {
      html += esc(sent.slice(cur, t.at));
      html += '<span class="tw-blank" data-k="' + k + '" data-a="' + esc(t.w) + '">\u00a0</span>';
      cur = t.at + t.w.length;
    });
    html += esc(sent.slice(cur));

    // 干扰词：从本段其它句子里挑不在本句的词
    const inSent = {};
    (sent.match(/[A-Za-z][A-Za-z'\-]*/g) || []).forEach(function (w) { inSent[w.toLowerCase()] = 1; });
    const pool = {};
    it.en.forEach(function (s) {
      (s.match(/[A-Za-z][A-Za-z'\-]*/g) || []).forEach(function (w) {
        const lw = w.toLowerCase();
        if (w.length >= 4 && !STOP[lw] && !inSent[lw]) pool[w] = 1;
      });
    });
    let extras = Object.keys(pool);
    for (let i2 = extras.length - 1; i2 > 0; i2--) {
      const j = Math.floor(Math.random() * (i2 + 1));
      const t = extras[i2]; extras[i2] = extras[j]; extras[j] = t;
    }
    extras = extras.slice(0, 2);
    const bank = picks.map(function (t) { return t.w; }).concat(extras);
    for (let i2 = bank.length - 1; i2 > 0; i2--) {
      const j = Math.floor(Math.random() * (i2 + 1));
      const t = bank[i2]; bank[i2] = bank[j]; bank[j] = t;
    }
    blankState = { picks: picks, bank: bank, filled: {} };

    return '<div class="tw-cn">' + esc(it.cn[i]) + '</div>' +
      '<div class="tw-sent" id="twSent">' + html + '</div>' +
      '<div class="tw-bank" id="twBank">' +
      bank.map(function (w, k) { return '<button class="tw-chip" data-w="' + esc(w) + '">' + esc(w) + '</button>'; }).join('') +
      '</div>' +
      '<div class="tw-actions">' +
      '<button class="tw-primary" id="twCheck">核对</button>' +
      '<button class="tw-ghost" id="twReveal">看答案</button>' +
      '</div>' +
      '<div class="tw-result" id="twResult"></div>';
  }

  function bindBlank(it, i) {
    const box = document.getElementById('twSent');
    const bank = document.getElementById('twBank');
    if (!box || !bank || !blankState) return;
    const st = blankState;

    function paint() {
      box.querySelectorAll('.tw-blank').forEach(function (sp) {
        const k = Number(sp.dataset.k);
        const v = st.filled[k];
        sp.textContent = v || '\u00a0';
        sp.classList.toggle('on', !!v);
      });
      bank.querySelectorAll('.tw-chip').forEach(function (b) {
        b.classList.toggle('used', Object.keys(st.filled).some(function (k) { return st.filled[k] === b.dataset.w; }));
      });
    }

    function nextEmpty() {
      for (let k = 0; k < st.picks.length; k++) if (!st.filled[k]) return k;
      return -1;
    }

    bank.querySelectorAll('.tw-chip').forEach(function (b) {
      b.onclick = function () {
        const w = b.dataset.w;
        const at = Object.keys(st.filled).filter(function (k) { return st.filled[k] === w; })[0];
        if (at != null) { delete st.filled[at]; paint(); return; }
        const k = nextEmpty();
        if (k < 0) { A.toast('空格已经填满了，点已填的空格可以清掉'); return; }
        st.filled[k] = w;
        paint();
      };
    });

    box.querySelectorAll('.tw-blank').forEach(function (sp) {
      sp.onclick = function () {
        const k = Number(sp.dataset.k);
        if (st.filled[k]) { delete st.filled[k]; paint(); }
      };
    });

    const check = document.getElementById('twCheck');
    if (check) check.onclick = function () {
      let ok = 0;
      box.querySelectorAll('.tw-blank').forEach(function (sp) {
        const k = Number(sp.dataset.k);
        const right = (sp.dataset.a || '').toLowerCase();
        const mine = (st.filled[k] || '').toLowerCase();
        sp.classList.remove('ok', 'bad');
        if (mine && mine === right) { sp.classList.add('ok'); ok++; }
        else sp.classList.add('bad');
      });
      const res = document.getElementById('twResult');
      if (res) {
        res.innerHTML = '<b>' + ok + ' / ' + st.picks.length + '</b> 空填对了' +
          (ok === st.picks.length ? '，整句都对了' : '，红色的点一下「看答案」');
        res.className = 'tw-result ' + (ok === st.picks.length ? 'good' : '');
      }
      if (ok === st.picks.length) markDone(it.k, i);
    };

    const rev = document.getElementById('twReveal');
    if (rev) rev.onclick = function () {
      st.filled = {};
      st.picks.forEach(function (t, k) { st.filled[k] = t.w; });
      paint();
      const res = document.getElementById('twResult');
      if (res) { res.innerHTML = '答案已填好，读一遍记一记'; res.className = 'tw-result'; }
      markDone(it.k, i);
    };

    paint();
  }

  /* ---------------- 写作详情 ---------------- */
  function renderWrDetail() {
    const it = findWr(view.key);
    if (!it) { view.mode = 'list'; render(); return; }
    root.className = 'tw-scroll detail';
    root.innerHTML =
      '<div class="tw-detail-top">' + topBar(paperLabel(it)) + '</div>' +
      window.__split.html({
        a: {
          title: '题目',
          sub: '150–200 词',
          html: '<div class="tw-prompt">' +
            '<div class="tw-prompt-en">' + esc(it.p) + '</div>' +
            (it.h ? '<div class="tw-prompt-hint">审题提示：' + esc(it.h) + '</div>' : '') +
            '</div><p class="lk-hint">点题目里的英文单词，可以查读音和释义</p>'
        },
        b: {
          title: '写作',
          sub: '<span id="wrCount">0 词</span>',
          btn: '<button class="split-btn wr-guide-btn">写作思路</button>' +
            '<button class="split-btn split-mode-btn">⇄ 浮层</button>',
          html: '<p class="wr-tip">没思路？点右上角「写作思路」：审题、三段提纲、开头结尾句型和一份可以照着填的框架。</p>' +
            '<textarea class="tw-input tw-essay" id="wrInput" rows="7" placeholder="在这里写你的作文（150–200 词）…" ' +
            'autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>' +
            '<div class="tw-count" id="wrCountLine">0 词</div>' +
            '<div class="tw-actions">' +
            '<button class="tw-primary" id="wrShow">看范文</button>' +
            '<button class="tw-ghost" id="wrClear">清空</button>' +
            '</div>' +
            '<div class="tw-answer" id="wrAnswer" hidden></div>'
        }
      });
    window.__split.mount(root);

    bindBack();
    const ta = document.getElementById('wrInput');
    const cnt = document.getElementById('wrCount');
    const cntLine = document.getElementById('wrCountLine');
    const upd = function () {
      const n = (ta.value.trim().match(/[A-Za-z][A-Za-z'\-]*/g) || []).length;
      const txt = n + ' 词' + (n >= 150 && n <= 200 ? ' · 长度刚好' : '');
      if (cnt) cnt.textContent = txt;
      if (cntLine) {
        cntLine.textContent = txt;
        cntLine.className = 'tw-count' + (n >= 150 && n <= 200 ? ' ok' : '');
      }
    };
    ta.addEventListener('input', upd);
    upd();
    document.getElementById('wrClear').onclick = function () { ta.value = ''; upd(); ta.focus(); };

    document.getElementById('wrShow').onclick = function () {
      const box = document.getElementById('wrAnswer');
      box.hidden = false;
      box.innerHTML =
        '<div class="tw-ans-label">参考范文</div>' +
        '<div class="tw-essay-en">' + paras(it.e) + '</div>' +
        (it.c ? '<div class="tw-ans-label">中文译文</div><div class="tw-essay-cn">' + paras(it.c) + '</div>' : '') +
        (it.t ? '<div class="tw-ans-label">逐段点评</div><div class="tw-notes">' + esc(it.t).replace(/\n+/g, '<br>') + '</div>' : '');
      markDone(it.k, 0);
      this.disabled = true;
      this.textContent = '已给范文';
      setTimeout(function () { try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { } }, 60);
    };

    const gb = root.querySelector('.wr-guide-btn');
    if (gb) gb.onclick = function () { openGuide(it, ta, upd); };
  }

  /* ---------------- 写作思路 ---------------- */
  let guideLoading = false, guideFailed = false;
  function guideOf(k) { return (window.WGUIDE || {})[k] || null; }
  function ensureGuide(cb) {
    if (window.WGUIDE || guideFailed) { cb(); return; }
    if (guideLoading) { setTimeout(function () { ensureGuide(cb); }, 250); return; }
    guideLoading = true;
    A.toast('正在加载写作思路…');
    const done = function (ok) { guideLoading = false; if (!ok) guideFailed = true; cb(); };
    if (window.__offline) {
      window.__offline.loadScript('wguide', 'writing-guide.js')
        .then(function () { done(true); }).catch(function () { done(false); });
      return;
    }
    const s = document.createElement('script');
    s.src = 'writing-guide.js';
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }

  function guideHtml(g) {
    let html = '<div class="wg-sec"><div class="wg-label">审题</div><p class="wg-idea">' + esc(g.idea) + '</p></div>';
    if (g.outline && g.outline.length) {
      html += '<div class="wg-sec"><div class="wg-label">三段提纲</div>' + g.outline.map(function (o, i) {
        return '<div class="wg-step"><b>' + (i + 1) + '</b><div><div class="wg-cn">' + esc(o.cn) + '</div>' +
          (o.en ? '<div class="wg-en">' + esc(o.en) + '</div>' : '') + '</div></div>';
      }).join('') + '</div>';
    }
    if (g.openers && g.openers.length) {
      html += '<div class="wg-sec"><div class="wg-label">开头可以这样写</div><ul class="wg-list">' +
        g.openers.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }
    if (g.closers && g.closers.length) {
      html += '<div class="wg-sec"><div class="wg-label">结尾可以这样收</div><ul class="wg-list">' +
        g.closers.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }
    if (g.phrases && g.phrases.length) {
      html += '<div class="wg-sec"><div class="wg-label">加分表达</div><ul class="wg-list">' +
        g.phrases.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }
    if (g.tips && g.tips.length) {
      html += '<div class="wg-sec"><div class="wg-label">新手注意</div><ul class="wg-list">' +
        g.tips.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }
    if (g.skeleton) {
      html += '<div class="wg-sec"><div class="wg-label">照着框架写</div><pre class="wg-skel">' + esc(g.skeleton) + '</pre></div>';
    }
    html += '<div class="wg-sec"><div class="wg-label">考场时间分配</div><ul class="wg-list">' +
      '<li>3 分钟审题：圈出话题和限定词，想两个理由。</li>' +
      '<li>22 分钟写：先写开头和结尾，再补主体，每段 4–5 句。</li>' +
      '<li>5 分钟查：主谓一致、单复数、时态、拼写。</li></ul></div>';
    return html;
  }

  function generalGuideHtml(it) {
    return '<div class="wg-sec"><div class="wg-label">先想清楚三件事</div><ul class="wg-list">' +
      '<li>题目在问什么：' + esc(it.h || '看题目的关键词，别写偏。') + '</li>' +
      '<li>你的立场：同意 / 不同意 / 两面看，选最好写的那个。</li>' +
      '<li>两个理由：从个人、社会、科技、环境里各挑一个角度。</li></ul></div>' +
      '<div class="wg-sec"><div class="wg-label">万能三段</div><ul class="wg-list">' +
      '<li>开头：改写题目 + 亮出观点，2 句。</li>' +
      '<li>主体：两个理由各一段或一段两层，每层配一个例子。</li>' +
      '<li>结尾：重申观点 + 一句建议或展望。</li></ul></div>' +
      '<div class="wg-sec"><div class="wg-label">不会写时的顺序</div><ul class="wg-list">' +
      '<li>先把中文提纲写成 3 行。</li>' +
      '<li>每行翻成 1 句简单英文，先保证对。</li>' +
      '<li>再把简单词换成几个六级词（important → vital，many → a host of）。</li></ul></div>';
  }

  function openGuide(it, ta, upd) {
    ensureGuide(function () {
      const g = guideOf(it.k);
      const mask = document.createElement('div');
      mask.className = 'sheet-mask wg-mask';
      mask.innerHTML =
        '<div class="sheet wg-sheet">' +
        '<div class="sheet-drag"></div>' +
        '<div class="wg-head"><div class="wg-title">写作思路</div>' +
        '<div class="wg-sub">' + esc(paperLabel(it)) + '</div>' +
        '<button class="wg-x" id="wgClose" aria-label="关闭">×</button></div>' +
        '<div class="wg-body">' + (g ? guideHtml(g) : generalGuideHtml(it)) + '</div>' +
        '<div class="wg-foot">' +
        (g ? '<button class="wg-insert" id="wgInsert">插入提纲框架</button>' : '') +
        '<button class="wg-done" id="wgDone">先自己写</button>' +
        '</div></div>';
      document.body.appendChild(mask);
      requestAnimationFrame(function () { mask.classList.add('on'); });

      const shut = function () {
        mask.classList.remove('on');
        setTimeout(function () { mask.remove(); }, 280);
      };
      mask.addEventListener('click', function (e) { if (e.target === mask) shut(); });
      mask.querySelector('#wgClose').onclick = shut;
      mask.querySelector('#wgDone').onclick = shut;
      const ins = mask.querySelector('#wgInsert');
      if (ins) ins.onclick = function () {
        if (ta.value.trim() && !confirm('写作框里已经有内容，用框架覆盖掉吗？')) return;
        ta.value = g.skeleton;
        upd();
        shut();
        setTimeout(function () { ta.focus(); }, 200);
        A.toast('框架已经放进写作框，把 ______ 换成自己的内容');
      };
    });
  }

  /* ---------------- 热门考点词汇 ---------------- */
  const hot = { cat: 'all', q: '', card: false, list: [], i: 0, flip: false };

  function hotCats() { return (window.HOT || { cats: [] }).cats; }

  function hotAll(catKey) {
    const out = [];
    hotCats().forEach(function (c) {
      if (catKey && catKey !== 'all' && c.k !== catKey) return;
      c.items.forEach(function (it) { out.push({ cn: it[0], en: it[1], cat: c.n }); });
    });
    return out;
  }

  function hotFiltered() {
    const q = hot.q.trim().toLowerCase();
    const base = hotAll(hot.cat);
    if (!q) return base;
    const qz = hot.q.trim();
    return base.filter(function (x) {
      return x.cn.indexOf(qz) >= 0 || x.en.toLowerCase().indexOf(q) >= 0;
    });
  }

  function hotRow(x) {
    return '<div class="hw-row"><div class="hw-cn">' + esc(x.cn) + '</div>' +
      '<div class="hw-en">' + esc(x.en) + '</div></div>';
  }

  function renderHot() {
    if (hot.card) { renderHotCard(); return; }
    const chips = ['<button class="hw-chip' + (hot.cat === 'all' ? ' on' : '') + '" data-c="all">全部</button>']
      .concat(hotCats().map(function (c) {
        return '<button class="hw-chip' + (hot.cat === c.k ? ' on' : '') + '" data-c="' + esc(c.k) + '">' + esc(c.n) + '</button>';
      })).join('');
    const list = hotFiltered();
    root.innerHTML =
      '<p class="qz-lead">翻译、写作最爱考的一批说法，按话题分好类。中英对照过一遍，考场上直接能用。</p>' +
      '<div class="hw-top">' +
      '<input class="hw-search" id="hwSearch" placeholder="搜中文或英文…" value="' + esc(hot.q) + '" ' +
      'autocomplete="off" autocapitalize="off" spellcheck="false">' +
      '<button class="hw-card-btn" id="hwCard">抽背</button>' +
      '</div>' +
      '<div class="hw-cats" id="hwCats">' + chips + '</div>' +
      '<div class="hw-count" id="hwCount">共 <b>' + list.length + '</b> 个</div>' +
      '<div class="hw-list" id="hwList">' + (list.length ? list.map(hotRow).join('') : hotEmpty()) + '</div>';

    document.getElementById('hwCats').addEventListener('click', function (e) {
      const b = e.target.closest('.hw-chip');
      if (!b) return;
      hot.cat = b.dataset.c;
      renderHot();
    });
    const si = document.getElementById('hwSearch');
    si.addEventListener('input', function () {
      hot.q = si.value;
      const l = hotFiltered();
      document.getElementById('hwCount').innerHTML = '共 <b>' + l.length + '</b> 个';
      document.getElementById('hwList').innerHTML = l.length ? l.map(hotRow).join('') : hotEmpty();
    });
    document.getElementById('hwCard').onclick = function () {
      const l = hotFiltered();
      if (!l.length) { A.toast('这组没有词可以抽'); return; }
      for (let i = l.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = l[i]; l[i] = l[j]; l[j] = t;
      }
      hot.list = l;
      hot.i = 0;
      hot.flip = false;
      hot.card = true;
      root.scrollTop = 0;
      renderHot();
    };
  }

  function hotEmpty() {
    return '<div class="empty"><span class="big">🔍</span>没找到，换个词试试</div>';
  }

  function renderHotCard() {
    const list = hot.list;
    if (!list.length) { hot.card = false; renderHot(); return; }
    if (hot.i >= list.length) hot.i = 0;
    const x = list[hot.i];
    root.innerHTML =
      '<div class="tw-top"><button class="tw-back" id="hwBack">‹ 返回列表</button>' +
      '<span class="tw-top-r">第 ' + (hot.i + 1) + ' / ' + list.length + ' 个</span></div>' +
      '<div class="hw-flip' + (hot.flip ? ' on' : '') + '" id="hwFlip">' +
      '<div class="hw-flip-cat">' + esc(x.cat) + '</div>' +
      '<div class="hw-flip-cn">' + esc(x.cn) + '</div>' +
      '<div class="hw-flip-en">' + esc(x.en) + '</div>' +
      '<div class="hw-flip-tip">' + (hot.flip ? '点一下收起英文' : '点一下看英文') + '</div>' +
      '</div>' +
      '<div class="tw-nav">' +
      '<button id="hwPrev"' + (hot.i === 0 ? ' disabled' : '') + '>‹ 上一个</button>' +
      '<button id="hwNext">下一个 ›</button>' +
      '</div>';

    const flip = document.getElementById('hwFlip');
    flip.onclick = function () {
      hot.flip = !hot.flip;
      flip.classList.toggle('on', hot.flip);
      flip.querySelector('.hw-flip-tip').textContent = hot.flip ? '点一下收起英文' : '点一下看英文';
    };
    document.getElementById('hwBack').onclick = function () {
      hot.card = false;
      view.mode = 'list';
      root.scrollTop = 0;
      renderHot();
    };
    const prev = document.getElementById('hwPrev');
    if (prev) prev.onclick = function () { if (hot.i > 0) { hot.i--; hot.flip = false; renderHotCard(); } };
    document.getElementById('hwNext').onclick = function () {
      if (hot.i < list.length - 1) { hot.i++; hot.flip = false; renderHotCard(); }
      else { hot.i = 0; hot.flip = false; A.toast('一轮背完了，从头再来'); renderHotCard(); }
    };
  }

  /* ---------------- 切换 ---------------- */
  segEl.addEventListener('click', function (e) {
    const b = e.target.closest('button');
    if (!b) return;
    view.tab = b.dataset.tab;
    view.mode = 'list';
    view.key = '';
    hot.card = false;
    root.scrollTop = 0;
    render();
  });

  window.__twij = { render: render };
})();
