/* course-ustc.js 页面就绪判定与重试回归测试（Node 虚拟 DOM，不访问网络） */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const scriptSrc = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'course-ustc.js'), 'utf8');

function runScenario({ hostname, pathname, html, itemValues, semSelectValue, startDate, preLastResult }) {
  let intervalFn = null, cleared = false;
  const fetchedUrls = [];
  const sandbox = {
    console,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: (fn) => { intervalFn = fn; cleared = false; return 99; },
    clearInterval: () => { cleared = true; },
    location: { hostname, pathname, href: 'https://' + hostname + pathname },
    __aitodoUstcCfg: { week1Sunday: '2026-08-30', totalWeeks: 20 },
    __aitodoLastResult: preLastResult || null,
    fetch: (url) => {
      fetchedUrls.push(url);
      return Promise.resolve({
        status: 200,
        json: () => Promise.resolve({
          studentTableVm: {
            id: 518547,
            activities: [
              { courseName: '数学分析(B1)', courseCode: 'MATH1006', weekday: 1, startUnit: 3, endUnit: 4, weeksArray: [2,3,4,5], room: '3C103', teachers: ['郑业龙'] },
              { courseName: '计算机程序设计', courseCode: 'CS1003', weekday: 2, startUnit: 1, endUnit: 2, weeksArray: [2,3,4], room: '3A112', teachers: ['凌强'] }
            ]
          }
        })
      });
    }
  };
  const mkItem = (v) => ({ dataset: { value: v }, textContent: v === 'all' ? '全部周次' : '2026年秋季学期' });
  const doc = {
    hostname,
    documentElement: { innerHTML: html || '' },
    getElementById: (id) => {
      if (id === 'startDate') return startDate ? { textContent: startDate } : null;
      if (id === 'allSemesters') return semSelectValue !== undefined ? { value: semSelectValue } : null;
      return null;
    },
    getElementsByClassName: (cls) => cls === 'item' ? (itemValues || []).map(mkItem) : [],
    querySelector: () => null
  };
  sandbox.document = doc;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(scriptSrc, sandbox);
  if (preLastResult !== undefined) sandbox.__aitodoLastResult = preLastResult;
  sandbox.__aitodoUstcStart();
  for (let i = 0; i < 10 && intervalFn && !cleared; i++) intervalFn();
  return new Promise(resolve => setTimeout(() => {
    resolve({
      fetchedUrls,
      lastResult: sandbox.__aitodoLastResult ? JSON.parse(sandbox.__aitodoLastResult) : null,
      timerCleared: cleared,
      reset: () => { sandbox.__aitodoUstcReset(); sandbox.__aitodoUstcStart(); for (let i=0;i<10 && intervalFn && !cleared;i++) intervalFn(); }
    });
  }, 30));
}

(async () => {
  const landingHtml = '<script>$(function () { var studentId = 518547; var currentURI = \'/for-std/course-table/info/518547\'; });</script>';
  // 1. 总览页：URL 末段 course-table 无数字，能从 select 和 studentId 拼出接口
  let r1 = await runScenario({ hostname: 'jw.ustc.edu.cn', pathname: '/for-std/course-table', html: landingHtml, semSelectValue: '461', itemValues: ['461', 'all'], startDate: '2026-08-30' });
  assert.strictEqual(r1.fetchedUrls[0], '/for-std/course-table/semester/461/print-data/518547', 'landing page direct fetch URL');
  assert(r1.lastResult && r1.lastResult.ok === true && r1.lastResult.courses.length >= 2, 'landing page parsed courses ok');
  assert(r1.timerCleared, 'poll timer stops after send');

  // 2. .item 第一个是周次 'all' 且没有 select 时，不能拿 'all' 当学期 ID
  let r2 = await runScenario({ hostname: 'jw.ustc.edu.cn', pathname: '/for-std/course-table', html: landingHtml, itemValues: ['all', '461'], startDate: '2026-08-30' });
  assert.strictEqual(r2.fetchedUrls[0], '/for-std/course-table/semester/461/print-data/518547', 'skips non-numeric week .item when selecting semId');

  // 3. 旧详情页 /info/{id} 路径兼容
  let r3 = await runScenario({ hostname: 'jw.ustc.edu.cn', pathname: '/for-std/course-table/info/518547', html: '', semSelectValue: '461', itemValues: ['461'], startDate: '2026-08-30' });
  assert.strictEqual(r3.fetchedUrls[0], '/for-std/course-table/semester/461/print-data/518547', 'legacy /info/{id} URL still works');

  // 4. 重试不被旧 __aitodoLastResult 卡死：预置失败 JSON，reset 后应清空并重新 fetch
  let r4 = await runScenario({ hostname: 'jw.ustc.edu.cn', pathname: '/for-std/course-table', html: landingHtml, semSelectValue: '461', startDate: '2026-08-30', preLastResult: '{"ok":false,"error":"old failure"}' });
  assert(r4.lastResult && r4.lastResult.ok === true, 'pre-existing stale __aitodoLastResult must not block new fetch');

  // 5. 非教务页面（SSO）不抓
  let r5 = await runScenario({ hostname: 'id.ustc.edu.cn', pathname: '/cas/login', html: '', itemValues: [] });
  assert.strictEqual(r5.fetchedUrls.length, 0, 'must not fetch on SSO login page');

  console.log('PASS all 5 course-ustc.js scenarios (tools/course-ustc-script-test.js)');
})().catch(e => { console.error('course-ustc-script-test FAILED:', e); process.exit(1); });
