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
ok(CS.isManagedFileName('未安排时间.md') && CS.isManagedFileName('已完成.md'), 'special md should be managed');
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
ok(Object.keys(files).length === 5, 'exact 5 files, got: ' + Object.keys(files).join(','));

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

console.log('PASS all ' + pass + ' assertions (cloud-md-test.js)');
