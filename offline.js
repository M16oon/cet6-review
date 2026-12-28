/* 六级单词 · 离线资料（数据文件本地缓存 + 一键全量下载） */
(function () {
  'use strict';

  const DB_NAME = 'cet6-data';
  const STORE = 'kv';
  let dbp = null;

  function idb() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbp;
  }

  function get(key) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readonly');
        const r = tx.objectStore(STORE).get(key);
        r.onsuccess = function () { resolve(r.result || null); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function put(key, val) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readwrite');
        const r = tx.objectStore(STORE).put(val, key);
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function del(key) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readwrite');
        const r = tx.objectStore(STORE).delete(key);
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function keys() {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readonly');
        const r = tx.objectStore(STORE).keys();
        r.onsuccess = function () { resolve(r.result || []); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  // 数据文件版本号：内容更新时 +1，旧缓存自动作废
  const VER = { examples: 1, real: 2, transwrite: 1, listening: 1, reading: 1, readcn: 1, wguide: 1 };
  function vkey(name) {
    if (name.indexOf('@') >= 0) return name;
    return name + '@' + (VER[name] || 1);
  }

  function runText(text) {
    const s = document.createElement('script');
    s.textContent = text;
    document.head.appendChild(s);
    s.remove();
  }

  // 优先本地，其次网络（并缓存）
  function loadScript(key, url) {
    const k = vkey(key);
    return get(k).catch(function () { return null; }).then(function (text) {
      if (text) {
        try { runText(text); return 'cache'; } catch (e) { }
      }
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      }).then(function (t) {
        put(k, t).catch(function () { });
        if (k !== key) del(key).catch(function () { });
        runText(t);
        return 'net';
      });
    }).catch(function () {
      return new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = url;
        s.onload = function () { resolve('tag'); };
        s.onerror = function () { reject(new Error('无法加载 ' + url)); };
        document.head.appendChild(s);
      });
    });
  }

  const DATA_FILES = [
    ['examples', 'examples.js'],
    ['real', 'real.js'],
    ['transwrite', 'transwrite.js'],
    ['listening', 'listening.js'],
    ['reading', 'reading.js'],
    ['readcn', 'reading-cn.js'],
    ['wguide', 'writing-guide.js']
  ];

  function fetchWithTimeout(url, ms) {
    if (!window.AbortController) return fetch(url);
    const ctrl = new AbortController();
    const timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { } }, ms || 45000);
    return fetch(url, { signal: ctrl.signal }).then(function (r) {
      clearTimeout(timer);
      return r;
    }, function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  async function downloadAll(cb) {
    cb = cb || function () { };
    let okBytes = 0;
    for (let i = 0; i < DATA_FILES.length; i++) {
      const key = DATA_FILES[i][0], url = DATA_FILES[i][1];
      cb({ phase: 'data', i: i + 1, n: DATA_FILES.length, label: url });
      const r = await fetchWithTimeout(url, 45000);
      if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
      const t = await r.text();
      await put(vkey(key), t);
      okBytes += t.length;
    }

    if (!window.LISTEN) {
      const t = await get('listening');
      if (t) runText(t);
    }
    const papers = ((window.LISTEN || {}).papers || []).filter(function (p) { return p.a; });
    let have = [];
    try { have = await window.__listen.keys(); } catch (e) { have = []; }
    const set = {};
    have.forEach(function (k) { set[k] = 1; });
    const todo = papers.filter(function (p) { return !set[p.k]; });

    for (let i = 0; i < todo.length; i++) {
      cb({ phase: 'audio', i: i + 1, n: todo.length, label: todo[i].k });
      try { await window.__listen.download(todo[i].k, null); } catch (e) { }
    }
    cb({ phase: 'done', bytes: okBytes });
  }

  async function clearAll() {
    const ks = await keys().catch(function () { return []; });
    for (const k of ks) await del(k).catch(function () { });
    if (window.__listen && window.__listen.clearAudio) {
      await window.__listen.clearAudio().catch(function () { });
    }
  }

  function usage() {
    if (!navigator.storage || !navigator.storage.estimate) return Promise.resolve(null);
    return navigator.storage.estimate().then(function (e) {
      return { usage: e.usage || 0, quota: e.quota || 0 };
    }).catch(function () { return null; });
  }

  window.__offline = {
    get: get, put: put, del: del, keys: keys,
    loadScript: loadScript, downloadAll: downloadAll, clearAll: clearAll, usage: usage
  };
})();
