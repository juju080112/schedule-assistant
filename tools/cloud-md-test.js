const crypto = require('crypto');
const assert = require('assert');
const path = require('path');
const CS = require(path.join(__dirname, '..', 'www', 'js', 'cloud-sync.js'));

function plainSha(text) {
  return crypto.createHash('sha1').update(Buffer.from(text, 'utf8')).digest('hex');
}

let pass = 0;
function ok(cond, msg) { assert(cond, msg); pass++; }

// 1. SHA-1（UTF-8 字节）与 Node crypto 完全一致（含中文、emoji、多行、大文本、空串）
const samples = [
  '', 'abc', '中文测试 数学分析\n第二行', '- [ ] **标题** 😀🎉\n  - 状态：未完成\n', 'x'.repeat(1000000)
];
for (const s of samples) {
  ok(CS.sha1Text(s) === plainSha(s), 'sha1 mismatch for sample len=' + s.length);
}

// 2. 受管理文件名白名单
ok(CS.isManagedFileName('2026-12-24.md'), 'date md should be managed');
ok(CS.isManagedFileName('未安排时间.md') && CS.isManagedFileName('已完成.md') && CS.isManagedFileName('未完成.md'), 'special md should be managed');
ok(!CS.isManagedFileName('我的笔记.md'), 'user md must NOT be managed');
ok(!CS.isManagedFileName('2026-1-2.md'), 'unpadded date must NOT be managed');
ok(!CS.isManagedFileName('2026-12-24.md.bak'), 'bak must NOT be managed');
ok(!CS.isManagedFileName('notes.txt'), 'txt must NOT be managed');

// 3. 固定 now = 本地时间 2026-12-24 12:00 渲染
const now = new Date(2026, 11, 24, 12, 0, 0).getTime();
const dayMs = 86400000;
function at(dayOffset, h, m) { const d = new Date(now); d.setHours(h, m, 0, 0); return d.getTime() + dayOffset * dayMs; }
const pad = (n) => String(n).padStart(2, '0');
const dkey = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

const todos = [
  { id: 1, title: '数学分析复习', detail: '第 5 章\n积分部分\n注意「一致收敛」', due: at(0, 14, 0), endTs: at(0, 15, 30), remind: true, notifyId: [123], done: false, createdAt: now - 50000, srcs: [{ text: 'SECRET_SOURCE_DATA' }] },
  { id: 2, title: '数学分析 B1', detail: '东区二教 2103', due: at(0, 8, 0), endTs: at(0, 9, 35), remind: false, notifyId: null, done: false, courseKey: '课|2026-12-24|1', weekNo: 18, createdAt: now - 90000 },
  { id: 3, title: '昨天逾期的普通事项', detail: '', due: at(-1, 10, 0), remind: false, notifyId: null, done: false, createdAt: now - 200000 },
  { id: 4, title: '昨天已过期的课程不该出现', detail: '', due: at(-1, 9, 0), remind: false, done: false, courseKey: 'old|k' },
  { id: 5, title: '明天交作业', detail: '提交到 BB', due: at(1, 9, 0), remind: true, notifyId: null, done: false, createdAt: now - 10000 },
  { id: 6, title: '无时间的待办', detail: '记得带学生证', due: null, remind: false, done: false, createdAt: now - 60000 },
  { id: 7, title: '今天早上已完成的事', detail: '已完成备注', due: at(0, 7, 0), remind: true, notifyId: null, done: true, doneAt: now - 300000, createdAt: now - 800000 }
];

const files = CS.renderMarkdownFiles(todos, now);
const todayName = dkey(now) + '.md';
const yestName = dkey(now - dayMs) + '.md';
const tomName = dkey(now + dayMs) + '.md';

ok(Object.prototype.hasOwnProperty.call(files, todayName), 'today md exists');
ok(Object.prototype.hasOwnProperty.call(files, yestName), 'yesterday overdue md exists');
ok(Object.prototype.hasOwnProperty.call(files, tomName), 'tomorrow md exists');
ok(Object.prototype.hasOwnProperty.call(files, '未安排时间.md'), 'unscheduled md exists');
ok(Object.prototype.hasOwnProperty.call(files, '已完成.md'), 'done md exists');
ok(Object.keys(files).length === 6, 'exact 6 files (incl. 未完成.md), got: ' + Object.keys(files).join(','));
ok(files['未完成.md'].includes('数学分析复习') && files['未完成.md'].includes('无时间的待办') && !files['未完成.md'].includes('今天早上已完成的事'), '未完成.md aggregates all undone items and excludes done');
ok(files['未完成.md'].includes('昨天已过期的课程不该出现'), '未完成.md includes overdue unfinished items (all !done)');

const todayMd = files[todayName];
ok(todayMd.includes('第 18 周'), 'today header includes weekNo');
ok(todayMd.indexOf('数学分析 B1') < todayMd.indexOf('数学分析复习'), 'same-day items sorted by due ascending');
ok(!todayMd.includes('今天早上已完成的事'), 'done item not in active day file');
ok(!todayMd.includes('SECRET_SOURCE_DATA'), 'srcs raw content must NOT leak into md');
ok(todayMd.includes('2026-12-24 14:00 ～ 15:30'), 'endTs range formatted');
ok(todayMd.includes('> 第 5 章') && todayMd.includes('> 注意「一致收敛」'), 'multiline detail in blockquote');

const yestMd = files[yestName];
ok(yestMd.includes('已过时（未完成）') && yestMd.includes('（已过时）'), 'overdue markers present');
ok(!yestMd.includes('昨天已过期的课程不该出现'), 'expired course session excluded like phone');

ok(files[tomName].includes('· 未设通知'), 'notifyTxt 未设通知 shown for un-notified non-course');
ok(todayMd.includes('开启（到点及提前 1 小时提醒）'), 'remind label for non-course');
ok(files['未安排时间.md'].includes('记得带学生证'), 'unsched detail present');
ok(files['已完成.md'].includes('- [x] **今天早上已完成的事**'), 'done checkbox checked');
ok(files['已完成.md'].includes('完成时间：'), 'doneAt shown');

// 空日程 -> 空映射（触发云端清理旧文件）
ok(Object.keys(CS.renderMarkdownFiles([], now)).length === 0, 'empty todos -> zero files');

// 同一天所有项完成 -> 该天日期 md 不再生成
const onlyDoneToday = [{ id: 99, title: '唯一一项', due: at(0, 9, 0), done: true, doneAt: now }];
ok(!Object.prototype.hasOwnProperty.call(CS.renderMarkdownFiles(onlyDoneToday, now), todayName), 'day with only done items has no active day md');
ok(!Object.prototype.hasOwnProperty.call(CS.renderMarkdownFiles(onlyDoneToday, now), '未完成.md'), 'no 未完成.md when zero unfinished items');

console.log('PASS initial ' + pass + ' sync assertions');


// 4. 回归测试：模拟真实 WebView 环境（window.store 为 undefined、store 只是 app.js 里的 const），
//    验证「配置 enabled 持久化」与「只调 onTodosSaved 不点手动按钮也会自动上传变化文件」。
(async function testAutoSyncTrigger() {
  const assert2 = require('assert');
  const lsMap = {};
  global.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null),
    setItem: (k, v) => { lsMap[k] = String(v); },
    removeItem: (k) => { delete lsMap[k]; }
  };
  // 故意不设置 global.store / global.window.store，复现本次线上 bug 的环境
  localStorage.setItem('cloudSyncToken', 'abcdef0123456789abcdef0123456789abcdef01');

  let items = [
    { id: 1, title: '初始事项A', detail: '原始备注', due: now + 3600000, remind: false, done: false, createdAt: now }
  ];
  global.getTodos = () => items;
  global.window = { addEventListener: function () {} };  // 只有 addEventListener，无 store

  const fakeCloud = {};   // name -> {content, size, mtime}
  let fakeClock = 1000;
  const uploadLog = [];
  CS.setTransport({
    async http(o) {
      const uObj = new URL(o.url);
      if (uObj.pathname.endsWith('/upload-link/')) return { status: 200, body: JSON.stringify('https://fake-upload.local/link') };
      if (uObj.pathname.endsWith('/api2/repos/')) {
        return { status: 200, body: JSON.stringify([{ id: 'repo1', name: '日程同步' }]) };
      }
      if (o.method === 'DELETE') {
        const m = o.url.match(/\/file\/\?p=(.+)$/);
        const name = decodeURIComponent(m[1]).replace(/^\//, '');
        delete fakeCloud[name];
        return { status: 200, body: '' };
      }
      const arr = Object.keys(fakeCloud).map(n => ({ type: 'file', name: n, size: Buffer.byteLength(fakeCloud[n].content, 'utf8'), mtime: fakeCloud[n].mtime }));
      return { status: 200, body: JSON.stringify(arr) };
    },
    async upload(o) {
      fakeCloud[o.fileName] = { content: o.content, size: Buffer.byteLength(o.content, 'utf8'), mtime: ++fakeClock };
      uploadLog.push(o.fileName);
      return { status: 200, body: JSON.stringify([{ name: o.fileName }]) };
    }
  });

  CS.setEnabled(true);
  CS.onTodosSaved();
  await new Promise(r => setTimeout(r, 2500));
  assert2(uploadLog.length === 2, 'initial auto upload should upload day md + 未完成.md without manual button, got ' + JSON.stringify(uploadLog) + ' stats=' + localStorage.getItem('cloudSyncMdStats'));
  assert2(JSON.parse(localStorage.getItem('cloudSyncMdConfig')).enabled === true, 'enabled must persist in localStorage');
  assert2(Object.keys(fakeCloud).length === 2, '2 files on fake cloud (day md + 未完成.md)');

  uploadLog.length = 0;
  items = [Object.assign({}, items[0], { detail: '改过的备注XYZ' })];
  CS.onTodosSaved();
  await new Promise(r => setTimeout(r, 2500));
  assert2(uploadLog.length === 2, 'editing item should auto upload the 2 changed files (day md + 未完成.md), got ' + JSON.stringify(uploadLog) + ' stats=' + localStorage.getItem('cloudSyncMdStats'));
  assert2(Object.values(fakeCloud).every(f => f.content.includes('改过的备注XYZ')), 'auto uploaded content must include edited detail in both files');

  uploadLog.length = 0;
  CS.onTodosSaved();
  await new Promise(r => setTimeout(r, 2500));
  assert2(uploadLog.length === 0, 'unchanged second auto sync must upload 0 files');

  delete global.localStorage; delete global.getTodos; delete global.window;
  console.log('PASS auto-sync trigger & localStorage persistence regression test');
  console.log('PASS all unit + auto-sync tests (cloud-md-test.js)');
})().catch(e => { console.error('AUTO SYNC TEST FAILED:', e); process.exit(1); });
