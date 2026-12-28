/* 六级 · 阅读（选词填空 / 长篇匹配 / 仔细阅读）左右分屏 */
(function () {
  'use strict';
  const A = window.__app;
  if (!A) return;
  const esc = A.esc;

  const root = document.getElementById('readScroll');
  const titleEl = document.getElementById('readTitle');
  const backBtn = document.getElementById('readBack');

  let loading = false, failed = false;
  let cnLoading = false, cnFailed = false;
  const view = { mode: 'list', key: '', sec: '' };

  /* ---------------- 数据 ---------------- */
  function data() { return window.READING || null; }
  function papers() { return (data() || {}).papers || []; }
  function find(k) { return papers().filter(function (p) { return p.k === k; })[0]; }

  /* ---------------- 中文翻译 ---------------- */
  function cnOn() { return A.db.set.readCn !== false; }
  function cnDataOf(key, secId) {
    const d = window.READCN;
    return d && d.papers && d.papers[key] && d.papers[key][secId] || null;
  }
  function ensureCn(cb) {
    if (window.READCN) { cb(); return; }
    if (cnFailed) { A.toast('中文翻译没加载出来，检查一下网络'); return; }
    if (cnLoading) { setTimeout(function () { ensureCn(cb); }, 250); return; }
    cnLoading = true;
    A.toast('正在加载中文翻译…');
    const done = function (ok) { cnLoading = false; if (!ok) cnFailed = true; cb(); };
    if (window.__offline) {
      window.__offline.loadScript('readcn', 'reading-cn.js')
        .then(function () { done(true); }).catch(function () { done(false); });
      return;
    }
    const s = document.createElement('script');
    s.src = 'reading-cn.js';
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }

  function ensure(cb) {
    if (data() || failed) { cb(); return; }
    if (loading) { setTimeout(function () { ensure(cb); }, 200); return; }
    loading = true;
    const done = function (ok) { loading = false; if (!ok) failed = true; cb(); };
    if (window.__offline) {
      window.__offline.loadScript('reading', 'reading.js')
        .then(function () { done(true); }).catch(function () { done(false); });
      return;
    }
    const s = document.createElement('script');
    s.src = 'reading.js';
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }

  /* ---------------- 记录 ---------------- */
  function ansAll() {
    if (!A.db.read || typeof A.db.read !== 'object') A.db.read = {};
    return A.db.read;
  }
  function ansOf(key, sec) { return ansAll()[key + '@' + sec] || {}; }
  function savePick(key, sec, qno, pick) {
    const m = ansAll();
    const id = key + '@' + sec;
    if (!m[id]) m[id] = {};
    m[id][qno] = pick;
    A.saveSoon();
  }
  function clearPick(key, sec, qno) {
    const m = ansAll();
    const id = key + '@' + sec;
    if (m[id]) { delete m[id][qno]; }
    A.saveSoon();
  }
  function hideDoneOn() { return A.db.set.hideDone === true; }
  function excludeOn() { return A.db.set.excludeUsed !== false; }
  function usedMap(saved) {
    const m = {};
    Object.keys(saved).forEach(function (qno) { m[saved[qno]] = Number(qno); });
    return m;
  }
  function resetSec(key, sec) {
    delete ansAll()[key + '@' + sec];
    A.save();
  }
  function paperDone(p) {
    let n = 0;
    p.secs.forEach(function (s) { n += Object.keys(ansOf(p.k, s.id)).length; });
    return n;
  }
  function secRight(key, sec) {
    const s = find(key);
    const meta = s && s.secs.filter(function (x) { return x.id === sec; })[0];
    if (!meta) return 0;
    const got = ansOf(key, sec);
    let ok = 0;
    meta.q.forEach(function (q) { if (got[q.q] && got[q.q] === q.a) ok++; });
    return ok;
  }
  function paperLabel(p) { return p.y + ' 年 ' + p.m + ' 月 · 第 ' + (p.n || 1) + ' 套'; }

  /* ---------------- 渲染入口 ---------------- */
  function render() {
    if (!data() && !failed) {
      root.className = 'read-scroll';
      root.innerHTML = '<div class="empty"><span class="big">⏳</span>正在加载阅读题库…</div>';
      ensure(render);
      return;
    }
    if (failed) {
      root.className = 'read-scroll';
      root.innerHTML = '<div class="empty"><span class="big">📖</span>题库没加载出来，检查一下网络再进来。</div>';
      return;
    }
    backBtn.hidden = view.mode !== 'detail';
    titleEl.textContent = view.mode === 'detail' ? '阅读练习' : '阅读';
    if (view.mode === 'detail') renderDetail();
    else renderList();
  }

  /* ---------------- 列表 ---------------- */
  function renderList() {
    root.className = 'read-scroll';
    const list = papers();
    if (!list.length) {
      root.innerHTML = '<div class="empty"><span class="big">📖</span>没有阅读数据</div>';
      return;
    }
    const byYear = {};
    list.forEach(function (p) { (byYear[p.y] = byYear[p.y] || []).push(p); });
    const years = Object.keys(byYear).sort(function (a, b) { return b - a; });
    let totalQ = 0;
    list.forEach(function (p) { totalQ += p.q; });

    let html = '<p class="qz-lead" style="margin:0 0 14px">六级 Part III 阅读：选词填空、长篇匹配（信息匹配）、仔细阅读两篇，共 ' +
      list.length + ' 套 / ' + totalQ + ' 题。进去以后文章在一边、题目在另一边，中间那条拖着调；右上角「中译」可以随时打开每句话、题干和选项的中文翻译，右下角「译」可以查文章里没把握的词。</p>';
    years.forEach(function (y) {
      html += '<div class="ly-year">' + y + ' 年</div>';
      byYear[y].forEach(function (p) {
        const done = paperDone(p);
        const pct = Math.round(done / p.q * 100);
        html += '<div class="rd-card" data-k="' + esc(p.k) + '">' +
          '<div class="rd-card-main">' +
          '<div class="rd-card-t">' + p.m + ' 月 · 第 ' + (p.n || 1) + ' 套</div>' +
          '<div class="rd-card-tags">' +
          p.secs.map(function (s) {
            return '<span class="rd-tag">' + esc(s.n) + '</span>';
          }).join('') +
          '</div>' +
          '<div class="rd-card-prog"><i style="width:' + pct + '%"></i></div>' +
          '</div>' +
          '<div class="rd-card-num">' + done + '<span>/' + p.q + '</span></div>' +
          '<div class="ly-go">›</div>' +
          '</div>';
      });
    });
    root.innerHTML = html;

    root.querySelectorAll('.rd-card').forEach(function (el) {
      el.onclick = function () {
        const p = find(el.dataset.k);
        view.mode = 'detail';
        view.key = el.dataset.k;
        let def = p.secs[0];
        for (let i = 0; i < p.secs.length; i++) {
          if (!Object.keys(ansOf(p.k, p.secs[i].id)).length) { def = p.secs[i]; break; }
        }
        view.sec = def.id;
        root.scrollTop = 0;
        render();
      };
    });
  }

  /* ---------------- 详情 ---------------- */
  function parasHtml(text) {
    return String(text || '').split(/\n{2,}/).map(function (s) {
      return '<p>' + esc(s.replace(/\n/g, ' ')) + '</p>';
    }).join('');
  }

  function bankOf(sec) {
    const bank = (sec.p && sec.p.bank) || [];
    const map = {};
    bank.forEach(function (w) { map[w[0]] = w[1]; });
    return map;
  }

  /* 选词填空：把 __(26)__ 换成空，答过就显示选的那个词 */
  function blankSpan(sec, saved, n) {
    const bank = bankOf(sec);
    const qno = Number(n);
    const pick = saved[qno];
    const q = sec.q.filter(function (x) { return x.q === qno; })[0];
    const ans = q ? q.a : '';
    let cls = 'rd-blank';
    let label = n;
    if (pick) {
      cls += pick === ans ? ' ok' : ' bad';
      label = bank[pick] || pick;
    }
    return '<span class="' + cls + '" data-n="' + n + '">' + esc(label) + '</span>';
  }

  function clozeEn(sec, saved, text) {
    return esc(text).replace(/__\((\d+)\)__/g, function (all, n) {
      return blankSpan(sec, saved, n);
    });
  }

  function sentBlock(enHtml, cn) {
    return '<span class="rd-sent"><span class="en">' + enHtml + '</span>' +
      (cn ? '<span class="rd-cn">' + esc(cn) + '</span>' : '') + '</span>';
  }

  function clozeHtml(sec, saved, cn) {
    const bank = bankOf(sec);
    const pairs = cn && cn.p;
    let body;
    if (pairs && pairs.length) {
      body = pairs.map(function (para) {
        return '<p>' + para.map(function (x) {
          return sentBlock(clozeEn(sec, saved, x[0]), x[1]);
        }).join('') + '</p>';
      }).join('');
    } else {
      const raw = String((sec.p && sec.p.text) || '');
      body = raw.split(/\n{2,}/).map(function (para) {
        return '<p>' + clozeEn(sec, saved, para.replace(/\n/g, ' ')) + '</p>';
      }).join('');
    }
    let html = '';
    if (bank && Object.keys(bank).length) {
      html += '<div class="rd-bank">' + Object.keys(bank).sort().map(function (k) {
        return '<span class="rd-bank-w"><b>' + esc(k) + '</b>' + esc(bank[k]) + '</span>';
      }).join('') + '</div>';
    }
    return html + '<div class="rd-passage' + (pairs ? ' rd-passage-cn' : '') + '">' + body + '</div>';
  }

  function matchHtml(sec, saved, cn) {
    const title = (sec.p && sec.p.title) || '';
    const paras = (sec.p && sec.p.paras) || [];
    const pairs = cn && cn.p;
    let html = title ? '<h3 class="rd-title">' + esc(title) + '</h3>' : '';
    html += '<div class="rd-passage' + (pairs ? ' rd-passage-cn' : '') + '">' + paras.map(function (x, idx) {
      let inner;
      if (pairs && pairs[idx] && pairs[idx].length) {
        inner = pairs[idx].map(function (s) { return sentBlock(esc(s[0]), s[1]); }).join('');
      } else {
        inner = esc(x[1]);
      }
      return '<p class="rd-para"><b class="rd-pl">' + esc(x[0]) + '</b>' + inner + '</p>';
    }).join('') + '</div>';
    return html;
  }

  function readHtml(sec, saved, cn) {
    const pairs = cn && cn.p;
    if (pairs && pairs.length) {
      return '<div class="rd-passage rd-passage-cn">' + pairs.map(function (para) {
        return '<p>' + para.map(function (x) { return sentBlock(esc(x[0]), x[1]); }).join('') + '</p>';
      }).join('') + '</div>';
    }
    return '<div class="rd-passage">' + parasHtml((sec.p || {}).text) + '</div>';
  }

  function passageHtml(sec, saved, cn) {
    if (sec.p && sec.p.k === 'cloze') return clozeHtml(sec, saved, cn);
    if (sec.p && sec.p.k === 'match') return matchHtml(sec, saved, cn);
    return readHtml(sec, saved, cn);
  }

  function lettersHtml(sec) {
    const bank = bankOf(sec);
    const keys = Object.keys(bank).sort();
    if (keys.length) return keys;
    const labels = ((sec.p && sec.p.paras) || []).map(function (x) { return x[0]; }).filter(Boolean);
    return labels.sort();
  }

  function qHtml(sec, q, saved, cn) {
    const pick = saved[q.q] || '';
    const isMcq = sec.p && sec.p.k === 'read';
    const qcn = cn && cn.q ? cn.q[q.q] : null;
    const stem = esc(q.s) + (qcn && qcn.s ? '<div class="rd-qcn">' + esc(qcn.s) + '</div>' : '');
    let body = '';
    if (isMcq) {
      body = '<div class="rd-opts">' + q.o.map(function (o, oi) {
        let cls = 'rd-opt';
        if (pick) {
          if (o[0] === q.a) cls += ' right';
          else if (o[0] === pick) cls += ' wrong';
          else cls += ' dim';
        }
        const ocn = qcn && qcn.o && qcn.o[oi];
        return '<button class="' + cls + '" data-opt="' + esc(o[0]) + '">' +
          '<span class="k">' + esc(o[0]) + '</span><span class="ot">' + esc(o[1]) +
          (ocn ? '<span class="rd-ocn">' + esc(ocn) + '</span>' : '') +
          '</span></button>';
      }).join('') + '</div>';
    } else {
      const used = excludeOn() ? usedMap(saved) : {};
      body = '<div class="rd-letters">' + lettersHtml(sec).map(function (k) {
        let cls = 'rd-l';
        if (pick) {
          if (k === q.a) cls += ' right';
          else if (k === pick) cls += ' wrong';
          else cls += ' dim';
        }
        const owner = used[k] && used[k] !== q.q ? used[k] : 0;
        if (owner && pick !== k) cls += ' used';
        return '<button class="' + cls + '" data-opt="' + esc(k) + '"' +
          (owner ? ' title="第 ' + owner + ' 题已经选了这个"' : '') + '>' + esc(k) + '</button>';
      }).join('') + '</div>';
    }
    return '<div class="rd-q" data-q="' + q.q + '">' +
      '<div class="rd-qn">第 ' + q.q + ' 题</div>' +
      '<div class="rd-stem">' + stem + '</div>' + body + '</div>';
  }

  function scoreText(p, sec) {
    const saved = ansOf(p.k, sec.id);
    const answered = Object.keys(saved).length;
    const right = secRight(p.k, sec.id);
    return '已答 ' + answered + '/' + sec.q.length + ' · 对 ' + right;
  }

  function cnBtn() {
    return '<button class="split-btn rd-cn-btn' + (cnOn() ? ' on' : '') + '" title="显示 / 隐藏中文翻译">中译</button>';
  }

  function renderDetail() {
    const p = find(view.key);
    if (!p) { view.mode = 'list'; render(); return; }
    let sec = p.secs.filter(function (x) { return x.id === view.sec; })[0];
    if (!sec) { sec = p.secs[0]; view.sec = sec.id; }
    const saved = ansOf(p.k, sec.id);
    const on = cnOn();
    let cn = on ? cnDataOf(p.k, sec.id) : null;
    /* 打开着中译但译文还没下载：先按英文渲染，下载完自己重画 */
    if (on && !window.READCN && !cnLoading && !cnFailed) {
      ensureCn(function () { if (view.mode === 'detail') redrawDetail(); });
    }

    const hidden = hideDoneOn() ? sec.q.filter(function (q) { return saved[q.q]; }).length : 0;
    const qs = hideDoneOn() ? sec.q.filter(function (q) { return !saved[q.q]; }) : sec.q;
    let noteHtml = '';
    if (hidden) {
      noteHtml = '<div class="rd-hidden-note" id="rdHiddenNote">已隐藏 <b id="rdHiddenCount">' + hidden + '</b> 道做过的题' +
        '<button class="rd-show-done">显示全部</button></div>';
    }
    let qsHtml;
    if (qs.length) qsHtml = qs.map(function (q) { return qHtml(sec, q, saved, cn); }).join('');
    else if (sec.q.length) {
      qsHtml = '<div class="rd-all-done"><span class="big">✅</span>这一节的 ' + sec.q.length + ' 道题都做过了' +
        '<button class="rd-show-done">显示全部</button></div>';
    } else qsHtml = '';

    view.mode = 'detail';
    root.className = 'read-scroll detail';
    root.innerHTML =
      '<div class="rd-top">' +
      '<span class="rd-top-t">' + paperLabel(p) + '</span>' +
      '<div class="rd-tgs">' +
      '<button class="rd-tg' + (hideDoneOn() ? ' on' : '') + '" data-tg="hideDone" title="隐藏已经做过的题">隐藏已做</button>' +
      '<button class="rd-tg' + (excludeOn() ? ' on' : '') + '" data-tg="exclude" title="选过的字母在别的题里标出来">排除已用</button>' +
      '</div></div>' +
      '<div class="rd-chips">' +
      p.secs.map(function (s) {
        const n = Object.keys(ansOf(p.k, s.id)).length;
        return '<button class="rd-chip' + (s.id === sec.id ? ' on' : '') + '" data-sec="' + s.id + '">' +
          esc(s.n) + '<span>' + s.r + (n ? ' · ' + n + '/' + s.q.length : '') + '</span></button>';
      }).join('') +
      '</div>' +
      window.__split.html({
        a: {
          title: sec.n,
          sub: paperLabel(p),
          btn: cnBtn(),
          html: passageHtml(sec, saved, cn)
        },
        b: {
          title: '题目',
          sub: '<span id="rdScore">' + scoreText(p, sec) + '</span>',
          btn: cnBtn() +
            '<button class="split-btn split-mode-btn">⇄ 浮层</button>' +
            '<button class="split-btn ghost" id="rdReset">重做</button>',
          html: noteHtml + qsHtml
        }
      });
    window.__split.mount(root);

    bindDetail(p, sec);
  }

  /* 只重画两个栏，保留各自滚动位置 */
  function redrawDetail() {
    const a = root.querySelector('.split-bd[data-pane="a"]');
    const b = root.querySelector('.split-bd[data-pane="b"]');
    const ta = a ? a.scrollTop : 0, tb = b ? b.scrollTop : 0;
    renderDetail();
    const a2 = root.querySelector('.split-bd[data-pane="a"]');
    const b2 = root.querySelector('.split-bd[data-pane="b"]');
    if (a2) a2.scrollTop = ta;
    if (b2) b2.scrollTop = tb;
  }

  function toggleCn() {
    const on = !cnOn();
    A.db.set.readCn = on;
    A.save();
    if (on && !window.READCN) {
      ensureCn(function () { redrawDetail(); });
      return;
    }
    redrawDetail();
  }

  function bindDetail(p, sec) {
    root.querySelectorAll('.rd-chip').forEach(function (b) {
      b.onclick = function () {
        view.sec = b.dataset.sec;
        root.scrollTop = 0;
        render();
      };
    });

    root.querySelectorAll('.rd-cn-btn').forEach(function (b) {
      b.onclick = function () { toggleCn(); };
    });

    root.querySelectorAll('.rd-tg').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.tg === 'hideDone') A.db.set.hideDone = !hideDoneOn();
        else A.db.set.excludeUsed = !excludeOn();
        A.save();
        redrawDetail();
      };
    });
    root.querySelectorAll('.rd-show-done').forEach(function (b) {
      b.onclick = function () {
        A.db.set.hideDone = false;
        A.save();
        redrawDetail();
      };
    });

    const scoreEl = function () { return document.getElementById('rdScore'); };
    function paintScore() {
      const el = scoreEl();
      if (el) el.textContent = scoreText(p, sec);
    }

    /* 其它题已经选过的字母，重新标一遍 */
    function paintUsed() {
      if (!excludeOn()) return;
      const savedNow = ansOf(p.k, sec.id);
      const used = usedMap(savedNow);
      root.querySelectorAll('.rd-q').forEach(function (el) {
        const qno = Number(el.dataset.q);
        el.querySelectorAll('.rd-l').forEach(function (b) {
          const k = b.dataset.opt;
          if (savedNow[qno] === k) { b.classList.remove('used'); b.removeAttribute('title'); return; }
          const owner = used[k] && used[k] !== qno ? used[k] : 0;
          b.classList.toggle('used', !!owner);
          if (owner) b.title = '第 ' + owner + ' 题已经选了这个';
          else b.removeAttribute('title');
        });
      });
    }

    function syncNote() {
      const n = sec.q.filter(function (q) { return ansOf(p.k, sec.id)[q.q]; }).length;
      const box = root.querySelector('.split-bd[data-pane="b"]');
      let note = document.getElementById('rdHiddenNote');
      if (!note && n && box) {
        box.insertAdjacentHTML('afterbegin',
          '<div class="rd-hidden-note" id="rdHiddenNote">已隐藏 <b id="rdHiddenCount">' + n + '</b> 道做过的题' +
          '<button class="rd-show-done">显示全部</button></div>');
        note = document.getElementById('rdHiddenNote');
        const btn = note.querySelector('.rd-show-done');
        if (btn) btn.onclick = function () { A.db.set.hideDone = false; A.save(); redrawDetail(); };
        return;
      }
      const cnt = document.getElementById('rdHiddenCount');
      if (cnt) cnt.textContent = n;
      if (note && !n) note.remove();
    }

    function autoHide(el) {
      if (!hideDoneOn()) return;
      setTimeout(function () {
        if (!hideDoneOn() || !el.parentNode) return;
        el.classList.add('rd-q-hide');
        setTimeout(function () {
          if (!hideDoneOn()) return;
          if (el.parentNode) el.remove();
          syncNote();
          if (!root.querySelector('.rd-q') && sec.q.length) {
            const box = root.querySelector('.split-bd[data-pane="b"]');
            if (box && !box.querySelector('.rd-all-done')) {
              box.insertAdjacentHTML('beforeend', '<div class="rd-all-done"><span class="big">✅</span>这一节都做完了' +
                '<button class="rd-show-done">显示全部</button></div>');
              const btn = box.querySelector('.rd-all-done .rd-show-done');
              btn.onclick = function () { A.db.set.hideDone = false; A.save(); redrawDetail(); };
            }
          }
        }, 260);
      }, 1900);
    }

    paintUsed();

    root.querySelectorAll('.rd-q').forEach(function (el) {
      const qno = Number(el.dataset.q);
      const q = sec.q.filter(function (x) { return x.q === qno; })[0];
      if (!q) return;

      function paint(pick) {
        el.querySelectorAll('[data-opt]').forEach(function (b) {
          const k = b.dataset.opt;
          b.classList.remove('right', 'wrong', 'dim');
          if (!pick) return;
          if (k === q.a) b.classList.add('right');
          else if (k === pick) b.classList.add('wrong');
          else b.classList.add('dim');
        });
      }
      paint(ansOf(p.k, sec.id)[qno] || '');

      el.querySelectorAll('[data-opt]').forEach(function (b) {
        b.onclick = function () {
          const pick = b.dataset.opt;
          const mine = ansOf(p.k, sec.id)[qno];
          const used = usedMap(ansOf(p.k, sec.id));
          const owner = used[pick];

          /* 点已选的那个字母＝取消（选词填空可以把它让出来） */
          if (mine === pick && (sec.id === 'cloze' || sec.id === 'match')) {
            clearPick(p.k, sec.id, qno);
            paint('');
            paintScore();
            paintUsed();
            if (sec.id === 'cloze') {
              const span = root.querySelector('.rd-blank[data-n="' + qno + '"]');
              if (span) {
                span.textContent = qno;
                span.classList.remove('ok', 'bad');
              }
            }
            return;
          }

          /* 选词填空：一个词只能用一次，选中别处用过的就挪过来 */
          if (owner && owner !== qno && sec.id === 'cloze' && excludeOn()) {
            clearPick(p.k, sec.id, owner);
            A.toast('这个词原来是第 ' + owner + ' 题的，已经挪过来');
            const oldQ = root.querySelector('.rd-q[data-q="' + owner + '"]');
            if (oldQ) {
              oldQ.querySelectorAll('[data-opt]').forEach(function (x) {
                x.classList.remove('right', 'wrong', 'dim');
              });
            }
            const oldSpan = root.querySelector('.rd-blank[data-n="' + owner + '"]');
            if (oldSpan) {
              oldSpan.textContent = owner;
              oldSpan.classList.remove('ok', 'bad');
            }
          }

          savePick(p.k, sec.id, qno, pick);
          paint(pick);
          paintScore();
          paintUsed();
          /* 选词填空：文章里的空也跟着变成选中的词 */
          if (sec.id === 'cloze') {
            const span = root.querySelector('.rd-blank[data-n="' + qno + '"]');
            if (span) {
              const word = bankOf(sec)[pick] || pick;
              span.textContent = word;
              span.classList.toggle('ok', pick === q.a);
              span.classList.toggle('bad', pick !== q.a);
            }
          }
          autoHide(el);
        };
      });
    });

    const rs = document.getElementById('rdReset');
    if (rs) rs.onclick = function () {
      if (!confirm('清空这一节的作答记录，重做一遍？')) return;
      resetSec(p.k, sec.id);
      root.scrollTop = 0;
      render();
    };
  }

  backBtn.onclick = function () {
    view.mode = 'list';
    view.key = '';
    view.sec = '';
    root.scrollTop = 0;
    render();
  };

  window.__read = { render: render };
})();
