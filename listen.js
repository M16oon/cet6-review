/* 六级单词 · 听力真题区 */
(function () {
  'use strict';
  const A = window.__app;
  if (!A) return;
  const esc = A.esc;

  let view = { mode: 'list', key: null, g: '' };
  let lyMode = 'lines';
  let loading = false, failed = false;
  const audioCache = new Map();

  /* ---------- 本地存储（IndexedDB，刷新/关页面后仍保留） ---------- */
  const IDB_NAME = 'cet6-audio';
  const IDB_STORE = 'files';
  let idbPromise = null;
  function idb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return idbPromise;
  }
  function idbGet(key) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const r = tx.objectStore(IDB_STORE).get(key);
        r.onsuccess = function () { resolve(r.result || null); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }
  function idbPut(key, blob) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const r = tx.objectStore(IDB_STORE).put(blob, key);
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }
  function idbDel(key) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const r = tx.objectStore(IDB_STORE).delete(key);
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }
  function idbKeys() {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const r = tx.objectStore(IDB_STORE).getAllKeys();
        r.onsuccess = function () { resolve(r.result || []); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function fetchAudio(key, onProgress) {
    const url = 'audio/' + encodeURIComponent(key) + '.m4a';
    let ctrl = null, timer = null;
    if (window.AbortController) {
      ctrl = new AbortController();
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { } }, 90000);
    }
    const opts = ctrl ? { signal: ctrl.signal } : {};
    const done = function () { if (timer) clearTimeout(timer); };
    return fetch(url, opts).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const total = Number(res.headers.get('content-length') || 0);
      if (!res.body || !res.body.getReader) {
        return res.blob().then(function (b) {
          if (onProgress) onProgress(b.size, b.size);
          return b;
        });
      }
      const reader = res.body.getReader();
      const chunks = [];
      let recv = 0;
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return new Blob(chunks, { type: 'audio/mp4' });
          chunks.push(r.value);
          recv += r.value.length;
          if (onProgress) onProgress(recv, total);
          return pump();
        });
      }
      return pump();
    }).then(function (b) { done(); return b; }, function (e) { done(); throw e; });
  }

  function loadAudio(key, onProgress) {
    if (audioCache.has(key)) return Promise.resolve(audioCache.get(key));
    return idbGet(key).catch(function () { return null; }).then(function (cached) {
      if (cached) {
        const u = URL.createObjectURL(cached);
        audioCache.set(key, u);
        return u;
      }
      return fetchAudio(key, onProgress).then(function (blob) {
        idbPut(key, blob).catch(function () { });
        const u = URL.createObjectURL(blob);
        audioCache.set(key, u);
        return u;
      });
    });
  }

  const root = document.getElementById('listenScroll');
  const titleEl = document.getElementById('listenTitle');
  const backBtn = document.getElementById('listenBack');

  function audioBlock(p) {
    if (!p.a) {
      return '<div class="ly-noaudio">这一套没带音频文件，可以当听力原文精读：先做题，再对照原文找答案出处。</div>';
    }
    const cached = audioCache.get(p.k);
    return '<div class="ly-audio">' +
      '<div class="ly-load" data-load="' + p.k + '"' + (cached ? ' style="display:none"' : '') + '>' +
      '<div class="ly-load-bar"><i data-bar="' + p.k + '"></i></div>' +
      '<div class="ly-load-txt" data-txt="' + p.k + '">准备下载音频…</div>' +
      '</div>' +
      '<audio controls preload="none" data-audio="' + p.k + '"' +
      (cached ? ' src="' + cached + '"' : ' style="display:none"') + '></audio>' +
      '</div>';
  }

  function ensure(cb) {
    if (window.LISTEN || failed) { cb(); return; }
    if (loading) { setTimeout(function () { ensure(cb); }, 200); return; }
    loading = true;
    if (window.__offline) {
      window.__offline.loadScript('listening', 'listening.js').then(function () {
        loading = false; cb();
      }).catch(function () {
        loading = false; failed = true; cb();
      });
      return;
    }
    const s = document.createElement('script');
    s.src = 'listening.js';
    s.onload = function () { loading = false; cb(); };
    s.onerror = function () { loading = false; failed = true; cb(); };
    document.head.appendChild(s);
  }

  function papers() { return (window.LISTEN || {}).papers || []; }

  function savedOf(key) {
    const m = A.db.listen || {};
    return m[key] || {};
  }
  function saveAnswer(key, qno, pick) {
    if (!A.db.listen) A.db.listen = {};
    if (!A.db.listen[key]) A.db.listen[key] = {};
    A.db.listen[key][qno] = pick;
    A.saveSoon();
  }

  function render() {
    if (!window.LISTEN && !failed) {
      root.className = 'listen-scroll';
      root.innerHTML = '<div class="empty"><span class="big">⏳</span>正在加载听力题库…</div>';
      ensure(render);
      return;
    }
    backBtn.hidden = view.mode !== 'detail';
    titleEl.textContent = view.mode === 'detail' ? '听力练习' : '听力';
    if (view.mode === 'detail') renderDetail();
    else renderList();
  }

  function renderList() {
    root.className = 'listen-scroll';
    const list = papers();
    if (!list.length) {
      root.innerHTML = '<div class="empty"><span class="big">🎧</span>没有听力数据</div>';
      return;
    }
    const withAudio = list.filter(function (p) { return p.a; });
    const byYear = {};
    list.forEach(function (p) { (byYear[p.y] = byYear[p.y] || []).push(p); });
    const years = Object.keys(byYear).sort(function (a, b) { return b - a; });
    let html = '<div class="ly-tools">' +
      '<button class="ly-dlall" id="lyDlAll">下载全部音频</button>' +
      '<span class="ly-dlstat" id="lyDlStat"></span>' +
      '</div>' +
      '<p class="qz-lead" style="margin:0 0 12px">六级真题听力，共 ' + list.length + ' 套。点 ↓ 可以先存到手机上，之后没网也能听；点卡片进去做题。</p>';
    years.forEach(function (y) {
      html += '<div class="ly-year">' + y + ' 年</div>';
      byYear[y].forEach(function (p) {
        const done = savedOf(p.k);
        const doneN = Object.keys(done).length;
        html += '<div class="ly-paper" data-k="' + p.k + '">' +
          '<div class="ly-paper-main">' +
          '<div class="ly-paper-t">' + p.m + ' 月 · 第 ' + p.n + ' 套</div>' +
          '<div class="ly-paper-s">' +
          '<span>' + p.groups.length + ' 组 · ' + p.q + ' 题</span>' +
          (doneN ? '<span class="ly-badge">做过 ' + doneN + '/' + p.q + '</span>' : '') +
          (p.a ? '' : '<span class="ly-badge off">无音频</span>') +
          '</div></div>' +
          (p.a ? '<button class="ly-dl" data-dl="' + p.k + '">↓</button>' : '') +
          '<div class="ly-go">›</div></div>';
      });
    });
    root.innerHTML = html;

    const markDownloaded = function (key, yes) {
      const b = root.querySelector('[data-dl="' + key + '"]');
      if (!b) return;
      b.classList.toggle('done', yes);
      b.classList.remove('busy');
      b.textContent = yes ? '✓' : '↓';
    };

    root.querySelectorAll('[data-dl]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        const key = b.dataset.dl;
        if (b.classList.contains('busy')) return;
        if (b.classList.contains('done')) {
          if (!confirm('删除这套音频的本地缓存？')) return;
          idbDel(key).then(function () {
            const u = audioCache.get(key);
            if (u) { URL.revokeObjectURL(u); audioCache.delete(key); }
            markDownloaded(key, false);
            refreshDlStat();
            A.toast('已删除');
          }).catch(function () { A.toast('删除失败'); });
          return;
        }
        b.classList.add('busy');
        b.textContent = '0%';
        loadAudio(key, function (recv, total) {
          if (total) b.textContent = Math.min(100, Math.round(recv / total * 100)) + '%';
          else b.textContent = (recv / 1048576).toFixed(0) + 'M';
        }).then(function () {
          markDownloaded(key, true);
          refreshDlStat();
          A.toast('已存到手机');
        }).catch(function (err) {
          b.classList.remove('busy');
          b.textContent = '↓';
          A.toast('下载失败：' + err.message);
        });
      };
    });

    root.querySelectorAll('.ly-paper').forEach(function (el) {
      el.onclick = function (e) {
        if (e.target.closest('[data-dl]')) return;
        view = { mode: 'detail', key: el.dataset.k, g: '' };
        lyMode = 'lines';
        root.scrollTop = 0;
        render();
      };
    });

    // 全部下载
    const allBtn = document.getElementById('lyDlAll');
    if (allBtn) {
      allBtn.onclick = function () {
        if (allBtn.classList.contains('busy')) return;
        const todo = [];
        idbKeys().catch(function () { return []; }).then(function (keys) {
          const set = {};
          keys.forEach(function (k) { set[k] = 1; });
          withAudio.forEach(function (p) { if (!set[p.k]) todo.push(p); });
          if (!todo.length) { A.toast('全部音频都已经在手机上了'); return; }
          const mb = Math.round(todo.length * 12);
          if (!confirm('还有 ' + todo.length + ' 套没下载，约 ' + mb + ' MB。现在下载吗？')) return;
          allBtn.classList.add('busy');
          let i = 0;
          function step() {
            if (i >= todo.length) {
              allBtn.classList.remove('busy');
              allBtn.textContent = '全部已下载';
              refreshDlStat();
              A.toast('全部下载完成');
              return;
            }
            const p = todo[i++];
            allBtn.textContent = '下载中 ' + i + ' / ' + todo.length;
            loadAudio(p.k, null).then(function () {
              markDownloaded(p.k, true);
              step();
            }).catch(function () { step(); });
          }
          step();
        });
      };
    }

    refreshDlStat();
  }

  function refreshDlStat() {
    idbKeys().catch(function () { return []; }).then(function (keys) {
      const set = {};
      keys.forEach(function (k) { set[k] = 1; });
      const total = papers().filter(function (p) { return p.a; }).length;
      const st = document.getElementById('lyDlStat');
      if (st) st.textContent = Object.keys(set).length + ' / ' + total + ' 已存到本地';
      root.querySelectorAll('[data-dl]').forEach(function (b) {
        if (b.classList.contains('busy')) return;
        const yes = !!set[b.dataset.dl];
        b.classList.toggle('done', yes);
        b.textContent = yes ? '✓' : '↓';
      });
      const allBtn = document.getElementById('lyDlAll');
      if (allBtn && !allBtn.classList.contains('busy')) {
        allBtn.textContent = Object.keys(set).length >= total ? '全部已下载' : '下载全部音频';
      }
    });
  }

  function linesHtml(g) {
    return g.l.map(function (x) {
      const sp = x[0] ? '<b>' + esc(x[0]) + ':</b>' : '';
      const cn = x[2] ? '<i>' + esc(x[2]) + '</i>' : '';
      return '<div class="ly-line">' + sp + esc(x[1]) + cn + '</div>';
    }).join('');
  }

  /* ---------- 关键词听写 ---------- */
  function buildCloze(g) {
    const full = g.l.map(function (x) { return x[1]; }).join(' ');
    const INFO = A.INFO;
    const toks = full.match(/[A-Za-z][A-Za-z'\-]*/g) || [];
    const seen = Object.create(null);
    const cand = [];
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i].toLowerCase();
      if (w.length < 5 || seen[w]) continue;
      if (!INFO.has(w)) continue;
      seen[w] = 1;
      cand.push(w);
    }
    if (cand.length < 4) return null;
    for (let i = cand.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = cand[i]; cand[i] = cand[j]; cand[j] = t;
    }
    const picks = cand.slice(0, 8);
    let html = esc(full);
    const used = [];
    picks.forEach(function (w) {
      const re = new RegExp('\\b' + w + '\\b', 'i');
      if (!re.test(html)) return;
      used.push(w);
      const width = Math.max(3, w.length + 1);
      html = html.replace(re, '<input class="clz-inp" data-a="' + w + '" style="width:' + width + 'ch" ' +
        'autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">');
    });
    if (used.length < 4) return null;
    return { html: html, picks: used };
  }

  function clozeActions(key) {
    return '<div class="clz-actions">' +
      '<button class="clz-check primary" data-ck="' + key + '">核对</button>' +
      '<button class="clz-show" data-cs="' + key + '">显示答案</button>' +
      '</div><div class="clz-result" data-cr="' + key + '"></div>';
  }

  function bindCloze(key) {
    const box = root.querySelector('[data-cbox="' + key + '"]');
    if (!box) return;
    const chk = box.querySelector('[data-ck="' + key + '"]');
    const sho = box.querySelector('[data-cs="' + key + '"]');
    const res = box.querySelector('[data-cr="' + key + '"]');
    if (chk) chk.onclick = function () {
      const ins = box.querySelectorAll('.clz-inp');
      let ok = 0;
      ins.forEach(function (inp) {
        const a = (inp.dataset.a || '').toLowerCase();
        const v = inp.value.trim().toLowerCase();
        inp.classList.remove('ok', 'bad');
        if (v === a) { inp.classList.add('ok'); ok++; }
        else inp.classList.add('bad');
      });
      if (res) {
        res.textContent = '对了 ' + ok + ' / ' + ins.length;
        res.style.color = ok === ins.length ? 'var(--good)' : 'var(--text3)';
      }
    };
    if (sho) sho.onclick = function () {
      box.querySelectorAll('.clz-inp').forEach(function (inp) {
        inp.value = inp.dataset.a;
        inp.classList.remove('bad');
        inp.classList.add('ok');
      });
      if (res) { res.textContent = '答案已填上，再听一遍对照'; res.style.color = 'var(--text3)'; }
    };
  }

  function qHtml(q, saved) {
    return '<div class="ly-q" data-qno="' + q.q + '">' +
      '<div class="ly-qn">第 ' + q.q + ' 题</div>' +
      '<div class="ly-opts">' +
      q.o.map(function (o) {
        let cls = 'ly-opt';
        if (saved) {
          if (o[0] === q.a) cls += ' right';
          else if (o[0] === saved) cls += ' wrong';
          else cls += ' dim';
        }
        return '<button class="' + cls + '" data-opt="' + o[0] + '">' +
          '<span class="k">' + o[0] + '</span><span>' + esc(o[1]) + '</span></button>';
      }).join('') +
      '</div></div>';
  }

  function renderDetail() {
    const p = papers().filter(function (x) { return x.k === view.key; })[0];
    if (!p) { renderList(); return; }
    let g = p.groups.filter(function (x) { return x.k === view.g; })[0];
    if (!g) { g = p.groups[0]; view.g = g.k; }
    const saved = savedOf(p.k);

    root.className = 'listen-scroll detail';
    root.innerHTML =
      '<div class="rd-top">' +
      '<span class="rd-top-t">' + p.y + ' 年 ' + p.m + ' 月 · 第 ' + (p.n || 1) + ' 套</span>' +
      '<span class="rd-top-s">' + p.groups.length + ' 组 · ' + p.q + ' 题</span></div>' +
      '<div class="rd-chips">' +
      p.groups.map(function (x) {
        const n = x.q.filter(function (q) { return saved[q.q]; }).length;
        return '<button class="rd-chip' + (x.k === g.k ? ' on' : '') + '" data-g="' + x.k + '">' +
          '第 ' + x.f + '–' + x.t + ' 题<span>' + (n ? n + '/' + x.q.length : '未做') + '</span></button>';
      }).join('') +
      '</div>' +
      '<div class="ly-audio-wrap">' + audioBlock(p) + '</div>' +
      window.__split.html({
        a: {
          title: '听力原文',
          sub: '第 ' + g.f + '–' + g.t + ' 题',
          btn: '<button class="split-btn" id="lyClozeBtn">' + (lyMode === 'cloze' ? '原文' : '填词') + '</button>',
          html: lyMode === 'cloze' ? clozePane(g) : linesHtml(g)
        },
        b: {
          title: '题目',
          sub: g.q.length + ' 道',
          btn: '<button class="split-btn split-mode-btn">⇄ 浮层</button>',
          html: g.q.map(function (q) { return qHtml(q, saved[q.q]); }).join('')
        }
      });
    window.__split.mount(root);

    // 音频下载进度
    if (p.a && !audioCache.has(p.k)) {
      loadAudio(p.k, function (recv, total) {
        const bar = root.querySelector('[data-bar="' + p.k + '"]');
        const txt = root.querySelector('[data-txt="' + p.k + '"]');
        const pct = total ? Math.min(100, Math.round(recv / total * 100)) : 0;
        if (bar && total) bar.style.width = pct + '%';
        if (txt) {
          txt.textContent = total
            ? '正在下载 ' + pct + '% · ' + (recv / 1048576).toFixed(1) + ' / ' + (total / 1048576).toFixed(1) + ' MB'
            : '正在下载 ' + (recv / 1048576).toFixed(1) + ' MB';
        }
      }).then(function (url) {
        const load = root.querySelector('[data-load="' + p.k + '"]');
        const au = root.querySelector('[data-audio="' + p.k + '"]');
        if (load) load.style.display = 'none';
        if (au) { au.src = url; au.style.display = 'block'; }
      }).catch(function (err) {
        const box = root.querySelector('.ly-audio-wrap');
        if (box) box.style.display = 'none';
        A.toast('音频没下下来，可以先看原文做题');
      });
    }

    bindDetail(p, g, saved);
  }

  /* 填词面板：复用老逻辑，只是搬进左边分屏 */
  function clozePane(g) {
    const c = buildCloze(g);
    if (!c) return '<div class="clz-result">这一组没凑够可以挖的词，换一组试试</div>';
    return '<div class="clz-wrap on" data-cbox="' + g.k + '">' + c.html + clozeActions(g.k) + '</div>';
  }

  function bindDetail(p, g, saved) {
    root.querySelectorAll('.rd-chip').forEach(function (b) {
      b.onclick = function () {
        view.g = b.dataset.g;
        lyMode = 'lines';
        root.scrollTop = 0;
        render();
      };
    });

    const cb = document.getElementById('lyClozeBtn');
    if (cb) cb.onclick = function () {
      const box = root.querySelector('.split-bd[data-pane="a"]');
      if (!box) return;
      lyMode = lyMode === 'cloze' ? 'lines' : 'cloze';
      if (lyMode === 'cloze') {
        box.innerHTML = clozePane(g);
        if (box.querySelector('.clz-inp')) bindCloze(g.k);
      } else {
        box.innerHTML = linesHtml(g);
      }
      box.scrollTop = 0;
      cb.textContent = lyMode === 'cloze' ? '原文' : '填词';
    };
    if (lyMode === 'cloze') bindCloze(g.k);

    root.querySelectorAll('.ly-q').forEach(function (el) {
      const qno = Number(el.dataset.qno);
      const q = (function () {
        for (const gg of p.groups) for (const qq of gg.q) if (qq.q === qno) return qq;
        return null;
      })();
      if (!q) return;
      el.querySelectorAll('.ly-opt').forEach(function (b) {
        b.onclick = function () {
          const pick = b.dataset.opt;
          saveAnswer(p.k, qno, pick);
          el.querySelectorAll('.ly-opt').forEach(function (x) {
            x.classList.remove('right', 'wrong', 'dim');
            if (x.dataset.opt === q.a) x.classList.add('right');
            else if (x.dataset.opt === pick) x.classList.add('wrong');
            else x.classList.add('dim');
          });
          /* 顶部小标签的已答数跟着变 */
          const chip = root.querySelector('.rd-chip[data-g="' + g.k + '"] span');
          if (chip) {
            const n = g.q.filter(function (qq) { return savedOf(p.k)[qq.q]; }).length;
            chip.textContent = n + '/' + g.q.length;
          }
        };
      });
    });
  }

  backBtn.onclick = function () {
    view = { mode: 'list', key: null, g: '' };
    lyMode = 'lines';
    root.className = 'listen-scroll';
    root.scrollTop = 0;
    render();
  };

  window.__listen = {
    render: render,
    download: function (key, onProgress) { return loadAudio(key, onProgress); },
    keys: idbKeys,
    clearAudio: function () {
      return idbKeys().then(function (ks) {
        return Promise.all(ks.map(function (k) {
          const u = audioCache.get(k);
          if (u) { URL.revokeObjectURL(u); audioCache.delete(k); }
          return idbDel(k).catch(function () { });
        }));
      });
    }
  };
})();
