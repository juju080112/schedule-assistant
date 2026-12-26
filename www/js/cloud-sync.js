/* 日程助手 · 云盘 Markdown 单向镜像同步（手机为准 -> 科大云盘「日程同步」库 -> 电脑本地文件夹）
 * 电脑端只需用官方科大云盘客户端同步该资料库到本地目录（如 D:\日程同步），无需运行额外程序。
 * 原则：
 *  1) 手机本地 localStorage 是唯一事实源；本模块只向外发布，从不因云端文件而改动手机数据。
 *  2) 只覆盖/删除本模块命名规范的 .md 文件（YYYY-MM-DD.md 内分未开始/未完成/已完成三块 + 未安排时间.md），并清理旧版单独汇总 md；不动其它文件。
 *  3) 用本地内容 SHA1 + 云端回读的 mtime/size 三重比对，只上传真正变化或云端被改过的文件，避免每次全量重传。
 *  4) 云盘 Token 只存在本机 localStorage（cloudSyncToken），绝不写进 md、日志或 AI 上下文。
 */
(function (root) {
  'use strict';

  var CFG_KEY = 'cloudSyncMdConfig';
  var TOKEN_KEY = 'cloudSyncToken';
  var STATS_KEY = 'cloudSyncMdStats';
  var UPLOADED_KEY = 'cloudSyncMdUploaded';
  var DEFAULT_BASE = 'https://pan.ustc.edu.cn/seafile';
  var DEFAULT_REPO = '日程同步';
  var FILE_UNSCHED = '未安排时间.md';
  var FILE_DONE = '已完成.md';
  var FILE_UNDONE = '未完成.md';
  var DATE_FILE_RE = /^\d{4}-\d{2}-\d{2}\.md$/;

  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtDayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtHM(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  var WEEK_CN = ['日', '一', '二', '三', '四', '五', '六'];
  function dayLabel(ts, now) {
    var key = fmtDayKey(ts);
    if (key === fmtDayKey(now)) return '今天';
    if (key === fmtDayKey(now + 86400000)) return '明天';
    if (key === fmtDayKey(now - 86400000)) return '昨天';
    var dt = new Date(ts);
    return (dt.getMonth() + 1) + '月' + dt.getDate() + '日 周' + WEEK_CN[dt.getDay()];
  }
  function weekCnFull(ts) {
    return '星期' + WEEK_CN[new Date(ts).getDay()];
  }

  function isManagedFileName(name) {
    // 保留 FILE_DONE / FILE_UNDONE 在名单内：仅为自动清理旧版单独生成的「已完成.md / 未完成.md」
    return typeof name === 'string' && (DATE_FILE_RE.test(name) || name === FILE_UNSCHED || name === FILE_DONE || name === FILE_UNDONE);
  }

  function itemBlock(t, index, now) {
    var overdue = !!(t.due && !t.done && t.due < now);
    var bkt = t.done ? 'done' : (t.unfinishedMarked ? 'unfinished' : 'unstarted');
    var stateTxt = bkt === 'done' ? '已完成'
      : (bkt === 'unfinished' ? ('未完成（手动标记）' + (overdue ? ' · 已过时' : ''))
      : ('未开始' + (overdue ? '（已过时，仍在未开始）' : '')));
    var notifyTxt = (t.notifyId || t.courseKey) ? '' : ' · 未设通知';
    var phoneMeta = t.due ? ('⏰ ' + fmtDate(t.due) + (overdue ? '（已过时）' : '') + (t.done ? '' : notifyTxt)) : '（手机上不显示时间行）';
    var lines = [];
    lines.push('- [' + (t.done ? 'x' : ' ') + '] **' + String(t.title || '').replace(/\r?\n/g, ' ') + '**');
    lines.push('  - 状态：' + stateTxt);
    lines.push('  - 手机卡片时间行：' + phoneMeta);
    if (t.due) {
      var range = fmtDate(t.due);
      if (t.endTs) {
        var endStr = fmtDayKey(t.endTs) === fmtDayKey(t.due) ? fmtHM(t.endTs) : fmtDate(t.endTs);
        range += ' ～ ' + endStr;
      }
      lines.push('  - 起止时间：' + range + '（' + dayLabel(t.due, now) + '）');
    } else {
      lines.push('  - 起止时间：未设置具体时间');
    }
    if (t.courseKey) {
      lines.push('  - 类型：课程日程' + (t.weekNo ? (' · 第 ' + t.weekNo + ' 教学周') : ''));
      lines.push('  - 提醒：随课程提醒（由课程闹钟统一负责）');
    } else {
      lines.push('  - 类型：普通日程/待办');
      lines.push('  - 提醒：' + (t.remind ? '开启（到点及提前 1 小时提醒）' : '未开启提醒'));
    }
    if (t.createdAt) lines.push('  - 创建时间：' + fmtDate(t.createdAt));
    if (t.done && t.doneAt) lines.push('  - 完成时间：' + fmtDate(t.doneAt));
    var detail = t.detail != null ? String(t.detail).replace(/\r\n/g, '\n').replace(/\r/g, '\n') : '';
    if (detail.trim()) {
      lines.push('  - 备注/详情（同手机卡片）：');
      detail.split('\n').forEach(function (ln) { lines.push('    > ' + ln); });
    }
    return lines.join('\n');
  }

  /* 输出 { 文件名: 内容 }：
     - 有时间的按日期生成 YYYY-MM-DD.md，内部固定「未开始 / 未完成 / 已完成」三块；
     - 无时间的统一进 未安排时间.md（同样三块）；
     - 不再单独生成 已完成.md / 未完成.md（但保留在白名单中以便自动删除云端旧文件）。 */
  function renderMarkdownFiles(todos, now) {
    now = now || Date.now();
    todos = Array.isArray(todos) ? todos : [];
    var out = {};
    var NOTE = '> 本文件由日程助手自动生成并实时同步，请以手机端为准（手改会在下次刷新时被覆盖）。';

    function bucketOf(t) { return t.done ? 'done' : (t.unfinishedMarked ? 'unfinished' : 'unstarted'); }
    function renderThree(groups) {
      function one(title, arr) {
        var s = '## ' + title + '\n\n';
        if (!arr.length) return s + '（无）\n';
        return s + arr.map(function (t, i) { return itemBlock(t, i, now); }).join('\n\n') + '\n';
      }
      return one('未开始', groups.unstarted) + '\n' + one('未完成', groups.unfinished) + '\n' + one('已完成', groups.done);
    }
    function groupThree(list, sortUnstarted, sortUF, sortDone) {
      var g = { unstarted: [], unfinished: [], done: [] };
      list.forEach(function (t) { g[bucketOf(t)].push(t); });
      g.unstarted.sort(sortUnstarted);
      g.unfinished.sort(sortUF);
      g.done.sort(sortDone || sortUF);
      return g;
    }

    var byDay = {};
    todos.forEach(function (t) {
      if (!t || !t.due) return;
      var k = fmtDayKey(t.due);
      if (!byDay[k]) byDay[k] = [];
      byDay[k].push(t);
    });
    var sortByDue = function (a, b) { return (a.due - b.due) || ((b.createdAt || 0) - (a.createdAt || 0)); };
    /* 未完成 / 已完成降序（due 晚的在前，同 due 创建时间新的在前） */
    var sortDesc = function (a, b) { return (b.due - a.due) || ((b.createdAt || 0) - (a.createdAt || 0)) || String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN'); };
    Object.keys(byDay).sort().forEach(function (k) {
      var items = byDay[k];
      var g = groupThree(items, sortByDue, sortDesc, sortDesc);
      var wkItem = items.filter(function (t) { return t.courseKey && t.weekNo; })[0];
      var noon = new Date(k + 'T12:00:00').getTime();
      var head = '# ' + k + ' ' + weekCnFull(noon);
      var sub = '对应手机「日程」· **' + dayLabel(noon, now) + '**' + (wkItem ? '（第 ' + wkItem.weekNo + ' 周）' : '') +
        ' · 共 **' + items.length + '** 项（未开始 ' + g.unstarted.length + ' · 未完成 ' + g.unfinished.length + ' · 已完成 ' + g.done.length + '）';
      out[k + '.md'] = head + '\n\n' + sub + '\n\n' + NOTE + '\n\n---\n\n' + renderThree(g);
    });

    var noDue = todos.filter(function (t) { return t && !t.due; });
    if (noDue.length) {
      var noDueAsc = function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); };
      var noDueDesc = function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); };
      var ng = groupThree(noDue, noDueAsc, noDueDesc, noDueDesc);
      var nSub = '对应手机「日程」· **无时间日程** · 共 **' + noDue.length + '** 项（未开始 ' + ng.unstarted.length + ' · 未完成 ' + ng.unfinished.length + ' · 已完成 ' + ng.done.length + '）';
      out[FILE_UNSCHED] = '# 未安排时间\n\n' + nSub + '\n\n' + NOTE + '\n\n---\n\n' + renderThree(ng);
    }
    return out;
  }

  /* ---------- 纯 JS SHA-1（与 git/Seafile blob id 口径一致） ---------- */
  function sha1Hex(bytes) {
    function rol(x, n) { return (x << n) | (x >>> (32 - n)); }
    var ml = bytes.length;
    var bitLenLo = (ml * 8) >>> 0;
    var bitLenHi = Math.floor((ml * 8) / 4294967296);
    var padLen = (56 - ((ml + 1) % 64) + 64) % 64;
    var total = ml + 1 + padLen + 8;
    var msg = new Uint8Array(total);
    msg.set(bytes, 0);
    msg[ml] = 0x80;
    var dv = new DataView(msg.buffer);
    dv.setUint32(total - 8, bitLenHi, false);
    dv.setUint32(total - 4, bitLenLo, false);

    var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
    var w = new Int32Array(80);
    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getInt32(off + i * 4, false);
      for (var j = 16; j < 80; j++) w[j] = rol(w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16], 1);
      var a = h0, b = h1, c = h2, d = h3, e = h4;
      for (var k = 0; k < 80; k++) {
        var f, kk;
        if (k < 20) { f = (b & c) | ((~b) & d); kk = 0x5A827999; }
        else if (k < 40) { f = b ^ c ^ d; kk = 0x6ED9EBA1; }
        else if (k < 60) { f = (b & c) | (b & d) | (c & d); kk = 0x8F1BBCDC; }
        else { f = b ^ c ^ d; kk = 0xCA62C1D6; }
        var tmp = (rol(a, 5) + f + e + kk + w[k]) | 0;
        e = d; d = c; c = rol(b, 30); b = a; a = tmp;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
    }
    var out = [h0, h1, h2, h3, h4].map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); });
    return out.join('');
  }
  var _enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  function utf8Bytes(str) {
    if (_enc) return _enc.encode(str);
    var s = unescape(encodeURIComponent(str));
    var a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function sha1Text(text) {
    return sha1Hex(utf8Bytes(text));
  }
  function byteLen(text) {
    return utf8Bytes(text).length;
  }

  /* ---------- 浏览器 / App 运行时 ---------- */
  var transportOverride = null;
  function getTransport() {
    if (transportOverride) return transportOverride;
    try {
      if (root.Capacitor && typeof root.Capacitor.registerPlugin === 'function') {
        var p = root.Capacitor.registerPlugin('CloudHttp');
        if (p) {
          return {
            http: function (o) { return p.http(o); },
            upload: function (o) { return p.upload(o); },
            takeProvisionedToken: function () { return p.takeProvisionedToken(); }
          };
        }
      }
    } catch (e) {}
    return null;
  }

  function lsGet(key, def) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) return def;
      return JSON.parse(raw);
    } catch (e) { return def; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function readCfg() {
    var def = { enabled: false, base: DEFAULT_BASE, repoName: DEFAULT_REPO, repoId: '' };
    var saved = lsGet(CFG_KEY, {});
    if (saved && typeof saved === 'object') return Object.assign(def, saved);
    return def;
  }
  function writeCfg(c) { lsSet(CFG_KEY, c); }
  function getToken() {
    try { return String(localStorage.getItem(TOKEN_KEY) || '').trim(); } catch (e) { return ''; }
  }
  function setToken(v) {
    try { localStorage.setItem(TOKEN_KEY, v); } catch (e) {}
  }
  function readStats() { return lsGet(STATS_KEY, {}) || {}; }
  function writeStats(s) { lsSet(STATS_KEY, s); }

  function apiHeaders(baseCfg, extra) {
    var h = { 'Authorization': 'Token ' + getToken(), 'Accept': 'application/json' };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }
  function baseUrl(c) { return String(c.base || DEFAULT_BASE).replace(/\/+$/, ''); }

  async function httpJson(c, method, path, bodyText, contentType) {
    var tr = getTransport();
    if (!tr) throw new Error('当前环境没有云盘网络通道（请在手机 App 内使用）');
    var url = path.indexOf('http') === 0 ? path : baseUrl(c) + path;
    var headers = apiHeaders(c, contentType ? { 'Content-Type': contentType } : null);
    var r = await tr.http({ method: method, url: url, headers: headers, body: bodyText || null });
    var status = r && typeof r.status === 'number' ? r.status : 0;
    var text = r && typeof r.body === 'string' ? r.body : '';
    if (status === 401 || status === 403) throw new Error('云盘登录凭证无效或已过期（HTTP ' + status + '），请重新粘贴 Token');
    if (status < 200 || status >= 300) {
      var brief = text.replace(/\s+/g, ' ').slice(0, 80);
      throw new Error('云盘接口返回 HTTP ' + status + (brief ? '：' + brief : ''));
    }
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { throw new Error('云盘返回了非预期内容（接口地址是否正确？）'); }
  }

  async function listRepos(c) {
    var r = await httpJson(c, 'GET', '/api2/repos/');
    if (!Array.isArray(r)) throw new Error('获取资料库列表失败');
    return r;
  }

  async function ensureRepoId(c) {
    var repos = await listRepos(c);
    var found = repos.filter(function (r) { return r && r.name === c.repoName; })[0];
    if (found) { c.repoId = found.id; writeCfg(c); return found.id; }
    await httpJson(c, 'POST', '/api2/repos/', 'name=' + encodeURIComponent(c.repoName), 'application/x-www-form-urlencoded');
    for (var i = 0; i < 5; i++) {
      await new Promise(function (ok) { setTimeout(ok, 600); });
      repos = await listRepos(c);
      found = repos.filter(function (r) { return r && r.name === c.repoName; })[0];
      if (found) { c.repoId = found.id; writeCfg(c); return found.id; }
    }
    throw new Error('资料库「' + c.repoName + '」创建后未找到');
  }

  async function uploadTextFile(c, rid, name, content) {
    var dirQ = encodeURIComponent('/');
    var link = await httpJson(c, 'GET', '/api2/repos/' + encodeURIComponent(rid) + '/upload-link/?p=' + dirQ);
    if (typeof link !== 'string' || link.indexOf('http') !== 0) throw new Error('未拿到上传地址');
    var tr = getTransport();
    var upUrl = link + (link.indexOf('?') >= 0 ? '&' : '?') + 'ret-json=1';
    var r = await tr.upload({
      url: upUrl,
      fileName: name,
      content: content,
      fields: { parent_dir: '/', replace: '1' }
    });
    var status = r && typeof r.status === 'number' ? r.status : 0;
    if (status < 200 || status >= 300) {
      throw new Error('上传「' + name + '」失败（HTTP ' + status + '）');
    }
    return true;
  }

  function readUploadedMap(c) {
    var m = lsGet(UPLOADED_KEY, {}) || {};
    if (m.repoId !== c.repoId) return {};
    return m.files || {};
  }
  function writeUploadedMap(c, filesMap) {
    lsSet(UPLOADED_KEY, { repoId: c.repoId, files: filesMap });
  }

  async function runPublishOnce() {
    var c = readCfg();
    if (!getToken()) throw new Error('请先粘贴并保存云盘 Token');
    if (!c.repoId) await ensureRepoId(c);
    var dirPath = '/api2/repos/' + encodeURIComponent(c.repoId) + '/dir/?p=' + encodeURIComponent('/');
    var dir = await httpJson(c, 'GET', dirPath);
    if (Array.isArray(dir) === false) throw new Error('资料库目录读取失败，可能已被删除');

    var cloudFiles = {};
    dir.forEach(function (e) { if (e && e.type === 'file') cloudFiles[e.name] = e; });
    var prevUploaded = readUploadedMap(c);
    var nextUploaded = {};

    try {
      if (root.CourseSync && root.CourseSync.rollSessions) root.CourseSync.rollSessions();
    } catch (e) {}
    var todos = [];
    try { todos = root.getTodos ? root.getTodos() : []; } catch (e) { todos = []; }
    var files = renderMarkdownFiles(todos, Date.now());

    var uploaded = 0, skipped = 0, deleted = 0, needRefreshStat = false;
    var names = Object.keys(files).sort();
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var content = files[name];
      var localHash = sha1Text(content);
      var localBytes = byteLen(content);
      var existing = cloudFiles[name];
      var rec = prevUploaded[name];
      if (existing && rec && rec.hash === localHash && Number(existing.size) === localBytes && Number(existing.mtime) === Number(rec.mtime)) {
        skipped++;
        nextUploaded[name] = { hash: localHash, mtime: Number(existing.mtime) };
        continue;
      }
      await uploadTextFile(c, c.repoId, name, content);
      nextUploaded[name] = { hash: localHash, mtime: null };
      uploaded++;
      needRefreshStat = true;
    }
    var existingNames = Object.keys(cloudFiles);
    for (var j = 0; j < existingNames.length; j++) {
      var oldName = existingNames[j];
      if (!isManagedFileName(oldName)) continue;
      if (Object.prototype.hasOwnProperty.call(files, oldName)) continue;
      await httpJson(c, 'DELETE', '/api2/repos/' + encodeURIComponent(c.repoId) + '/file/?p=' + encodeURIComponent('/' + oldName));
      delete nextUploaded[oldName];
      deleted++;
    }

    if (needRefreshStat && uploaded > 0) {
      var dir2 = await httpJson(c, 'GET', dirPath);
      if (Array.isArray(dir2)) {
        dir2.forEach(function (e) {
          if (e && e.type === 'file' && nextUploaded[e.name] && nextUploaded[e.name].mtime === null) {
            nextUploaded[e.name].mtime = Number(e.mtime || 0);
          }
        });
      }
    }
    writeUploadedMap(c, nextUploaded);

    var st = {
      lastSyncAt: Date.now(),
      uploaded: uploaded, skipped: skipped, deleted: deleted, total: names.length,
      repoName: c.repoName, lastError: ''
    };
    writeStats(st);
    refreshSettingsUI();
    return st;
  }

  var inFlight = null;
  var rerunRequested = false;
  async function syncNow() {
    if (inFlight) {
      rerunRequested = true;
      return inFlight;
    }
    inFlight = (async function () {
      var last = null;
      try {
        do {
          rerunRequested = false;
          last = await runPublishOnce();
        } while (rerunRequested);
        return last;
      } catch (e) {
        var st = readStats();
        st.lastError = (e && e.message) ? e.message : String(e);
        writeStats(st);
        refreshSettingsUI();
        throw e;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  }

  var debounceTimer = null;
  function scheduleAuto(delayMs) {
    var c = readCfg();
    if (!c.enabled || !getToken()) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      if (!readCfg().enabled) return;
      syncNow().catch(function () {});
    }, delayMs || 2000);
  }

  function fmtTimeShort(ts) {
    if (!ts) return '尚未同步';
    var d = new Date(ts);
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function $(id) { return document.getElementById(id); }
  function refreshSettingsUI() {
    if (typeof document === 'undefined' || !$('csStatus')) return;
    var c = readCfg();
    var st = readStats();
    var en = $('csEnabled'); if (en) en.checked = !!c.enabled;
    var base = $('csBase'); if (base && !base._dirty) base.value = c.base || DEFAULT_BASE;
    var rn = $('csRepoName'); if (rn && !rn._dirty) rn.value = c.repoName || DEFAULT_REPO;
    var tok = $('csToken');
    var connected = !!getToken();
    if (tok) tok.placeholder = connected ? '已保存在本机，粘贴新 Token 可替换' : '粘贴云盘 Token';
    var manual = $('csBtnSyncNow');
    if (manual) manual.hidden = !connected;
    var lines = [];
    if (!connected) lines.push('请先保存云盘 Token 以连接资料库。');
    else {
      lines.push('资料库  ' + (c.repoName || DEFAULT_REPO));
      lines.push('上次同步  ' + fmtTimeShort(st.lastSyncAt));
    }
    if (st.lastSyncAt && !st.lastError) {
      lines.push('共 ' + (st.total || 0) + ' 个文件 · 更新 ' + (st.uploaded || 0) + ' · 跳过 ' + (st.skipped || 0) + ' · 清理 ' + (st.deleted || 0));
    }
    var summary = $('cloudSummary');
    if (summary) summary.textContent = !c.enabled ? '未开启' : (!getToken() || st.lastError) ? '需检查' : '已开启';
    $('csStatus').textContent = lines.join('\n');
    var box = $('csStats');
    if (box) {
      if (st.lastError) { box.style.color = 'var(--danger)'; box.textContent = st.lastError; }
      else { box.style.color = ''; box.textContent = ''; }
    }
  }

  async function saveInputsToCfg() {
    var c = readCfg();
    var b = $('csBase'), rn = $('csRepoName');
    if (b && b.value.trim()) c.base = b.value.trim().replace(/\/+$/, '');
    if (rn && rn.value.trim()) {
      var newName = rn.value.trim();
      if (newName !== c.repoName) { c.repoId = ''; c.repoName = newName; }
    }
    writeCfg(c);
    return c;
  }

  function bindUI() {
    if (typeof document === 'undefined' || !$('csEnabled')) return;
    $('csEnabled').addEventListener('change', function () {
      var c = readCfg();
      c.enabled = !!$('csEnabled').checked;
      writeCfg(c);
      refreshSettingsUI();
      if (c.enabled) {
        if (!getToken()) {
          var st = readStats(); st.lastError = '已开启开关，但还没有填入云盘 Token';
          writeStats(st); refreshSettingsUI();
          return;
        }
        scheduleAuto(300);
      }
    });
    ['csBase', 'csRepoName'].forEach(function (id) {
      var el = $(id); if (!el) return;
      el.addEventListener('input', function () { el._dirty = true; });
    });
    $('csBtnSaveToken').addEventListener('click', async function () {
      var inp = $('csToken');
      var v = inp ? inp.value.trim() : '';
      if (v) setToken(v);
      await saveInputsToCfg();
      var stEl = $('csStatus');
      if (!getToken()) {
        var st0 = readStats(); st0.lastError = '请先粘贴云盘 Token 再点保存';
        writeStats(st0); refreshSettingsUI(); return;
      }
      if (stEl) stEl.textContent = '正在验证 Token 并连接云盘…';
      try {
        var c = readCfg();
        var repos = await listRepos(c);
        await ensureRepoId(c);
        if (inp) inp.value = '';
        var st = readStats();
        st.lastError = '';
        writeStats(st);
        if ($('csEnabled')) { $('csEnabled').checked = true; var cc = readCfg(); cc.enabled = true; writeCfg(cc); }
        var res = await syncNow();
        if (root.toast) root.toast('已连接「' + c.repoName + '」，云端共 ' + res.total + ' 个 md 文件');
      } catch (e) {
        if (root.toast) root.toast('连接失败：' + (e && e.message ? e.message : e), 3500);
      }
      refreshSettingsUI();
    });
    $('csBtnTest').addEventListener('click', async function () {
      await saveInputsToCfg();
      var inp = $('csToken');
      if (inp && inp.value.trim()) setToken(inp.value.trim());
      if (!getToken()) { if (root.toast) root.toast('请先粘贴 Token'); return; }
      $('csStats').style.color = '';
      $('csStats').textContent = '正在测试连接…';
      try {
        var c = readCfg();
        var repos = await listRepos(c);
        var hit = repos.filter(function (r) { return r.name === c.repoName; })[0];
        $('csStats').textContent = '连接成功！账号下共 ' + repos.length + ' 个资料库；「' + c.repoName + '」' + (hit ? '已存在' : '尚未创建（点保存并连接会自动创建）');
        if (inp) inp.value = '';
      } catch (e) {
        $('csStats').style.color = 'var(--danger)';
        $('csStats').textContent = '连接失败：' + (e && e.message ? e.message : e);
      }
    });
    $('csBtnUsbImport').addEventListener('click', async function () {
      await saveInputsToCfg();
      var ok = await tryImportFromUsb();
      if (!ok) {
        var st = readStats();
        if (!getToken()) { st.lastError = '未发现电脑通过数据线传入的 Token 文件（电脑需先运行导入脚本）'; writeStats(st); refreshSettingsUI(); }
        else if (root.toast) root.toast('没有新的 USB Token 文件');
      }
    });
    $('csBtnSyncNow').addEventListener('click', async function () {
      await saveInputsToCfg();
      var btn = $('csBtnSyncNow');
      if (btn) btn.disabled = true;
      $('csStatus').textContent = '正在同步到云盘…';
      try {
        var r = await syncNow();
        if (root.toast) root.toast('同步完成：共 ' + r.total + ' 个文件（更新 ' + r.uploaded + '）');
      } catch (e) {
        if (root.toast) root.toast('同步失败：' + (e && e.message ? e.message : e), 3500);
      }
      if (btn) btn.disabled = false;
      refreshSettingsUI();
    });
  }

  async function tryImportFromUsb() {
    var tr = getTransport();
    if (!tr || !tr.takeProvisionedToken) return false;
    try {
      var r = await tr.takeProvisionedToken();
      if (r && r.found && r.token) {
        setToken(String(r.token).trim());
        var c = readCfg();
        c.enabled = true;
        if (!c.base) c.base = DEFAULT_BASE;
        if (!c.repoName) c.repoName = DEFAULT_REPO;
        writeCfg(c);
        var st = readStats(); st.lastError = ''; writeStats(st);
        refreshSettingsUI();
        try { await syncNow(); } catch (e) { if (root.toast) root.toast('Token 已导入，首次同步未完成：' + (e && e.message ? e.message : e), 3500); return true; }
        if (root.toast) root.toast('已自动从电脑导入云盘凭证并开始同步到「' + c.repoName + '」', 3500);
        return true;
      }
    } catch (e) {}
    return false;
  }

  function init() {
    bindUI();
    refreshSettingsUI();
    setTimeout(function () { tryImportFromUsb(); }, 800);
    setInterval(function () {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      scheduleAuto(50);
    }, 15000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') scheduleAuto(500);
      });
      document.addEventListener('resume', function () { scheduleAuto(500); });
      window.addEventListener('focus', function () { scheduleAuto(800); });
    }
  }

  var api = {
    init: init,
    syncNow: syncNow,
    setTransport: function (t) { transportOverride = t; },
    refreshSettingsUI: refreshSettingsUI,
    onTodosSaved: function () { scheduleAuto(2000); },
    tryImportFromUsb: tryImportFromUsb,
    setEnabled: function (v) { var c = readCfg(); c.enabled = !!v; writeCfg(c); refreshSettingsUI(); },
    renderMarkdownFiles: renderMarkdownFiles,
    sha1Text: sha1Text,
    isManagedFileName: isManagedFileName,
    _const: { FILE_UNSCHED: FILE_UNSCHED, FILE_DONE: FILE_DONE, DEFAULT_BASE: DEFAULT_BASE, DEFAULT_REPO: DEFAULT_REPO }
  };
  root.CloudSync = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined' && document.getElementById('csStatus')) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
