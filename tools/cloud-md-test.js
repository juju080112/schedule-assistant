const crypto = require('crypto');
const assert = require('assert');
const path = require('path');
const CS = require(path.join(__dirname, '..', 'www', 'js', 'cloud-sync.js'));

function plainSha(text) {
  return crypto.createHash('sha1').update(Buffer.from(text, 'utf8')).digest('hex');
}

let pass = 0;
function ok(cond, msg) { assert(cond, msg); pass++; }

// 1. SHA-1（UTF-8 字节）与 Node crypto 完全一致
for (const s of ['', 'abc', '中文测试\n第二行', '- [ ] **标题** 😀\n', 'x'.repeat(1000000)]) {
  ok(CS.sha1Text(s) === plainSha(s), 'sha1 mismatch for sample len=' + s.length);
}

// 2. 白名单：受管理命名（含用于清理旧版单独汇总文件的 已完成.md / 未完成.md）
ok(CS.isManagedFileName('2026-12-25.md'), 'date md managed');
ok(CS.isManagedFileName('未安排时间.md'), '未安排时间 managed');
ok(CS.isManagedFileName('已完成.md') && CS.isManagedFileName('未完成.md'), 'legacy summary md kept in whitelist so old cloud files get removed');
ok(!CS.isManagedFileName('我的笔记.md') && !CS.isManagedFileName('2026-1-2.md') && !CS.isManagedFileName('notes.txt'), 'non-target files NOT managed');

const now = new Date(2026, 11, 25, 12, 0, 0).getTime();
const pad = (n) => String(n).padStart(2, '0');
const dkey = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
function at(dayOffset, h, m) { const d = new Date(now); d.setHours(h, m, 0, 0); return d.getTime() + dayOffset * 86400000; }

const todos = [
  { id: 1, title: '数学分析复习', detail: '第 5 章\n积分部分', due: at(0, 14, 0), endTs: at(0, 15, 30), remind: true, notifyId: [123], done: false, createdAt: now - 50000, srcs: [{ text: 'SECRET_SOURCE_DATA' }] },
  { id: 2, title: '数学分析 B1', detail: '3C103 郑业龙', due: at(0, 8, 0), endTs: at(0, 9, 35), remind: false, done: false, courseKey: '课|k1', weekNo: 17, createdAt: now - 90000 },
  { id: 3, title: '昨天逾期未标记的普通事项', detail: '', due: at(-1, 10, 0), remind: false, done: false, createdAt: now - 200000 },
  { id: 4, title: '过期但未手动标记的课程仍留未开始', detail: '', due: at(-1, 9, 0), remind: false, done: false, courseKey: 'old|k' },
  { id: 5, title: '明天交作业', detail: '', due: at(1, 9, 0), remind: true, done: false, createdAt: now - 10000 },
  { id: 6, title: '无时间的未开始待办', detail: '', due: null, remind: false, done: false, createdAt: now - 60000 },
  { id: 7, title: '今天已完成的事项', detail: '', due: at(0, 7, 0), done: true, doneAt: now - 300000, createdAt: now - 800000 },
  { id: 8, title: '今天手动标未完成的任务', detail: '', due: at(0, 20, 0), unfinishedMarked: true, done: false, createdAt: now - 70000 },
  { id: 9, title: '无时间手动标未完成的任务', detail: '', due: null, unfinishedMarked: true, done: false, createdAt: now - 65000 },
  { id: 10, title: '无时间已完成的事项', detail: '', due: null, done: true, createdAt: now - 64000 },
  { id: 11, title: '今天另一未完成较早18点', detail: '', due: at(0, 18, 0), unfinishedMarked: true, done: false, createdAt: now - 71000 },
  { id: 12, title: '今天另一已完成更早6点半', detail: '', due: at(0, 6, 30), done: true, doneAt: now - 400000, createdAt: now - 90000 }
];

const files = CS.renderMarkdownFiles(todos, now);
const todayName = dkey(now) + '.md';
const yestName = dkey(now - 86400000) + '.md';
const tomName = dkey(now + 86400000) + '.md';

ok(Object.keys(files).length === 4, '4 files (yesterday, today, tomorrow + 未安排时间.md), got: ' + Object.keys(files).join(','));
ok(!('已完成.md' in files) && !('未完成.md' in files), 'must NOT generate standalone 已完成.md / 未完成.md');

function sectionRange(md, startMark, endMark) {
  const i = md.indexOf(startMark);
  const j = endMark ? md.indexOf(endMark, i + startMark.length) : md.length;
  return i >= 0 ? md.slice(i, j < 0 ? md.length : j) : '';
}

const todayMd = files[todayName];
const secU = sectionRange(todayMd, '## 未开始', '## 未完成');
const secUF = sectionRange(todayMd, '## 未完成', '## 已完成');
const secD = sectionRange(todayMd, '## 已完成', null);

ok(secU.includes('数学分析复习') && secU.includes('数学分析 B1'), 'today 未开始 section holds unstarted items');
ok(secU.indexOf('数学分析 B1') < secU.indexOf('数学分析复习'), 'within section sorted by due ascending');
ok(secUF.includes('今天手动标未完成的任务') && !secUF.includes('数学分析复习'), 'today 未完成 section holds manually marked unfinished only');
ok(secD.includes('今天已完成的事项') && !secD.includes('今天手动标未完成的任务'), 'today 已完成 section holds done items');
ok(secUF.indexOf('今天手动标未完成的任务') < secUF.indexOf('今天另一未完成较早18点'), '未完成 section sorted descending (20:00 before 18:00)');
ok(secD.indexOf('今天已完成的事项') < secD.indexOf('今天另一已完成更早6点半'), '已完成 section sorted descending (07:00 before 06:30)');
ok(!todayMd.includes('SECRET_SOURCE_DATA'), 'srcs raw must not leak');

const yMd = files[yestName];
const yU = sectionRange(yMd, '## 未开始', '## 未完成');
ok(yU.includes('昨天逾期未标记的普通事项') && yU.includes('已过时，仍在未开始'), 'overdue unmarked item stays in 未开始 section');
ok(yU.includes('过期但未手动标记的课程仍留未开始'), 'overdue course unmarked stays in 未开始 too');
ok(sectionRange(yMd, '## 未完成', '## 已完成').includes('（无）'), 'empty section explicitly shows （无）');

const uMd = files['未安排时间.md'];
ok(sectionRange(uMd, '## 未开始', '## 未完成').includes('无时间的未开始待办'), 'undated unstarted in 未安排时间 未开始 section');
ok(sectionRange(uMd, '## 未完成', '## 已完成').includes('无时间手动标未完成的任务'), 'undated manual-unfinished in 未完成 section');
ok(sectionRange(uMd, '## 已完成', null).includes('无时间已完成的事项'), 'undated done in 已完成 section');

ok(Object.keys(CS.renderMarkdownFiles([], now)).length === 0, 'empty todos -> zero files (cleans all managed md on cloud)');

// 全部完成的一天：仍然生成当天 md，只有 已完成 块里有内容
const onlyDone = CS.renderMarkdownFiles([{ id: 99, title: '唯一已完成项', due: at(0, 9, 0), done: true, doneAt: now }], now);
ok(todayName in onlyDone, 'day with done items still has its daily md');
ok(sectionRange(onlyDone[todayName], '## 已完成', null).includes('唯一已完成项'), 'done item in daily md 已完成 block');
ok(!Object.prototype.hasOwnProperty.call(onlyDone, '已完成.md'), 'still no standalone 已完成.md');

console.log('PASS initial ' + pass + ' markdown structure assertions');

// 3. 自动同步触发回归（无 window.store 环境）
(async function testAutoSyncTrigger() {
  const lsMap = {};
  global.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null),
    setItem: (k, v) => { lsMap[k] = String(v); },
    removeItem: (k) => { delete lsMap[k]; }
  };
  localStorage.setItem('cloudSyncToken', 'abcdef0123456789abcdef0123456789abcdef01');

  let items = [
    { id: 1, title: '自动同步测试项', detail: '原始备注', due: now + 3600000, remind: false, done: false, createdAt: now }
  ];
  global.getTodos = () => items;
  global.window = { addEventListener: function () {} };

  const fakeCloud = {};
  let fakeClock = 1000;
  const uploadLog = [];
  CS.setTransport({
    async http(o) {
      const uObj = new URL(o.url);
      if (uObj.pathname.endsWith('/upload-link/')) return { status: 200, body: JSON.stringify('https://fake-upload.local/link') };
      if (uObj.pathname.endsWith('/api2/repos/')) return { status: 200, body: JSON.stringify([{ id: 'repo1', name: '日程同步' }]) };
      if (o.method === 'DELETE') {
        const m = o.url.match(/\/file\/\?p=(.+)$/);
        delete fakeCloud[decodeURIComponent(m[1]).replace(/^\//, '')];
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
  assert(uploadLog.length === 1 && Object.keys(fakeCloud).length === 1, 'auto initial upload 1 daily md, got ' + JSON.stringify(uploadLog));
  assert(JSON.parse(localStorage.getItem('cloudSyncMdConfig')).enabled === true, 'enabled persists');

  // 模拟手动标记为「未完成」→ 自动上传到当天 md 的未完成块，且无需手动点同步
  uploadLog.length = 0;
  items = [Object.assign({}, items[0], { unfinishedMarked: true })];
  CS.onTodosSaved();
  await new Promise(r => setTimeout(r, 2500));
  assert(uploadLog.length === 1, 'marking unfinished auto uploads 1 file, got ' + JSON.stringify(uploadLog));
  const cloudContent = Object.values(fakeCloud)[0].content;
  assert(sectionRange(cloudContent, '## 未完成', '## 已完成').includes('自动同步测试项'), 'auto-synced md moves item to 未完成 block');

  uploadLog.length = 0;
  CS.onTodosSaved();
  await new Promise(r => setTimeout(r, 2500));
  assert(uploadLog.length === 0, 'unchanged auto sync uploads 0 files');

  delete global.localStorage; delete global.getTodos; delete global.window;
  console.log('PASS auto-sync trigger & 3-section sync regression test');
})().catch(e => { console.error('AUTO SYNC TEST FAILED:', e); process.exit(1); });
