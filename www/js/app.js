/* 日程助手 - 核心逻辑 */
'use strict';

const $ = (id) => document.getElementById(id);

/* 屏幕错误提示：任何脚本错误直接显示在界面上，便于排查 */
window.addEventListener('error', function (e) {
  try {
    var t = document.getElementById('toast');
    if (t) {
      t.textContent = '脚本错误：' + (e.message || '未知错误');
      t.hidden = false;
      clearTimeout(t._timer);
      t._timer = setTimeout(function () { t.hidden = true; }, 8000);
    }
  } catch (x) {}
});

/* ============ 主题：v1.9.18 起固定浅色 ============ */
function getThemeMode() { return 'light'; }
function applyTheme() {
  document.documentElement.setAttribute('data-theme', 'light');
  /* 原生：状态栏/导航栏图标始终为深色 */
  try {
    const bp = barServicePlugin();
    if (bp && bp.setTheme) bp.setTheme({ dark: false }).catch(() => {});
  } catch (e) {}
  /* 同步常驻栏卡片配色 */
  try { if (typeof refreshTodayBar === 'function') refreshTodayBar(); } catch (e) {}
}

/* 通知插件延迟加载：优先用正式打包的插件（window.__cap），兼容桥接层 registerPlugin */
var _lnPlugin = null;
function LN() {
  if (_lnPlugin) return _lnPlugin;
  try {
    if (window.__cap && window.__cap.LocalNotifications) {
      _lnPlugin = window.__cap.LocalNotifications;
      return _lnPlugin;
    }
    if (window.Capacitor && typeof window.Capacitor.registerPlugin === 'function') {
      _lnPlugin = window.Capacitor.registerPlugin('LocalNotifications');
    }
  } catch (e) {}
  return _lnPlugin;
}

/* ============ 存储 ============ */
const store = {
  get(key, def) {
    try { const v = localStorage.getItem(key); return v === null ? def : JSON.parse(v); }
    catch (e) { return def; }
  },
  set(key, val) { localStorage.setItem(key, JSON.stringify(val)); }
};

/* ============ v1.9.14 外观：自定义背景 ============ */
const BG_KEY = 'backgroundSettings';
let bgConfig = { strength: 60, image: '', video: '' };

function getBgConfig() {
  const saved = store.get(BG_KEY, {}) || {};
  return {
    strength: Math.max(20, Math.min(100, Number(saved.strength) || 60)),
    image: typeof saved.image === 'string' ? saved.image : '',
    video: typeof saved.video === 'string' ? saved.video : '',
    videoCrop: (saved.videoCrop && typeof saved.videoCrop === 'object') ? saved.videoCrop : null
  };
}
function saveBgConfig() {
  try { store.set(BG_KEY, bgConfig); return true; }
  catch (e) { toast('背景设置保存失败'); return false; }
}
async function applyBackground() {
  /* v1.9.62：壁纸系统停用，固定简约浅灰白纯色背景（旧壁纸配置不读取、不播放视频） */
  const b = document.body;
  b.dataset.bg = '';
  b.style.removeProperty('--bg-image');
  b.style.removeProperty('--bg-scrim-alpha');
  const wrap = $('bgVideoWrap');
  const v = $('bgVideo');
  if (wrap) wrap.hidden = true;
  if (v) { try { v.pause(); v.removeAttribute('src'); } catch (e) {} }
}
function renderBackgroundUI() {
  const hasImg = !!bgConfig.image;
  const hasVid = !!bgConfig.video;
  const sv = $('bgStrengthVal');
  if (sv) sv.textContent = bgConfig.strength + '%';
  const strength = $('bgStrength');
  if (strength) strength.value = bgConfig.strength;
  const group = $('bgStrengthGroup');
  if (group) group.hidden = !(hasImg || hasVid);
  const remImg = $('bgRemoveImage');
  if (remImg) remImg.hidden = !hasImg;
  const remVid = $('bgRemoveVideo');
  if (remVid) remVid.hidden = !hasVid;
  const hint = $('bgHint');
  if (hint) {
    hint.textContent = hasImg
      ? '当前使用自定义图片背景，可重新选择或移除；图片只存本机。'
      : (hasVid ? '当前使用动态视频背景，图片已停用。' : '选一张本地图片作为背景，自动压缩后只存本机；不选则用默认背景。');
  }
  const vh = $('bgVideoHint');
  if (vh) {
    vh.textContent = hasVid
      ? '当前使用动态视频背景，可重新选择或移除；视频只存本机。'
      : (hasImg ? '图片背景下视频不生效；选择视频会替换图片。' : '选择 mp4 / webm，循环静音播放，切到后台自动暂停；视频只存本机。');
  }
}
async function compressBgImage(file) {
  const dataUrl = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result); r.onerror = rej;
    r.readAsDataURL(file);
  });
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const MAX = 1600;
      let { width: w, height: h } = img;
      if (Math.max(w, h) > MAX) {
        const k = MAX / Math.max(w, h);
        w = Math.round(w * k); h = Math.round(h * k);
      }
      try {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', 0.8));
      } catch (e) { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
/* ---- 动态背景视频：Blob 存 IndexedDB（v1.9.22） ---- */
function bgDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('aitodo-bg', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('files')) req.result.createObjectStore('files');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function bgVideoSave(blob, name) {
  return bgDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put({ blob, name }, 'bgVideo');
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  }));
}
function bgVideoLoad() {
  return bgDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readonly');
    const req = tx.objectStore('files').get('bgVideo');
    req.onsuccess = () => { db.close(); resolve(req.result || null); };
    req.onerror = () => { db.close(); reject(req.error); };
  }));
}
function bgVideoClear() {
  return bgDb().then((db) => new Promise((resolve) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').delete('bgVideo');
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); resolve(); };
  })).catch(() => {});
}
let bgVideoObjUrl = '';
let bgVideoLoadedFor = '';
async function ensureBgVideo() {
  if (!bgConfig.video) return '';
  if (bgVideoObjUrl && bgVideoLoadedFor === bgConfig.video) return bgVideoObjUrl;
  const rec = await bgVideoLoad();
  if (!rec || !rec.blob) return '';
  if (bgVideoObjUrl) URL.revokeObjectURL(bgVideoObjUrl);
  bgVideoObjUrl = URL.createObjectURL(rec.blob);
  bgVideoLoadedFor = bgConfig.video;
  const v = $('bgVideo');
  if (v) {
    v.onloadedmetadata = () => applyVideoCrop();
    v.src = bgVideoObjUrl;
    v.load();
  }
  return bgVideoObjUrl;
}

/* ---- 背景裁剪：拖动 / 缩放 / 旋转（v1.9.22） ---- */
let cropState = null;

function cropCoverScale(bw, bh, sw, sh, rotate) {
  const r = ((rotate % 360) + 360) % 360;
  if (r === 90 || r === 270) return Math.max(sw / bh, sh / bw);
  return Math.max(sw / bw, sh / bh);
}

function cropLayout() {
  const st = $('cropStage');
  const maxW = window.innerWidth - 28;
  const maxH = window.innerHeight * 0.6;
  const ar = window.innerWidth / window.innerHeight;
  let w = maxW, h = w / ar;
  if (h > maxH) { h = maxH; w = h * ar; }
  st.style.width = Math.round(w) + 'px';
  st.style.height = Math.round(h) + 'px';
  cropState.stageW = w;
  cropState.stageH = h;
}

function cropFitMedia() {
  const mediaAR = cropState.vw / cropState.vh;
  const stageAR = cropState.stageW / cropState.stageH;
  if (mediaAR > stageAR) {
    cropState.baseW = cropState.stageW;
    cropState.baseH = cropState.stageW / mediaAR;
  } else {
    cropState.baseH = cropState.stageH;
    cropState.baseW = cropState.stageH * mediaAR;
  }
}

function cropApply() {
  if (!cropState) return;
  const el = cropState.kind === 'image' ? $('cropImg') : $('cropVideo');
  const scale = cropState.minScale * cropState.relScale;
  el.style.width = cropState.baseW + 'px';
  el.style.height = cropState.baseH + 'px';
  el.style.transform = 'translate(-50%, -50%) translate(' + cropState.tx + 'px, ' + cropState.ty + 'px) scale(' + scale + ') rotate(' + cropState.rotate + 'deg)';
  const hint = document.querySelector('.crop-hint');
  if (hint) hint.textContent = '单指拖动 · 双指缩放 ' + Math.round(cropState.relScale * 100) + '%';
}

function cropReset() {
  if (!cropState) return;
  cropState.tx = 0;
  cropState.ty = 0;
  cropState.rotate = 0;
  cropState.relScale = 1;
  cropFitMedia();
  cropState.minScale = cropCoverScale(cropState.baseW, cropState.baseH, cropState.stageW, cropState.stageH, 0);
  cropApply();
}

function openCropImage(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    cropState = {
      kind: 'image', el: img, url: url, blob: file,
      vw: img.naturalWidth, vh: img.naturalHeight,
      stageW: 0, stageH: 0, baseW: 0, baseH: 0,
      tx: 0, ty: 0, rotate: 0, minScale: 1, relScale: 1
    };
    const ci = $('cropImg');
    ci.src = url;
    ci.hidden = false;
    const cv = $('cropVideo');
    cv.pause();
    cv.removeAttribute('src');
    cv.hidden = true;
    $('cropMask').hidden = false;
    cropLayout();
    cropReset();
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('图片读取失败'); };
  img.src = url;
}

function openCropVideo(file) {
  const url = URL.createObjectURL(file);
  const v = $('cropVideo');
  v.pause();
  v.removeAttribute('src');
  v.src = url;
  v.hidden = false;
  $('cropImg').hidden = true;
  $('cropMask').hidden = false;
  const onMeta = () => {
    v.onloadedmetadata = null;
    cropState = {
      kind: 'video', el: v, url: url, blob: file,
      vw: v.videoWidth, vh: v.videoHeight,
      stageW: 0, stageH: 0, baseW: 0, baseH: 0,
      tx: 0, ty: 0, rotate: 0, minScale: 1, relScale: 1
    };
    cropLayout();
    cropReset();
    v.play().catch(() => {});
  };
  v.onloadedmetadata = onMeta;
  v.onerror = () => { URL.revokeObjectURL(url); $('cropMask').hidden = true; toast('视频读取失败'); };
}

function closeCrop() {
  const url = cropState && cropState.url;
  cropState = null;
  $('cropMask').hidden = true;
  const ci = $('cropImg');
  ci.hidden = true;
  ci.removeAttribute('src');
  const cv = $('cropVideo');
  cv.pause();
  cv.removeAttribute('src');
  cv.hidden = true;
  if (url) URL.revokeObjectURL(url);
}

async function cropDone() {
  if (!cropState) return;
  const st = cropState;
  if (st.kind === 'image') {
    const k = Math.min(2, 1600 / Math.max(st.stageW, st.stageH));
    const c = document.createElement('canvas');
    c.width = Math.round(st.stageW * k);
    c.height = Math.round(st.stageH * k);
    const ctx = c.getContext('2d');
    ctx.scale(k, k);
    ctx.translate(st.stageW / 2 + st.tx, st.stageH / 2 + st.ty);
    ctx.rotate(st.rotate * Math.PI / 180);
    const sc = st.minScale * st.relScale;
    ctx.scale(sc, sc);
    ctx.drawImage(st.el, -st.baseW / 2, -st.baseH / 2, st.baseW, st.baseH);
    const dataUrl = c.toDataURL('image/jpeg', .85);
    if (!dataUrl) { toast('图片处理失败'); return; }
    if (dataUrl.length > 2000000) { toast('裁剪后仍太大，换一张小一点的'); return; }
    bgConfig = getBgConfig();
    bgConfig.image = dataUrl;
    bgConfig.video = '';
    bgConfig.videoCrop = null;
    await bgVideoClear();
    if (!saveBgConfig()) return;
    closeCrop();
    applyBackground();
    renderBackgroundUI();
    toast('背景图片已更新');
    return;
  }
  try {
    await bgVideoSave(st.blob, st.blob.name || 'video');
    bgConfig = getBgConfig();
    bgConfig.video = st.blob.name || 'video';
    bgConfig.image = '';
    bgConfig.videoCrop = {
      txPct: st.tx / st.stageW,
      tyPct: st.ty / st.stageH,
      scale: st.minScale * st.relScale,
      rotate: st.rotate
    };
    if (!saveBgConfig()) throw new Error('保存失败');
    bgVideoLoadedFor = '';
    closeCrop();
    await applyBackground();
    renderBackgroundUI();
    toast('动态背景已更新');
  } catch (err) {
    toast('视频保存失败：' + (err.message || err));
  }
}

(function bindCrop() {
  const st = $('cropStage');
  const pointers = new Map();
  let mode = 'none';
  let sx = 0, sy = 0, ox = 0, oy = 0;
  let pinchDist = 1, pinchRel = 1, pinchTx = 0, pinchTy = 0, pinchMid = null;

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) || 1; }

  st.addEventListener('pointerdown', (e) => {
    if (!cropState) return;
    try { st.setPointerCapture(e.pointerId); } catch (x) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      mode = 'drag';
      sx = e.clientX; sy = e.clientY;
      ox = cropState.tx; oy = cropState.ty;
    } else if (pointers.size === 2) {
      mode = 'pinch';
      const pts = Array.from(pointers.values());
      pinchDist = dist(pts[0], pts[1]);
      pinchRel = cropState.relScale;
      pinchTx = cropState.tx;
      pinchTy = cropState.ty;
      const r = st.getBoundingClientRect();
      pinchMid = {
        x: (pts[0].x + pts[1].x) / 2 - r.left - cropState.stageW / 2,
        y: (pts[0].y + pts[1].y) / 2 - r.top - cropState.stageH / 2
      };
    }
  });

  st.addEventListener('pointermove', (e) => {
    if (!cropState || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'drag' && pointers.size === 1) {
      cropState.tx = ox + (e.clientX - sx);
      cropState.ty = oy + (e.clientY - sy);
      cropApply();
      return;
    }
    if (mode === 'pinch' && pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const rel = Math.min(4, Math.max(1, pinchRel * (dist(pts[0], pts[1]) / pinchDist)));
      const ratio = rel / pinchRel;
      cropState.relScale = rel;
      cropState.tx = pinchMid.x - (pinchMid.x - pinchTx) * ratio;
      cropState.ty = pinchMid.y - (pinchMid.y - pinchTy) * ratio;
      cropApply();
    }
  });

  function end(e) {
    pointers.delete(e.pointerId);
    if (!cropState || pointers.size === 0) { mode = 'none'; return; }
    if (pointers.size === 1) {
      const p = Array.from(pointers.values())[0];
      mode = 'drag';
      sx = p.x; sy = p.y;
      ox = cropState.tx; oy = cropState.ty;
    } else {
      mode = 'pinch';
    }
  }
  st.addEventListener('pointerup', end);
  st.addEventListener('pointercancel', end);
})();
$('cropRotate').onclick = () => {
  if (!cropState) return;
  cropState.rotate = (cropState.rotate + 90) % 360;
  cropState.tx = 0; cropState.ty = 0;
  cropState.minScale = cropCoverScale(cropState.baseW, cropState.baseH, cropState.stageW, cropState.stageH, cropState.rotate);
  cropApply();
};
$('cropReset').onclick = () => { cropReset(); };

$('cropCancel').onclick = () => closeCrop();
$('cropDone').onclick = () => cropDone();
$('cropMask').addEventListener('click', (e) => { if (e.target === $('cropMask')) closeCrop(); });

$('bgPickImage').onclick = () => $('bgImageFile').click();
$('bgImageFile').onchange = (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  openCropImage(file);
};
$('bgRemoveImage').onclick = () => {
  bgConfig = getBgConfig();
  bgConfig.image = '';
  if (saveBgConfig()) {
    applyBackground();
    renderBackgroundUI();
    toast('已移除背景图片');
  }
};

$('bgPickVideo').onclick = () => $('bgVideoFile').click();
$('bgVideoFile').onchange = (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!/^video\//.test(file.type || '')) { toast('请选择视频文件'); return; }
  if (file.size > 200 * 1024 * 1024) { toast('视频太大（上限 200MB）'); return; }
  openCropVideo(file);
};
$('bgRemoveVideo').onclick = async () => {
  bgConfig = getBgConfig();
  bgConfig.video = '';
  await bgVideoClear();
  saveBgConfig();
  applyBackground();
  renderBackgroundUI();
  toast('已移除动态背景');
};
document.addEventListener('visibilitychange', () => {
  const v = $('bgVideo');
  if (!v) return;
  if (document.hidden) { v.pause(); return; }
  if (document.body.dataset.bg === 'video') v.play().catch(() => {});
});

$('bgStrength').addEventListener('input', () => {
  bgConfig.strength = +$('bgStrength').value;
  const sv = $('bgStrengthVal');
  if (sv) sv.textContent = bgConfig.strength + '%';
  applyBackground();
});
$('bgStrength').addEventListener('change', () => { saveBgConfig(); });
function applyVideoCrop() {
  const v = $('bgVideo');
  if (!v || !v.videoWidth) return;
  const crop = bgConfig.videoCrop;
  const sw = window.innerWidth, sh = window.innerHeight;
  const vw = v.videoWidth, vh = v.videoHeight;
  const ar = vw / vh, sar = sw / sh;
  let bw, bh;
  if (ar > sar) { bw = sw; bh = sw / ar; } else { bh = sh; bw = sh * ar; }
  const rotate = crop ? crop.rotate : 0;
  const scale = crop ? crop.scale : cropCoverScale(bw, bh, sw, sh, rotate);
  const tx = crop ? crop.txPct * sw : 0;
  const ty = crop ? crop.tyPct * sh : 0;
  v.style.width = bw + 'px';
  v.style.height = bh + 'px';
  v.style.transform = 'translate(-50%, -50%) translate(' + tx + 'px, ' + ty + 'px) scale(' + scale + ') rotate(' + rotate + 'deg)';
}
window.addEventListener('resize', () => {
  if (document.body.dataset.bg === 'video') applyVideoCrop();
});

function getSettings() {
  return Object.assign({ todayBarEnabled: true }, store.get('settings', {}));
}
/* v1.9.8：AI 提供方配置。旧版 apiKey/textModel/visionModel 会自动迁移到智谱。 */
function getAIConfig() {
  const s = getSettings();
  return AIProviders.normalizeConfig(s.ai, s);
}
function saveAIConfig(cfg) {
  const s = getSettings();
  s.ai = cfg;
  delete s.apiKey;
  delete s.textModel;
  delete s.visionModel;
  store.set('settings', s);
}
function activeAI() {
  return AIProviders.getProvider(getAIConfig());
}
function getTodos() { return store.get('todos', []); }
/* v1.8.8：记录完成时间，用于「完成满 1 天后自动清理原始来源」 */
function setDone(t, done) {
  t.done = !!done;
  t.doneAt = t.done ? Date.now() : null;
}
/* v1.9.61：三栏目（未开始 / 未完成 / 已完成）。
   未开始 = !done 且未手动标记未完成（到期仅变红不移位）；未完成 = 手动标记为未完成；已完成 = done。 */
function todoBucketOf(t) {
  return t.done ? 'done' : (t.unfinishedMarked ? 'unfinished' : 'unstarted');
}
async function applyTodoBucket(t, bucket) {
  const list = getTodos();
  const target = list.find((x) => x.id === t.id) || t;
  const nextDone = (bucket === 'done');
  const nextMark = (bucket === 'unfinished');
  if (todoBucketOf(target) === bucket) return target;
  await cancelNotification(target);
  target.notifyId = null;
  target.doneAt = nextDone ? (target.doneAt || Date.now()) : null;
  target.done = nextDone;
  target.unfinishedMarked = nextMark;
  if (!nextDone && target.remind && target.due && target.due > Date.now() && !target.courseKey) {
    target.notifyId = await scheduleNotification(target);
  }
  if (target.courseKey) { try { window.CourseSync.scheduleCourseNotifications(); } catch (e) {} }
  saveTodos(list);
  renderSchedule();
  return target;
}
/* 清理：已完成超过 24 小时的日程，其原始来源（文字/图片/文件）自动删除，避免越占越多。
   未完成则一直保留；误点完成后 24 小时内取消完成，来源仍在。 */
function purgeOldSources() {
  const list = getTodos();
  const DAY = 86400000;
  const now = Date.now();
  let changed = false;
  list.forEach((t) => {
    if (!t || !t.done || !t.srcs || !t.srcs.length) return;
    if (!t.doneAt) { t.doneAt = now; changed = true; return; } /* 旧数据补记完成时间 */
    if (now - t.doneAt > DAY) { delete t.srcs; changed = true; }
  });
  if (changed) { try { store.set('todos', list); } catch (e) {} }
}
function saveTodos(list) {
  try { store.set('todos', list); }
  catch (e) { toast('本地存储空间不足，原始来源可能未完整保存'); }
  refreshTodayBar();
  try { if (window.CloudSync) window.CloudSync.onTodosSaved(); } catch (e) {}
}

/* ============ 工具 ============ */
function toast(msg, ms = 2200) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.hidden = true; }, ms);
}
function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function parseDue(s) {
  if (!s) return null;
  const m = String(s).match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], m[4] !== undefined ? +m[4] : 9, m[5] !== undefined ? +m[5] : 0);
  return isNaN(d.getTime()) ? null : d.getTime();
}
function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ============ 标签页切换 ============ */
/* ============ 标签页切换（v1.6.0：标签切换不进历史栈，返回键由 App 插件接管） ============ */
function showPage(id) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.page === id));
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === id));
  /* v1.7.9：切页回到顶部 */
  try { window.scrollTo(0, 0); } catch (e) {}
  if (id === 'page-schedule') renderSchedule();
  if (id === 'page-coursetable' && window.CourseSync && window.CourseSync.renderCourseTable) window.CourseSync.renderCourseTable();
  if (id === 'page-settings') loadSettingsUI();
  if (id === 'page-chat') renderChat();
  if (window.GlassFX) window.GlassFX.refreshHeader();
}
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => showPage(tab.dataset.page));
});

/* ============ 附件处理 ============ */
let attachments = []; // {type:'image'|'text', name, dataUrl?, text?}

function renderAttachments() {
  const box = $('attachList');
  box.innerHTML = '';
  attachments.forEach((a, i) => {
    const div = document.createElement('div');
    div.className = 'attach-item';
    const label = a.type === 'image' ? `图片：${a.name}` : `文件：${a.name}`;
    div.innerHTML = `<div class="left">${a.type === 'image' ? `<img src="${a.dataUrl}">` : '📄 '}<span class="name">${escapeHtml(label)}</span></div>`;
    const rm = document.createElement('button');
    rm.className = 'rm'; rm.textContent = '✕';
    rm.onclick = () => { attachments.splice(i, 1); renderAttachments(); };
    div.appendChild(rm);
    box.appendChild(div);
  });
}

async function compressImage(file) {
  const dataUrl = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result); r.onerror = rej;
    r.readAsDataURL(file);
  });
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const MAX = 1280;
      let { width: w, height: h } = img;
      if (Math.max(w, h) > MAX) {
        const k = MAX / Math.max(w, h);
        w = Math.round(w * k); h = Math.round(h * k);
      }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => res(dataUrl);
    img.src = dataUrl;
  });
}

async function extractFileText(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) {
    const buf = await file.arrayBuffer();
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const parts = [];
    const maxPages = Math.min(pdf.numPages, 30);
    for (let i = 1; i <= maxPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      parts.push(tc.items.map((it) => it.str).join(' '));
    }
    return parts.join('\n');
  }
  if (name.endsWith('.docx')) {
    const buf = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buf });
    return result.value;
  }
  // txt / md / csv / json
  return await file.text();
}

$('btnPickImage').onclick = () => $('fileImage').click();
$('btnPickFile').onclick = () => $('fileDoc').click();

$('fileImage').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    toast('正在处理图片…');
    const dataUrl = await compressImage(file);
    attachments.push({ type: 'image', name: file.name, dataUrl });
    renderAttachments();
  } catch (err) { toast('图片处理失败：' + err.message); }
  e.target.value = '';
});

$('fileDoc').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    toast('正在提取文件内容…');
    let text = await extractFileText(file);
    if (!text || !text.trim()) { toast('未能从该文件提取到文字'); e.target.value = ''; return; }
    if (text.length > 12000) text = text.slice(0, 12000) + '\n…(内容过长已截断)';
    attachments.push({ type: 'text', name: file.name, text });
    renderAttachments();
  } catch (err) { toast('文件解析失败：' + err.message); }
  e.target.value = '';
});

/* ============ AI 调用（v1.9.8：按当前提供方的协议发请求） ============ */
async function callAI(messages, opts) {
  opts = opts || {};
  const p = activeAI();
  if (p.requiresKey && !p.apiKey) throw new Error('尚未配置 API Key，请先到「设置 → AI 配置」填写');
  const req = AIProviders.buildRequest(p, Object.assign({ messages }, opts));
  const resp = await fetch(req.url, {
    method: 'POST',
    headers: req.headers,
    body: JSON.stringify(req.body)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(AIProviders.errorMessage(data, resp.status));
  return AIProviders.parseResponse(p, data);
}

const SYSTEM_PROMPT = `你是一个待办事项与日程提取助手。用户会给你一段文字（可能来自聊天记录、会议纪要、邮件、文件内容或图片识别结果）。
请从中提取所有待办事项和日程安排，只输出一个 JSON 对象，不要输出任何其他文字或 markdown 代码块标记。格式：
{"todos":[{"title":"简短的待办标题","detail":"补充说明，可为空字符串","due":"截止时间 YYYY-MM-DD HH:mm 或 null","remind":true或false}]}
规则：
1. title 用简洁的中文祈使句，不超过30字
2. 有明确时间的事项填 due（24小时制）；只有日期没有具体时间时，默认填当天 09:00
3. "当前时间"由用户提供，相对时间（明天/周五/下周）据此换算成具体日期
4. remind：有明确时间、值得到点提醒的事项为 true；纯任务清单类为 false
5. 没有截止时间的待办 due 填 null，remind 填 false
6. 如果内容中没有任何待办或日程，返回 {"todos":[]}
7. 看到活动截图先判断报名状态：页面出现「取消报名」「已报名」「报名成功」说明用户已经报过名——不要生成报名/截止事项，改为生成「参加活动」事项（标题用「参加/出席 + 活动名」，due 用活动开始时间，detail 写活动时间、地点、主办方，并注明已报名）；只有出现「立即报名」「报名」且用户明确要报名时，才提取报名事项。页面上的「项目状态：报名中」只是项目状态，不等于用户已报名。用户发活动截图通常是想提醒参加，不是提醒报名。
8. 同一条内容里有多个**互不包含**的独立事项时分别输出；同一事项的准备工作与活动本身不要拆成两条。detail 保留关键人名、课程名、地点、截止时间，不要把关键人名省略成「等」。
9. 会议/座谈会通知：如果原文说「由某某同学带到座谈会/代为反馈」，用户的任务是在会前把意见反馈给这些同学；只生成一条反馈事项，due 用会议开始时间（或明确的反馈截止），不要额外生成「参加座谈会」事项。只有原文明确要求用户参加/出席时才生成参加事项。
示例 A：截图显示「取消报名」、活动举办时间 11/1 19:30、报名截止 11/1 19:00 → 生成「参加××活动」，due=活动开始时间 19:30，detail 写活动时间、地点、主办方（已报名），不要再生成报名截止事项。
示例 B：通知「10月28日16点开座谈会，意见反馈给甲、乙同学，由他们带到会」→ 只生成「反馈课程意见」，due=2026-10-28 16:00，detail 保留甲、乙姓名；不要生成「参加座谈会」。`;

function buildUserContent(text) {
  const now = new Date();
  const week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
  const head = `当前时间：${fmtDate(now.getTime())} 星期${week}\n\n`;
  return head + text;
}

let lastParsed = null;

$('btnParse').onclick = async () => {
  const text = $('inputText').value.trim();
  const hasImage = attachments.some((a) => a.type === 'image');
  const fileTexts = attachments.filter((a) => a.type === 'text').map((a) => `【文件：${a.name}】\n${a.text}`).join('\n\n');
  if (!text && !hasImage && !fileTexts) { toast('请先输入文字，或添加图片/文件'); return; }

  const p = activeAI();
  if (p.requiresKey && !p.apiKey) { toast('请先到「设置 → AI 配置」填写 API Key'); return; }
  if (hasImage && !p.visionModel) { toast('未配置图片理解模型，请在「设置 → AI 配置」填写，或去掉图片'); return; }

  const btn = $('btnParse');
  btn.disabled = true;
  const status = $('parseStatus');
  status.className = 'status';
  status.innerHTML = '<span class="spinner"></span>AI 正在解析，请稍候…';
  $('parseResult').hidden = true;

  try {
    let aiResult;
    if (hasImage) {
      // 视觉模型：图片 + 文字
      const content = [];
      for (const a of attachments.filter((x) => x.type === 'image')) {
        content.push({ type: 'image_url', image_url: { url: a.dataUrl } });
      }
      const userText = buildUserContent(
        (text ? `用户输入：${text}\n` : '') +
        (fileTexts ? fileTexts + '\n' : '') +
        '以上是图片内容，请识别图片中的文字信息（如会议白板、聊天截图、通知单等），结合用户输入提取待办和日程。特别注意：如果截图里出现「取消报名」「已报名」「报名成功」，说明用户已经报过名，请提取「参加活动」事项（due=活动开始时间，detail 写活动时间、地点、主办方），不要提取报名截止事项；只有看到「立即报名」「报名」且用户明确要报名时才提取报名事项。'
      );
      content.push({ type: 'text', text: userText });
      aiResult = await callAI([
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content }
      ], { model: p.visionModel, vision: true });
    } else {
      const userText = buildUserContent(
        (text ? text : '') + (fileTexts ? '\n\n' + fileTexts : '')
      );
      aiResult = await callAI([
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userText }
      ], { model: p.textModel });
    }

    const rawList = parseModelJson(aiResult.content || '');
    const parsed = TodoUtils.dedupeParsed(rawList);
    if (parsed.length < rawList.length) toast(`已合并 ${rawList.length - parsed.length} 条重复事项`);
    lastParsed = parsed;
    renderParseResult(parsed);
    status.textContent = '';
    if (aiResult.usage) {
      const u = aiResult.usage;
      const cache = u.cacheHitTokens ? `（缓存命中 ${u.cacheHitTokens}）` : '';
      status.textContent = `本次消耗：输入 ${u.inputTokens} / 输出 ${u.outputTokens} / 合计 ${u.totalTokens} tokens${cache}`;
    }
  } catch (err) {
    status.className = 'status error';
    status.textContent = '解析失败：' + err.message;
  } finally {
    btn.disabled = false;
  }
};

function parseModelJson(raw) {
  let s = String(raw).trim();
  s = s.replace(/^```(json)?/i, '').replace(/```$/, '').trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  const obj = JSON.parse(s);
  if (!Array.isArray(obj.todos)) throw new Error('AI 返回格式异常');
  return obj.todos.filter((t) => t && t.title);
}

function renderParseResult(todos) {
  const box = $('resultTodos');
  box.innerHTML = '';
  if (!todos.length) {
    box.innerHTML = '<div class="result-item">未从中识别出待办或日程事项，换种方式描述试试？</div>';
    $('parseResult').hidden = false;
    return;
  }
  todos.forEach((t, idx) => {
    const div = document.createElement('div');
    div.className = 'result-item';
    const due = parseDue(t.due);
    const isSched = due && t.remind;
    const past = TodoUtils.isPastDue(t);
    const tagText = past ? '已过期' : (isSched ? '日程' : '待安排');
    const tagClass = past ? 'past' : (isSched ? 'sched' : '');
    div.innerHTML = `
      <span class="tag ${tagClass}">${tagText}</span>
      <span>${escapeHtml(t.title)}${t.detail ? `<span class="due">${escapeHtml(t.detail)}</span>` : ''}${due ? `<span class="due"${past ? ' style="color:var(--danger)"' : ''}>⏰ ${fmtDate(due)}${past ? '（已过期）' : ''}</span>` : ''}</span>
      <button class="edit-item" title="编辑这条" aria-label="编辑">✎</button>
      <button class="rm-item" title="移除这条" aria-label="移除">✕</button>`;
    div.querySelector('.edit-item').onclick = () => openParsedEdit(idx);
    div.querySelector('.rm-item').onclick = () => {
      lastParsed.splice(idx, 1);
      renderParseResult(lastParsed);
    };
    box.appendChild(div);
  });
  $('parseResult').hidden = false;
}

$('btnDiscardResult').onclick = () => {
  lastParsed = null;
  $('parseResult').hidden = true;
  $('parseStatus').textContent = '';
};

/* v1.9.11：解析页清空 */
$('btnClearParse').onclick = () => {
  $('inputText').value = '';
  attachments.length = 0;
  try { renderAttachments(); } catch (e) {}
  const fi = $('fileImage'), fd = $('fileDoc');
  if (fi) fi.value = '';
  if (fd) fd.value = '';
  lastParsed = null;
  $('parseResult').hidden = true;
  $('parseStatus').textContent = '';
  toast('已清空输入');
};

/* v1.9.11：日程快速添加 + 空状态 */
function quickAddTodo() {
  const inp = $('quickAddInput');
  const title = inp.value.trim();
  if (!title) { toast('请输入待办标题'); inp.focus(); return; }
  const todos = getTodos();
  todos.push({
    id: Date.now(),
    title,
    detail: '',
    done: false,
    createdAt: Date.now(),
    due: null,
    remind: false
  });
  saveTodos(todos);
  inp.value = '';
  renderSchedule();
  toast('已添加，点卡片可设时间');
}
$('quickAddBtn').onclick = quickAddTodo;
$('quickAddInput').addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter') { e.preventDefault(); quickAddTodo(); }
});
$('emptyParse').onclick = () => {
  showPage('page-input');
  setTimeout(() => { const el = $('inputText'); if (el) el.focus(); }, 120);
};

/* v1.9.11：课程表空状态 */
const ctEmptySyncBtn = $('ctEmptySync');
if (ctEmptySyncBtn) {
  ctEmptySyncBtn.onclick = () => {
    showPage('page-coursetable');
    try { if (window.CourseSync && window.CourseSync.sync) window.CourseSync.sync(); } catch (e) {}
  };
}

/* v1.9.11：API Key 显隐 */
const keyToggle = $('btnToggleKey');
if (keyToggle) {
  keyToggle.onclick = () => {
    const inp = $('setApiKey');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    keyToggle.textContent = show ? '隐藏' : '显示';
  };
}

/* ============ 重复事项识别与合并（v1.7.5） ============ */
/* 标题归一化：忽略大小写、空白与中英文标点，用于判断两次通知是否同一活动 */
function normTitle(s) {
  try {
    return String(s || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  } catch (e) {
    return String(s || '').toLowerCase().replace(/[\s,.;:!?"'“”‘’()（）【】\[\]{}<>《》、，。；：！？·\-—_～~]/g, '');
  }
}
/* 把新识别到的事项并入已有事项：详情取两次的并集（按行去重），时间以新通知为准 */
async function mergeTodoInto(existing, incoming) {
  const lines = [];
  const push = (s) => {
    String(s || '').split(/\n+/).forEach((x) => {
      x = x.trim();
      if (x && lines.indexOf(x) < 0) lines.push(x);
    });
  };
  push(existing.detail);
  push(incoming.detail);
  existing.detail = lines.join('\n');
  if (incoming.remind && incoming.due) {
    await cancelNotification(existing);
    existing.due = incoming.due;
    existing.remind = true;
    existing.notifyId = await scheduleNotification(existing);
  } else if (!existing.due && incoming.due) {
    existing.due = incoming.due;
    existing.remind = false;
    existing.notifyId = null;
  }
  existing.done = false; // 收到新通知说明事项仍然有效
  existing.doneAt = null; /* v1.8.8：恢复未完成 → 原始来源不再倒计时清理 */
  /* v1.8.7：原始来源一起合并（同一活动两次通知的原文件都保留） */
  if (incoming.srcs && incoming.srcs.length) existing.srcs = mergeSrcs(existing.srcs, incoming.srcs);
  return existing;
}

/* ============ 原始来源（v1.8.7） ============ */
/* 收集本次解析用到的原始输入：粘贴的文字、上传的图片、文件抽取出的文本 */
function collectParseSources() {
  const out = [];
  try {
    const txt = ($('inputText') && $('inputText').value || '').trim();
    if (txt) out.push({ kind: 'text', name: '粘贴的文字', text: txt.slice(0, 20000) });
    const imgs = attachments.filter((a) => a.type === 'image');
    imgs.slice(0, 4).forEach((a) => {
      const d = String(a.dataUrl || '');
      if (d && d.length <= 700000) out.push({ kind: 'image', name: a.name || '图片', dataUrl: d });
      else out.push({ kind: 'image', name: a.name || '图片', tooLarge: true });
    });
    attachments.filter((a) => a.type === 'text').slice(0, 4).forEach((a) => {
      out.push({ kind: 'file', name: a.name || '文件', text: String(a.text || '').slice(0, 20000) });
    });
  } catch (e) {}
  return out;
}
/* 合并两组来源，按 类型+名称+内容摘要 去重 */
function mergeSrcs(a, b) {
  const list = Array.isArray(a) ? a.slice() : [];
  (b || []).forEach((s) => {
    const key = (x) => [x.kind, x.name, String(x.text || x.dataUrl || '').slice(0, 120)].join('|');
    if (!list.some((x) => key(x) === key(s))) list.push(s);
  });
  return list.slice(-8); /* 最多留 8 份，避免占满本地存储 */
}

$('btnSaveResult').onclick = async () => {
  if (!lastParsed || !lastParsed.length) { toast('没有可保存的事项'); return; }
  const srcs = collectParseSources();
  const todos = getTodos();
  let schedCount = 0;
  let mergedCount = 0;
  for (const t of lastParsed) {
    const due = parseDue(t.due);
    const incoming = {
      title: String(t.title),
      detail: String(t.detail || ''),
      due: due || null,
      remind: !!(due && t.remind),
      srcs: srcs
    };
    const nt = normTitle(incoming.title);
    const dup = nt ? (todos.find((x) => !x.done && normTitle(x.title) === nt)
      || todos.find((x) => normTitle(x.title) === nt)) : null;
    if (dup) {
      /* 同一活动：合并为一条，详情=两次结合，时间以新通知为准 */
      await mergeTodoInto(dup, incoming);
      if (dup.remind) schedCount++;
      mergedCount++;
    } else {
      const item = {
        id: Date.now() + Math.floor(Math.random() * 10000),
        title: incoming.title,
        detail: incoming.detail,
        done: false,
        createdAt: Date.now(),
        due: incoming.remind ? incoming.due : null,
        remind: incoming.remind,
        notifyId: null,
        srcs: srcs.length ? srcs : undefined /* v1.8.7：保留原始输入，详情页可查看 */
      };
      if (item.remind) {
        item.notifyId = await scheduleNotification(item);
        schedCount++;
      }
      todos.unshift(item);
    }
  }
  saveTodos(todos);
  toast(mergedCount
    ? `已保存，自动合并重复 ${mergedCount} 项${schedCount ? `（含 ${schedCount} 个提醒）` : ''}`
    : `已保存 ${lastParsed.length} 项${schedCount ? `（含 ${schedCount} 个提醒）` : ''}`);
  showPage('page-schedule');
  lastParsed = null;
  $('parseResult').hidden = true;
  $('inputText').value = '';
  attachments = [];
  renderAttachments();
};

/* ============ 本地通知 ============ */
async function ensureNotifyPermission() {
  if (!LN()) return false;
  try {
    let perm = await LN().checkPermissions();
    if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') {
      perm = await LN().requestPermissions();
    }
    return perm.display === 'granted';
  } catch (e) { return false; }
}

async function scheduleNotification(item) {
  if (!LN()) return null;
  if (!item.due || item.due <= Date.now()) return null; // 已过期不提醒
  const granted = await ensureNotifyPermission();
  if (!granted) { toast('未获得通知权限，将无法收到提醒'); return null; }
  const id = Math.abs(item.id % 1000000000);
  const ids = [];
  const now = Date.now();
  try {
    // 准点提醒
    await LN().schedule({
      notifications: [{
        id,
        title: '日程提醒',
        body: item.title,
        channelId: 'reminders-v2',
        schedule: { at: new Date(item.due), allowWhileIdle: true }
      }]
    });
    ids.push(id);
    // 提前 1 小时预提醒
    const pre = item.due - 3600000;
    if (pre > now) {
      const id2 = id + 1000000000;
      await LN().schedule({
        notifications: [{
          id: id2,
          title: '日程预提醒',
          body: `1 小时后开始：${item.title}`,
          channelId: 'reminders-v2',
          schedule: { at: new Date(pre), allowWhileIdle: true }
        }]
      });
      ids.push(id2);
    }
    return ids;
  } catch (e) { console.error(e); return ids.length ? ids : null; }
}

async function cancelNotification(item) {
  if (!LN()) return;
  const ids = Array.isArray(item.notifyId) ? item.notifyId : (item.notifyId ? [item.notifyId] : []);
  if (!ids.length) return;
  try { await LN().cancel({ notifications: ids.map((i) => ({ id: i })) }); } catch (e) {}
}

/* ============ 今日日程常驻通知栏 ============ */
const TODAY_BAR_ID = 999999;

function fmtHM(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function ensureChannels() {
  if (!LN() || !LN().createChannel) return;
  // v1.3.0：更换通道 ID 以应用新的锁屏可见性设置（Android 通道创建后设置不可变），并清理旧通道
  // v1.3.3：today-bar 渠道升为提醒类（importance 4）——实测 OriginOS 锁屏只显示提醒类通知，
  // 静默类（importance<=3）不上锁屏；首发会响一声，后续重发由 onlyAlertOnce 静默。
  try { await LN().deleteChannel({ id: 'reminders' }); } catch (e) {}
  try { await LN().deleteChannel({ id: 'today-bar' }); } catch (e) {}
  try { await LN().deleteChannel({ id: 'today-bar-v2' }); } catch (e) {}
  try { await LN().deleteChannel({ id: 'today-bar-v3' }); } catch (e) {}
  try {
    await LN().createChannel({
      id: 'reminders-v2', name: '日程提醒', description: '日程准点与提前1小时提醒',
      importance: 5, visibility: 1
    });
  } catch (e) {}
  try {
    await LN().createChannel({
      id: 'today-bar-v4', name: '今日日程栏', description: '通知栏与锁屏常驻显示当天日程，点击不消失',
      importance: 4, visibility: 1
    });
  } catch (e) {}
}

/* v1.4.0：原生常驻栏服务（前台服务持有通知，熄屏瞬间自动刷新 → 锁屏显示） */
function barServicePlugin() {
  try {
    if (window.Capacitor && typeof window.Capacitor.registerPlugin === 'function') {
      return window.Capacitor.registerPlugin('BarService');
    }
  } catch (e) {}
  return null;
}
/* v1.9.17：读取真实状态栏高度，子页顶部只留必要留白 */
function syncSafeAreas() {
  try {
    const bp = barServicePlugin();
    if (!bp || !bp.getMetrics) return;
    bp.getMetrics().then((m) => {
      if (m && m.statusBar > 0) document.documentElement.style.setProperty('--status-bar', m.statusBar + 'px');
    }).catch(() => {});
  } catch (e) {}
}

async function updateTodayBar() {
  if (!getSettings().todayBarEnabled) {
    const bpOff = barServicePlugin();
    try { if (bpOff) await bpOff.stop(); } catch (e) {}
    if (LN()) { try { await LN().cancel({ notifications: [{ id: TODAY_BAR_ID }] }); } catch (e) {} }
    return;
  }
  try {
    const d = new Date();
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const end = start + 86400000;

    /* v1.8.12：课程已是独立日程（带 due/endTs），常驻栏与待办统一处理 */
    const entries = [];
    getTodos()
      .filter((t) => !t.done && t.due && t.due >= start && t.due < end)
      .forEach((t) => entries.push({
        ts: t.due,
        label: t.title,
        kind: t.courseKey ? 'course' : 'todo',
        endTs: t.endTs || null
      }));
    entries.sort((a, b) => a.ts - b.ts);

    if (!entries.length) {
      const bpEmpty = barServicePlugin();
      try { if (bpEmpty) await bpEmpty.stop(); } catch (e) {}
      if (LN()) { try { await LN().cancel({ notifications: [{ id: TODAY_BAR_ID }] }); } catch (e) {} }
      return;
    }
    const now = Date.now();
    /* 进行中：已开始且未结束的课程优先展示 */
    const ongoing = entries.find((e) => e.kind === 'course' && e.endTs && e.ts <= now && e.endTs > now);
    const next = ongoing || entries.find((e) => (e.endTs || e.ts) > now);
    let title;
    if (ongoing) {
      title = `正在上课 · ${fmtHM(ongoing.ts)}-${fmtHM(ongoing.endTs)} ${ongoing.label}`;
    } else if (next) {
      title = `今日日程 · 下一项 ${fmtHM(next.ts)} ${next.label}`;
    } else {
      title = `今日日程（${entries.length} 项，今天已全部结束）`;
    }
    const body = entries.map((e) => `${fmtHM(e.ts)}  ${e.label}`).join('\n');
    const bp = barServicePlugin();
    if (bp && bp.update) {
      await bp.update({ title, body });
      return;
    }
    // 兜底：无原生服务环境（如浏览器预览）走旧插件通知
    if (!LN()) return;
    await LN().schedule({
      notifications: [{
        id: TODAY_BAR_ID,
        title,
        body,
        channelId: 'today-bar-v4',
        ongoing: true,
        autoCancel: false,
        schedule: { at: new Date(Date.now() + 1200), allowWhileIdle: true }
      }]
    });
  } catch (e) { console.error(e); }
}

let _barTimer = null;
function refreshTodayBar() {
  clearTimeout(_barTimer);
  _barTimer = setTimeout(updateTodayBar, 400);
}

/* ============ 日程（v1.2.0 合并待办视图） ============ */
/* v1.8.11：已完成区固定展开显示，不再需要展开/收起状态 */

function fmtDayKey(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function dayLabel(ts) {
  const key = fmtDayKey(ts);
  const d = new Date();
  if (key === fmtDayKey(d.getTime())) return '今天';
  if (key === fmtDayKey(d.getTime() + 86400000)) return '明天';
  const dt = new Date(ts);
  const week = ['日', '一', '二', '三', '四', '五', '六'][dt.getDay()];
  return `${dt.getMonth() + 1}月${dt.getDate()}日 周${week}`;
}

function scheduleCard(t, all) {
  const div = document.createElement('div');
  const overdue = t.due && !t.done && t.due < Date.now();
  div.className = 'card-item' + (t.done ? ' done' : '') + (overdue ? ' overdue' : '');
  const notifyTxt = (t.notifyId || t.courseKey) ? '' : ' · 未设通知';
  div.innerHTML = `
      <button class="chk ${t.done ? 'checked' : ''}">${t.done ? '✓' : ''}</button>
      <div class="body">
        <div class="title">${escapeHtml(t.title)}</div>
        ${t.detail ? `<div class="meta">${escapeHtml(t.detail)}</div>` : ''}
        ${t.due ? `<div class="meta">⏰ ${fmtDate(t.due)}${overdue ? '（已过时）' : ''}${t.done ? '' : notifyTxt}</div>` : ''}
        <div class="state-row">
          <button class="st-btn" data-b="unstarted" type="button">未开始</button>
          <button class="st-btn" data-b="unfinished" type="button">未完成</button>
          <button class="st-btn" data-b="done" type="button">已完成</button>
        </div>
      </div>
      <button class="del">✕</button>`;
  const curBucket = todoBucketOf(t);
  const stateLabels = { unstarted: '移回未开始', unfinished: '标为未完成', done: '标为完成' };
  div.querySelectorAll('.st-btn').forEach((btn) => {
    if (btn.dataset.b === curBucket) { btn.remove(); return; }
    btn.textContent = stateLabels[btn.dataset.b] || btn.textContent;
    btn.onclick = async (e) => {
      e.stopPropagation();
      const b = btn.dataset.b;
      await applyTodoBucket(t, b);
      toast(b === 'done' ? '已移到「已完成」' : b === 'unfinished' ? '已移到「未完成」' : '已移回「未开始」');
    };
  });
  div.querySelector('.chk').onclick = async () => {
    const nextDone = !t.done;
    await applyTodoBucket(t, nextDone ? 'done' : 'unfinished');
    toast(nextDone ? '已移到「已完成」' : '已移到「未完成」');
  };
  div.querySelector('.del').onclick = async () => {
    if (!confirm(t.courseKey ? '确定删除这一天的这节课吗？删除后不会再生成。' : '确定删除这一项吗？')) return;
    await cancelNotification(t);
    /* v1.8.12：删除课程日程 → 永久关闭该节次，不再重新生成、也不再提醒 */
    if (t.courseKey) {
      try {
        window.CourseSync.closeSessionKeys([t.courseKey]);
        window.CourseSync.scheduleCourseNotifications();
      } catch (e) {}
    }
    saveTodos(all.filter((x) => x.id !== t.id));
    renderSchedule();
  };
  div.classList.add('clickable');
  div.addEventListener('click', (e) => {
    if (e.target.closest('.chk') || e.target.closest('.del') || e.target.closest('.st-btn')) return;
    if (div._swipeBlock) { div._swipeBlock = false; return; }
    openDetail(t.id);
  });
  /* v1.9.64：横滑手势彻底给原生纵向惯性让路。
     - pointerdown 不 setPointerCapture、不改 transition；
     - 未锁定前绝不 preventDefault，纵向位移占优立即放弃横滑交还原生滚动（滑到底/顶不再半路刹停）；
     - 仅 |mx|>12 且 |mx|>|my|*1.6（明显水平）才锁定横划；
     - pointercancel 只复位，绝不触发完成/移栏。 */
  {
    let sx = 0, sy = 0, dx = 0, pid = null, active = false, decided = false, captured = false;
    const THRESH = 72;
    const resetCard = (withTransition) => {
      if (captured && pid != null) { try { div.releasePointerCapture(pid); } catch (e) {} }
      captured = false; pid = null;
      active = false; decided = false; dx = 0;
      if (withTransition) div.style.transition = 'transform .2s ease, opacity .2s ease';
      div.style.transform = '';
      div.style.opacity = '';
      if (withTransition) setTimeout(() => { if (!active) div.style.transition = ''; }, 220);
    };
    div.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.chk') || e.target.closest('.del') || e.target.closest('.st-btn')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      active = true; decided = false; captured = false; dx = 0; pid = e.pointerId;
      sx = e.clientX; sy = e.clientY;
      /* 不设 transition='none'，不捕获指针，避免干扰系统滚动手势识别 */
    });
    div.addEventListener('pointermove', (e) => {
      if (!active || e.pointerId !== pid) return;
      const mx = e.clientX - sx, my = e.clientY - sy;
      if (!decided) {
        /* 竖向趋势明显 → 立即交还系统原生滚动，不动样式、不 preventDefault */
        if (Math.abs(my) >= 8 && Math.abs(my) >= Math.abs(mx) * 0.85) {
          active = false; decided = false; pid = null; dx = 0;
          return;
        }
        if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.6) {
          decided = true;
          div._swipeBlock = true;
          div.style.transition = 'none';
          try { div.setPointerCapture(e.pointerId); captured = true; } catch (err) {}
        } else return;
      }
      if (e.cancelable) e.preventDefault(); /* 仅锁定横划后才阻止默认 */
      dx = mx;
      div.style.transform = 'translateX(' + dx + 'px)';
      div.style.opacity = String(1 - Math.min(Math.abs(dx) / 280, .28));
    }, { passive: false });
    div.addEventListener('pointerup', () => {
      if (!active) return;
      if (decided && Math.abs(dx) >= THRESH) {
        active = false; decided = false;
        if (captured && pid != null) { try { div.releasePointerCapture(pid); } catch (e) {} }
        captured = false; pid = null;
        const dir = dx > 0 ? 1 : -1;
        const toDone = !t.done;
        div.style.transition = 'transform .18s ease, opacity .18s ease';
        div.style.transform = 'translateX(' + (dir * 420) + 'px)';
        div.style.opacity = '0';
        setTimeout(async () => {
          await applyTodoBucket(t, toDone ? 'done' : 'unfinished');
          toast(toDone ? '已移到「已完成」' : '已移到「未完成」');
        }, 160);
        dx = 0;
      } else {
        resetCard(true);
      }
    });
    div.addEventListener('pointercancel', () => { if (active || dx) resetCard(true); });
  }
  return div;
}

/* v1.8.11：已完成区常显，无需展开动作 */
window.__aitodoExpandDone = () => {};

let schTab = store.get('scheduleTabPref', 'unstarted');
if (!['unstarted', 'unfinished', 'done'].includes(schTab)) schTab = 'unstarted';
function setSchTab(tab) {
  if (!['unstarted', 'unfinished', 'done'].includes(tab)) return;
  schTab = tab;
  try { store.set('scheduleTabPref', tab); } catch (e) {}
  renderSchedule();
}
document.querySelectorAll('.sch-tab').forEach((b) => {
  b.addEventListener('click', () => setSchTab(b.dataset.stab));
});

function renderSchedule() {
  try {
    if (window.CourseSync) { window.CourseSync.dropStaleSessions(); window.CourseSync.rollSessions(); }
  } catch (e) {}
  const all = getTodos();
  const unstarted = all.filter((t) => todoBucketOf(t) === 'unstarted');
  const unfinished = all.filter((t) => todoBucketOf(t) === 'unfinished');
  const done = all.filter((t) => todoBucketOf(t) === 'done');

  const cu = $('cntUnstarted'); if (cu) cu.textContent = unstarted.length;
  const cuf = $('cntUnfinished'); if (cuf) cuf.textContent = unfinished.length;
  const cd = $('cntDone'); if (cd) cd.textContent = done.length;
  document.querySelectorAll('.sch-tab').forEach((b) => b.classList.toggle('active', b.dataset.stab === schTab));

  try {
    if (window.CourseSync && window.CourseSync.renderScheduleHeader) window.CourseSync.renderScheduleHeader();
    const csBlock = $('courseScheduleBlock'); if (csBlock) csBlock.hidden = true;
  } catch (e) {}

  const emptyEl = $('scheduleEmpty');
  if (emptyEl) emptyEl.hidden = all.length > 0 || schTab !== 'unstarted';
  const cntEl = $('schCount'); if (cntEl) cntEl.textContent = all.length;
  const d = new Date();
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const todayEl = $('schTodayCount');
  if (todayEl) todayEl.textContent = all.filter((t) => !t.done && t.due >= dayStart && t.due < dayStart + 86400000).length;

  /* 面板一：未开始（未手动标记的全部留在此，到期仅红字不移位） */
  const pu = $('paneUnstarted'); if (pu) pu.hidden = schTab !== 'unstarted';
  const withDue = unstarted.filter((t) => t.due).slice().sort((a, b) => a.due - b.due);
  const unsched = unstarted.filter((t) => !t.due).sort((a, b) => b.createdAt - a.createdAt);
  const dayTs = {}, ordered = [];
  const addDay = (ts) => { const k = fmtDayKey(ts); if (!(k in dayTs)) { dayTs[k] = ts; ordered.push(k); } else if (ts < dayTs[k]) dayTs[k] = ts; };
  withDue.forEach((t) => addDay(t.due));
  ordered.sort((a, b) => dayTs[a] - dayTs[b]);
  const box = $('scheduleList');
  if (box) {
    box.innerHTML = '';
    ordered.forEach((k) => {
      const dayItems = withDue.filter((t) => fmtDayKey(t.due) === k);
      const h = document.createElement('div'); h.className = 'date-head';
      const wk = dayItems.find((t) => t.courseKey && t.weekNo);
      h.textContent = dayLabel(dayTs[k]) + (wk ? `（第${wk.weekNo}周）` : '');
      box.appendChild(h);
      dayItems.slice().sort((a, b) => a.due - b.due).forEach((t) => box.appendChild(scheduleCard(t, all)));
    });
  }
  const ubBlock = $('unschedBlock'); if (ubBlock) ubBlock.hidden = !unsched.length;
  const ub = $('unschedList'); if (ub) { ub.innerHTML = ''; unsched.forEach((t) => ub.appendChild(scheduleCard(t, all))); }
  const uEmpty = $('unstartedEmpty'); if (uEmpty) uEmpty.hidden = unstarted.length > 0;

  /* 面板二：未完成（手动标记为未完成的） */
  const pb = $('unfinishedBlock'); if (pb) pb.hidden = schTab !== 'unfinished';
  const ufl = $('unfinishedList');
  /* v1.9.64：未完成、已完成均降序（due 晚的在前；无 due 的 createdAt 新的在前） */
  const ufSort = (a, b) => (!!a.due !== !!b.due) ? (a.due ? -1 : 1) : ((b.due || b.createdAt || 0) - (a.due || a.createdAt || 0));
  if (ufl) {
    ufl.innerHTML = '';
    unfinished.slice().sort(ufSort).forEach((t) => ufl.appendChild(scheduleCard(t, all)));
  }
  const ufEmpty = $('unfinishedEmpty'); if (ufEmpty) ufEmpty.hidden = unfinished.length > 0;

  /* 面板三：已完成 */
  const doneItems = done.slice().sort(ufSort);
  const dc = $('doneCount'); if (dc) dc.textContent = doneItems.length;
  const dbk = $('doneBlock'); if (dbk) dbk.hidden = schTab !== 'done';
  const db = $('doneList');
  if (db) { db.innerHTML = ''; doneItems.forEach((t) => db.appendChild(scheduleCard(t, all))); }
  const dEmpty = $('doneEmpty'); if (dEmpty) dEmpty.hidden = doneItems.length > 0;
}

/* v1.8.11：一键清理已完成的日程；v1.8.12：课程节次清理后永久关闭，不再重新生成 */
$('btnClearDone').onclick = async () => {
  const todos = getTodos();
  const doneTodos = todos.filter((t) => t.done);
  if (!doneTodos.length) { toast('还没有已完成的日程'); return; }
  if (!confirm('确定清理全部已完成的日程吗？\n（含已保存的原始来源，清理后不可恢复）')) return;
  const courseKeys = doneTodos.filter((t) => t.courseKey).map((t) => t.courseKey);
  for (const t of doneTodos) await cancelNotification(t);
  saveTodos(todos.filter((t) => !t.done));
  if (courseKeys.length) {
    try {
      window.CourseSync.closeSessionKeys(courseKeys);      /* 永久关闭，避免又被生成成未完成 */
      window.CourseSync.scheduleCourseNotifications();     /* 同步取消这些节次的提醒 */
    } catch (e) {}
  }
  renderSchedule();
  toast('已清理已完成的日程');
};

/* v1.8.6：日程页的手动添加入口已移除（统一走「解析」页或 AI 助手） */

/* v1.9.35：日程页自制顶部回弹——内容下有阻尼、松手弹回，导航栏不参与系统拉伸 */
(function initTopBounce() {
  /* v1.9.64：不调用 preventDefault（Java 层已 OVER_SCROLL_NEVER，原生不会拉伸），
     只在顶部明确下拉 >6px 时位移内容；一旦手指向上或列表滚离顶部立即交还原生惯性。 */
  const page = $('page-schedule');
  const scroller = $('scheduleScrollBody');
  if (!page || !scroller) return;
  const MAX = 180, K = 260;
  let startY = 0, pulling = false, tracking = false, dy = 0, pending = 0, raf = 0, releaseTimer = 0;

  function apply(next) {
    dy = next;
    scroller.style.transform = next > 0.3 ? 'translate3d(0,' + next.toFixed(1) + 'px,0)' : '';
  }
  function springBack() {
    const dur = 0.28 + Math.min(dy, MAX) / MAX * 0.18;
    scroller.style.transition = 'transform ' + dur.toFixed(2) + 's cubic-bezier(.22,.9,.32,1)';
    apply(0);
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => { scroller.style.transition = ''; scroller.style.willChange = ''; }, 500);
  }
  function stopPullToNative() {
    tracking = false; pulling = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    pending = 0;
    if (dy > 0.3) springBack();
    else { dy = 0; scroller.style.transform = ''; scroller.style.transition = ''; scroller.style.willChange = ''; }
  }

  page.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { stopPullToNative(); return; }
    const sy = window.scrollY || document.documentElement.scrollTop || 0;
    if (sy > 0) { tracking = false; return; }
    tracking = true; pulling = false; dy = 0; pending = 0;
    startY = e.touches[0].clientY;
  }, { passive: true });

  page.addEventListener('touchmove', (e) => {
    if (!tracking || e.touches.length !== 1) return;
    const sy = window.scrollY || document.documentElement.scrollTop || 0;
    const delta = e.touches[0].clientY - startY;
    /* 向上滑或列表已滚离顶部 → 立即放弃回弹，原生滚动/惯性全权接管 */
    if (delta <= 0 || sy > 1) { stopPullToNative(); return; }
    /* 还没满 6px 且尚未进入回弹 → 继续观察，不打断系统手势识别 */
    if (!pulling && delta < 6) return;

    if (!pulling) {
      pulling = true;
      scroller.style.willChange = 'transform';
      scroller.style.transition = 'none';
    }
    pending = MAX * (1 - Math.exp(-Math.max(0, delta - 4) / K));
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; apply(pending); });
    /* 刻意不调用 e.preventDefault()，原生惯性链不被掐断 */
  }, { passive: true });

  const finish = () => {
    tracking = false;
    if (!pulling) return;
    pulling = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (dy > 0.3 || pending > 0.3) {
      if (dy <= 0.3 && pending > 0.3) apply(pending);
      springBack();
    } else { dy = 0; scroller.style.transform = ''; scroller.style.transition = ''; scroller.style.willChange = ''; }
    pending = 0;
  };
  page.addEventListener('touchend', finish, { passive: true });
  page.addEventListener('touchcancel', finish, { passive: true });
})();

/* ============ 设置 ============ */
let aiEditingId = null;

function fillDatalist(id, values) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = '';
  (values || []).forEach((v) => {
    const o = document.createElement('option');
    o.value = v;
    el.appendChild(o);
  });
}

function fillAIForm(cfg, id) {
  const p = AIProviders.getProvider(cfg, id);
  aiEditingId = id;
  $('setAiProvider').value = id;
  $('setAiProtocol').value = p.protocol;
  $('setAiBaseUrl').value = p.baseUrl || '';
  $('setApiKey').value = p.apiKey || '';
  $('setTextModel').value = p.textModel || '';
  $('setVisionModel').value = p.visionModel || '';
  $('setAiHeaders').value = p.headers && Object.keys(p.headers).length ? JSON.stringify(p.headers, null, 2) : '';
  fillDatalist('aiTextModels', p.textModels);
  fillDatalist('aiVisionModels', p.visionModels);
  $('aiProviderHint').textContent = p.hint || '';
  $('aiKeyReq').style.display = p.requiresKey ? '' : 'none';
}

function readAIForm(cfg, id) {
  const headersText = $('setAiHeaders').value.trim();
  let headers = {};
  if (headersText) {
    let parsed;
    try { parsed = JSON.parse(headersText); } catch (e) { throw new Error('额外请求头不是合法 JSON'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('额外请求头必须是 JSON 对象');
    Object.keys(parsed).forEach((k) => { headers[k] = String(parsed[k]); });
  }
  const provider = AIProviders.getProvider(cfg, id);
  return {
    protocol: $('setAiProtocol').value === 'anthropic' ? 'anthropic' : 'openai',
    baseUrl: $('setAiBaseUrl').value.trim(),
    apiKey: $('setApiKey').value.trim(),
    textModel: $('setTextModel').value.trim(),
    visionModel: $('setVisionModel').value.trim(),
    headers,
    _requiresKey: provider.requiresKey
  };
}

function saveAIFromForm() {
  const cfg = getAIConfig();
  const id = aiEditingId || cfg.active;
  const p = readAIForm(cfg, id);
  if (!p.baseUrl) throw new Error('请填写接口地址（Base URL）');
  if (!p.textModel) throw new Error('请填写文本模型');
  delete p._requiresKey;
  cfg.providers[id] = p;
  cfg.active = id;
  saveAIConfig(cfg);
  aiEditingId = id;
  return cfg;
}

function loadSettingsUI() {
  const s = getSettings();
  const cfg = getAIConfig();
  const sel = $('setAiProvider');
  if (sel && !sel.options.length) {
    AIProviders.providerList().forEach((p) => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.name;
      sel.appendChild(o);
    });
  }
  fillAIForm(cfg, cfg.active);
  $('setTodayBar').checked = s.todayBarEnabled !== false;
  try {
    bgConfig = getBgConfig();
    applyBackground();
    renderBackgroundUI();
  } catch (e) {}
}

$('setAiProvider').addEventListener('change', () => {
  try {
    const cfg = getAIConfig();
    const prev = aiEditingId || cfg.active;
    const p = readAIForm(cfg, prev);
    delete p._requiresKey;
    cfg.providers[prev] = p;
    const next = $('setAiProvider').value;
    cfg.active = next;
    saveAIConfig(cfg);
    fillAIForm(cfg, next);
  } catch (e) {
    toast(e.message);
    $('setAiProvider').value = aiEditingId || getAIConfig().active;
  }
});

$('btnSaveSettings').onclick = () => {
  try {
    saveAIFromForm();
    const s = getSettings();
    s.todayBarEnabled = $('setTodayBar').checked;
    store.set('settings', s);
    toast('设置已保存');
  } catch (e) {
    toast(e.message);
  }
};

$('setTodayBar').addEventListener('change', (e) => {
  const s = getSettings();
  s.todayBarEnabled = e.target.checked;
  store.set('settings', s);
  refreshTodayBar();
  toast(e.target.checked ? '常驻日程栏已开启' : '常驻日程栏已关闭');
});

/* ============ 使用指南（v1.8.1）：权限自检 + 品牌后台放行引导 ============ */
function sysPlugin() {
  try {
    if (window.__cap && window.__cap.SystemInfo) return window.__cap.SystemInfo;
    if (window.Capacitor && typeof window.Capacitor.registerPlugin === 'function') {
      return window.Capacitor.registerPlugin('SystemInfo');
    }
  } catch (e) {}
  return null;
}

/* 各品牌后台保活路径（平铺列出，不做机型识别） */
const BRAND_STEPS = [
  { key: 'vivo', name: 'vivo / iQOO（OriginOS）', steps: ['设置 → 应用与权限 → 权限管理 → 自启动 → 允许本应用', '设置 → 电池 → 后台耗电管理 → 本应用 → 允许后台运行', '最近任务界面下拉本应用卡片，锁定后台', '设置 → 通知与状态栏 → 锁屏通知 → 显示所有通知内容'] },
  { key: 'xiaomi', name: '小米 / 红米（HyperOS / MIUI）', steps: ['设置 → 应用设置 → 应用管理 → 本应用 → 自启动 → 允许', '设置 → 应用管理 → 本应用 → 省电策略 → 无限制', '最近任务界面长按本应用卡片 → 加锁', '设置 → 通知与控制中心 → 锁屏通知 → 显示'] },
  { key: 'oppo', name: 'OPPO / 一加 / realme（ColorOS）', steps: ['设置 → 应用 → 应用管理 → 本应用 → 允许自启动', '设置 → 电池 → 更多设置 → 睡眠待机优化 → 关闭', '设置 → 应用 → 本应用 → 耗电管理 → 允许后台运行', '最近任务界面锁定本应用'] },
  { key: 'huawei', name: '华为 / 荣耀（HarmonyOS / EMUI / MagicOS）', steps: ['设置 → 应用 → 应用启动管理 → 本应用 → 改为「手动管理」并全部允许', '设置 → 电池 → 关闭对本应用的休眠限制，并将本应用设为「不受限制」', '设置 → 通知 → 本应用 → 允许通知、锁屏通知显示', '荣耀：设置 → 电池 → 应用耗电管理 → 允许后台活动'] },
  { key: 'samsung', name: '三星（One UI）', steps: ['设置 → 电池和设备维护 → 电池 → 后台使用限制 → 从不休眠的应用 → 添加本应用', '设置 → 应用 → 本应用 → 电池 → 不受限制', '设置 → 通知 → 本应用 → 允许通知', '关闭「使未使用的应用进入休眠」对本应用的限制'] },
  { key: 'other', name: '其他品牌 / 原生 Android', steps: ['设置 → 应用 → 本应用 → 电池 → 不受限制（不优化）', '设置 → 应用 → 本应用 → 允许自启动 / 允许后台活动', '设置 → 通知 → 本应用 → 允许通知', '最近任务界面锁定本应用，避免被一键清理'] }
];

function renderGuideBrand() {
  const box = document.getElementById('guideBrandBox');
  if (!box) return;
  box.innerHTML = BRAND_STEPS.map((b) =>
    '<div class="brand-box">' +
      '<button class="brand-head" type="button">' +
      '<span class="brand-name">' + escapeHtml(b.name) + '</span>' +
      '<span class="chev">›</span></button>' +
      '<ol class="guide-list brand-steps" hidden>' +
      b.steps.map((s) => '<li>' + escapeHtml(s) + '</li>').join('') +
      '</ol></div>').join('');
  box.querySelectorAll('.brand-head').forEach((h) => {
    h.addEventListener('click', () => {
      const ol = h.parentElement.querySelector('.brand-steps');
      if (ol) ol.hidden = !ol.hidden;
    });
  });
}

async function refreshGuide() {
  const box = document.getElementById('guideStatus');
  if (!box) return;
  const p = sysPlugin();
  if (!p || !p.status) {
    box.innerHTML = '<div class="guide-row"><span>权限自检</span><b>仅 App 内可用</b></div>';
    renderGuideBrand();
    return;
  }
  let st = {};
  try { st = await p.status(); } catch (e) {}
  renderGuideBrand();
  const rows = [
    {
      label: '通知权限',
      ok: !!(st && st.notifications),
      desc: '没有通知权限就收不到任何提醒',
      act: '去开启通知',
      fn: () => p.openNotificationSettings && p.openNotificationSettings()
    },
    {
      label: '精确闹钟（闹钟与提醒）',
      ok: !!(st && st.exactAlarm),
      desc: '未开启时提醒可能晚几分钟到十几分钟',
      act: '去开启精确闹钟',
      fn: () => p.requestExactAlarm && p.requestExactAlarm(),
      hide: st && st.sdk < 31
    },
    {
      label: '后台不被省电限制',
      ok: !!(st && st.batteryUnrestricted),
      desc: '未加入白名单时，后台同步与常驻栏可能被系统清掉',
      act: '去加入白名单',
      fn: () => p.requestIgnoreBattery && p.requestIgnoreBattery()
    }
  ].filter((r) => !r.hide);

  box.innerHTML = rows.map((r, i) =>
    '<div class="guide-row' + (r.ok ? ' ok' : '') + '">' +
      '<div class="guide-row-main">' +
        '<span class="guide-label">' + escapeHtml(r.label) + '</span>' +
        '<span class="guide-state">' + (r.ok ? '已开启' : '未开启') + '</span>' +
      '</div>' +
      '<div class="guide-desc">' + escapeHtml(r.desc) + '</div>' +
      (r.ok ? '' : '<button class="btn-ghost guide-btn" data-i="' + i + '" type="button">' + escapeHtml(r.act) + '</button>') +
    '</div>').join('');

  box.querySelectorAll('.guide-btn').forEach((b) => {
    b.addEventListener('click', async () => {
      const r = rows[Number(b.dataset.i)];
      if (!r || !r.fn) return;
      try { await r.fn(); } catch (e) {}
      /* 回到 App 后刷新状态，并让课程闹钟按新权限重排一次 */
      setTimeout(() => {
        refreshGuide();
        try { if (window.CourseSync) window.CourseSync.scheduleCourseNotifications(); } catch (e) {}
      }, 1200);
    });
  });
}

/* 回到前台时刷新指南状态（用户刚去系统设置里改过） */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const sub = $('settingsSub');
  const pane = document.querySelector('.sub-pane[data-sub="guide"]');
  if (sub && pane && !sub.hidden && !pane.hidden) refreshGuide();
});

/* 设置页：主菜单 → 全屏子页（v1.6.0） */
const SUB_TITLES = { appearance: '外观', ai: 'AI 配置', course: '课表同步', cloud: '云盘同步', notify: '通知与提醒', guide: '使用指南', data: '数据管理' };
function openSettingsSub(key) {
  document.querySelectorAll('.sub-pane').forEach((p) => { p.hidden = p.dataset.sub !== key; });
  $('subTitle').textContent = SUB_TITLES[key] || '设置';
  $('settingsSub').hidden = false;
  document.body.classList.add('sub-open');
  if (key === 'appearance') renderBackgroundUI();
  // v1.7.0：打开课表子页时刷新其状态与预览
  if (key === 'course' && window.CourseSync) {
    try { window.CourseSync.loadSettingsUI(); } catch (e) {}
  }
  if (key === 'cloud' && window.CloudSync) {
    try { window.CloudSync.refreshSettingsUI(); } catch (e) {}
  }
  // v1.8.1：打开使用指南时做一次权限自检
  if (key === 'guide') refreshGuide();
}
function closeSettingsSub() {
  $('settingsSub').hidden = true;
  document.body.classList.remove('sub-open');
}
document.querySelectorAll('.set-link').forEach((b) => {
  b.addEventListener('click', () => openSettingsSub(b.dataset.sub));
});
/* v1.7.9：子页不再提供右上角关闭按钮，点弹层空白处或系统返回键退出 */
$('settingsSub').addEventListener('click', (e) => { if (e.target === $('settingsSub')) closeSettingsSub(); });
$('subBack').onclick = closeSettingsSub;

$('btnTestApi').onclick = async () => {
  const status = $('settingsStatus');
  status.className = 'status';
  status.innerHTML = '<span class="spinner"></span>正在测试…';
  try {
    const cfg = getAIConfig();
    const id = aiEditingId || cfg.active;
    const p = readAIForm(cfg, id);
    if (p._requiresKey && !p.apiKey) throw new Error('请先填写 API Key');
    if (!p.baseUrl) throw new Error('请先填写接口地址（Base URL）');
    if (!p.textModel) throw new Error('请先填写文本模型');
    const req = AIProviders.buildRequest(p, {
      messages: [{ role: 'user', content: '请回复"连接成功"四个字' }]
    });
    const resp = await fetch(req.url, {
      method: 'POST', headers: req.headers, body: JSON.stringify(req.body)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(AIProviders.errorMessage(data, resp.status));
    const r = AIProviders.parseResponse(p, data);
    const out = r.content || '';
    status.className = 'status ok';
    status.textContent = '✔ 连接成功：' + out.slice(0, 80) +
      (r.usage ? ` · ${r.usage.totalTokens} tokens` : '');
  } catch (err) {
    status.className = 'status error';
    status.textContent = '✘ 连接失败：' + err.message;
  }
};

$('btnExportDiag').onclick = () => {
  try {
    if (window.CourseSync && window.CourseSync.exportDiagnostics) window.CourseSync.exportDiagnostics();
    else toast('当前环境不支持导出诊断');
  } catch (e) { toast('导出失败：' + (e && e.message ? e.message : e)); }
};

$('btnClearData').onclick = async () => {
  if (!confirm('确定清空所有待办、日程和设置吗？此操作不可恢复。')) return;
  const todos = getTodos();
  for (const t of todos) await cancelNotification(t);
  // v1.7.0：课表数据与课程提醒一并清除
  try { if (window.CourseSync) window.CourseSync.purge(); } catch (e) {}
  const _keepCsTok = localStorage.getItem('cloudSyncToken');
  const _keepCsCfg = localStorage.getItem('cloudSyncMdConfig');
  localStorage.clear();
  try {
    if (_keepCsTok !== null) localStorage.setItem('cloudSyncToken', _keepCsTok);
    if (_keepCsCfg !== null) localStorage.setItem('cloudSyncMdConfig', _keepCsCfg);
  } catch (e) {}
  loadSettingsUI();
  renderSchedule();
  try { if (window.CloudSync) window.CloudSync.onTodosSaved(); } catch (e) {}
  try { if (window.CourseSync) window.CourseSync.loadSettingsUI(); } catch (e) {}
  toast('已清空');
};

/* ============ v1.5.0 AI 助手对话（工具调用直改日程数据） ============ */
function chatHistory() { return store.get('chatHistory', []); }
function setChatHistory(list) { store.set('chatHistory', list.slice(-60)); }

function todoBrief(t) {
  return { id: t.id, title: t.title, detail: t.detail || '', due: t.due ? fmtDate(t.due) : null, remind: !!t.remind, done: !!t.done };
}
function findByTitle(list, title) {
  if (!title) return null;
  const q = String(title).trim().toLowerCase();
  if (!q) return null;
  return list.find((x) => x.title.toLowerCase() === q)
    || list.find((x) => x.title.toLowerCase().includes(q))
    || null;
}

const CHAT_TOOLS = [
  { type: 'function', function: { name: 'list_todos', description: '列出用户的日程/待办事项', parameters: { type: 'object', properties: { filter: { type: 'string', enum: ['all', 'today', 'upcoming', 'unscheduled', 'done'], description: '筛选范围：全部/今天/未来有时间的/待安排(无时间)/已完成' } }, required: ['filter'] } } },
  { type: 'function', function: { name: 'add_todo', description: '添加一条日程或待办事项', parameters: { type: 'object', properties: { title: { type: 'string', description: '简短标题' }, detail: { type: 'string', description: '备注，可为空' }, due: { type: 'string', description: '时间 YYYY-MM-DD HH:mm，没有则不传' }, remind: { type: 'boolean', description: '是否到点提醒，有明确时间建议 true' } }, required: ['title'] } } },
  { type: 'function', function: { name: 'update_todo', description: '修改已有事项（按 id 或标题模糊匹配）', parameters: { type: 'object', properties: { id: { type: 'number', description: '事项 id，未知可不传' }, title: { type: 'string', description: '用于模糊匹配的现有标题' }, new_title: { type: 'string', description: '新标题，不改不传' }, detail: { type: 'string', description: '新备注' }, due: { type: 'string', description: '新时间 YYYY-MM-DD HH:mm，取消时间传空串' }, remind: { type: 'boolean' } }, required: [] } } },
  { type: 'function', function: { name: 'complete_todo', description: '把事项标记为完成', parameters: { type: 'object', properties: { id: { type: 'number' }, title: { type: 'string', description: '模糊匹配用' } }, required: [] } } },
  { type: 'function', function: { name: 'reopen_todo', description: '把已完成事项恢复为未完成', parameters: { type: 'object', properties: { id: { type: 'number' }, title: { type: 'string' } }, required: [] } } },
  { type: 'function', function: { name: 'delete_todo', description: '删除事项', parameters: { type: 'object', properties: { id: { type: 'number' }, title: { type: 'string' } }, required: [] } } },
  { type: 'function', function: { name: 'clear_completed', description: '清空所有已完成事项', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'set_today_bar', description: '开启或关闭通知栏/锁屏的常驻今日日程栏', parameters: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'] } } },
  { type: 'function', function: { name: 'get_stats', description: '获取事项数量统计', parameters: { type: 'object', properties: {} } } },
  /* v1.8.16：开放课表等全部数据读取权限 */
  { type: 'function', function: { name: 'get_timetable', description: '读取已同步的整学期课程表（每周固定课表：课程名、教师、地点、星期、节次、上课时间、周次）', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'get_week_plan', description: '读取某一教学周的完整安排（每天的实际星期、是否放假/调课、当天课程）。不传 weekNo 则为当前周', parameters: { type: 'object', properties: { weekNo: { type: 'number', description: '教学周序号，如 4' } }, required: [] } } },
  { type: 'function', function: { name: 'get_course_sessions', description: '读取已展开成日程的课程节次（含具体日期、时间、是否已完成），默认未来 4 天', parameters: { type: 'object', properties: { days: { type: 'number', description: '往前看几天，1~30，默认 4' } }, required: [] } } },
  { type: 'function', function: { name: 'get_term_info', description: '读取校历信息：学期名、第1周周日、总周数、当前第几周、今天实际星期、是否调课/放假、调课与放假日期表', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'get_app_status', description: '读取课表同步状态：课表数量、上次同步时间、上次抓取地址、课表开关设置', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'get_settings_info', description: '读取当前设置（AI 模型、常驻栏开关等；出于安全不返回 API Key）', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'get_todo_detail', description: '读取单条事项的完整内容（备注、时间、创建时间、是否有原始来源）', parameters: { type: 'object', properties: { id: { type: 'number' }, title: { type: 'string', description: '模糊匹配用' } }, required: [] } } },
  { type: 'function', function: { name: 'search_schedule', description: '在全部日程与课程表中按关键词搜索（课程名/教师/地点/备注）', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'complete_course_session', description: '把某一天的某节课标记为已完成（按日期+课程名精确定位，避免同名课程改错）', parameters: { type: 'object', properties: { date: { type: 'string', description: '日期 YYYY-MM-DD' }, courseName: { type: 'string', description: '课程名，可用关键词（如「心理学」）' } }, required: ['date', 'courseName'] } } },
  { type: 'function', function: { name: 'delete_course_session', description: '删除某一天的某节课（按日期+课程名精确定位；删除后不再重新生成也不会提醒）', parameters: { type: 'object', properties: { date: { type: 'string', description: '日期 YYYY-MM-DD' }, courseName: { type: 'string', description: '课程名或关键词' } }, required: ['date', 'courseName'] } } }
];

const CHAT_TOOL_LABELS = {
  list_todos: '查看日程', add_todo: '添加事项', update_todo: '修改事项',
  complete_todo: '标记完成', reopen_todo: '恢复未完成', delete_todo: '删除事项',
  clear_completed: '清空已完成', set_today_bar: '设置常驻栏', get_stats: '统计',
  get_timetable: '读取课表', get_week_plan: '读取周计划', get_course_sessions: '读取课程日程',
  get_term_info: '读取校历', get_app_status: '读取同步状态', get_settings_info: '读取设置',
  get_todo_detail: '读取事项详情', search_schedule: '搜索日程',
  complete_course_session: '完成某节课', delete_course_session: '删除某节课'
};

const CHAT_ACTIONS = {
  async list_todos({ filter = 'all' }) {
    const all = getTodos();
    const d = new Date();
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    let list;
    if (filter === 'today') list = all.filter((t) => !t.done && t.due && t.due >= dayStart && t.due < dayStart + 86400000);
    else if (filter === 'upcoming') list = all.filter((t) => !t.done && t.due && t.due >= Date.now()).sort((a, b) => a.due - b.due);
    else if (filter === 'unscheduled') list = all.filter((t) => !t.done && !t.due);
    else if (filter === 'done') list = all.filter((t) => t.done);
    else list = all;
    return JSON.stringify({ count: list.length, todos: list.slice(0, 50).map(todoBrief) });
  },
  async add_todo({ title, detail, due, remind }) {
    const dueTs = due ? parseDue(due) : null;
    if (due && !dueTs) return JSON.stringify({ ok: false, error: '时间格式应为 YYYY-MM-DD HH:mm' });
    const wantRemind = remind === undefined ? !!dueTs : !!remind;
    const todos = getTodos();
    /* v1.7.5：同一活动重复添加 → 合并（详情=并集，时间以新通知为准） */
    const nt = normTitle(String(title || ''));
    const dup = nt ? (todos.find((x) => !x.done && normTitle(x.title) === nt)
      || todos.find((x) => normTitle(x.title) === nt)) : null;
    if (dup) {
      await mergeTodoInto(dup, { title: String(title), detail: String(detail || ''), due: dueTs, remind: !!(dueTs && wantRemind) });
      saveTodos(todos);
      renderSchedule();
      return JSON.stringify({ ok: true, merged: true, id: dup.id, title: dup.title, due: dup.due ? fmtDate(dup.due) : null, remind: dup.remind });
    }
    const item = {
      id: Date.now() + Math.floor(Math.random() * 10000),
      title: String(title), detail: String(detail || ''), done: false,
      createdAt: Date.now(), due: dueTs, remind: !!(dueTs && wantRemind), notifyId: null
    };
    if (item.remind) item.notifyId = await scheduleNotification(item);
    todos.unshift(item);
    saveTodos(todos);
    renderSchedule();
    return JSON.stringify({ ok: true, id: item.id, title: item.title, due: item.due ? fmtDate(item.due) : null, remind: item.remind });
  },
  async update_todo({ id, title, new_title, detail, due, remind }) {
    const todos = getTodos();
    const t = id != null ? todos.find((x) => x.id === id) : findByTitle(todos, title);
    if (!t) return JSON.stringify({ ok: false, error: '未找到该事项，可先 list_todos 确认' });
    const dueTs = due !== undefined ? (due ? parseDue(due) : null) : undefined;
    if (due && !dueTs) return JSON.stringify({ ok: false, error: '时间格式应为 YYYY-MM-DD HH:mm' });
    const dueChanged = dueTs !== undefined && dueTs !== t.due;
    if (dueChanged || remind !== undefined) await cancelNotification(t);
    if (new_title) t.title = String(new_title);
    if (detail !== undefined) t.detail = String(detail || '');
    if (dueTs !== undefined) t.due = dueTs;
    if (remind !== undefined) t.remind = !!remind;
    else if (dueChanged && !t.due) t.remind = false;
    t.notifyId = (t.remind && t.due && t.due > Date.now()) ? await scheduleNotification(t) : null;
    saveTodos(todos);
    renderSchedule();
    return JSON.stringify({ ok: true, todo: todoBrief(t) });
  },
  async complete_todo({ id, title }) {
    const todos = getTodos();
    const t = id != null ? todos.find((x) => x.id === id) : findByTitle(todos.filter((x) => !x.done), title);
    if (!t) return JSON.stringify({ ok: false, error: '未找到该事项' });
    setDone(t, true);
    t.unfinishedMarked = false;
    await cancelNotification(t);
    saveTodos(todos);
    renderSchedule();
    return JSON.stringify({ ok: true, title: t.title });
  },
  async reopen_todo({ id, title }) {
    const todos = getTodos();
    const t = id != null ? todos.find((x) => x.id === id) : findByTitle(todos.filter((x) => x.done), title);
    if (!t) return JSON.stringify({ ok: false, error: '未找到该已完成事项' });
    setDone(t, false);
    t.unfinishedMarked = true;
    if (t.remind && t.due && t.due > Date.now()) t.notifyId = await scheduleNotification(t);
    saveTodos(todos);
    renderSchedule();
    return JSON.stringify({ ok: true, title: t.title });
  },
  async delete_todo({ id, title }) {
    const todos = getTodos();
    const t = id != null ? todos.find((x) => x.id === id) : findByTitle(todos, title);
    if (!t) return JSON.stringify({ ok: false, error: '未找到该事项' });
    await cancelNotification(t);
    saveTodos(todos.filter((x) => x.id !== t.id));
    renderSchedule();
    return JSON.stringify({ ok: true, deleted: t.title });
  },
  async clear_completed() {
    const todos = getTodos();
    const done = todos.filter((t) => t.done);
    for (const t of done) await cancelNotification(t);
    saveTodos(todos.filter((t) => !t.done));
    renderSchedule();
    return JSON.stringify({ ok: true, removed: done.length });
  },
  async set_today_bar({ enabled }) {
    const s = getSettings();
    s.todayBarEnabled = !!enabled;
    store.set('settings', s);
    const el = $('setTodayBar');
    if (el) el.checked = s.todayBarEnabled;
    refreshTodayBar();
    return JSON.stringify({ ok: true, enabled: s.todayBarEnabled });
  },
  async get_stats() {
    const all = getTodos();
    const d = new Date();
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const active = all.filter((t) => !t.done);
    return JSON.stringify({
      ok: true, total: all.length, active: active.length, done: all.length - active.length,
      today: active.filter((t) => t.due && t.due >= dayStart && t.due < dayStart + 86400000).length,
      overdue: active.filter((t) => t.due && t.due < Date.now()).length,
      unscheduled: active.filter((t) => !t.due).length
    });
  },

  /* ===== v1.8.16：课表与全量数据读取 ===== */
  async get_timetable() {
    const cs = window.CourseSync;
    if (!cs || !cs.getTimetable) return JSON.stringify({ ok: false, error: '课表模块未就绪' });
    const list = cs.getTimetable();
    return JSON.stringify({
      ok: true, count: list.length,
      term: cs.getTermInfo ? cs.getTermInfo() : null,
      courses: list,
      note: list.length ? undefined : '尚未同步课表：请到「课程表」页点右上角「同步」并在窗口内登录教务系统'
    });
  },
  async get_week_plan({ weekNo }) {
    const cs = window.CourseSync;
    if (!cs || !cs.getWeekPlan) return JSON.stringify({ ok: false, error: '课表模块未就绪' });
    return JSON.stringify(cs.getWeekPlan(weekNo));
  },
  async get_course_sessions({ days }) {
    const cs = window.CourseSync;
    if (!cs || !cs.getCourseSessions) return JSON.stringify({ ok: false, error: '课表模块未就绪' });
    return JSON.stringify(cs.getCourseSessions(days));
  },
  async get_term_info() {
    const cs = window.CourseSync;
    if (!cs || !cs.getTermInfo) return JSON.stringify({ ok: false, error: '课表模块未就绪' });
    return JSON.stringify({ ok: true, term: cs.getTermInfo() });
  },
  async get_app_status() {
    const cs = window.CourseSync;
    return JSON.stringify({
      ok: true,
      course: (cs && cs.getSyncStatus) ? cs.getSyncStatus() : null,
      todayBar: !!(getSettings().todayBarEnabled),
      todoCount: getTodos().length
    });
  },
  async get_settings_info() {
    const s = getSettings();
    const p = activeAI();
    return JSON.stringify({
      ok: true,
      provider: p.name, protocol: p.protocol, baseUrl: p.baseUrl,
      textModel: p.textModel, visionModel: p.visionModel,
      hasApiKey: !!p.apiKey, todayBarEnabled: s.todayBarEnabled !== false,
      note: '出于安全，API Key 不返回'
    });
  },
  async get_todo_detail({ id, title }) {
    const todos = getTodos();
    const t = id != null ? todos.find((x) => x.id === id) : findByTitle(todos, title);
    if (!t) return JSON.stringify({ ok: false, error: '未找到该事项' });
    return JSON.stringify({
      ok: true,
      todo: {
        id: t.id, title: t.title, detail: t.detail || '', done: !!t.done,
        due: t.due ? fmtDate(t.due) : null, dueTs: t.due || null,
        createdAt: fmtDate(t.createdAt),
        remind: !!t.remind, notifyId: t.notifyId || null,
        isCourseSession: !!t.courseKey, courseKey: t.courseKey || null,
        hasSources: !!(t.srcs && t.srcs.length),
        sourceKinds: (t.srcs || []).map((s) => s.kind + ':' + (s.name || ''))
      }
    });
  },
  async search_schedule({ query }) {
    const q = String(query || '').toLowerCase();
    if (!q) return JSON.stringify({ ok: false, error: '请提供关键词' });
    const todos = getTodos().filter((t) =>
      (t.title || '').toLowerCase().includes(q) || (t.detail || '').toLowerCase().includes(q));
    const cs = window.CourseSync;
    const courses = (cs && cs.getTimetable ? cs.getTimetable() : []).filter((c) =>
      [c.name, c.teacher, c.location].some((v) => String(v || '').toLowerCase().includes(q)));
    return JSON.stringify({
      ok: true,
      todos: todos.map(todoBrief),
      courses: courses,
      note: courses.length ? '课程条目即为课表；其每日节次可在日程中查看或调 get_course_sessions' : undefined
    });
  },

  /* ===== v1.8.17：按「日期 + 课程名」精确操作某节课 ===== */
  async complete_course_session({ date, courseName }) {
    return await courseSessionAction(date, courseName, async (t) => {
      setDone(t, true);
      t.unfinishedMarked = false;
      saveTodos(getTodos());
      renderSchedule();
      return { ok: true, action: 'completed', title: t.title, date: String(date), detail: t.detail };
    });
  },
  async delete_course_session({ date, courseName }) {
    return await courseSessionAction(date, courseName, async (t) => {
      const todos = getTodos().filter((x) => x.id !== t.id);
      saveTodos(todos);
      try {
        if (window.CourseSync && window.CourseSync.closeSessionKeys) window.CourseSync.closeSessionKeys([t.courseKey]);
        if (window.CourseSync && window.CourseSync.scheduleCourseNotifications) window.CourseSync.scheduleCourseNotifications();
      } catch (e) {}
      renderSchedule();
      return { ok: true, action: 'deleted', title: t.title, date: String(date) };
    });
  }
};

/* 课程日程精确定位：先按日期+课程名匹配，找不到再按日期匹配唯一候选 */
async function courseSessionAction(date, courseName, fn) {
  const wantDate = String(date || '').trim();
  const q = String(courseName || '').trim().toLowerCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wantDate)) return JSON.stringify({ ok: false, error: '日期格式应为 YYYY-MM-DD' });
  const todos = getTodos();
  const keyOf = (t) => String(t.courseKey || '');   // 形如 课程名|YYYY-MM-DD|节次
  const sessions = todos.filter((t) => t.courseKey && keyOf(t).split('|')[1] === wantDate);
  if (!sessions.length) return JSON.stringify({ ok: false, error: `该日期（${wantDate}）没有课程日程，可用 get_course_sessions 查看` });
  let target = q ? sessions.find((t) => keyOf(t).split('|')[0].toLowerCase().includes(q)) : null;
  if (!target && q && sessions.length === 1) target = sessions[0];
  if (!target && !q && sessions.length === 1) target = sessions[0];
  if (!target) {
    return JSON.stringify({
      ok: false,
      error: `未唯一确定要操作的那节课，请指定课程名`,
      candidates: sessions.map((t) => ({ title: t.title, detail: t.detail, id: t.id }))
    });
  }
  return JSON.stringify(await fn(target));
}

function chatSystemPrompt() {
  const week = '日一二三四五六'[new Date().getDay()];
  /* v1.8.16：把课表/校历上下文直接给模型，并明确它拥有全部读取权限 */
  let ctx = '';
  try {
    const cs = window.CourseSync;
    if (cs && cs.getTermInfo && cs.getSyncStatus) {
      const t = cs.getTermInfo();
      const st = cs.getSyncStatus();
      ctx = `\n课表状态：已同步课程 ${st.courseCount} 门（${st.lastSyncText}）；当前为第 ${t.currentWeek} 教学周；` +
        `今天 ${t.today} 自然星期是${t.todayNaturalWeekday}，实际按${t.todayEffectiveWeekday}的课表上课` +
        (t.todayIsHoliday ? '（今天放假）' : (t.todayIsAdjusted ? '（调课）' : '')) +
        (st.courseCount ? '' : '；尚未同步课表，若用户问课表请提示他到「课程表」页点右上角「同步」');
    }
  } catch (e) {}
  return `你是「日程助手」App 内置的日程助手。你对本 App 的数据拥有完整读写权限：
- 事项：查询、添加、修改、完成、恢复、删除、清空已完成（list_todos / add_todo / update_todo / complete_todo / reopen_todo / delete_todo / clear_completed）
- 课表：读取整学期课表（get_timetable）、某个教学周的逐日安排（get_week_plan）、已展开的课程日程（get_course_sessions）、校历与调课放假（get_term_info）
- 其他：同步状态（get_app_status）、设置（get_settings_info，不含 API Key）、事项详情（get_todo_detail）、关键词搜索（search_schedule）
当前时间：${fmtDate(Date.now())} 星期${week}。${ctx}
规则：
1. 涉及数据的问题必须先调用工具查证再回答，**禁止**回答"我看不到课表/没有权限"——你有全部权限，若工具返回空数据，请说明原因（如未同步课表）而不是说没有权限。
2. 涉及日程操作必须调用工具执行，不要只口头答应；相对时间（明天/周五/下周三）按当前时间换算为 YYYY-MM-DD HH:mm。
3. 有明确时间的添加/修改默认 remind=true；纯任务（如"买牛奶"）不传 due。
4. 修改/完成/删除前如果不确定是哪一条，先 list_todos 或 search_schedule 确认 id，避免误改。
5. 课程表按「周次 + 星期」展开，注意调课与放假：例如某周日补周五的课、节假日停课，get_week_plan 会给出每天的实际星期与标记。
6. 要操作「某天的某节课」时，用 complete_course_session / delete_course_session 并给出日期与课程名（同名课程每周都有多条日程，按标题操作容易改错）。
6. 回复用简洁中文，执行完工具后用一句话向用户确认结果；课表类问题可用列表或简单表格回答。`;
}

function renderChat() {
  const box = $('chatList');
  if (!box) return;
  const h = chatHistory();
  box.innerHTML = '';
  if (!h.length) {
    const tip = document.createElement('div');
    tip.className = 'msg ai';
    tip.textContent = '你好！我是内置日程助手，可以直接帮你添加、修改、完成、删除日程。试试：\n· 明天下午3点提醒我交作业\n· 这周六有什么安排？\n· 把买牛奶改成周五晚上\n· 清空所有已完成事项';
    box.appendChild(tip);
    return;
  }
  for (const m of h) {
    if (m.role === 'user') {
      box.appendChild(mkMsg('user', m.content));
    } else if (m.role === 'assistant') {
      if (Array.isArray(m.tool_calls)) {
        for (const tc of m.tool_calls) {
          box.appendChild(mkMsg('action', '🔧 ' + (CHAT_TOOL_LABELS[tc.function.name] || tc.function.name)));
        }
      }
      if (m.content) {
        const bubble = mkMsg(m.content.startsWith('⚠️') ? 'ai error' : 'ai', m.content);
        box.appendChild(bubble);
      }
    } else if (m.role === 'tool') {
      try {
        const r = JSON.parse(m.content);
        if (r && r.ok === false) box.appendChild(mkMsg('action result-fail', '✘ ' + (r.error || '失败')));
        else box.appendChild(mkMsg('action result-ok', '✔ 已执行'));
      } catch (e) { /* 忽略无法解析的工具结果 */ }
    }
  }
  box.scrollTop = box.scrollHeight;
}
function mkMsg(cls, text) {
  const div = document.createElement('div');
  div.className = 'msg ' + cls;
  div.textContent = text;
  return div;
}

let chatBusy = false;
async function chatSend() {
  const input = $('chatInput');
  const text = input.value.trim();
  if (!text || chatBusy) return;
  const p = activeAI();
  if (p.requiresKey && !p.apiKey) { toast('请先到「设置 → AI 配置」填写 API Key'); showPage('page-settings'); return; }
  input.value = '';
  const h0 = chatHistory();
  h0.push({ role: 'user', content: text });
  setChatHistory(h0);
  renderChat();
  chatBusy = true;
  $('btnChatSend').disabled = true;
  try {
    for (let round = 0; round < 6; round++) {
      const msgs = [{ role: 'system', content: chatSystemPrompt() }, ...sanitizeChatHistory(chatHistory())];
      const r = await callAI(msgs, { model: p.textModel, tools: CHAT_TOOLS });
      const msg = { role: 'assistant', content: r.content || '' };
      if (r.toolCalls && r.toolCalls.length) msg.tool_calls = r.toolCalls;
      if (!msg.content && !msg.tool_calls) msg.content = '（模型没有返回内容）';
      const h = chatHistory();
      h.push(msg);
      setChatHistory(h);
      if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
        renderChat();
        for (const tc of msg.tool_calls) {
          let result;
          const fn = CHAT_ACTIONS[tc.function.name];
          if (!fn) result = JSON.stringify({ ok: false, error: '未知操作' });
          else {
            try { result = await fn(JSON.parse(tc.function.arguments || '{}')); }
            catch (e) { result = JSON.stringify({ ok: false, error: e.message }); }
          }
          const h2 = chatHistory();
          h2.push({ role: 'tool', tool_call_id: tc.id, content: result });
          setChatHistory(h2);
          renderChat();
        }
        continue;
      }
      break;
    }
  } catch (err) {
    const h = chatHistory();
    const last = h[h.length - 1];
    if (last && last.role === 'assistant' && Array.isArray(last.tool_calls)) {
      for (const tc of last.tool_calls) h.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ ok: false, error: err.message }) });
    }
    h.push({ role: 'assistant', content: '⚠️ 请求失败：' + err.message });
    setChatHistory(h);
  } finally {
    chatBusy = false;
    $('btnChatSend').disabled = false;
    renderChat();
  }
}

/* 历史清洗：防止截断产生孤立 tool 消息（会导致 API 400） */
function sanitizeChatHistory(list) {
  const out = [];
  for (const m of list) {
    if (m.role === 'tool') {
      const prev = out[out.length - 1];
      if (prev && prev.role === 'assistant' && Array.isArray(prev.tool_calls) && prev.tool_calls.some((tc) => tc.id === m.tool_call_id)) out.push(m);
      continue;
    }
    out.push(m);
  }
  return out;
}

$('btnChatSend').onclick = chatSend;
$('chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') chatSend(); });
$('btnChatClear').onclick = () => {
  store.set('chatHistory', []);
  renderChat();
  toast('已开始新对话');
};

/* ============ 详情面板 ============ */
let detailId = null;
let editParsedIndex = null;

function setRemindHint(hasDue, remind, isParsed) {
  const el = $('dRemindHint');
  if (!el) return;
  if (!hasDue) { el.textContent = '未设提醒'; return; }
  if (isParsed) { el.textContent = '保存解析结果后，会按此时间设置提醒（准点 + 提前 1 小时）'; return; }
  el.textContent = remind ? '已设提醒：准点 + 提前 1 小时' : '已设时间，但提醒未开启';
}

function setDetailMode(mode) {
  const parsed = mode === 'parsed';
  $('detailTitle').textContent = parsed ? '编辑解析项' : '详情';
  $('dSave').textContent = '保存修改';
  $('dToggleDone').hidden = true;
  const dbg = $('dBucketGroup'); if (dbg) dbg.hidden = parsed;
  $('dDelete').parentElement.hidden = parsed;
  const sg = $('dSrcGroup');
  if (sg) sg.hidden = true;
}

function fmtDueStr(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function openParsedEdit(idx) {
  const t = lastParsed && lastParsed[idx];
  if (!t) return;
  editParsedIndex = idx;
  detailId = null;
  setDetailMode('parsed');
  $('dTitle').value = t.title || '';
  $('dDetail').value = t.detail || '';
  $('dDue').value = tsToLocalInput(parseDue(t.due));
  $('dCreated').textContent = '解析结果（未保存）';
  setRemindHint(!!t.due, !!t.remind, true);
  $('detailMask').hidden = false;
}

function tsToLocalInput(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function localInputToTs(s) {
  if (!s) return null;
  const m = String(s).match(/(\d{4})-(\d{1,2})-(\d{1,2})T(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return isNaN(d.getTime()) ? null : d.getTime();
}

function openDetail(id) {
  const t = getTodos().find((x) => x.id === id);
  if (!t) return;
  if (!$('detailMask').hidden && detailId === id) return;
  editParsedIndex = null;
  setDetailMode('todo');
  detailId = id;
  $('dTitle').value = t.title;
  $('dDetail').value = t.detail || '';
  $('dDue').value = tsToLocalInput(t.due);
  $('dCreated').textContent = fmtDate(t.createdAt);
  $('dToggleDone').textContent = t.done ? '标记为未完成' : '标记完成';
  $('dToggleDone').className = t.done ? 'btn-primary' : 'btn-ghost';
  refreshDetailBucketSeg(t);
  setRemindHint(!!t.due, !!t.remind, false);
  /* v1.8.7：有原始来源（粘贴的文字 / 图片 / 文件）时显示查看入口 */
  const sg = $('dSrcGroup');
  if (sg) sg.hidden = !(Array.isArray(t.srcs) && t.srcs.length);
  $('detailMask').hidden = false;
}
function closeDetail() {
  $('detailMask').hidden = true;
  detailId = null;
  editParsedIndex = null;
  setDetailMode('todo');
}

/* ============ 原始来源查看（v1.8.7） ============ */
function openSourceViewer() {
  if (detailId == null) return;
  const t = getTodos().find((x) => x.id === detailId);
  const srcs = t && Array.isArray(t.srcs) ? t.srcs : [];
  const body = $('srcBody');
  if (!body) return;
  if (!srcs.length) { toast('这一项没有保存原始来源'); return; }
  body.innerHTML = srcs.map((s) => {
    const title = s.kind === 'image' ? '🖼️ ' + escapeHtml(s.name || '图片')
      : s.kind === 'file' ? '📄 ' + escapeHtml(s.name || '文件')
      : '📝 ' + escapeHtml(s.name || '粘贴的文字');
    let content = '';
    if (s.kind === 'image') {
      content = s.tooLarge
        ? '<p class="src-note">原图过大，未随日程保存（仅保留 AI 解析结果）。</p>'
        : '<img class="src-img" src="' + s.dataUrl + '" alt="原图">';
    } else {
      const txt = String(s.text || '');
      content = '<pre class="src-text">' + escapeHtml(txt.slice(0, 20000)) +
        (txt.length > 20000 ? '\n…（内容过长，仅显示前 20000 字）' : '') + '</pre>';
    }
    return '<div class="src-item"><div class="src-title">' + title + '</div>' + content + '</div>';
  }).join('');
  $('srcMask').hidden = false;
}
function closeSourceViewer() { $('srcMask').hidden = true; }

$('dSrcView').onclick = openSourceViewer;
$('srcClose').onclick = closeSourceViewer;
$('srcMask').addEventListener('click', (e) => { if (e.target === $('srcMask')) closeSourceViewer(); });

$('detailClose').onclick = closeDetail;
$('detailMask').addEventListener('click', (e) => { if (e.target === $('detailMask')) closeDetail(); });

/* v1.9.12：一键复制标题和备注，避免用户用「全选」去选整页 */
$('dCopy').onclick = () => {
  const text = [$('dTitle').value.trim(), $('dDetail').value.trim()].filter(Boolean).join('\n');
  if (!text) { toast('没有可复制的内容'); return; }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  ta.style.top = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove();
  if (!ok && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => toast('已复制标题和备注'))
      .catch(() => toast('复制失败'));
    return;
  }
  toast(ok ? '已复制标题和备注' : '复制失败');
};

$('dSave').onclick = async () => {
  if (editParsedIndex != null) {
    const t = lastParsed && lastParsed[editParsedIndex];
    if (!t) return closeDetail();
    const title = $('dTitle').value.trim();
    if (!title) { toast('标题不能为空'); return; }
    const dueTs = localInputToTs($('dDue').value);
    t.title = title;
    t.detail = $('dDetail').value.trim();
    t.due = dueTs ? fmtDueStr(dueTs) : null;
    t.remind = !!dueTs;
    closeDetail();
    renderParseResult(lastParsed);
    toast('已更新解析结果');
    return;
  }
  if (detailId == null) return;
  const todos = getTodos();
  const t = todos.find((x) => x.id === detailId);
  if (!t) return closeDetail();
  const title = $('dTitle').value.trim();
  if (!title) { toast('标题不能为空'); return; }
  const newDue = localInputToTs($('dDue').value);
  t.title = title;
  t.detail = $('dDetail').value.trim();
  if (newDue !== t.due) {
    await cancelNotification(t);
    t.due = newDue;
    t.remind = !!newDue;
    t.notifyId = newDue ? await scheduleNotification(t) : null;
  }
  saveTodos(todos);
  closeDetail();
  renderSchedule();
  toast('已保存');
};

function refreshDetailBucketSeg(t) {
  const cur = todoBucketOf(t);
  document.querySelectorAll('#dBucketSeg .seg-btn').forEach((b) => b.classList.toggle('cur', b.dataset.b === cur));
}
document.querySelectorAll('#dBucketSeg .seg-btn').forEach((b) => {
  b.addEventListener('click', async () => {
    if (detailId == null) return;
    const target = getTodos().find((x) => x.id === detailId);
    if (!target) return;
    const bb = b.dataset.b;
    const r = await applyTodoBucket(target, bb);
    refreshDetailBucketSeg(r);
    toast(bb === 'done' ? '已移到「已完成」' : bb === 'unfinished' ? '已移到「未完成」' : '已移回「未开始」');
  });
});

$('dToggleDone').onclick = async () => {
  if (detailId == null) return;
  const todos = getTodos();
  const t = todos.find((x) => x.id === detailId);
  if (!t) return closeDetail();
  const next = !t.done;
  await applyTodoBucket(t, next ? 'done' : 'unfinished');
  closeDetail();
  toast(next ? '已移到「已完成」' : '已移到「未完成」');
};

$('dDelete').onclick = async () => {
  if (detailId == null) return;
  if (!confirm('确定删除这一项吗？')) return;
  const todos = getTodos();
  const t = todos.find((x) => x.id === detailId);
  if (t) await cancelNotification(t);
  saveTodos(todos.filter((x) => x.id !== detailId));
  closeDetail();
  renderSchedule();
  toast('已删除');
};

/* v1.9.11：Android 返回键优先关闭弹层/子页，根页面再退出 */
function capacitorApp() {
  try {
    if (window.__cap && window.__cap.App) return window.__cap.App;
    if (window.Capacitor && typeof window.Capacitor.registerPlugin === 'function') {
      return window.Capacitor.registerPlugin('App');
    }
  } catch (e) {}
  return null;
}
try {
  const capApp = capacitorApp();
  if (capApp && capApp.addListener && capApp.exitApp) {
    capApp.addListener('backButton', () => {
      if ($('srcMask') && !$('srcMask').hidden) { closeSourceViewer(); return; }
      if ($('detailMask') && !$('detailMask').hidden) { closeDetail(); return; }
      if ($('settingsSub') && !$('settingsSub').hidden) { closeSettingsSub(); return; }
      capApp.exitApp();
    });
  }
} catch (e) {}

/* ============ v1.9.26 顶栏/底栏液态玻璃折射 ============
   思路来自 rdev/liquid-glass-react（6543★）：捕获层 backdrop-filter 抓实时背景，
   再对捕获层应用 SVG feDisplacementMap 做贴边透镜位移，背景始终跟着滚动/视频变化。 */
const GlassFX = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const HDR_ID = 'lgHeaderF', TAB_ID = 'lgTabF';
  let defs = null, headKey = '', tabKey = '', raf = 0;

  function smoothstep(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }
  function sdf(x, y, w, h, r) {
    const hx = w / 2 - r, hy = h / 2 - r;
    const qx = Math.abs(x - w / 2) - hx, qy = Math.abs(y - h / 2) - hy;
    const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
    return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
  }
  /* 位移图：边缘处把采样点向中心收，形成放大+压缩的透镜边缘；中心保持中性 */
  function buildMap(w, h, radius, band, bottomOnly, shift) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(w, h);
    const xs = new Float32Array(w * h), ys = new Float32Array(w * h);
    let maxAbs = 1e-6;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const d = bottomOnly ? (h - y - 0.5) : -sdf(x + 0.5, y + 0.5, w, h, radius);
        const t = smoothstep(1 - d / band);
        const dx = (w / 2 - (x + 0.5)) * t;
        const dy = (h / 2 - (y + 0.5)) * t;
        xs[i] = dx; ys[i] = dy;
        const a = Math.max(Math.abs(dx), Math.abs(dy));
        if (a > maxAbs) maxAbs = a;
      }
    }
    for (let i = 0; i < w * h; i++) {
      const k = i * 4;
      img.data[k] = Math.round(128 + xs[i] / maxAbs * 127);
      img.data[k + 1] = Math.round(128 + ys[i] / maxAbs * 127);
      img.data[k + 2] = img.data[k + 1];
      img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return { url: cv.toDataURL('image/png'), shift, w, h };
  }
  /* B0（shuding/liquid-glass）位移图：底栏固定 scale 25，和模拟器里选的一致 */
  function buildShuMap(w, h, factor) {
    const shuSDF = (x, y, hw, hh, r) => {
      const qx = Math.abs(x) - hw + r, qy = Math.abs(y) - hh + r;
      const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
      return Math.min(Math.max(qx, qy), 0) + Math.sqrt(ax * ax + ay * ay) - r;
    };
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(w, h);
    const raw = new Float32Array(w * h * 2);
    let maxAbs = 1e-6, k = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ix = x / w - 0.5, iy = y / h - 0.5;
        const d = shuSDF(ix, iy, 0.3, 0.2, 0.6);
        const disp = smoothstep((0.95 - d) / 0.8);
        const scaled = smoothstep(disp);
        const dx = (ix * scaled + 0.5) * w - x;
        const dy = (iy * scaled + 0.5) * h - y;
        raw[k++] = dx; raw[k++] = dy;
        const a = Math.max(Math.abs(dx), Math.abs(dy));
        if (a > maxAbs) maxAbs = a;
      }
    }
    const half = maxAbs * 0.5;
    for (let j = 0, m = 0; j < w * h; j++) {
      const r = raw[m++] / half + 0.5;
      const g = raw[m++] / half + 0.5;
      const p = j * 4;
      img.data[p] = Math.round(r * 255);
      img.data[p + 1] = Math.round(g * 255);
      img.data[p + 2] = 0;
      img.data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    factor = factor || 0.48;
    return { url: cv.toDataURL('image/png'), shift: half * factor / 2, w, h };
  }
  function ensureDefs() {
    if (defs) return defs;
    const svg = document.createElementNS(NS, 'svg');
    svg.id = 'lgDefs';
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    svg.innerHTML =
      '<filter id="' + HDR_ID + '" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
        '<feImage x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="M"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="M" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter>' +
      '<filter id="' + TAB_ID + '" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
        '<feImage x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="M"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="M" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter>';
    document.body.appendChild(svg);
    defs = svg;
    return svg;
  }
  function setFilter(id, map) {
    const f = defs.querySelector('#' + id);
    const fe = f.querySelector('feImage');
    fe.setAttribute('href', map.url);
    /* 关键：feImage 必须按位移图的真实像素尺寸绘制；用 100% 会被拉伸，
       导致折射糊成一片、和模拟器对不上 */
    fe.setAttribute('x', '0');
    fe.setAttribute('y', '0');
    fe.setAttribute('width', map.w);
    fe.setAttribute('height', map.h);
    fe.setAttribute('preserveAspectRatio', 'none');
    f.querySelector('feDisplacementMap').setAttribute('scale', map.shift * 2);
  }
  /* v1.9.28 日程/课程日期胶囊：更轻的折射，直接作用在胶囊自身的 backdrop-filter 上 */
  const chipCache = new Map();
  let chipSeq = 0, chipRaf = 0;
  function removeChipGlass(el) {
    if (!el.style.backdropFilter) return;
    el.style.backdropFilter = '';
    el.style.webkitBackdropFilter = '';
    el.style.boxShadow = '';
  }
  function addLensFilter(id) {
    const f = document.createElementNS(NS, 'filter');
    f.setAttribute('id', id);
    f.setAttribute('x', '0'); f.setAttribute('y', '0');
    f.setAttribute('width', '100%'); f.setAttribute('height', '100%');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    const fe = document.createElementNS(NS, 'feImage');
    fe.setAttribute('x', '0'); fe.setAttribute('y', '0');
    fe.setAttribute('width', '100%'); fe.setAttribute('height', '100%');
    fe.setAttribute('preserveAspectRatio', 'none');
    fe.setAttribute('result', 'M');
    const dm = document.createElementNS(NS, 'feDisplacementMap');
    dm.setAttribute('in', 'SourceGraphic');
    dm.setAttribute('in2', 'M');
    dm.setAttribute('xChannelSelector', 'R');
    dm.setAttribute('yChannelSelector', 'G');
    f.appendChild(fe); f.appendChild(dm);
    defs.appendChild(f);
  }
  function refreshChips() {
    const on = document.body.dataset.bg === 'image' || document.body.dataset.bg === 'video';
    document.querySelectorAll('.date-head, .course-date-head').forEach((el) => {
      if (!on) { removeChipGlass(el); return; }
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) return;
      const w = Math.round(r.width), h = Math.round(r.height);
      const key = w + 'x' + h;
      let id = chipCache.get(key);
      if (!id) {
        id = 'lgChip' + (++chipSeq);
        addLensFilter(id);
        setFilter(id, buildShuMap(w, h));
        chipCache.set(key, id);
      }
      el.style.boxShadow = 'inset 0 1px 1px rgba(255,255,255,.45)';
      el.style.backdropFilter = 'url(#' + id + ') blur(0.25px) contrast(1.2) brightness(1.05) saturate(1.1)';
      el.style.webkitBackdropFilter = el.style.backdropFilter;
    });
  }
  /* v1.9.32 每条日程卡片：与导航栏同源的实时折射（只对视口内的卡片启用） */
  const cardCache = new Map();
  let cardIO = null;
  function removeCardGlass(el) {
    if (!el.style.backdropFilter) return;
    el.style.backdropFilter = '';
    el.style.webkitBackdropFilter = '';
  }
  function applyCardGlass(el) {
    if (!el.isConnected) return;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    const w = Math.round(r.width), h = Math.round(r.height);
    const key = w + 'x' + h;
    let id = cardCache.get(key);
    if (!id) {
      id = 'lgCard' + (++chipSeq);
      addLensFilter(id);
      setFilter(id, buildMap(w, h, 28, 10, false, 6));
      cardCache.set(key, id);
    }
    el.style.backdropFilter = 'url(#' + id + ') saturate(175%) brightness(1.12)';
    el.style.webkitBackdropFilter = el.style.backdropFilter;
  }
  function refreshCards() {
    if (cardIO) { cardIO.disconnect(); cardIO = null; }
    const cards = document.querySelectorAll('#scheduleList .card-item, #unschedBlock .card-item, #doneBlock .card-item, #unfinishedList .card-item');
    const on = document.body.dataset.bg === 'image' || document.body.dataset.bg === 'video';
    if (!on) { cards.forEach(removeCardGlass); return; }
    cardIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) applyCardGlass(en.target);
        else removeCardGlass(en.target);
      });
    }, { rootMargin: '60px 0px' });
    cards.forEach((el) => cardIO.observe(el));
  }
  /* v1.9.38 其他页面的液态玻璃面板（解析结果卡/上传区、设置分组/子页面板） */
  const surfaceCache = new Map();
  let surfaceIO = null, surfaceRO = null;
  const SURFACE_SEL = '.result-card, .attach-item, .btn-icon, .set-menu, #settingsSub .sheet';
  function surfaceParams(el) {
    if (el.closest('#settingsSub')) return { band: 16, shift: 8, blur: 18, radius: 0 };
    if (el.classList.contains('btn-icon') || el.classList.contains('attach-item')) return { band: 6, shift: 3, blur: 3, radius: 12 };
    return { band: 12, shift: 6, blur: 3, radius: 16 };
  }
  function removeSurface(el) {
    if (!el.style.backdropFilter) return;
    el.style.backdropFilter = '';
    el.style.webkitBackdropFilter = '';
  }
  function applySurface(el) {
    if (!el.isConnected || el.closest('[hidden]')) { removeSurface(el); return; }
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) return;
    const p = surfaceParams(el);
    const w = Math.round(r.width), h = Math.round(r.height);
    const key = w + 'x' + h + ':' + p.band + ':' + p.shift;
    let id = surfaceCache.get(key);
    if (!id) {
      id = 'lgSurf' + (++chipSeq);
      addLensFilter(id);
      setFilter(id, buildShuMap(w, h));
      surfaceCache.set(key, id);
    }
    const chain = el.closest('#settingsSub')
      ? 'url(#' + id + ') blur(18px) contrast(1.2) brightness(1.05) saturate(1.1)'
      : 'url(#' + id + ') blur(0.25px) contrast(1.2) brightness(1.05) saturate(1.1)';
    el.style.backdropFilter = chain;
    el.style.webkitBackdropFilter = chain;
  }
  function refreshSurfaces() {
    if (surfaceIO) { surfaceIO.disconnect(); surfaceIO = null; }
    if (surfaceRO) { surfaceRO.disconnect(); surfaceRO = null; }
    const els = document.querySelectorAll(SURFACE_SEL);
    const on = document.body.dataset.bg === 'image' || document.body.dataset.bg === 'video';
    if (!on) { els.forEach(removeSurface); return; }
    surfaceIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) applySurface(en.target); else removeSurface(en.target); });
    }, { rootMargin: '80px 0px' });
    surfaceRO = new ResizeObserver((entries) => {
      entries.forEach((en) => { if (!en.target.closest('[hidden]')) applySurface(en.target); });
    });
    els.forEach((el) => { surfaceIO.observe(el); surfaceRO.observe(el); });
  }
  function applyWarp(el, filterId) {
    let w = el.querySelector(':scope > .lg-warp');
    if (!w) {
      el.style.background = 'transparent';
      el.style.backdropFilter = 'none';
      el.style.webkitBackdropFilter = 'none';
      w = document.createElement('span');
      w.className = 'lg-warp';
      w.setAttribute('aria-hidden', 'true');
      el.insertBefore(w, el.firstChild);
    }
    if (!el.querySelector(':scope > .lg-tint')) {
      const tint = document.createElement('span');
      tint.className = 'lg-tint';
      tint.setAttribute('aria-hidden', 'true');
      el.insertBefore(tint, w.nextSibling);
    }
    const url = 'url(#' + filterId + ')';
    if (w.style.filter !== url) {
      w.style.filter = url;
      w.style.webkitFilter = url;
    }
  }
  function refreshHeader() {
    const h = document.querySelector('.page.active .header');
    if (!h) return;
    const r = h.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    const w = Math.round(r.width), ht = Math.round(r.height);
    const key = w + 'x' + ht;
    if (key !== headKey) {
      headKey = key;
      setFilter(HDR_ID, buildMap(w, ht, 0, 14, true, 7));
    }
    applyWarp(h, HDR_ID);
    /* 顶栏用 A0：SDF 向心位移 + 不模糊 + 原来的渐变染色/高光 */
    const hw = h.querySelector(':scope > .lg-warp');
    const htint = h.querySelector(':scope > .lg-tint');
    if (hw) {
      hw.style.backdropFilter = 'saturate(175%) brightness(1.12)';
      hw.style.webkitBackdropFilter = 'saturate(175%) brightness(1.12)';
    }
    if (htint) {
      htint.style.background = '';
      htint.style.boxShadow = '';
    }
  }
  function refreshTab() {
    const t = document.querySelector('.tabbar');
    if (!t) return;
    const r = t.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    const w = Math.round(r.width), ht = Math.round(r.height);
    const key = w + 'x' + ht;
    if (key !== tabKey) {
      tabKey = key;
      setFilter(TAB_ID, buildShuMap(w, ht));
    }
    applyWarp(t, TAB_ID);
    /* B0：折射直接走 backdrop-filter，浅色底 + 底部内阴影，无模糊 */
    const warp = t.querySelector(':scope > .lg-warp');
    const tint = t.querySelector(':scope > .lg-tint');
    if (warp) {
      warp.style.filter = 'none';
      warp.style.webkitFilter = 'none';
      warp.style.backdropFilter = 'url(#' + TAB_ID + ') blur(0.25px) contrast(1.2) brightness(1.05) saturate(1.1)';
      warp.style.webkitBackdropFilter = warp.style.backdropFilter;
    }
    if (tint) {
      tint.style.background = 'rgba(255,255,255,.08)';
      tint.style.boxShadow = 'inset 0 -10px 25px rgba(0,0,0,.15)';
    }
  }
  function refreshAll() { refreshHeader(); refreshTab(); refreshChips(); refreshCards(); refreshSurfaces(); }
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; refreshAll(); });
  }
  function init() {
    ensureDefs();
    refreshAll();
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', () => setTimeout(refreshAll, 300));
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(schedule);
      const tab = document.querySelector('.tabbar');
      if (tab) ro.observe(tab);
      document.querySelectorAll('.header').forEach((h) => ro.observe(h));
    }
    const chipObserver = new MutationObserver(() => {
      if (chipRaf) return;
      chipRaf = requestAnimationFrame(() => { chipRaf = 0; refreshChips(); refreshCards(); refreshSurfaces(); });
    });
    ['scheduleList', 'unschedBlock', 'doneBlock', 'unfinishedList', 'courseScheduleList', 'attachList'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) chipObserver.observe(el, { childList: true, subtree: true });
    });
    new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['data-bg'] });
    /* 字体/布局稳定后再校准一次尺寸 */
    setTimeout(refreshAll, 400);
  }
  const noop = function () {};
  return { init: noop, refreshHeader: noop, refreshAll: noop, refreshChips: noop, refreshCards: noop, refreshSurfaces: noop };
})();
window.GlassFX = GlassFX;

/* ============ 启动 ============ */
(async function init() {
  applyTheme();
  syncSafeAreas();
  purgeOldSources(); /* v1.8.8：完成满 1 天的日程，原始来源自动清理 */
  loadSettingsUI();
  renderSchedule();
  GlassFX.init();
  await ensureNotifyPermission();
  await ensureChannels();
  updateTodayBar();
  // v1.3.0：点按常驻通知后自动恢复，保证通知不消失
  try {
    const ln = LN() || (window.Capacitor && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin('LocalNotifications') : null);
    if (ln && ln.addListener) {
      ln.addListener('localNotificationActionPerformed', (ev) => {
        const nid = ev && ev.notification && ev.notification.id;
        if (nid == TODAY_BAR_ID) updateTodayBar();
      });
    }
  } catch (e) {}
  // v1.5.4：硬件返回键接管（详情页→关闭；设置子页→回设置主页；其余标签页→退到后台）
  try {
    const AppP = window.Capacitor && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin('App') : null;
    if (AppP && AppP.addListener) {
      AppP.addListener('backButton', () => {
        // v1.7.0：课程详情弹层优先关闭
        const cm = $('courseMask');
        if (cm && !cm.hidden) {
          try { window.CourseSync.closeCourseDetail(); } catch (e) { cm.hidden = true; }
          return;
        }
        if (!$('srcMask').hidden) { closeSourceViewer(); return; }
        if (!$('detailMask').hidden) { closeDetail(); return; }
        if (!$('settingsSub').hidden) { closeSettingsSub(); return; }
        try {
          if (typeof AppP.moveTaskToBack === 'function') AppP.moveTaskToBack();
          else if (typeof AppP.minimizeApp === 'function') AppP.minimizeApp();
          else if (typeof AppP.exitApp === 'function') AppP.exitApp();
        } catch (e) {}
      });
    }
  } catch (e) {}
  // 回到前台时刷新常驻通知（被系统清理后自动恢复）
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      purgeOldSources(); /* v1.8.8：每次回到前台检查一次来源清理 */
      refreshTodayBar();
      /* v1.8.14：回到前台先取回后台同步结果，再对账课程日程（课表临时调整也能生效） */
      try {
        if (window.CourseSync && window.CourseSync.pullNativeState) {
          window.CourseSync.pullNativeState().then(function () {
            try { window.CourseSync.rollSessions(); } catch (e) {}
            try { renderSchedule(); } catch (e) {}
            try { refreshTodayBar(); } catch (e) {}
          });
        } else if (window.CourseSync && window.CourseSync.rollSessions) {
          window.CourseSync.rollSessions();
        }
      } catch (e) {}
      /* v1.7.0：滚动续排课程提醒（窗口=当天+3天，由每日自动同步滚动续排；打开 App 也会补排） */
      try {
        if (window.CourseSync && window.CourseSync.getSettings().enabled && window.CourseSync.getList().length) {
          window.CourseSync.scheduleCourseNotifications();
        }
      } catch (e) {}
    }
  });
  /* v1.8.13：跨零点自动补新一天的课程日程。
     课程日程按「当天 + 3 天」滚动展开，若 App 长时间挂在后台/前台跨过零点，
     这里检测到日期变化就立刻补足，保证任何时候都有未来三天的课程日程。 */
  let lastRollDay = fmtDayKey(Date.now());
  setInterval(() => {
    const today = fmtDayKey(Date.now());
    if (today === lastRollDay) return;
    lastRollDay = today;
    try { if (window.CourseSync && window.CourseSync.rollSessions) window.CourseSync.rollSessions(); } catch (e) {}
    try { renderSchedule(); } catch (e) {}
    try { refreshTodayBar(); } catch (e) {}
    try {
      if (window.CourseSync && window.CourseSync.getList().length) window.CourseSync.scheduleCourseNotifications();
    } catch (e) {}
  }, 60000);
  const firstAI = activeAI();
  if (firstAI.requiresKey && !firstAI.apiKey) {
    setTimeout(() => toast('首次使用：请到「设置 → AI 配置」选择提供方并填写 API Key', 3500), 600);
  }
})();
