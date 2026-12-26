/* 手机布局和交互回归。使用临时 Chromium 上下文，只允许读取本项目 www/。
   npm run test:ui  可用 CHROME_PATH 指定 Chrome 或 Edge。 */
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const www = path.resolve(__dirname, '../www');
const origin = 'https://schedule.test';
const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find(file => file && fs.existsSync(file));
const now = new Date('2026-12-21T10:13:00+08:00');
let count = 0;
function check(condition, description) {
  assert.ok(condition, description);
  count++;
  console.log('✓ ' + description);
}

async function run() {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const context = await browser.newContext({
      isMobile: true, hasTouch: true, viewport: { width: 393, height: 852 },
      locale: 'zh-CN', timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce'
    });
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    const errors = [], external = [];
    page.on('pageerror', e => errors.push(e.message));
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        external.push(url.origin);
        return route.abort();
      }
      const file = path.resolve(www, '.' + url.pathname);
      if (!file.startsWith(www + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
      return route.fulfill({path: file});
    });
    await page.clock.setFixedTime(now);
    await page.goto(origin + '/index.html');
    const tap = sel => page.locator(sel).first().tap();
    const visible = sel => page.locator(sel).first().isVisible();
    const text = sel => page.locator(sel).first().innerText();
    const data = () => page.evaluate(() => getTodos());
    const tab = key => tap('[data-page="page-' + key + '"]');
    const bucket = key => tap('[data-stab="' + key + '"]');
    const detail = key => tap('#dBucketSeg [data-b="' + key + '"]');
    const overlap = () => page.evaluate(() => {
      const active = document.querySelector('.mask:not([hidden]) .sheet-content, .page.active');
      const overflow = [...document.querySelectorAll('.page.active .content, .mask:not([hidden]) .sheet-content')]
        .some(el => el.scrollWidth > el.clientWidth + 1);
      const bounds = [...document.querySelectorAll('.tab, .page.active .header button, .mask:not([hidden]) .sheet-header button')]
        .map(el => el.getBoundingClientRect()).filter(r => r.width);
      return active.scrollWidth > innerWidth + 1 || overflow || bounds.some(r => r.left < -1 || r.right > innerWidth + 1);
    });
    const backgrounds = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor,
      ...Array.from(document.querySelectorAll('.page'), p => getComputedStyle(p).backgroundColor)]);
    check(backgrounds.every(c => c === 'rgb(255, 255, 255)'), '五个主页均为纯白');
    check(await visible('#scheduleEmpty') && !(await visible('#scheduleList .event')), '首次启动只有一个空状态');
    check(await page.evaluate(() => !window.pdfjsLib && !window.mammoth), '启动不加载两套文档引擎');
    await page.evaluate(() => {
      window.pendingIds = new Set();
      _lnPlugin = {
        checkPermissions: async () => ({ display:'granted' }),
        schedule: async ({ notifications }) => {
          await new Promise(ok => setTimeout(ok, 20));
          notifications.forEach(n => pendingIds.add(n.id));
        },
        cancel: async ({ notifications }) => notifications.forEach(n => pendingIds.delete(n.id))
      };
      store.set('settings', { todayBarEnabled:false });
    });

    await tap('#newSchedule');
    check(await page.evaluate(() => document.activeElement.id === 'dTitle'), '新建立即聚焦标题');
    await page.fill('#dTitle', '模拟课题讨论');
    await page.dispatchEvent('#dTitle','keydown',{key:'Enter', isComposing:true});
    check((await data()).length === 0, '中文输入法选词回车不会提前保存');
    await tap('[data-hour="9"]');
    await tap('#dSave');
    await page.waitForFunction(() => !reminderJobs.size);
    check((await data())[0].notifyId.length === 2 && await page.evaluate(() => pendingIds.size === 2), '新建带时间日程会安排两次提醒');
    await tap('.chk');
    await page.waitForFunction(() => !reminderJobs.size);
    check((await data())[0].done && await page.evaluate(() => !pendingIds.size), '一键完成并取消提醒');
    await tap('#toast button');
    await page.waitForFunction(() => !reminderJobs.size);
    check(!(await data())[0].done && await page.evaluate(() => pendingIds.size === 2), '撤销回到原栏目并恢复提醒');

    await tap('.event-main');
    await page.fill('#dDetail', '记得带上 <草图>');
    await detail('unfinished');
    check(!(await data())[0].unfinishedMarked, '保存之前不改动原日程');
    await tap('#dSave');
    await bucket('unfinished');
    check((await text('.meta')).includes('<草图>'), '更改状态与备注可一次保存，特殊字符按文字显示');
    await tap('.event-main');
    await tap('#clearDue');
    await tap('#dSave');
    await page.waitForFunction(() => !reminderJobs.size);
    check(!(await data())[0].due && !(await data())[0].notifyId, '清空时间后没有残留提醒');
    await bucket('done');
    await tap('#newSchedule');
    await page.fill('#dTitle', '从已完成页新建');
    await page.press('#dTitle', 'Enter');
    check(await visible('.found') && (await text('.found .title')) === '从已完成页新建', '跨栏回车新增后定位新事项');
    await tap('#btnSearch');
    await page.fill('#scheduleSearch', '草图');
    check(await text('#cntUnfinished') === '1' && await text('#cntUnstarted') === '0', '搜索同时更新各状态的计数');
    await bucket('unfinished');
    check((await text('.title')) === '模拟课题讨论', '搜索可命中备注');
    await tap('#closeSearch');
    await tap('#btnCalendar');
    await tap('#nextMonth');
    check((await text('#monthTitle')).includes('2027年1月'), '月历翻页跨年');
    await tap('#noDate');
    check(await visible('#clearDate') && await visible('.event'), '从日历筛选未定时事项');
    await tap('#clearDate');
    await tap('#btnCalendar');
    await tap('#todayFilter');
    await tap('#newSchedule');
    check(await page.inputValue('#dDue') === '2026-12-21T11:00', '筛选今天后新建预填下一整点');
    await tap('#detailClose');
    await tab('input');
    await tap('#newSchedule');
    check(!await page.inputValue('#dDue'), '其他页新建不沿用日程页日期筛选');
    await tap('#detailClose');
    await tab('schedule');
    await tap('#clearDate');
    await tap('.event-main');
    page.once('dialog', d => d.dismiss());
    await tap('#dDelete');
    check(await visible('#detailMask') && (await data()).length === 2, '取消删除时保留原日程和弹层');
    page.once('dialog', d => d.accept());
    await tap('#dDelete');
    check(!(await visible('#detailMask')) && (await data()).length === 1, '确认后仅删目标日程');
    await bucket('unstarted');

    // 真触摸序列可覆盖子节点隐式捕获转给父节点的情形。
    const cdp = await context.newCDPSession(page);
    async function drag(dx, dy, cancel = false) {
      const r = await page.locator('.event-main .title').first().boundingBox();
      const x = Math.round(r.x + r.width/2), y = Math.round(r.y + r.height/2);
      const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
      await touch('touchStart',[{x,y}]);
      for (let i=1;i<=6;i++) await touch('touchMove',[{x:x+dx*i/6,y:y+dy*i/6}]);
      await touch(cancel ? 'touchCancel' : 'touchEnd',[]);
    }
    await drag(-120, 2, true);
    check(!(await data())[0].done, '触控取消不会提交横划');
    await drag(33, 1);
    check(!(await data())[0].done && !(await visible('#detailMask')), '短横划回弹且不误开详情');
    await drag(122, 2);
    await page.waitForFunction(() => getTodos()[0].done);
    check((await data())[0].done, '触摸标题向右滑完成');
    await bucket('done');
    check(await visible('.event-main'), '横划后无需等待即可切换栏目');
    await drag(-122, 0);
    await page.waitForFunction(() => !getTodos()[0].done);
    check(!(await data())[0].done && (await data())[0].unfinishedMarked, '已完成项向左滑恢复到未完成');
    await tap('#toast button');
    check((await data())[0].done, '撤销恢复可回到已完成');
    await tap('#newSchedule');
    check(!await visible('#toast'), '打开编辑器后旧提示不遮挡内容');
    await page.fill('#dTitle','还没保存');
    page.once('dialog',d => d.dismiss());
    await page.keyboard.press('Escape');
    check(await visible('#detailMask') && await page.inputValue('#dTitle') === '还没保存', '可取消放弃草稿');
    page.once('dialog',d => d.accept());
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      store.set('courseSettings', {showInSchedule:false});
      store.set('todos', [...getTodos(), {id:99,title:'隐藏课程',courseKey:'c',done:true}]);
      renderSchedule();
    });
    page.once('dialog',d => d.accept());
    await tap('#btnClearDone');
    check((await data()).length === 1 && (await data())[0].id === 99, '清理列表不会删除隐藏的课程');
    await page.evaluate(() => store.set('courseSettings', {showInSchedule:true}));

    await page.evaluate(() => {
      const list = Array.from({length: 420}, (_,i) => ({
        id: i+1, title: '待办 ' + i, due: Date.now() + (i-1) * 3600000,
        done: i>=280, unfinishedMarked:i>=140 && i<280, createdAt:Date.now() - i*60000
      }));
      store.set('todos',list);
      setSchTab('unstarted');
      renderSchedule({limit:36});
    });
    check(await page.locator('.event').count() === 36 && (await text('#cntDone')) === '140', '420 项只渲染首批 36 行，所有栏的统计正确');
    check(await visible('.overdue') && (await text('.title')) === '待办 0', '过时仍原位显示');
    await page.evaluate(() => { scrollArea.scrollTop = 660; });
    check(await page.evaluate(() => Math.abs(document.querySelector('.date-head').getBoundingClientRect().top -
      scrollArea.getBoundingClientRect().top) < 1), '长列表在滚动时保留当前日期');
    await bucket('done');
    check(await text('.title') === '待办 419', '已完成按时间倒序');
    await bucket('unfinished');
    check(await text('.title') === '待办 279', '未完成按时间倒序');
    await bucket('unstarted');
    check(await page.evaluate(() => Math.abs(scrollArea.scrollTop - 660) < 2), '切换栏目后恢复滚动位置');
    await page.evaluate(() => { scrollArea.scrollTop = 0; });
    await drag(24,-93);
    check((await data()).filter(t=>t.done).length === 140, '斜向滚动不会误完成');
    await page.evaluate(() => { scrollArea.scrollTop = scrollArea.scrollHeight; });
    await page.waitForFunction(() => rendered > 36);
    check(await page.locator('.event').count() > 36, '滚到列表底部继续加载');
    check(await page.evaluate(() => {
      const days = Array.from(agenda.querySelectorAll('.agenda-day'), el => el.dataset.day);
      return new Set(days).size === days.length && days.length === agenda.querySelectorAll('.date-head').length;
    }), '跨批次不重复日期标题');

    await tab('input');
    await page.setInputFiles('#fileDoc',{name:'模拟通知.txt', mimeType:'text/plain', buffer:Buffer.from('会议资料')});
    check((await text('.attach-item')).includes('模拟通知.txt'), '本地文本附件可选取');
    await page.evaluate(() => {
      store.set('settings', {apiKey:'test-only',todayBarEnabled:false});
      window.callAI = async (_,opts) => opts.tools ? { content:'本周有两节讨论课。' } : {
        content:JSON.stringify({todos:[
          {title:'记录会议安排',detail:'教室 201',due:'2026-12-22 16:00',remind:true},
          {title:'会后整理笔记'}
        ]})
      };
    });
    await tap('#btnParse');
    await page.locator('.result-item').first().waitFor();
    check(await page.locator('.result-item').count() === 2, '模拟解析多条日程');
    await tap('.edit-item');
    await page.fill('#dTitle','编辑后的会议');
    await tap('#dSave');
    await page.fill('#inputText','等待时输入的下一条通知');
    await page.evaluate(() => {
      window.previousSet = store.set;
      store.set = (key,v) => { if (key === 'todos') throw new Error('full'); previousSet(key,v); };
    });
    await tap('#btnSaveResult');
    check(await visible('#parseResult') && (await data()).length === 420 &&
      await page.evaluate(() => !reminderJobs.size), '本地存储失败时保留解析草稿，不提前排提醒');
    await page.evaluate(() => {
      store.set = previousSet;
      const schedule = _lnPlugin.schedule;
      const gate = new Promise(resolve => { window.resumeReminders = resolve; });
      _lnPlugin.schedule = args => gate.then(() => schedule(args));
    });
    await tap('#btnSaveResult');
    await page.locator('.found').waitFor();
    check(await text('.found .title') === '编辑后的会议', '解析结果编辑后保存并定位');
    check(await page.inputValue('#inputText') === '等待时输入的下一条通知', '保存解析结果时不清除后来输入的内容');
    await page.evaluate(() => {
      const todos = getTodos();
      persistItem(todos, null, {id:nextTodoId(todos),title:'并行手动保存',done:false});
      resumeReminders();
    });
    await page.waitForFunction(() => !reminderJobs.size);
    check((await data()).length === 423 && (await data()).some(t => t.title === '并行手动保存') &&
      (await data()).find(t => t.title === '编辑后的会议').notifyId.length === 2, '原生提醒返回时不覆盖期间新增的日程');
    await tap('.found .event-main');
    await tap('#dSrcView');
    check((await text('#srcBody')).includes('会议资料') && !(await text('#srcBody')).includes('下一条通知'), '附件原文以提交时为准');
    await page.keyboard.press('Escape');
    check(await visible('#detailMask') && !await visible('#srcMask'), '返回只关最上层');
    await tap('#detailClose');

    const chatTasks = await page.evaluate(async () => {
      const add = async (due,detail) => JSON.parse(await CHAT_ACTIONS.add_todo({title:'组会',due,detail}));
      const t1 = await add('2026-12-24 10:00','A');
      const t2 = await add('2026-12-25 10:00','B');
      const t3 = await add('2026-12-24 14:00','C');
      await CHAT_ACTIONS.update_todo({id:t2.id,new_title:'组会二'});
      await CHAT_ACTIONS.complete_todo({id:t2.id});
      await CHAT_ACTIONS.reopen_todo({id:t2.id});
      await Promise.all([...reminderJobs.values()]);
      return [t1.id !== t2.id && t1.id === t3.id && t3.merged,
        getTodos().find(t => t.id === t1.id), getTodos().find(t => t.id === t2.id)];
    });
    check(chatTasks[0] && chatTasks[1].detail === 'A\nC', '跨日同名保留，同日同名合并');
    check(chatTasks[2].title === '组会二' && chatTasks[2].notifyId?.length === 2 && chatTasks[2].unfinishedMarked,
      '快速连续修改、完成和恢复后提醒与状态一致');

    await tab('coursetable');
    check(await visible('#ctEmpty') && !await visible('#ctWeekBar'), '空课表只显示有效入口');
    await page.evaluate(() => {
      store.set('courseList',[{name:'研讨课',weekday:1,startSlot:5,endSlot:6,
        location:'一教 201',customTime:'11:30-13:30',weeks:[16,17,19]}]);
      CourseSync.renderCourseTable(true);
    });
    await tap('.ct-block');
    check((await text('#cdBody')).includes('11:30-13:30') && (await text('#cdBody')).includes('16-17,19'), '详情保留自定义时间和非连续教学周');
    await page.keyboard.press('Escape');
    await tap('#ctAll');
    await tap('#ctNow');
    check((await page.getAttribute('#ctAll','aria-pressed')) === 'false', '从全部课程返回本周清除选中状态');
    await tab('chat');
    await tap('.suggestion');
    check(await page.inputValue('#chatInput') !== '' && !await visible('.msg.user'), '示例只填入输入框，不自动发送');
    await tap('#btnChatSend');
    await page.locator('.msg.ai').waitFor();
    check(await text('.msg.ai') === '本周有两节讨论课。', '发送并显示模拟回复');
    for (const [width,height] of [[320,640],[393,852],[430,932],[844,390]]) {
      await page.setViewportSize({width,height});
      for (const key of ['schedule','input','coursetable','chat','settings']) {
        await tab(key);
        assert.ok(!await overlap(), key + ' 超出 ' + width + 'px');
        if (key === 'chat') {
          assert.ok(await page.evaluate(() => document.querySelector('.chat-input-row').getBoundingClientRect().bottom <=
            document.querySelector('.bottom-dock').getBoundingClientRect().top), '聊天输入栏被遮挡');
        }
      }
      for (const sub of ['ai','course','cloud','notify','guide','data']) {
        await tap('.set-link[data-sub="' + sub + '"]');
        assert.ok(!await overlap(), sub + ' 超出 ' + width + 'px');
        await tap('#subBack');
      }
      await tap('#newSchedule');
      assert.ok(!await overlap(), '新建超出 ' + width + 'px');
      await tap('#detailClose');
      check(true, width + ' × ' + height + ' 主页、设置子页、新建和聊天输入栏布局');
    }
    check(!errors.length, '无界面脚本异常 ' + errors.join(' / '));
    check(!external.length, '未请求真实服务 ' + external.join(', '));
    console.log('通过 ' + count + ' 项界面检查');
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
