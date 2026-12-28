/* 六级单词 · 词测模块（词性 / 形近 / 例句填空 / 搭配） */
(function () {
  'use strict';
  const A = window.__app;
  if (!A) return;
  const { INFO, ORDER } = A;
  function examples() { return window.EXAMPLES || {}; }
  const esc = A.esc;

  const MAIN_POS = ['n', 'v', 'adj', 'adv'];
  const POS_CN = {
    n: '名词 n.', v: '动词 v.', adj: '形容词 adj.', adv: '副词 adv.',
    prep: '介词 prep.', conj: '连词 conj.', pron: '代词 pron.'
  };
  const POS_SHORT = { n: '名词', v: '动词', adj: '形容词', adv: '副词', prep: '介词', conj: '连词', pron: '代词' };

  function normPos(p) {
    if (p === 'vt' || p === 'vi') return 'v';
    if (p === 'a') return 'adj';
    return p;
  }

  const _posCache = new Map();
  function posSet(w) {
    if (_posCache.has(w)) return _posCache.get(w);
    const s = new Set();
    const d = INFO.get(w);
    if (d) {
      for (const x of d[2]) {
        const m = x.match(/^([a-z]+)\./);
        if (m) s.add(normPos(m[1]));
      }
    }
    _posCache.set(w, s);
    return s;
  }
  function singlePos(w) {
    const s = posSet(w);
    if (s.size !== 1) return '';
    const p = s.values().next().value;
    return MAIN_POS.indexOf(p) >= 0 ? p : '';
  }
  function meanOf(w, i) {
    const d = INFO.get(w);
    if (!d) return '';
    const s = d[2][i || 0] || d[2][0] || '';
    return s.replace(/^[a-z]+\.\s*/, '');
  }

  /* ---------- 随机工具 ---------- */
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pickOne(a) { return a[rnd(a.length)]; }
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function sample(arr, n, exclude) {
    const ex = new Set(exclude || []);
    const pool = arr.filter(function (x) { return !ex.has(x); });
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, n);
  }

  /* ---------- 形近词 ---------- */
  function similarPool(w, pool) {
    const pre = w.slice(0, 3);
    const pre2 = w.slice(0, 2);
    let list = pool.filter(function (x) {
      return x !== w && (x.slice(0, 3) === pre || (x.slice(0, 2) === pre2 && Math.abs(x.length - w.length) <= 2));
    });
    if (list.length < 3) {
      list = list.concat(pool.filter(function (x) {
        return x !== w && list.indexOf(x) < 0 && x[0] === w[0] && Math.abs(x.length - w.length) <= 2;
      }));
    }
    return list;
  }

  /* ---------- 出题器 ---------- */
  function genPos(pool) {
    const cands = pool.filter(function (w) { return singlePos(w); });
    if (!cands.length) return null;
    const w = pickOne(cands);
    const p = singlePos(w);
    const others = MAIN_POS.filter(function (x) { return x !== p; });
    const opts = shuffle([p].concat(others));
    return {
      type: 'pos', label: '词性判断', word: w,
      prompt: esc(w),
      sub: '这个词属于哪类词？',
      options: opts.map(function (x) { return POS_CN[x]; }),
      answer: opts.indexOf(p),
      explain: '<b>' + esc(w) + '</b> 是' + POS_SHORT[p] + '，释义：' + esc(meanOf(w))
    };
  }

  function genOdd(pool) {
    const groups = MAIN_POS.map(function (p) {
      return { p: p, g: pool.filter(function (w) { return singlePos(w) === p; }) };
    }).filter(function (x) { return x.g.length >= 3; });
    if (groups.length < 2) return null;
    const diff = pickOne(groups);
    const same = pickOne(groups.filter(function (x) { return x.p !== diff.p; }));
    const three = sample(same.g, 3);
    const one = pickOne(diff.g);
    const opts = shuffle(three.concat([one]));
    return {
      type: 'odd', label: '词性区分', word: one,
      prompt: '下面哪个词的词性跟另外三个不同？',
      sub: '',
      options: opts.map(esc),
      answer: opts.indexOf(one),
      explain: '<b>' + esc(one) + '</b> 是' + POS_SHORT[diff.p] + '，其余三个都是' + POS_SHORT[same.p]
    };
  }

  function genE2C(pool) {
    const w = pickOne(pool);
    const right = meanOf(w);
    if (!right) return null;
    const dis = [];
    const used = {};
    used[right] = 1;
    const others = sample(pool.filter(function (x) { return x !== w; }), 30);
    for (const o of others) {
      const m = meanOf(o);
      if (m && !used[m]) { used[m] = 1; dis.push(m); }
      if (dis.length >= 3) break;
    }
    if (dis.length < 3) return null;
    const opts = shuffle([right].concat(dis));
    return {
      type: 'e2c', label: '英译选义', word: w,
      prompt: esc(w),
      sub: '选出它的中文释义',
      options: opts.map(esc),
      answer: opts.indexOf(right),
      explain: '<b>' + esc(w) + '</b>：' + esc(right)
    };
  }

  function firstPos(w) {
    const s = posSet(w);
    return s.size ? s.values().next().value : '';
  }
  function samePosPool(w, pool) {
    const p = firstPos(w);
    if (!p) return [];
    return pool.filter(function (x) { return x !== w && posSet(x).has(p); });
  }

  function genC2E(pool) {
    const w = pickOne(pool);
    const right = w;
    const mean = meanOf(w);
    if (!mean) return null;
    const p = firstPos(w);
    // 干扰项优先同词性，避免"看词性就能排除"
    let dis = sample(similarPool(w, samePosPool(w, pool).length >= 6 ? samePosPool(w, pool) : pool), 3);
    if (dis.length < 3) {
      dis = dis.concat(sample(pool.filter(function (x) { return x !== w && dis.indexOf(x) < 0; }), 3 - dis.length));
    }
    if (dis.length < 3) return null;
    const opts = shuffle([right].concat(dis));
    return {
      type: 'c2e', label: '中译选词', word: w,
      prompt: (p ? '<span class="qt-pos">' + esc(p) + '.</span>' : '') + esc(mean),
      sub: p ? '根据词性和释义，选出对应的单词' : '选出对应的单词',
      options: opts.map(esc),
      answer: opts.indexOf(right),
      explain: '<b>' + esc(w) + '</b> ' + (p ? '（' + esc(p) + '.）' : '') + '：' + esc(mean)
    };
  }

  function genConfuse(pool) {
    const w = pickOne(pool);
    const mean = meanOf(w);
    if (!mean) return null;
    const sp = samePosPool(w, pool);
    let dis = sample(similarPool(w, sp.length >= 6 ? sp : pool), 3);
    if (dis.length < 3) {
      dis = dis.concat(sample(pool.filter(function (x) { return x !== w && dis.indexOf(x) < 0; }), 3 - dis.length));
    }
    if (dis.length < 3) return null;
    const opts = shuffle([w].concat(dis));
    return {
      type: 'confuse', label: '形近辨析', word: w,
      prompt: esc(mean),
      sub: '四个词长得很像，选对的那个',
      options: opts.map(esc),
      answer: opts.indexOf(w),
      explain: '<b>' + esc(w) + '</b>：' + esc(mean) +
        '；另外几个是 ' + dis.slice(0, 3).map(esc).join(' / ')
    };
  }

  function genCloze(pool) {
    const EX = examples();
    const R = window.REAL || {};
    const realOK = pool.filter(function (w) { return R[w] && R[w][0]; });
    const aiOK = pool.filter(function (w) { return EX[w]; });
    if (!realOK.length && !aiOK.length) return null;
    let w, sent, note, cn;
    if (realOK.length && (!aiOK.length || Math.random() < 0.7)) {
      w = pickOne(realOK);
      sent = R[w][0];
      cn = R[w][2] || '';
      note = '真题原句 · ' + R[w][1];
    } else {
      w = pickOne(aiOK);
      sent = EX[w][0];
      cn = EX[w][1] || '';
      note = EX[w][1] ? '例句 · ' + EX[w][1] : '';
    }
    const re = new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
    if (!re.test(sent)) return null;
    const blanked = sent.replace(re, '＿＿＿＿');
    const sp = samePosPool(w, pool);
    let dis = sample(similarPool(w, sp.length >= 6 ? sp : pool), 3);
    if (dis.length < 3) {
      dis = dis.concat(sample(pool.filter(function (x) { return x !== w && dis.indexOf(x) < 0; }), 3 - dis.length));
    }
    if (dis.length < 3) return null;
    const opts = shuffle([w].concat(dis));
    return {
      type: 'cloze', label: '例句填空', word: w,
      prompt: esc(blanked).replace(/＿＿＿＿/g, '<em>＿＿＿＿</em>'),
      small: true,
      sub: '<i>' + esc(note) + '</i>',
      options: opts.map(esc),
      answer: opts.indexOf(w),
      explain: '<b>' + esc(w) + '</b> ' + esc(meanOf(w)) +
        '<span class="ex">' + esc(sent) + '</span>' +
        (cn ? '<span class="ex cn">' + esc(cn) + '</span>' : '')
    };
  }

  function genColloc(pool) {
    const cands = pool.filter(function (w) {
      const d = INFO.get(w);
      return d && d[3] && new RegExp('\\b' + w + '\\b', 'i').test(d[3]);
    });
    if (!cands.length) return null;
    const w = pickOne(cands);
    const d = INFO.get(w);
    let u = d[3].split(/[\u4e00-\u9fff]/)[0].trim().replace(/[，,;；\/]+$/, '');
    const re = new RegExp('\\b' + w + '\\b', 'i');
    if (!re.test(u)) return null;
    const blank = u.replace(re, '＿＿＿＿');
    if (blank.length < 4 || blank.length > 60) return null;
    let dis = sample(similarPool(w, pool), 3);
    if (dis.length < 3) {
      dis = dis.concat(sample(pool.filter(function (x) { return x !== w && dis.indexOf(x) < 0; }), 3 - dis.length));
    }
    if (dis.length < 3) return null;
    const opts = shuffle([w].concat(dis));
    return {
      type: 'colloc', label: '固定搭配', word: w,
      prompt: esc(blank).replace(/＿＿＿＿/g, '<em>＿＿＿＿</em>'),
      small: true,
      sub: '补全常用搭配',
      options: opts.map(esc),
      answer: opts.indexOf(w),
      explain: '<b>' + esc(w) + '</b> ' + esc(meanOf(w)) + '<span class="ex">' + esc(d[3]) + '</span>'
    };
  }

  const GENS = {
    pos: genPos, odd: genOdd, e2c: genE2C, c2e: genC2E,
    confuse: genConfuse, cloze: genCloze, colloc: genColloc
  };
  const WEIGHTS = [
    ['cloze', 30], ['confuse', 20], ['odd', 13], ['pos', 13],
    ['c2e', 10], ['e2c', 8], ['colloc', 6]
  ];
  const TYPE_LIST = [
    ['cloze', '例句填空', '把单词填回真实句子'],
    ['e2c', '英译选义', '看单词选中文释义'],
    ['c2e', '中译选词', '看释义选英文单词'],
    ['confuse', '形近辨析', '长得像的词选对的'],
    ['pos', '词性判断', '判断单词是名/动/形/副'],
    ['odd', '词性区分', '挑出词性不同的那个'],
    ['colloc', '固定搭配', '补全 be ___ in 这类搭配']
  ];

  // 出题类型：用户在测试页自己勾，存在 db.set.quizTypes
  function enabledTypes() {
    const all = TYPE_LIST.map(function (t) { return t[0]; });
    const s = A.db.set && A.db.set.quizTypes;
    if (!Array.isArray(s)) return all;
    const on = all.filter(function (k) { return s.indexOf(k) >= 0; });
    return on.length ? on : all;
  }
  function setEnabledTypes(list) {
    if (!A.db.set.quizTypes) A.db.set.quizTypes = TYPE_LIST.map(function (t) { return t[0]; });
    A.db.set.quizTypes = list.slice();
    A.save();
  }

  function weightedType() {
    const on = enabledTypes();
    const pool = WEIGHTS.filter(function (w) { return on.indexOf(w[0]) >= 0; });
    const use = pool.length ? pool : WEIGHTS;
    let tot = 0;
    for (const w of use) tot += w[1];
    let r = Math.random() * tot;
    for (const w of use) {
      r -= w[1];
      if (r <= 0) return w[0];
    }
    return use[0][0];
  }

  function makeQuestion(pool) {
    const used = {};
    for (let i = 0; i < 14; i++) {
      const t = weightedType();
      if (used[t] >= 2) continue;
      used[t] = (used[t] || 0) + 1;
      let q = null;
      try { q = GENS[t](pool); } catch (e) { q = null; }
      if (q) return q;
    }
    return genE2C(pool) || genC2E(pool);
  }

  /* ---------- 状态 ---------- */
  const Q = {
    state: 'intro',
    range: 'all',
    size: 10,
    list: [],
    idx: 0,
    right: 0,
    answers: [],
    locked: false,
    picked: -1,
    started: 0
  };

  const root = $('#quizScroll');
  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }

  /* 例句按需加载（交给 app.js 统管，卡片那边也要用） */
  let exFailed = false;
  function ensureExamples(cb) {
    if (window.EXAMPLES) { cb(); return; }
    A.ensureExamples(cb);
  }

  function pool() {
    if (Q.range === 'learned') {
      const st = A.db.st || {};
      return ORDER.filter(function (w) { return st[w] && st[w].s !== 'new'; });
    }
    return ORDER.slice();
  }

  function start() {
    const p = pool();
    if (p.length < 5) {
      A.toast(Q.range === 'learned' ? '学过的词还太少，先去背几个' : '词库太小');
      return;
    }
    Q.list = [];
    const seen = new Set();
    for (let i = 0; i < Q.size * 3 && Q.list.length < Q.size; i++) {
      const q = makeQuestion(p);
      if (!q) continue;
      const key = q.type + ':' + q.word;
      if (seen.has(key)) continue;
      seen.add(key);
      Q.list.push(q);
    }
    if (!Q.list.length) { A.toast('出题失败，换个范围试试'); return; }
    Q.state = 'run';
    Q.idx = 0;
    Q.right = 0;
    Q.answers = [];
    Q.started = Date.now();
    Q.locked = false;
    Q.picked = -1;
    Q.recorded = false;
    renderQuestion();
  }

  function renderQuestion() {
    const q = Q.list[Q.idx];
    if (!q) { finish(); return; }
    const answered = Q.locked && Q.picked >= 0;
    const pct = Math.round((Q.idx / Q.list.length) * 100);
    const opts = q.options.map(function (o, i) {
      let cls = 'qopt';
      if (answered) {
        if (i === q.answer) cls += ' right';
        else if (i === Q.picked) cls += ' wrong';
        else cls += ' dim';
      }
      return '<button class="' + cls + '" data-i="' + i + '"><span class="k">' + 'ABCD'[i] + '</span><span>' + o + '</span></button>';
    }).join('');
    const explainHtml = answered
      ? (Q.picked === q.answer ? '<b style="color:var(--good)">答对了</b>　' : '<b style="color:var(--again)">答错了</b>　') + q.explain
      : '';
    root.innerHTML =
      '<div class="qz-run">' +
      '<div class="qz-top"><div class="bar"><i style="width:' + pct + '%"></i></div><b>' + (Q.idx + 1) + ' / ' + Q.list.length + '</b></div>' +
      '<div class="qz-badge">' + esc(q.label) + '</div>' +
      '<div class="qz-prompt' + (q.small ? ' small' : '') + '">' + q.prompt + '</div>' +
      (q.sub ? '<div class="qz-sub">' + q.sub + '</div>' : '<div class="qz-sub"></div>') +
      '<div class="qz-opts">' + opts + '</div>' +
      '<div class="qz-explain" id="qzExp"' + (answered ? '' : ' style="display:none"') + '>' + explainHtml + '</div>' +
      '<button class="qz-next" id="qzNext"' + (answered ? '' : ' disabled') + '>' +
      (answered ? (Q.idx === Q.list.length - 1 ? '看结果' : '下一题') : '下一题') + '</button>' +
      '</div>';
    $$('.qopt').forEach(function (b) {
      b.addEventListener('click', function () { choose(Number(b.dataset.i)); });
    });
    $('#qzNext').addEventListener('click', next);
  }

  function choose(i) {
    if (Q.locked) return;
    Q.locked = true;
    Q.picked = i;
    const q = Q.list[Q.idx];
    const correct = i === q.answer;
    if (correct) Q.right++;
    Q.answers.push({ q: q, picked: i, correct: correct });
    A.db.quiz = A.db.quiz || [];
    $$('.qopt').forEach(function (b, k) {
      b.classList.add('dim');
      if (k === q.answer) { b.classList.remove('dim'); b.classList.add('right'); }
      else if (k === i) { b.classList.remove('dim'); b.classList.add('wrong'); }
    });
    const exp = $('#qzExp');
    exp.style.display = 'block';
    exp.innerHTML = (correct ? '<b style="color:var(--good)">答对了</b>　' : '<b style="color:var(--again)">答错了</b>　') + q.explain;
    const nb = $('#qzNext');
    nb.disabled = false;
    nb.textContent = Q.idx === Q.list.length - 1 ? '看结果' : '下一题';
    if (q.word) A.db.lastQuiz = { w: q.word, ok: correct, type: q.type, t: Date.now() };
  }

  function next() {
    Q.idx++;
    Q.locked = false;
    Q.picked = -1;
    if (Q.idx >= Q.list.length) finish();
    else renderQuestion();
  }

  function finish() {
    Q.state = 'done';
    const total = Q.list.length;
    const score = Q.right;
    if (!Q.recorded) {
      Q.recorded = true;
      A.db.quiz = A.db.quiz || [];
      A.db.quiz.push({ t: Date.now(), n: total, ok: score, range: Q.range });
      if (A.db.quiz.length > 60) A.db.quiz = A.db.quiz.slice(-60);
      A.saveSoon();
    }

    const pct = Math.round(score / total * 100);
    const wrong = Q.answers.filter(function (a) { return !a.correct; });
    const tip = pct >= 90 ? '很稳，继续保持。' : pct >= 70 ? '基本掌握，错的那几个记一下。' : pct >= 50 ? '还有明显漏洞，建议回词库再过一遍。' : '这组词还不熟，先回学习页认一遍。';
    const review = wrong.length ? ('<div class="qz-review"><div class="chart-title"><span>错题</span><span>' + wrong.length + ' 题</span></div>' +
      wrong.map(function (a) {
        const q = a.q;
        return '<div class="rw"><b>' + esc(q.word || '') + '</b><span class="bad">你选了：' + q.options[a.picked] + '</span>' +
          '<span class="ok">正确：' + q.options[q.answer] + '</span></div>';
      }).join('') + '</div>') : '';

    root.innerHTML =
      '<div class="qz-done">' +
      '<div class="qz-score">' + score + '<small> / ' + total + '</small></div>' +
      '<h3>' + (pct >= 90 ? '全对得漂亮' : pct >= 70 ? '还不错' : pct >= 50 ? '勉强及格' : '还需要再练') + '</h3>' +
      '<p class="tip">正确率 ' + pct + '%　' + tip + '</p>' +
      review +
      '<button class="qz-start" id="qzAgain">再来一轮</button>' +
      '<button class="btn-ghost" id="qzBack" style="margin-top:10px">换范围</button>' +
      '</div>';
    $('#qzAgain').addEventListener('click', start);
    $('#qzBack').addEventListener('click', function () { Q.state = 'intro'; render(); });
  }

  function renderIntro() {
    const learned = pool().length;
    const enough = Q.range !== 'learned' || learned >= 5;
    const on = enabledTypes();
    const chips = TYPE_LIST.map(function (t) {
      const yes = on.indexOf(t[0]) >= 0;
      return '<button class="tchip' + (yes ? ' on' : '') + '" data-t="' + t[0] + '">' +
        '<b>' + t[1] + '</b><span>' + t[2] + '</span></button>';
    }).join('');
    root.innerHTML =
      '<div class="qz-intro">' +
      '<p class="qz-lead">从词库里现取的题，考的是「认得准不准」，不是背了多少。题型自己挑，想专攻哪一类就只留哪一类。</p>' +
      '<div class="qz-sec-head"><span>题型</span><button class="qz-link" id="qzAllTypes">' +
      (on.length === TYPE_LIST.length ? '全部取消' : '全选') + '</button></div>' +
      '<div class="qz-types" id="qzTypes">' + chips + '</div>' +
      '<div class="qz-sec-head"><span>题量</span></div>' +
      '<div class="qz-count-row"><div class="seg" id="qzSize">' +
      [10, 15, 20].map(function (n) { return '<button data-n="' + n + '"' + (n === Q.size ? ' class="on"' : '') + '>' + n + ' 题</button>'; }).join('') +
      '</div></div>' +
      '<button class="qz-start" id="qzStart"' + (enough ? '' : ' disabled') + '>' +
      (Q.range === 'learned'
        ? (enough ? '开始 · ' + learned + ' 个学过的词 · ' + on.length + ' 类题' : '学过的词还不到 5 个，先去背几个')
        : '开始 · ' + ORDER.length + ' 个词 · ' + on.length + ' 类题') +
      '</button>' +
      '</div>';
    $$('#qzSize button').forEach(function (b) {
      b.addEventListener('click', function () {
        Q.size = Number(b.dataset.n);
        $$('#qzSize button').forEach(function (x) { x.classList.toggle('on', x === b); });
      });
    });
    $$('#qzTypes .tchip').forEach(function (b) {
      b.addEventListener('click', function () {
        const t = b.dataset.t;
        let cur = enabledTypes().slice();
        const i = cur.indexOf(t);
        if (i >= 0) {
          if (cur.length === 1) { A.toast('至少留一类题'); return; }
          cur.splice(i, 1);
        } else {
          cur.push(t);
        }
        setEnabledTypes(cur);
        b.classList.toggle('on');
        renderIntro();
      });
    });
    const allBtn = $('#qzAllTypes');
    if (allBtn) allBtn.addEventListener('click', function () {
      setEnabledTypes(on.length === TYPE_LIST.length ? [] : TYPE_LIST.map(function (t) { return t[0]; }));
      renderIntro();
    });
    $('#qzStart').addEventListener('click', start);
  }

  function render() {
    if (!window.EXAMPLES && !exFailed && Q.state !== 'run') {
      root.innerHTML = '<div class="empty"><span class="big">⏳</span>正在准备例句…</div>';
      ensureExamples(render);
      return;
    }
    if (Q.state === 'run') { renderQuestion(); return; }
    if (Q.state === 'done') { finish(); return; }
    renderIntro();
  }

  document.getElementById('quizRange').addEventListener('click', function (e) {
    const b = e.target.closest('button');
    if (!b) return;
    Q.range = b.dataset.range;
    Q.state = 'intro';
    $$('#quizRange button').forEach(function (x) { x.classList.toggle('on', x === b); });
    render();
  });

  window.__quiz = { render: render };
})();
