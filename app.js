/* 六级单词 · 应用逻辑 */
(function () {
  'use strict';

  const WORDS = window.WORDS || [];
  const UNITS = window.UNITS || [];
  const GROUP = 30;
  const DAY = 86400000;
  const KEY = 'cet6.v1';

  const INFO = new Map();
  const ORDER = [];
  WORDS.forEach(function (d, i) { INFO.set(d[0], d); ORDER.push(d[0]); });

  const $ = function (s) { return document.querySelector(s); };
  const $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  /* ---------------- 存储 ---------------- */
  function defaults() {
    return {
      v: 1,
      set: {
        dailyNew: 20, dailyReviewLimit: 200, mode: 'recall',
        autoSpeak: false, phonetic: true, theme: 'auto', rate: 1, order: 'random',
        tts: 'audio', quizTypes: null, twMode: 'sent', tapLookup: true
      },
      st: {}, days: {}, fav: {}, created: Date.now()
    };
  }
  let db = (function () {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const d = JSON.parse(raw) || {};
      const def = defaults();
      d.set = Object.assign(def.set, d.set || {});
      d.st = d.st || {}; d.days = d.days || {}; d.fav = d.fav || {};
      return d;
    } catch (e) { return defaults(); }
  })();

  let saveTimer = null;
  function save() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { toast('存储空间不足，请导出备份后清理'); }
  }
  function saveSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(function () { saveTimer = null; save(); }, 350);
  }

  // 老数据没有分类字段，按当前掌握状态补一次
  (function migrateClass() {
    let changed = false;
    for (const w in db.st) {
      const s = db.st[w];
      if (s && s.s && s.s !== 'new' && !s.c) {
        s.c = (s.s === 'review' && s.i >= 21) ? 'known' : (s.l > 0 ? 'unknown' : 'vague');
        changed = true;
      }
    }
    if (changed) save();
  })();

  /* ---------------- 日期 ---------------- */
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function todayKey() { return dayKey(new Date()); }
  function dayRec() {
    const k = todayKey();
    if (!db.days[k]) db.days[k] = { n: 0, r: 0, ok: 0, tot: 0, bonus: 0 };
    const d = db.days[k];
    if (d.bonus == null) d.bonus = 0;
    return d;
  }
  function streak() {
    let d = new Date(), c = 0;
    if (!db.days[dayKey(d)] || (db.days[dayKey(d)].n + db.days[dayKey(d)].r) === 0) d.setDate(d.getDate() - 1);
    for (let guard = 0; guard < 4000; guard++) {
      const rec = db.days[dayKey(d)];
      if (!rec || (rec.n + rec.r) === 0) break;
      c++; d.setDate(d.getDate() - 1);
    }
    return c;
  }

  /* ---------------- 词状态 ---------------- */
  function stOf(w) {
    if (!db.st[w]) db.st[w] = { e: 2.5, i: 0, r: 0, l: 0, due: 0, s: 'new' };
    return db.st[w];
  }
  function isMastered(w) {
    const s = db.st[w];
    return !!s && s.s === 'review' && s.i >= 21;
  }
  function isLearned(w) { return !!db.st[w] && db.st[w].s !== 'new'; }
  function clsOf(w) { const s = db.st[w]; return s && s.c ? s.c : ''; }

  /* ---------------- 调度 ---------------- */
  function schedule(w, rating) {
    const s = stOf(w);
    const now = Date.now();
    if (rating === 0) {
      s.l++;
      s.e = Math.max(1.3, s.e - 0.2);
      s.i = 0;
      s.s = 'learn';
      s.due = now;
      return s;
    }
    let ivl;
    if (s.s === 'new') {
      ivl = rating === 1 ? 1 : 1;
    } else if (s.s === 'learn') {
      ivl = rating === 1 ? 1 : rating === 2 ? 2 : 3;
    } else {
      if (rating === 1) ivl = Math.max(1, Math.round(s.i * 1.2));
      else if (rating === 2) ivl = Math.max(2, Math.round(s.i * s.e));
      else ivl = Math.max(3, Math.round(s.i * s.e * 1.3));
    }
    ivl = Math.min(365, Math.max(1, ivl));
    s.e = Math.max(1.3, Math.min(3.2, s.e + (rating === 1 ? -0.06 : rating === 3 ? 0.12 : 0.02)));
    s.i = ivl;
    s.r++;
    s.s = 'review';
    s.due = now + ivl * DAY;
    return s;
  }

  /* ---------------- 队列 ---------------- */
  function shuffleArr(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function buildQueue() {
    const rec = dayRec();
    const now = Date.now();
    const due = [];
    for (const w in db.st) {
      const s = db.st[w];
      if (s.s !== 'new' && s.due <= now) due.push([s.due, w]);
    }
    const rand = db.set.order !== 'alpha';
    if (rand) shuffleArr(due);
    else due.sort(function (a, b) { return a[0] - b[0]; });
    const reviewLimit = Math.max(0, db.set.dailyReviewLimit - rec.r);
    const review = due.slice(0, reviewLimit).map(function (x) { return { w: x[1], kind: 'r' }; });

    const newLeft = Math.max(0, db.set.dailyNew + rec.bonus - rec.n);
    const fresh = [];
    if (newLeft > 0) {
      const pool = [];
      for (let i = 0; i < ORDER.length; i++) if (!db.st[ORDER[i]]) pool.push(ORDER[i]);
      if (rand) shuffleArr(pool);
      for (let i = 0; i < pool.length && fresh.length < newLeft; i++) fresh.push({ w: pool[i], kind: 'n' });
    }
    return review.concat(fresh);
  }

  /* ---------------- 会话 ---------------- */
  const session = {
    active: false, queue: [], cur: null, total: 0, done: 0,
    repeat: Object.create(null), revealed: false, mode: 'recall', pending: false
  };

  let holdTimer = null, holdLeft = 0, holdPaused = false;
  const HOLD_SEC = 5;

  function updateLearnProgress() {
    const total = session.total || 1;
    const pct = Math.min(100, Math.round((session.done / total) * 100));
    $('#learnBar').style.width = pct + '%';
    $('#learnCount').textContent = session.done + ' / ' + session.total;
  }

  function paintHold() {
    const n = Math.max(0, holdLeft);
    const el = $('#nextCount');
    if (el) el.textContent = n + 's';
    const pg = $('#nextProg');
    if (pg) pg.style.width = (n / HOLD_SEC * 100) + '%';
  }

  function updatePauseBtn() {
    const b = $('#btnPause');
    if (b) { b.textContent = holdPaused ? '继续' : '暂停'; b.classList.toggle('on', holdPaused); }
    const c = $('#nextCount');
    if (c) c.style.display = holdPaused ? 'none' : '';
    const prog = $('.next-prog');
    if (prog) prog.classList.toggle('paused', holdPaused);
  }

  function startTicker() {
    clearInterval(holdTimer);
    holdTimer = setInterval(function () {
      holdLeft--;
      paintHold();
      if (holdLeft <= 0) goNext();
    }, 1000);
  }

  function afterRate() {
    session.pending = true;
    revealCard();
    $('#answers').classList.add('hide');
    $('#nextBar').classList.add('on');
    holdLeft = HOLD_SEC;
    holdPaused = false;
    paintHold();
    updatePauseBtn();
    startTicker();
  }

  function togglePause() {
    if (!session.pending) return;
    holdPaused = !holdPaused;
    if (holdPaused) { clearInterval(holdTimer); holdTimer = null; }
    else startTicker();
    updatePauseBtn();
    toast(holdPaused ? '已暂停，慢慢看' : '继续倒计时');
  }

  function goNext() {
    clearInterval(holdTimer);
    holdTimer = null;
    holdPaused = false;
    session.pending = false;
    $('#nextBar').classList.remove('on');
    $('#answers').classList.remove('hide');
    nextCard();
  }

  function startSession(queue) {
    clearInterval(holdTimer);
    holdTimer = null;
    session.pending = false;
    $('#nextBar').classList.remove('on');
    $('#answers').classList.remove('hide');
    session.queue = queue || [];
    session.total = session.queue.length;
    session.done = 0;
    session.repeat = Object.create(null);
    session.active = session.queue.length > 0;
    session.mode = db.set.mode || 'recall';
    if (!session.active) { showDone(); return; }
    go('learn', true);
    nextCard();
  }

  function nextCard() {
    if (!session.queue.length) { finishSession(); return; }
    session.cur = session.queue.shift();
    session.revealed = false;
    renderCard();
  }

  function finishSession() {
    session.active = false;
    session.cur = null;
    showDone();
  }

  function rate(r) {
    const it = session.cur;
    if (!it) return;
    const w = it.w;
    const rec = dayRec();
    rec.tot++;
    if (r >= 2) rec.ok++;
    if (it.kind === 'n') { if (!it.seen) { rec.n++; it.seen = true; } }
    else if (it.kind === 'r') { if (!it.seen) { rec.r++; it.seen = true; } }

    schedule(w, r);
    const st = db.st[w];
    if (st) st.c = r === 0 ? 'unknown' : r === 1 ? 'vague' : 'known';

    if (r === 0) {
      const n = session.repeat[w] || 0;
      if (n < 2) { session.repeat[w] = n + 1; session.queue.push({ w: w, kind: it.kind, seen: true }); }
    }
    session.done++;
    saveSoon();
    updateLearnProgress();
    if (session.mode === 'spell') { nextCard(); return; }
    afterRate();
  }

  /* ---------------- 渲染卡片 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function renderSenses(senses) {
    let html = '', lastPos = '', total = senses.length;
    for (let i = 0; i < total; i++) {
      const s = senses[i];
      const m = s.match(/^([a-z]+\.)\s*(.*)$/);
      const pos = m ? m[1] : '';
      const txt = m ? m[2] : s;
      const show = pos && pos !== lastPos;
      if (pos) lastPos = pos;
      html += '<div class="sense">' + (show ? '<span class="pos">' + esc(pos) + '</span>' : '<span class="pos ghost"></span>') + '<span class="txt">' + esc(txt) + '</span></div>';
    }
    return html;
  }

  function fillReal(w) {
    const box = $('#realBox');
    if (!box) return;
    const r = (window.REAL || {})[w];
    if (!r) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="real-label">真题 · ' + esc(r[1]) + '</div>' +
      '<div class="real-text">' + esc(r[0]) + '</div>' +
      (r[2] ? '<div class="real-cn">' + esc(r[2]) + '</div>' : '');
  }

  // 例句（英文 + 中文）：examples.js 按需加载，加载好以后再补上
  function exampleHtml(w) {
    const ex = (window.EXAMPLES || {})[w];
    if (ex && ex[0]) {
      return '<div class="ex-block"><div class="ex-en">' + esc(ex[0]) + '</div>' +
        (ex[1] ? '<div class="ex-cn">' + esc(ex[1]) + '</div>' : '') + '</div>';
    }
    const d = INFO.get(w);
    if (d && d[3]) return '<div class="ex-block"><div class="ex-cn">用法 · ' + esc(d[3]) + '</div></div>';
    return '<div class="ex-block ex-empty"><div class="ex-cn">例句加载中…</div></div>';
  }

  function renderCard() {
    const it = session.cur;
    if (!it) return;
    const d = INFO.get(it.w);
    if (!d) { nextCard(); return; }

    const card = $('#card');
    card.classList.remove('shown');
    $('#word').textContent = d[0];
    $('#phonetic').textContent = db.set.phonetic && d[1] ? '/' + d[1] + '/' : '';
    $('#meaning').innerHTML = renderSenses(d[2]);
    $('#example').innerHTML = exampleHtml(d[0]);
    fillReal(d[0]);
    $('#hint').textContent = session.mode === 'spell' ? '' : '轻点卡片查看释义';

    // 进度
    updateLearnProgress();
    $('#learnMode').textContent = (session.mode === 'spell' ? '拼写' : '认词') + (db.set.order !== 'alpha' ? ' · 随机' : '');

    // 模式切换
    const answers = $('#answers'), spell = $('#spellBox');
    if (session.mode === 'spell') {
      answers.classList.add('hide');
      spell.classList.add('on');
      $('#spellPrompt').textContent = d[2].slice(0, 3).map(function (s) { return s.replace(/^[a-z]+\.\s*/, ''); }).join(' / ');
      const inp = $('#spellInput');
      inp.value = ''; inp.className = '';
      $('#spellResult').textContent = '';
      $('#spellSubmit').textContent = '检查';
      $('#spellSubmit').dataset.done = '';
      setTimeout(function () { inp.focus(); }, 80);
    } else {
      answers.classList.remove('hide');
      spell.classList.remove('on');
    }

    // 自动发音
    if (db.set.autoSpeak) setTimeout(function () { speak(d[0]); }, 120);
  }

  function revealCard() {
    if (session.mode === 'spell') return;
    const card = $('#card');
    if (card.classList.contains('shown')) return;
    card.classList.add('shown');
    session.revealed = true;
  }

  /* ---------------- 发音 ---------------- */
  let voicesReady = false;
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices();
    if (vs && vs.length) voicesReady = true;
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.addEventListener('voiceschanged', loadVoices);
  }
  function ttsSpeak(text) {
    if (!('speechSynthesis' in window)) { toast('这台手机不支持系统朗读，请把「发音来源」切回真人录音'); return; }
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = Number(db.set.rate) || 1;
      const vs = speechSynthesis.getVoices() || [];
      let v = vs.filter(function (x) { return /en[-_]US/i.test(x.lang); })[0]
        || vs.filter(function (x) { return /^en/i.test(x.lang); })[0];
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) { }
  }

  // 真机播放：word 的 mp3 录音（同源静态文件），失败再退到在线发音、最后系统朗读
  let curAudio = null;
  function stopAudio() {
    if (!curAudio) return;
    try { curAudio.pause(); } catch (e) { }
    curAudio = null;
  }
  function playAudio(url, onFail) {
    stopAudio();
    let a;
    try { a = new Audio(); } catch (e) { if (onFail) onFail(); return; }
    let settled = false;
    const fail = function () {
      if (settled) return;
      settled = true;
      if (onFail) onFail();
    };
    a.preload = 'auto';
    a.addEventListener('error', fail);
    a.addEventListener('ended', function () { settled = true; });
    a.src = url;
    curAudio = a;
    try { a.playbackRate = Math.max(0.55, Math.min(1.9, Number(db.set.rate) || 1)); } catch (e) { }
    try {
      const p = a.play();
      if (p && p.catch) p.catch(fail);
    } catch (e) { fail(); }
  }
  const YOUDAO = 'https://dict.youdao.com/dictvoice?audio=';
  function speak(text, onlineOnly) {
    const w = String(text == null ? '' : text).trim();
    if (!w) return;
    if (db.set.tts === 'system') { ttsSpeak(w); return; }
    const online = function () {
      playAudio(YOUDAO + encodeURIComponent(w) + '&type=2', function () { ttsSpeak(w); });
    };
    if (onlineOnly) { online(); return; }
    const file = 'audio/w/' + encodeURIComponent(w.toLowerCase().replace(/[^a-z0-9'\- ]/g, '')) + '.mp3';
    playAudio(file, online);
  }

  /* ---------------- 页面切换 ---------------- */
  let currentScreen = 'learn';
  function go(name, keepLearn) {
    currentScreen = name;
    $$('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + name);
    });
    $$('#tabbar button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.screen === (name === 'done' ? 'learn' : name));
    });
    if (name === 'lib') renderLib();
    if (name === 'stats') renderStats();
    if (name === 'me') renderMe();
    if (name === 'quiz' && window.__quiz) window.__quiz.render();
    if (name === 'read' && window.__read) window.__read.render();
    if (name === 'listen' && window.__listen) window.__listen.render();
    if (name === 'write' && window.__twij) window.__twij.render();
    if (window.__trwin) window.__trwin.onScreen(name);
    if (name === 'learn' && !keepLearn) {
      if (!session.active) {
        const q = buildQueue();
        if (q.length) startSession(q); else showDone();
      }
    }
  }

  /* ---------------- 完成页 ---------------- */
  function showDone() {
    const rec = dayRec();
    const learned = Object.keys(db.st).length;
    $('#doneNew').textContent = rec.n;
    $('#doneReview').textContent = rec.r;
    $('#doneAcc').textContent = (rec.tot ? Math.round(rec.ok / rec.tot * 100) : 0) + '%';
    $('#doneStreak').textContent = streak();
    const totalToday = rec.n + rec.r;
    if (totalToday === 0) {
      $('#doneEmoji').textContent = '🌙';
      $('#doneTitle').textContent = '今天还没有开始';
      $('#doneSub').textContent = '每天 ' + db.set.dailyNew + ' 个新词，10 分钟就够。';
      $('#btnExtra').textContent = '开始背 ' + db.set.dailyNew + ' 个新词';
    } else if (learned >= ORDER.length) {
      $('#doneEmoji').textContent = '🏆';
      $('#doneTitle').textContent = '整本词库都过完了';
      $('#doneSub').textContent = '接下来是复习巩固，把记忆彻底钉住。';
      $('#btnExtra').textContent = '再来 10 个新词';
    } else {
      $('#doneEmoji').textContent = '🎉';
      $('#doneTitle').textContent = '今天的目标完成了';
      $('#doneSub').textContent = '累计已学 ' + learned + ' 词，坚持就是胜利。';
      $('#btnExtra').textContent = '再来 10 个新词';
    }
    go('done');
  }

  $('#btnExtra').addEventListener('click', function () {
    const rec = dayRec();
    if (rec.n + rec.r === 0) {
      // 从空状态开始
      const q = buildQueue();
      if (q.length) startSession(q); else toast('词库已经全部学完了');
      return;
    }
    if (Object.keys(db.st).length >= ORDER.length) { toast('已经学完整本词库了'); return; }
    rec.bonus += 10;
    const q = buildQueue();
    if (q.length) startSession(q); else toast('暂时没有可学的新词');
  });
  $('#btnToLib').addEventListener('click', function () { go('lib'); });

  /* ---------------- 词库页 ---------------- */
  let libTab = 'units';
  let libSearch = '';

  function unitStats(i) {
    const a = i * GROUP, b = Math.min(a + GROUP, ORDER.length);
    let learned = 0, mastered = 0;
    for (let k = a; k < b; k++) {
      const s = db.st[ORDER[k]];
      if (s && s.s !== 'new') learned++;
      if (s && s.s === 'review' && s.i >= 21) mastered++;
    }
    return { learned: learned, mastered: mastered, total: b - a };
  }

  function listRows(list) {
    if (!list.length) {
      const msg = libTab === 'unknown' ? '不认识词库还是空的' : libTab === 'vague' ? '模糊词库还是空的' : libTab === 'known' ? '认识词库还是空的' : '没有找到';
      const icon = libTab === 'unknown' ? '✗' : libTab === 'vague' ? '?' : libTab === 'known' ? '✓' : '🔍';
      return '<div class="empty"><span class="big">' + icon + '</span>' + msg + '</div>';
    }
    return list.slice(0, 400).map(function (w) {
      const c = clsOf(w);
      const dot = c ? 'dot-' + c : 'dot-new';
      const d = INFO.get(w);
      const mean = d[2][0] ? d[2][0].replace(/^[a-z]+\.\s*/, '') : '';
      return '<div class="wrow" data-w="' + w + '">' +
        '<span class="wrow-dot ' + dot + '"></span>' +
        '<div class="wrow-main"><div class="wrow-w">' + esc(w) + '</div>' +
        '<div class="wrow-m">' + esc(mean) + '</div></div>' +
        '<button class="wrow-play" data-play="' + esc(w) + '">▶</button></div>';
    }).join('');
  }

  function libList() {
    let list = ORDER;
    if (libTab === 'unknown' || libTab === 'vague' || libTab === 'known') {
      list = ORDER.filter(function (w) { return clsOf(w) === libTab; });
    }
    if (libSearch) {
      const q = libSearch.toLowerCase();
      list = list.filter(function (w) { return w.indexOf(q) >= 0; });
    }
    return list;
  }

  function bindRows() {
    $$('.wrow-play').forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); speak(b.dataset.play); };
    });
    $$('.wrow').forEach(function (r) {
      r.onclick = function () { openWord(r.dataset.w); };
    });
  }

  function renderLib() {
    const total = ORDER.length;
    const learned = Object.keys(db.st).length;
    const mastered = ORDER.filter(isMastered).length;
    $('#libSummary').innerHTML =
      '<div><b>' + learned + '</b><span>已学 / ' + total + '</span></div>' +
      '<div><b>' + mastered + '</b><span>已掌握</span></div>' +
      '<div><b>' + (total - learned) + '</b><span>未学</span></div>';

    const scroll = $('#libScroll');
    if (libTab === 'units') {
      let html = '';
      for (let i = 0; i < UNITS.length; i++) {
        const u = UNITS[i], s = unitStats(i);
        const pct = Math.round(s.learned / s.total * 100);
        html += '<div class="unit' + (s.learned === s.total ? ' done' : '') + '" data-unit="' + i + '">' +
          '<div class="unit-info">' +
          '<div class="unit-name">Unit ' + String(u.i).padStart(2, '0') +
          (s.learned === s.total ? '<span class="unit-badge">已完成</span>' : '') +
          '</div>' +
          '<div class="unit-bar"><i style="width:' + pct + '%"></i></div>' +
          '<div class="unit-num">' + u.a + ' – ' + u.b + ' · ' + s.learned + '/' + s.total + '</div>' +
          '</div><div class="unit-go">›</div></div>';
      }
      scroll.innerHTML = html;
      $$('.unit').forEach(function (el) {
        el.addEventListener('click', function () { startUnit(Number(el.dataset.unit)); });
      });
    } else {
      const list = libList();
      const clsName = { unknown: '不认识', vague: '模糊', known: '认识' };
      let head = '';
      if (clsName[libTab]) {
        head = '<div class="cls-head"><b>' + clsName[libTab] + '词库</b><span>' + list.length + ' 个词</span></div>' +
          '<div class="lib-actions"><button class="primary" id="drillCls"' + (list.length ? '' : ' disabled') + '>刷这 ' + list.length + ' 个</button></div>';
      }
      scroll.innerHTML = head +
        '<div class="search-wrap"><input class="search" id="libSearch" placeholder="搜索单词…" value="' + esc(libSearch) + '"></div>' +
        '<div class="wlist" id="wlist">' + listRows(list) + '</div>';
      const si = $('#libSearch');
      si.addEventListener('input', function () {
        libSearch = si.value.trim();
        $('#wlist').innerHTML = listRows(libList());
        bindRows();
      });
      const drill = $('#drillCls');
      if (drill) {
        drill.addEventListener('click', function () {
          const l = libList();
          if (!l.length) return;
          libSearch = '';
          startSession(l.map(function (w) { return { w: w, kind: 'r' }; }));
        });
      }
      bindRows();
    }
  }

  function refreshLib() {
    renderLib();
  }

  function openWord(w) {
    const d = INFO.get(w);
    if (!d) return;
    const s = db.st[w];
    const c = clsOf(w);
    const clsLabel = { unknown: '不认识', vague: '模糊', known: '认识' };
    let stText = '未学';
    if (s && s.s !== 'new') {
      stText = (c ? '标记为「' + clsLabel[c] + '」 · ' : '') +
        (s.s === 'review' && s.i >= 21 ? '已掌握' : '学习中') +
        (s.i > 0 ? ' · ' + s.i + ' 天后复习' : ' · 稍后复习');
    }
    const meanings = d[2].map(function (x) { return x.replace(/^([a-z]+\.)\s*/, '<b>$1</b> '); }).join('<br>');
    const clsBtns = ['unknown', 'vague', 'known'].map(function (k) {
      return '<button data-c="' + k + '"' + (c === k ? ' class="on-' + k + '"' : '') + '>' + clsLabel[k] + '</button>';
    }).join('');
    const el = document.createElement('div');
    el.className = 'sheet-mask';
    const rr = (window.REAL || {})[w];
    const realHtml = rr ? '<div class="sheet-real"><div class="real-label">真题 · ' + esc(rr[1]) + '</div>' +
      '<div class="real-text">' + esc(rr[0]) + '</div>' +
      (rr[2] ? '<div class="real-cn">' + esc(rr[2]) + '</div>' : '') + '</div>' : '';
    el.innerHTML = '<div class="sheet">' +
      '<div class="sheet-drag"></div>' +
      '<div class="sheet-word">' + esc(w) + '</div>' +
      (d[1] ? '<div class="sheet-phon">/' + esc(d[1]) + '/</div>' : '') +
      '<div class="sheet-mean">' + meanings + '</div>' +
      '<div class="sheet-ex">' + exampleHtml(w) + '</div>' +
      (d[3] ? '<div class="sheet-use">用法 · ' + esc(d[3]) + '</div>' : '') +
      realHtml +
      '<div class="sheet-status">' + esc(stText) + '</div>' +
      '<div class="sheet-actions">' +
      '<button data-a="play">🔊 读音</button>' +
      '<button data-a="fav">' + (db.fav[w] ? '★ 已收藏' : '☆ 收藏') + '</button>' +
      '</div>' +
      '<div class="sheet-cls">' + clsBtns + '</div>' +
      '<button class="sheet-remove" data-a="remove">完全移出词库</button>' +
      '</div>';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('on'); });
    el.addEventListener('click', function (e) {
      if (e.target === el) { closeSheet(el); }
    });
    el.querySelector('[data-a="play"]').onclick = function () { speak(w); };
    el.querySelector('[data-a="fav"]').onclick = function (e) {
      if (db.fav[w]) delete db.fav[w]; else db.fav[w] = 1;
      save();
      e.currentTarget.textContent = db.fav[w] ? '★ 已收藏' : '☆ 收藏';
      toast(db.fav[w] ? '已加入收藏' : '已取消收藏');
    };
    el.querySelectorAll('.sheet-cls button').forEach(function (b) {
      b.onclick = function () {
        const k = b.dataset.c;
        const st = stOf(w);
        if (st.s === 'new') { st.s = 'learn'; st.due = Date.now(); }
        st.c = k;
        save();
        el.querySelectorAll('.sheet-cls button').forEach(function (x) { x.className = ''; });
        b.className = 'on-' + k;
        el.querySelector('.sheet-status').textContent = '已标记为「' + clsLabel[k] + '」';
        toast('已移到「' + clsLabel[k] + '」词库');
        renderLib();
      };
    });
    el.querySelector('[data-a="remove"]').onclick = function () {
      if (!db.st[w]) { toast('它本来就不在词库里'); return; }
      delete db.st[w];
      save();
      closeSheet(el);
      toast('已移出词库，会重新排进新词');
      renderLib();
    };
  }

  function closeSheet(el) {
    el.classList.remove('on');
    setTimeout(function () { el.remove(); }, 260);
  }

  function startUnit(i) {
    const a = i * GROUP, b = Math.min(a + GROUP, ORDER.length);
    const now = Date.now();
    const q = [];
    for (let k = a; k < b; k++) {
      const w = ORDER[k], s = db.st[w];
      if (!s) q.push({ w: w, kind: 'n' });
      else if (s.s !== 'new' && s.due <= now) q.push({ w: w, kind: 'r' });
    }
    if (!q.length) { toast('这一组已经学完了'); return; }
    // 复习排前面
    q.sort(function (x, y) {
      const sx = db.st[x.w], sy = db.st[y.w];
      return (sx ? sx.due : 0) - (sy ? sy.due : 0);
    });
    startSession(q);
  }

  $('#libSeg').addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b) return;
    libTab = b.dataset.tab;
    $$('#libSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    libSearch = '';
    renderLib();
  });

  /* ---------------- 统计页 ---------------- */
  function renderStats() {
    const total = ORDER.length;
    const cnt = { unknown: 0, vague: 0, known: 0 };
    ORDER.forEach(function (w) { const c = clsOf(w); if (c) cnt[c]++; });
    const learned = cnt.known + cnt.vague + cnt.unknown;
    const mastered = ORDER.filter(isMastered).length;
    const rec = dayRec();

    // 近 14 天
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const r = db.days[dayKey(d)] || { n: 0, r: 0 };
      days.push({ k: dayKey(d), n: r.n || 0, r: r.r || 0 });
    }
    const maxV = Math.max(1, Math.max.apply(null, days.map(function (x) { return x.n + x.r; })));

    let bars = days.map(function (x) {
      const h = Math.round((x.n + x.r) / maxV * 100);
      return '<div class="col" title="' + x.k + '">' +
        '<i class="rv" style="height:' + Math.round(h * (x.r / Math.max(1, x.n + x.r))) + '%"></i>' +
        '<i style="height:' + Math.round(h * (x.n / Math.max(1, x.n + x.r))) + '%"></i></div>';
    }).join('');

    const dist = [
      { name: '认识', v: cnt.known, c: 'var(--good)' },
      { name: '模糊', v: cnt.vague, c: 'var(--hard)' },
      { name: '不认识', v: cnt.unknown, c: 'var(--again)' },
      { name: '未学', v: total - learned, c: 'var(--text3)' }
    ].map(function (x) {
      return '<div class="dist-row"><span>' + x.name + '</span>' +
        '<div class="dist-track"><i style="width:' + (x.v / total * 100) + '%;background:' + x.c + '"></i></div>' +
        '<b>' + x.v + '</b></div>';
    }).join('');

    $('#statsScroll').innerHTML =
      '<div class="stat-cards">' +
      '<div class="stat-card"><b>' + learned + '</b><span>累计学过</span></div>' +
      '<div class="stat-card"><b>' + streak() + ' 天</b><span>连续打卡</span></div>' +
      '<div class="stat-card"><b>' + (rec.n + rec.r) + '</b><span>今日已学</span></div>' +
      '<div class="stat-card"><b>' + mastered + '</b><span>已掌握</span></div>' +
      '</div>' +
      '<div class="chart-card"><div class="chart-title"><span>近两周</span><span>新词 ▮ 复习 ▯</span></div>' +
      '<div class="chart">' + bars + '</div>' +
      '<div class="chart-x"><span>' + days[0].k.slice(5) + '</span><span>' + days[13].k.slice(5) + '</span></div></div>' +
      '<div class="chart-card"><div class="chart-title"><span>词库进度</span><span>' + Math.round(learned / total * 100) + '%</span></div>' +
      dist + '</div>';
  }

  /* ---------------- 设置页 ---------------- */
  function renderMe() {
    $('#valDailyNew').textContent = db.set.dailyNew;
    $('#valDailyReviewLimit').textContent = db.set.dailyReviewLimit;
    $('#optAutoSpeak').checked = !!db.set.autoSpeak;
    $('#optPhonetic').checked = !!db.set.phonetic;
    $('#optTapLookup').checked = db.set.tapLookup !== false;
    $('#optReadCn').checked = db.set.readCn !== false;
    $('#optTrWin').checked = db.set.trWin !== false;
    $$('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === db.set.mode); });
    $$('#orderSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.order === (db.set.order || 'random')); });
    $$('#themeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.theme === db.set.theme); });
    $$('#rateSeg button').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.rate) === Number(db.set.rate)); });
    $$('#ttsSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.tts === (db.set.tts || 'audio')); });
    $('#libCount').textContent = ORDER.length;
    updateOfflineInfo();
  }

  $$('.stepper').forEach(function (el) {
    el.addEventListener('click', function (e) {
      const b = e.target.closest('button'); if (!b) return;
      const key = el.dataset.key;
      const step = Number(el.dataset.step), min = Number(el.dataset.min), max = Number(el.dataset.max);
      let v = Number(db.set[key]) + (b.dataset.op === '+' ? step : -step);
      v = Math.max(min, Math.min(max, v));
      db.set[key] = v;
      save();
      el.querySelector('b').textContent = v;
    });
  });

  $('#optAutoSpeak').addEventListener('change', function (e) {
    db.set.autoSpeak = e.target.checked; save();
    if (e.target.checked) speak('hello');
  });
  $('#optPhonetic').addEventListener('change', function (e) {
    db.set.phonetic = e.target.checked; save();
    if (session.cur) renderCard();
  });

  // 点词查义开关：关掉后点单词不再弹面板
  function applyLookupSetting() {
    const on = db.set.tapLookup !== false;
    document.documentElement.setAttribute('data-lookup', on ? 'on' : 'off');
    if (!on && window.__lookup) window.__lookup.close();
  }
  $('#optTapLookup').addEventListener('change', function (e) {
    db.set.tapLookup = e.target.checked; save();
    applyLookupSetting();
    toast(e.target.checked ? '点单词可以查词了' : '已关掉点词查义（设置里可再打开）');
  });
  applyLookupSetting();

  $('#optReadCn').addEventListener('change', function (e) {
    db.set.readCn = e.target.checked; save();
    toast(e.target.checked ? '阅读会显示每句中译（文章、题目、选项）' : '已关掉阅读中译，阅读页右上角「中译」可再打开');
  });

  $('#optTrWin').addEventListener('change', function (e) {
    db.set.trWin = e.target.checked; save();
    if (window.__trwin) window.__trwin.refresh();
    toast(e.target.checked ? '阅读和写作里会显示「译」小窗' : '已关掉翻译小窗（设置里可再打开）');
  });

  $('#modeSeg').addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b) return;
    db.set.mode = b.dataset.mode; save();
    $$('#modeSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    if (session.cur) { session.mode = db.set.mode; renderCard(); }
  });

  $('#orderSeg').addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b) return;
    db.set.order = b.dataset.order; save();
    $$('#orderSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    toast(db.set.order === 'alpha' ? '改为按字母顺序出词' : '改为随机出词');
    if (session.cur) renderCard();
  });

  $('#themeSeg').addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b) return;
    db.set.theme = b.dataset.theme; save();
    $$('#themeSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    applyTheme();
  });

  $('#rateSeg').addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b) return;
    db.set.rate = Number(b.dataset.rate); save();
    $$('#rateSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    speak('example');
  });

  $('#ttsSeg').addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b) return;
    db.set.tts = b.dataset.tts; save();
    $$('#ttsSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    toast(db.set.tts === 'audio' ? '改用真人录音发音' : '改用系统朗读');
    speak('example');
  });

  /* ---------------- 离线资料 ---------------- */
  function updateOfflineInfo() {
    if (!window.__offline) return;
    window.__offline.usage().then(function (u) {
      const el = $('#offlineState');
      if (el && u) el.textContent = (u.usage / 1048576).toFixed(0) + ' MB';
    }).catch(function () { });
  }

  const offBtn = $('#btnOffline');
  if (offBtn && window.__offline) {
    offBtn.addEventListener('click', function () {
      if (offBtn.dataset.busy) return;
      offBtn.dataset.busy = '1';
      const wrap = $('#offWrap'), bar = $('#offBar'), txt = $('#offTxt');
      wrap.hidden = false;
      bar.style.width = '0%';
      txt.textContent = '准备中…';
      window.__offline.downloadAll(function (s) {
        if (s.phase === 'data') {
          txt.textContent = '题库数据 ' + s.i + ' / ' + s.n + '（' + s.label + '）';
          bar.style.width = Math.round((s.i / Math.max(1, s.n)) * 15) + '%';
        } else if (s.phase === 'audio') {
          txt.textContent = '听力音频 ' + s.i + ' / ' + s.n;
          bar.style.width = (15 + Math.round((s.i / Math.max(1, s.n)) * 85)) + '%';
        }
      }).then(function () {
        bar.style.width = '100%';
        txt.textContent = '全部资料已存到本地，以后打开就不用重新下了';
        offBtn.dataset.busy = '';
        toast('离线资料下载完成');
        updateOfflineInfo();
      }).catch(function (err) {
        txt.textContent = '失败：' + err.message;
        offBtn.dataset.busy = '';
      });
    });
  }

  const clrBtn = $('#btnClearOffline');
  if (clrBtn && window.__offline) {
    clrBtn.addEventListener('click', function () {
      if (!confirm('清除离线资料？只删缓存的数据和音频，学习记录不动。')) return;
      window.__offline.clearAll().then(function () {
        $('#offWrap').hidden = true;
        toast('已清除离线资料');
        updateOfflineInfo();
      }).catch(function () { toast('清除失败'); });
    });
  }

  /* ---------------- 数据导入导出 ---------------- */
  $('#btnExport').addEventListener('click', function () {
    const blob = new Blob([JSON.stringify(db)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cet6-backup-' + todayKey() + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    toast('备份已导出');
  });
  $('#btnImport').addEventListener('click', function () { $('#fileImport').click(); });
  $('#fileImport').addEventListener('change', function (e) {
    const f = e.target.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const obj = JSON.parse(reader.result);
        if (!obj || typeof obj !== 'object' || !obj.st) throw new Error('bad');
        if (!confirm('用这份备份覆盖当前学习记录？')) return;
        db = Object.assign(defaults(), obj);
        db.set = Object.assign(defaults().set, obj.set || {});
        save();
        applyTheme();
        toast('已恢复备份');
        renderMe();
      } catch (err) { toast('文件格式不对'); }
    };
    reader.readAsText(f);
    e.target.value = '';
  });
  $('#btnReset').addEventListener('click', function () {
    if (!confirm('清空所有学习进度？词库不受影响，但记录无法恢复。')) return;
    db = defaults();
    save();
    applyTheme();
    session.active = false;
    toast('已清空');
    go('learn');
  });

  /* ---------------- 主题 ---------------- */
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function applyTheme() {
    const t = db.set.theme;
    const dark = t === 'dark' || (t === 'auto' && !(mq && mq.matches));
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f1116' : '#f4f5f8');
  }
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (db.set.theme === 'auto') applyTheme(); });

  /* ---------------- Toast ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 1800);
  }

  /* ---------------- 交互绑定 ---------------- */
  $('#tabbar').addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b) return;
    go(b.dataset.screen);
  });

  $('#card').addEventListener('click', revealCard);

  $('#btnPlay').addEventListener('click', function (e) {
    e.stopPropagation();
    if (session.cur) speak(session.cur.w);
  });

  $('#btnSpeakToggle').addEventListener('click', function () {
    db.set.autoSpeak = !db.set.autoSpeak;
    save();
    this.classList.toggle('off', !db.set.autoSpeak);
    toast(db.set.autoSpeak ? '自动发音已开' : '自动发音已关');
  });

  // 随机换一批：打乱剩余队列，或另起一轮（额度用完时自动续一批）
  $('#btnShuffle').addEventListener('click', function () {
    if (!session.active) {
      let q = buildQueue();
      if (!q.length && Object.keys(db.st).length < ORDER.length) {
        dayRec().bonus += 10;
        save();
        q = buildQueue();
      }
      if (q.length) startSession(q);
      else toast('整本词库都学完了，去测试那边练练');
      return;
    }
    if (session.queue.length < 2) { toast('就剩这一张了'); return; }
    shuffleArr(session.queue);
    toast('已打乱这批词');
  });

  $$('.ans').forEach(function (b) {
    b.addEventListener('click', function () {
      if (session.pending) return;
      rate(Number(b.dataset.rate));
    });
  });

  $('#btnNext').addEventListener('click', function () {
    if (!session.pending) return;
    goNext();
  });

  $('#btnPause').addEventListener('click', togglePause);

  // 拼写模式
  function submitSpell() {
    const it = session.cur; if (!it) return;
    const d = INFO.get(it.w);
    const inp = $('#spellInput');
    const val = inp.value.trim().toLowerCase();
    if (!val) return;
    if (val === it.w.toLowerCase()) {
      inp.className = 'ok';
      $('#spellResult').innerHTML = '✅ 正确 <span class="ans-inline">' + it.w + '</span>';
      $('#spellSubmit').textContent = '下一个';
      $('#spellSubmit').dataset.done = 'ok';
      speak(it.w);
    } else {
      inp.className = 'bad';
      $('#spellResult').innerHTML = '❌ 正确拼写是 <b>' + esc(it.w) + '</b>';
      $('#spellSubmit').textContent = '记住了，下一个';
      $('#spellSubmit').dataset.done = 'bad';
    }
  }
  $('#spellSubmit').addEventListener('click', function () {
    const it = session.cur; if (!it) return;
    const done = this.dataset.done;
    if (!done) { submitSpell(); return; }
    this.dataset.done = '';
    this.textContent = '检查';
    rate(done === 'ok' ? 2 : 0);
  });
  $('#spellInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); $('#spellSubmit').click(); }
  });

  // 键盘快捷键（桌面调试）
  document.addEventListener('keydown', function (e) {
    if (currentScreen !== 'learn' || !session.active) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (session.pending) {
      if (e.key === 'p' || e.key === 'P') { e.preventDefault(); togglePause(); return; }
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); goNext(); }
      return;
    }
    if (e.key === '1') rate(0);
    else if (e.key === '2') rate(1);
    else if (e.key === '3') rate(2);
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); revealCard(); }
  });

  /* ---------------- 启动 ---------------- */
  applyTheme();
  renderMe();

  // 今日信息
  const rec = dayRec();
  if (!db.set.autoSpeak) $('#btnSpeakToggle').classList.add('off');

  // PWA service worker
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(function () { });
  }

  // 例句按需加载（优先本地离线缓存）
  let exLoading = false, exFailed = false;
  function ensureExamples(cb) {
    cb = cb || function () { };
    if (window.EXAMPLES || exFailed) { cb(); return; }
    if (exLoading) { setTimeout(function () { ensureExamples(cb); }, 200); return; }
    exLoading = true;
    const done = function (ok) { exLoading = false; if (!ok) exFailed = true; cb(); };
    if (window.__offline) {
      window.__offline.loadScript('examples', 'examples.js')
        .then(function () { done(true); }).catch(function () { done(false); });
      return;
    }
    const s = document.createElement('script');
    s.src = 'examples.js';
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }
  function refreshExample() {
    if (!session.cur) return;
    const d = INFO.get(session.cur.w);
    if (d) $('#example').innerHTML = exampleHtml(d[0]);
  }
  // 后台预取，卡片一翻开就有中文
  ensureExamples(refreshExample);

  // 真题原句按需加载（优先本地离线缓存）
  (function loadReal() {
    const done = function () { if (session.cur) fillReal(session.cur.w); };
    if (window.__offline) {
      window.__offline.loadScript('real', 'real.js').then(done).catch(function () { });
      return;
    }
    const s = document.createElement('script');
    s.src = 'real.js';
    s.onload = done;
    document.head.appendChild(s);
  })();

  // 默认从学习页开始
  go('learn');

  window.__app = {
    get db() { return db; },
    go: go, startSession: startSession, buildQueue: buildQueue,
    ORDER: ORDER, INFO: INFO, UNITS: UNITS,
    save: save, saveSoon: saveSoon, toast: toast, speak: speak, esc: esc,
    ensureExamples: ensureExamples, exampleHtml: exampleHtml, defaultSet: defaults().set
  };
})();
