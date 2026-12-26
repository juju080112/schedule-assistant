/* 日程视图。课程在同步、回前台和跨日时对账，切换视图只读已有日程。 */
'use strict';

const buckets = ['unstarted', 'unfinished', 'done'];
const bucketLabels = { unstarted: '未开始', unfinished: '未完成', done: '已完成' };
let schTab = store.get('scheduleTabPref', 'unstarted');
if (!buckets.includes(schTab)) schTab = 'unstarted';
let dateFilter = '';
let searchText = '';
let monthCursor;
const agenda = $('scheduleList');
const scrollArea = $('agendaScroll');
const batchSize = 36;
let visibleItems = [];
let rendered = 0;
let renderedWeek;
const schedulePositions = {};
const more = document.createElement('button');
more.className = 'more-rows';
more.textContent = '显示更多';
more.onclick = () => appendEvents();
const loader = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
  if (entries.some(entry => entry.isIntersecting) && more.isConnected) appendEvents();
}, { root: scrollArea, rootMargin: '400px' }) : null;

function fmtDayKey(ts) {
  const d = new Date(ts);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
function localDay(key) { return new Date(key + 'T00:00:00'); }
function dayInfo(ts) {
  const d = new Date(ts);
  const now = new Date();
  const offset = Math.round((localDay(fmtDayKey(ts)) - localDay(fmtDayKey(now))) / 86400000);
  const relative = ({ '-1': '昨天', 0: '今天', 1: '明天', 2: '后天' })[offset];
  const day = (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '年') + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  const weekday = '周' + '日一二三四五六'[d.getDay()];
  return { title: relative || day, subtitle: relative ? day + ' ' + weekday : weekday, full: day + ' ' + weekday };
}
function displayTodos(all = getTodos()) {
  const showCourses = !window.CourseSync || window.CourseSync.getSettings().showInSchedule !== false;
  return showCourses ? all : all.filter(t => !t.courseKey);
}
function rememberPosition() {
  schedulePositions[schTab] = { top: scrollArea.scrollTop, limit: rendered };
}
function resetPositions() {
  for (const key of buckets) delete schedulePositions[key];
}
function selectBucket(tab) {
  schTab = tab;
  try { store.set('scheduleTabPref', tab); } catch (e) {}
}
function setSchTab(tab) {
  if (!buckets.includes(tab)) return;
  if (tab === schTab) { scrollArea.scrollTop = 0; return; }
  rememberPosition();
  selectBucket(tab);
  const pos = schedulePositions[tab];
  renderSchedule({ limit: pos?.limit });
  scrollArea.scrollTop = pos?.top || 0;
}
document.querySelectorAll('.sch-tab').forEach(b => b.onclick = () => setSchTab(b.dataset.stab));

function renderSchedule({ limit, focusId } = {}) {
  const list = displayTodos();
  const counts = { unstarted: 0, unfinished: 0, done: 0 };
  const query = searchText.toLowerCase().trim();
  const results = [];
  for (const t of list) {
    if (dateFilter && dateFilter !== (t.due ? fmtDayKey(t.due) : 'none')) continue;
    if (query && !(t.title + ' ' + (t.detail || '')).toLowerCase().includes(query)) continue;
    const bucket = todoBucketOf(t);
    counts[bucket]++;
    if (bucket === schTab) results.push(t);
  }
  $('schTabs').style.setProperty('--index', buckets.indexOf(schTab));
  document.querySelectorAll('.sch-tab').forEach(b => {
    const active = b.dataset.stab === schTab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', active);
    b.querySelector('span').textContent = counts[b.dataset.stab];
  });
  $('scheduleFilter').hidden = !dateFilter;
  if (dateFilter) {
    const label = dateFilter === 'none' ? '未安排时间' : dayInfo(localDay(dateFilter)).full;
    $('clearDate').innerHTML = icon('x') + label;
    $('clearDate').setAttribute('aria-label', '取消筛选 ' + label);
  }
  $('scheduleEmpty').hidden = results.length !== 0;
  if (!results.length) {
    const isFiltered = !!(dateFilter || query);
    const empty = !isFiltered && !list.length;
    $('emptyIcon').innerHTML = icon(isFiltered ? 'search' : schTab === 'done' ? 'check' : 'agenda');
    $('emptyTitle').textContent = isFiltered ? '没有匹配的日程' : empty ? '还没有日程' : '没有' + bucketLabels[schTab] + '的日程';
    $('emptyDesc').textContent = isFiltered
      ? (buckets.some(b => counts[b]) ? '其他状态下有符合条件的日程。' : '试试其他日期或关键词。')
      : empty ? '点右下角的加号，记下第一件事。'
      : ({unstarted: '点加号添加新日程。', unfinished: '在详情里标为未完成的事项会出现在这里。', done: '点日程右侧的圆圈即可完成。'})[schTab];
    $('emptyParse').hidden = !empty;
  }
  $('btnClearDone').hidden = schTab !== 'done' || !results.length || !!(dateFilter || query);
  const order = schTab === 'unstarted' ? 1 : -1;
  visibleItems = results.sort((a, b) => {
    if (!!a.due !== !!b.due) return a.due ? -1 : 1;
    return a.due ? order * (a.due - b.due) : (b.createdAt || 0) - (a.createdAt || 0);
  });
  // 在一个日期内只显示一次教学周，跨批次也不重复插入日期标题。
  renderedWeek = new Map();
  for (const t of visibleItems) {
    if (t.due && t.courseKey && t.weekNo) renderedWeek.set(fmtDayKey(t.due), t.weekNo);
  }
  const focusIndex = focusId == null ? -1 : visibleItems.findIndex(t => t.id === focusId);
  const nextLimit = Math.max(batchSize, limit ?? rendered, focusIndex + 1);
  rendered = 0;
  loader?.disconnect();
  agenda.replaceChildren();
  appendEvents(nextLimit);
  if (focusIndex !== -1) {
    const el = agenda.querySelectorAll('.card-item')[focusIndex];
    el.classList.add('found');
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
}
function appendEvents(size = batchSize) {
  loader?.unobserve(more);
  more.remove();
  const fragment = document.createDocumentFragment();
  const end = Math.min(visibleItems.length, rendered + size);
  const keyAt = i => i < 0 || i >= visibleItems.length ? null :
    visibleItems[i].due ? fmtDayKey(visibleItems[i].due) : 'none';
  const now = Date.now();
  let group = agenda.lastElementChild;
  for (let i = rendered; i < end; i++) {
    const item = visibleItems[i];
    const day = keyAt(i);
    if (day !== keyAt(i - 1)) {
      group = document.createElement('section');
      group.className = 'agenda-day';
      group.dataset.day = day;
      const heading = document.createElement('div');
      heading.className = 'date-head';
      if (item.due) {
        const info = dayInfo(item.due);
        const week = renderedWeek.get(day);
        heading.innerHTML = '<h2>' + info.title + '</h2><span>' + info.subtitle + '</span>' +
          (week ? '<span class="week">第 ' + escapeHtml(week) + ' 周</span>' : '');
      } else heading.innerHTML = '<h2>未安排时间</h2>';
      group.appendChild(heading);
      fragment.appendChild(group);
    }
    group.appendChild(scheduleCard(item, i, day !== keyAt(i + 1), now));
  }
  rendered = end;
  agenda.appendChild(fragment);
  if (end < visibleItems.length) { agenda.appendChild(more); loader?.observe(more); }
}

function scheduleCard(t, index, last, now) {
  const el = document.createElement('div');
  el.className = 'event';
  el.dataset.index = index;
  const ongoing = !t.done && t.courseKey && t.due <= now && t.endTs > now;
  const overdue = !t.done && !ongoing && t.due && t.due < now;
  const status = t.done ? ' done' : ongoing ? ' ongoing' : overdue ? ' overdue' : '';
  const title = t.courseKey ? t.title.replace(/^📚\s*/, '') : t.title;
  const detail = t.courseKey
    ? (t.detail || '').replace(/^(?:第[\d-]+节\s+)?\d{1,2}:\d{2}\s*[-–~]\s*\d{1,2}:\d{2}\s*(?:·\s*)?/, '').replace(/(?:^|\s*·\s*)第\d+周$/, '')
    : t.detail;
  const time = t.due ? fmtHM(t.due) : icon('inbox');
  const subtime = ongoing ? '上课中' : overdue ? '已过时' : t.endTs ? fmtHM(t.endTs) : '';
  const silent = !t.courseKey && !t.done && t.due && !overdue && !t.notifyId;
  const action = t.done ? '恢复为未完成' : '标为已完成';
  el.innerHTML = `
    <div class="card-item${status}${t.courseKey ? ' course' : ''}${last ? ' end-day' : ''}">
      <div class="event-main" role="button" tabindex="0">
        <div class="event-time">${time}${subtime ? '<small>' + subtime + '</small>' : ''}</div>
        <div class="body">
          <div class="title">${escapeHtml(title)}${silent ? '<span class="silent" aria-label="未设通知">' + icon('silent') + '</span>' : ''}</div>
          ${detail ? '<div class="meta">' + escapeHtml(detail) + '</div>' : ''}
        </div>
      </div>
      <button class="chk${t.done ? ' checked' : ''}" aria-label="${action} · ${escapeHtml(title)}">${icon('check')}</button>
    </div>`;
  return el;
}

function clearFilters() {
  dateFilter = searchText = '';
  $('scheduleSearch').value = '';
  $('searchBar').hidden = true;
  $('agendaTitle').hidden = false;
  resetPositions();
}
function revealSchedule(item, keepDay = false) {
  const day = keepDay && dateFilter === (item.due ? fmtDayKey(item.due) : 'none') ? dateFilter : '';
  clearFilters();
  dateFilter = day;
  selectBucket(todoBucketOf(item));
  if (!$('page-schedule').classList.contains('active')) showPage('page-schedule', false);
  renderSchedule({ focusId: item.id, limit: batchSize });
}
function changeFilter() {
  resetPositions();
  scrollArea.scrollTop = 0;
  renderSchedule({ limit: batchSize });
}
$('btnSearch').onclick = () => {
  $('agendaTitle').hidden = true;
  $('searchBar').hidden = false;
  $('scheduleSearch').focus();
};
function closeSearch() {
  $('agendaTitle').hidden = false;
  $('searchBar').hidden = true;
  $('scheduleSearch').value = searchText = '';
  changeFilter();
}
$('closeSearch').onclick = closeSearch;
$('scheduleSearch').oninput = e => { searchText = e.target.value; changeFilter(); };
$('scheduleSearch').onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.target.blur(); }
};
$('emptyParse').onclick = () => { showPage('page-input'); $('inputText').focus(); };

function renderMonth() {
  const year = monthCursor.getFullYear(), month = monthCursor.getMonth();
  const total = new Date(year, month + 1, 0).getDate();
  const today = fmtDayKey(Date.now());
  const days = new Set(displayTodos().filter(t => t.due).map(t => fmtDayKey(t.due)));
  $('monthTitle').textContent = year + '年' + (month + 1) + '月';
  const grid = $('monthDays');
  grid.replaceChildren();
  for (let i = 1; i <= total; i++) {
    const key = fmtDayKey(new Date(year, month, i));
    const b = document.createElement('button');
    if (i === 1) b.style.gridColumnStart = monthCursor.getDay() + 1;
    b.textContent = i;
    b.dataset.day = key;
    b.setAttribute('aria-label', key + (days.has(key) ? ' 有日程' : ''));
    b.setAttribute('aria-pressed', key === dateFilter);
    b.classList.toggle('today', key === today);
    b.classList.toggle('picked', key === dateFilter);
    b.classList.toggle('has-items', days.has(key));
    grid.appendChild(b);
  }
}
function filterByDay(day) {
  hideSheet('calendarMask');
  dateFilter = day;
  changeFilter();
}
$('btnCalendar').onclick = () => {
  const d = dateFilter && dateFilter !== 'none' ? localDay(dateFilter) : new Date();
  monthCursor = new Date(d.getFullYear(), d.getMonth(), 1);
  renderMonth();
  showSheet('calendarMask');
};
$('prevMonth').onclick = () => { monthCursor.setMonth(monthCursor.getMonth() - 1); renderMonth(); };
$('nextMonth').onclick = () => { monthCursor.setMonth(monthCursor.getMonth() + 1); renderMonth(); };
$('calendarClose').onclick = () => hideSheet('calendarMask');
$('monthDays').onclick = e => { if (e.target.dataset.day) filterByDay(e.target.dataset.day); };
$('todayFilter').onclick = () => filterByDay(fmtDayKey(Date.now()));
$('allDates').onclick = $('clearDate').onclick = () => filterByDay('');
$('noDate').onclick = () => filterByDay('none');


/* 先保存、立刻更新页面，再处理原生提醒。
   同一事项串行更新，异步完成时只回填对应 ID，避免快速连点时用旧列表覆盖新操作。 */
const reminderJobs = new Map();
function updateReminder(before, after) {
  const id = (after || before).id;
  if (before?.courseKey || after?.courseKey) {
    window.CourseSync?.scheduleCourseNotifications();
    return;
  }
  const previous = reminderJobs.get(id) || Promise.resolve();
  const job = previous.then(async () => {
    if (before?.notifyId) await cancelNotification(before);
    if (!after || after.done || !after.remind || !after.due || after.due <= Date.now()) return;
    const current = () => reminderJobs.get(id) === job;
    if (!current()) return;
    const ids = await scheduleNotification(after);
    if (!ids) return;
    const list = getTodos();
    const saved = list.find(t => t.id === id);
    if (!current() || !saved || saved.done || !saved.remind || saved.due !== after.due) {
      await cancelNotification({ notifyId: ids });
      return;
    }
    saved.notifyId = ids;
    if (!saveTodos(list)) {
      await cancelNotification(saved);
      return;
    }
    const index = visibleItems.findIndex(t => t.id === id);
    if (index >= 0) visibleItems[index].notifyId = ids;
    if ($('page-schedule').classList.contains('active')) {
      const muted = agenda.querySelector('.event[data-index="' + index + '"] .title .silent');
      if (muted) muted.remove();
    }
  }).catch(() => toast('日程已保存，提醒未能更新')).finally(() => {
    if (reminderJobs.get(id) === job) reminderJobs.delete(id);
  });
  reminderJobs.set(id, job);
}
function nextTodoId(list) {
  let id = Date.now();
  while (reminderJobs.has(id) || list.some(t => t.id === id)) id++;
  return id;
}
// 所有修改在同一个同步步骤提交。存储失败不动系统提醒，批量解析也只保存一次。
function persistChanges(list, changes) {
  const plans = changes.filter(({ before, item }) => !before || before.done !== item.done ||
    before.due !== item.due || before.title !== item.title || before.remind !== item.remind ||
    reminderJobs.has(item.id) || (item.due && item.remind && !item.done && !item.notifyId));
  for (const { item } of plans) item.notifyId = null;
  if (!saveTodos(list)) return false;
  for (const { before, item } of plans) updateReminder(before, item);
  return true;
}
function persistItem(list, before, item) {
  if (!before) list.push(item);
  else list[list.indexOf(before)] = item;
  return persistChanges(list, [{ before, item }]);
}
function moveToBucket(item, target) {
  if (item.done !== (target === 'done')) setDone(item, target === 'done');
  item.unfinishedMarked = target === 'unfinished';
}
function applyTodoBucket(t, bucket, undo = false) {
  const list = getTodos();
  const before = list.find(x => x.id === t.id);
  if (!before || !buckets.includes(bucket) || todoBucketOf(before) === bucket) return;
  const previous = todoBucketOf(before);
  const item = { ...before };
  moveToBucket(item, bucket);
  if (undo && item.done && t.doneAt) item.doneAt = t.doneAt;
  if (!persistItem(list, before, item)) return;
  const index = visibleItems.findIndex(x => x.id === t.id);
  const origin = index === -1 ? null : agenda.querySelector('.event[data-index="' + (index + 1) + '"]')?.getBoundingClientRect().top;
  renderSchedule();
  if (origin != null && !matchMedia('(prefers-reduced-motion: reduce)').matches) animateFollowingRows(index, origin);
  if (undo) toast('已撤销');
  else toast('已移到「' + bucketLabels[bucket] + '」', 4800, {
    label: '撤销', run: () => {
      const latest = getTodos().find(x => x.id === item.id);
      if (latest && todoBucketOf(latest) === bucket) applyTodoBucket(before, previous, true);
      else toast('日程已变更，无法撤销');
    }
  });
}

// 勾掉一项后，下方可见行一起向上补位。先读取位置，再启动动画，避免逐行强制排版。
function animateFollowingRows(index, origin) {
  const first = agenda.querySelector('.event[data-index="' + index + '"]');
  if (!first?.animate) return;
  const distance = origin - first.getBoundingClientRect().top;
  if (distance <= 0 || distance > 220) return;
  const nodes = [];
  let el = first.previousElementSibling?.classList.contains('date-head') ? first.parentElement : first;
  while (el && el !== more && el.getBoundingClientRect().top < innerHeight) {
    nodes.push(el);
    el = el.nextElementSibling || (el.classList.contains('event') ? el.parentElement.nextElementSibling : null);
  }
  for (const node of nodes) node.animate([{ transform: 'translateY(' + distance + 'px)' }, { transform: 'none' }],
    { duration: 185, easing: 'cubic-bezier(.2,.75,.24,1)' });
}

function removeItems(list, targets) {
  const removed = new Set(targets);
  if (!saveTodos(list.filter(t => !removed.has(t)))) return false;
  const keys = [];
  for (const t of targets) {
    if (t.courseKey) keys.push(t.courseKey);
    else if (t.notifyId || reminderJobs.has(t.id)) updateReminder(t, null);
  }
  if (keys.length) {
    window.CourseSync?.closeSessionKeys(keys);
    window.CourseSync?.scheduleCourseNotifications();
  }
  renderSchedule();
  return true;
}
function deleteItem(id) {
  const list = getTodos();
  const t = list.find(x => x.id === id);
  if (!t) return false;
  if (!confirm(t.courseKey ? '删除当天这节课？这节课将不再生成或提醒，课表不受影响。' : '删除这条日程及其原始来源？')) return false;
  if (!removeItems(list, [t])) return false;
  toast('已删除');
  return true;
}
$('btnClearDone').onclick = () => {
  const todos = getTodos();
  const done = displayTodos(todos).filter(t => t.done);
  if (!done.length || !confirm('清理列表中 ' + done.length + ' 条已完成日程及其原始来源？清理后无法恢复。')) return;
  if (removeItems(todos, done)) toast('已清理 ' + done.length + ' 条日程');
};

function itemAt(row) { return row && visibleItems[Number(row.dataset.index)]; }
function toggleItem(t) { if (t) applyTodoBucket(t, t.done ? 'unfinished' : 'done'); }
agenda.addEventListener('click', e => {
  const row = e.target.closest('.event');
  const t = itemAt(row);
  if (!t || row === blockedClick) return;
  if (e.target.closest('.chk')) return toggleItem(t);
  if (window.getSelection()?.isCollapsed === false) return;
  openDetail(t.id);
});
agenda.addEventListener('keydown', e => {
  if (e.target.matches('.event-main') && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    e.target.click();
  }
});

/* 整个列表只绑定一组手势。只有方向清晰的横划才捕获指针，纵向交给 WebView。 */
let swipe = null, blockedClick = null;
const swipeThreshold = 72;
// WebView 在 touchstart 前就决定这次手势是否可取消。提前在列表注册，
// 仅当横向手势锁定时阻止惯性，避免下一次点按被当作停止滚动而丢弃。
agenda.addEventListener('touchmove', e => {
  if (swipe?.locked && e.cancelable) e.preventDefault();
}, { passive: false });
function resetSwipe() {
  if (!swipe) return;
  const { row, card, id, locked } = swipe;
  swipe = null;
  if (!locked) return;
  if (row.hasPointerCapture(id)) row.releasePointerCapture(id);
  card.style.transition = '';
  card.style.transform = '';
  row.classList.remove('ready');
  const hint = row.querySelector('.swipe-hint');
  setTimeout(() => {
    if (swipe?.row !== row) { row.classList.remove('swiping', 'to-left'); hint?.remove(); }
  }, 220);
}
agenda.addEventListener('pointerdown', e => {
  resetSwipe();
  blockedClick = null;
  const card = e.target.closest('.card-item');
  if (!card || e.target.closest('button') || !e.isPrimary || e.button !== 0) return;
  swipe = { row: card.parentElement, card, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, locked: false };
});
agenda.addEventListener('pointermove', e => {
  if (!swipe || swipe.id !== e.pointerId) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  const { row, card } = swipe;
  if (!swipe.locked) {
    if (Math.abs(dy) >= 8 && Math.abs(dy) >= Math.abs(dx) * .85) { swipe = null; return; }
    if (Math.abs(dx) <= 8 || Math.abs(dx) <= Math.abs(dy) * 1.6) return;
    if (window.getSelection()?.isCollapsed === false) { swipe = null; return; }
    blockedClick = row;
    swipe.locked = true;
    try { row.setPointerCapture(e.pointerId); } catch (err) {}
    card.style.transition = 'none';
    if (!row.querySelector('.swipe-hint')) {
      const done = itemAt(row).done;
      row.insertAdjacentHTML('afterbegin', '<div class="swipe-hint" aria-hidden="true">' +
        icon(done ? 'undo' : 'check') + (done ? '恢复' : '完成') + '</div>');
    }
    row.classList.add('swiping');
  }
  swipe.dx = dx;
  row.classList.toggle('to-left', dx < 0);
  row.classList.toggle('ready', Math.abs(dx) >= swipeThreshold);
  card.style.transform = 'translate3d(' + dx + 'px,0,0)';
});
agenda.addEventListener('pointerup', e => {
  if (!swipe || swipe.id !== e.pointerId) return;
  const { row, locked, dx } = swipe;
  const item = row.isConnected && itemAt(row);
  resetSwipe();
  if (item && locked && Math.abs(dx) >= swipeThreshold) toggleItem(item);
});
agenda.addEventListener('pointercancel', e => { if (swipe?.id === e.pointerId) resetSwipe(); });
agenda.addEventListener('lostpointercapture', e => {
  // 触摸开始时 WebView 会隐式捕获标题等子节点。转给整行时，子节点也会冒泡一次 lost。
  if (swipe?.id === e.pointerId && e.target === swipe.row) resetSwipe();
});

/* 轻微的顶部阻尼只作用于列表。被动监听，不截断惯性或拉动固定控件。 */
(function bounce() {
  const content = $('scheduleScrollBody');
  let start = null, pulling = false;
  function release() {
    start = null;
    if (!pulling) return;
    pulling = false;
    content.style.transition = 'transform .32s cubic-bezier(.18,.85,.25,1)';
    content.style.transform = '';
  }
  scrollArea.addEventListener('touchstart', e => {
    release();
    if (e.touches.length === 1 && scrollArea.scrollTop <= 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      start = e.touches[0];
    }
  }, { passive: true });
  scrollArea.addEventListener('touchmove', e => {
    if (!start) return;
    if (scrollArea.scrollTop > 0 || e.touches.length !== 1 || swipe?.locked) return release();
    const dy = e.touches[0].clientY - start.clientY;
    const dx = e.touches[0].clientX - start.clientX;
    if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) return release();
    if (dy < 8 && !pulling) return;
    if (!pulling) { pulling = true; content.style.transition = 'none'; }
    content.style.transform = 'translate3d(0,' + 112 * (1 - Math.exp(-dy / 220)) + 'px,0)';
  }, { passive: true });
  scrollArea.addEventListener('touchend', release, { passive: true });
  scrollArea.addEventListener('touchcancel', release, { passive: true });
})();

/* 新建、详情、解析结果共用一个编辑器。切换栏目只修改草稿，点保存才生效。 */
let editor = null;
function editorSnapshot() {
  return JSON.stringify([$('dTitle').value, $('dDetail').value, $('dDue').value, editor.bucket]);
}
function chooseBucket(bucket) {
  editor.bucket = bucket;
  $('dBucketSeg').style.setProperty('--index', buckets.indexOf(bucket));
  for (const b of $('dBucketSeg').querySelectorAll('button')) {
    b.classList.toggle('cur', b.dataset.b === bucket);
    b.setAttribute('aria-pressed', b.dataset.b === bucket);
  }
  updateTimeHint();
}
function tsToLocalInput(ts) { return ts ? fmtDate(ts).replace(' ', 'T') : ''; }
function editorTime() {
  const v = $('dDue').value;
  return v ? new Date(v).getTime() : null;
}
function updateTimeHint() {
  const ts = editorTime();
  const course = editor.course;
  $('whenText').textContent = ts ? fmtDate(ts).replace(/-/g, '/') : '选择日期和时间';
  $('clearDue').hidden = course || !ts;
  $('timeShortcuts').hidden = course || editor.bucket === 'done';
  const tonight = new Date().setHours(20, 0, 0, 0);
  $('timeShortcuts').querySelector('[data-day="0"]').hidden = tonight <= Date.now();
  let hint = '不设时间的事项会放在「未安排时间」。';
  if (course) hint = '课程信息由课表同步。' + (editor.bucket === 'done' ? '完成后不再提醒。' : '提醒按课程时间安排。');
  else if (editor.bucket === 'done') hint = '已完成的日程不会提醒。';
  else if (ts && ts <= Date.now()) hint = '时间已过，不会发送提醒。';
  else if (ts && ts === editor.originalDue && editor.remind === false) hint = '已设时间，未开启提醒。';
  else if (ts) hint = ts - Date.now() > 3600000 ? '到时提醒，并提前 1 小时提醒。' : '到时提醒。';
  $('dRemindHint').textContent = hint;
}
function editSchedule(mode, t, parsedIndex = null) {
  const creating = mode === 'new', parsed = mode === 'parsed';
  const course = !!t.courseKey;
  const due = parsed ? parseDue(t.due) : t.due;
  editor = { mode, id: t.id, parsedIndex, course, originalDue: due, remind: t.remind };
  $('detailTitle').textContent = creating ? '新建日程' : parsed ? '编辑解析结果' : '日程详情';
  $('dSave').textContent = creating ? '添加' : '保存';
  $('dTitle').value = t.title || '';
  $('dDetail').value = t.detail || '';
  $('dDue').value = tsToLocalInput(due);
  $('dTitle').readOnly = $('dDetail').readOnly = $('dDue').disabled = course;
  $('dBucketGroup').hidden = parsed || creating;
  $('dTools').hidden = parsed || creating;
  $('dSrcView').hidden = !t.srcs?.length;
  $('dCreated').textContent = t.createdAt ? '创建于 ' + fmtDate(t.createdAt) : '';
  $('dCreated').hidden = !t.createdAt;
  chooseBucket(todoBucketOf(t));
  editor.initial = editorSnapshot();
  showSheet('detailMask');
  if (creating) $('dTitle').focus({ preventScroll: true });
}
function openDetail(id) {
  const t = getTodos().find(x => x.id === id);
  if (t) editSchedule('todo', t);
}
function openParsedEdit(index) {
  if (lastParsed?.[index]) editSchedule('parsed', lastParsed[index], index);
}
function closeDetail(force = false) {
  if (!force && editor && editorSnapshot() !== editor.initial && !confirm('放弃还没保存的修改？')) return;
  hideSheet('detailMask');
  editor = null;
}
$('newSchedule').onclick = () => {
  const fromAgenda = $('page-schedule').classList.contains('active');
  const day = fromAgenda && dateFilter && dateFilter !== 'none' ? localDay(dateFilter) : null;
  if (day) {
    day.setHours(9);
    const now = new Date();
    if (dateFilter === fmtDayKey(now) && day <= now) {
      if (now.getHours() < 23) day.setHours(now.getHours() + 1);
      else day.setHours(23, 59);
    }
  }
  editSchedule('new', { due: day?.getTime() });
  editor.keepDay = fromAgenda;
};
$('detailClose').onclick = () => closeDetail();
$('detailMask').onclick = e => { if (e.target === $('detailMask')) closeDetail(); };
$('calendarMask').onclick = e => { if (e.target === $('calendarMask')) hideSheet('calendarMask'); };
$('dBucketSeg').onclick = e => {
  const b = e.target.closest('button');
  if (b) chooseBucket(b.dataset.b);
};
$('dDue').oninput = updateTimeHint;
$('dDue').onchange = updateTimeHint;
$('dDue').onclick = e => {
  if (e.target.showPicker && e.isTrusted) {
    try { e.target.showPicker(); } catch (err) { /* 部分 WebView 点击后已自动打开 */ }
  }
};
$('timeShortcuts').onmousedown = e => e.preventDefault();
$('clearDue').onclick = () => { $('dDue').value = ''; updateTimeHint(); };
$('timeShortcuts').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = new Date();
  if (b.dataset.offset) d.setMinutes(d.getMinutes() + Number(b.dataset.offset));
  else {
    d.setDate(d.getDate() + Number(b.dataset.day));
    d.setHours(Number(b.dataset.hour), 0, 0, 0);
  }
  $('dDue').value = tsToLocalInput(d);
  updateTimeHint();
};
$('dTitle').onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $('dSave').click(); }
};
$('dSave').onclick = () => {
  if (!editor) return;
  const title = $('dTitle').value.trim(), detail = $('dDetail').value.trim();
  const due = editorTime();
  if (!title) { $('dTitle').focus(); toast('请填写日程标题'); return; }
  if (!$('dDue').validity.valid || Number.isNaN(due)) { toast('请填写完整的日期和时间'); return; }
  const { mode, parsedIndex, id, bucket, keepDay } = editor;
  if (mode === 'parsed') {
    const t = lastParsed?.[parsedIndex];
    if (t) {
      Object.assign(t, { title, detail, due: due ? fmtDate(due) : null, remind: !!due });
      renderParseResult(lastParsed);
    }
    closeDetail(true);
    return;
  }
  const list = getTodos();
  const creating = mode === 'new';
  const before = creating ? null : list.find(t => t.id === id);
  if (!creating && !before) { closeDetail(true); toast('日程已不存在'); return; }
  const item = before ? { ...before } : { id: nextTodoId(list), createdAt: Date.now(), done: false };
  if (!item.courseKey) {
    if (due !== item.due || creating) item.remind = !!due;
    Object.assign(item, { title, detail, due });
  }
  moveToBucket(item, bucket);
  if (!persistItem(list, before, item)) return;
  closeDetail(true);
  if (creating) revealSchedule(item, keepDay);
  else renderSchedule();
  if (!creating && before.due !== item.due) {
    toast('时间已更新', 3800, {label: '查看', run: () => revealSchedule(item)});
  } else if (before && todoBucketOf(before) !== bucket) {
    toast('已移到「' + bucketLabels[bucket] + '」', 4000, {label: '查看', run: () => revealSchedule(item)});
  } else toast(creating ? '已添加' : '已保存');
};
$('dDelete').onclick = () => { if (editor && deleteItem(editor.id)) closeDetail(true); };

/* 跨过开始、下课时间时仅替换变动的行，避免每分钟打断阅读。 */
function refreshTimeLabels() {
  if (swipe) return;
  const now = Date.now();
  for (const row of agenda.querySelectorAll('.event')) {
    const t = itemAt(row);
    if (!t?.due || t.done) continue;
    const current = row.querySelector('.card-item');
    const ongoing = !!(t.courseKey && t.due <= now && t.endTs > now);
    if (current.classList.contains('ongoing') !== ongoing ||
        current.classList.contains('overdue') !== (!ongoing && t.due < now)) {
      row.replaceWith(scheduleCard(t, Number(row.dataset.index), current.classList.contains('end-day'), now));
    }
  }
}
