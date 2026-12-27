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
    check(await page.evaluate(() => [...document.querySelectorAll('body, .page, .header')]
      .every(el => getComputedStyle(el).backgroundImage === 'none' &&
        getComputedStyle(el, '::before').backgroundImage === 'none' &&
        getComputedStyle(el, '::after').backgroundImage === 'none')), '白底没有装饰图层');
    check(await visible('#scheduleEmpty') && !(await visible('#scheduleList .event')), '首次启动只有一个空状态');
    check(await page.evaluate(() => !launchMotion.prepare(innerWidth/2, innerHeight/2, 192, innerWidth)
      && !document.querySelector('.launching, .launch-arc')), '减少动态效果时跳过启动动画');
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
      document.querySelector('#page-schedule .header').getBoundingClientRect().bottom) < 1), '日程从玻璃控件下方滚过时，当前日期固定在工具栏下方');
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

    // 控件内的拖动和日程行横划使用独立手势。拖过多项只提交最后一个。
    async function scrub(selector, from, to, cancel = false) {
      const buttons = page.locator(selector + ' button');
      const start = await buttons.nth(from).boundingBox();
      const end = await buttons.nth(to).boundingBox();
      const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      const point = t => ({ x: start.x + start.width/2 + (end.x - start.x)*t, y: start.y + start.height/2 });
      const appearance = b => {
        const s = getComputedStyle(b);
        return [s.transform, s.color, s.fontWeight, s.opacity];
      };
      const middle = buttons.nth((from + to) / 2);
      const crossMiddle = Math.abs(to - from) > 1 && (from + to) % 2 === 0;
      const before = crossMiddle && await middle.evaluate(appearance);
      const waitAt = index => page.waitForFunction(([sel, i]) => {
        const bar = document.querySelector(sel);
        return bar.classList.contains('tracking') && Math.abs(parseFloat(bar.style.getPropertyValue('--preview')) - i) < .05;
      }, [selector, index]);
      await touch('touchStart', [point(0)]);
      for (let i = 1; i <= 8; i++) {
        await touch('touchMove', [point(i/8)]);
        if (i === 4 && crossMiddle) {
          await waitAt((from + to) / 2);
          assert.deepEqual(await middle.evaluate(appearance), before, selector + ' 经过中间项时不放大、不变色');
        }
      }
      await waitAt(to);
      const pending = await buttons.nth(to).evaluate(b => !b.matches('.active, .cur'));
      await touch(cancel ? 'touchCancel' : 'touchEnd', []);
      return pending && await page.locator('.glass.tracking, .glass.touching, .glass .pressed').count() === 0;
    }
    await tab('schedule');
    await bucket('unstarted');
    // 录屏中的触点位于「AI 助手」左上方，落在导航的上内边距里。
    const dock = await page.locator('.tabbar').boundingBox();
    const edge = { x: dock.x + dock.width * .626, y: dock.y + dock.height * .074 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [edge] });
    check(await page.locator('.tabbar').evaluate(el => el.style.getPropertyValue('--preview') === '3') &&
      await visible('#page-schedule'), '底栏边缘按下时滑块预览对应位置');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    check(await visible('#page-chat') && !await visible('#detailMask'), '松开上边缘进入 AI 助手，不误触加号');
    await page.touchscreen.tap(dock.x + dock.width - 2, dock.y + dock.height/2);
    check(await visible('#page-settings'), '底栏右端圆弧可点击');
    await page.touchscreen.tap(dock.x + 2, dock.y + dock.height/2);
    check(await visible('#page-schedule'), '底栏左端圆弧可点击');
    const status = await page.locator('#schTabs').boundingBox();
    await page.touchscreen.tap(status.x + status.width/2, status.y + status.height - 2);
    check(await page.getAttribute('[data-stab="unfinished"]', 'aria-pressed') === 'true', '顶栏底边也能切换状态');
    await bucket('unstarted');
    // 模拟 Android 识别长按后不再补发 click。按住只预览，松手就应切到目标栏。
    for (const [sel, index, label] of [['.tabbar', 4, '底栏'], ['#schTabs', 2, '顶栏']]) {
      const rail = page.locator(sel), dest = rail.locator('button').nth(index);
      const box = await dest.boundingBox();
      await dest.evaluate(b => {
        b.dataset.releases = '0';
        b.addEventListener('click', () => b.dataset.releases = String(+b.dataset.releases + 1));
        b.addEventListener('touchend', e => e.preventDefault(), { once: true, passive: false });
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart',
        touchPoints: [{ x: box.x + box.width/2, y: box.y + box.height/2 }] });
      await page.waitForTimeout(740);
      const held = await dest.evaluate(b => b.matches('.pressed:not(.active)'));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const released = await dest.evaluate(b => b.matches('.active') && !b.parentElement.style.getPropertyValue('--preview'));
      await page.waitForTimeout(480);
      check(held && released && await dest.evaluate(b => b.matches('.active') && b.dataset.releases === '1'),
        label + '长按后没有系统 click 仍立即切换一次，且不退回原位');
      await rail.locator('button').first().tap();
      await dest.tap();
      check(await dest.getAttribute('data-releases') === '2', label + '正常轻点不会触发两次');
      await rail.locator('button').first().tap();
    }
    check(await scrub('.tabbar', 0, 3, true) && await visible('#page-schedule'),
      '底栏滑动只预览，系统取消后停在原页');
    check(await scrub('.tabbar', 0, 4) && await visible('#page-settings') &&
      await page.getAttribute('.tab[aria-current="page"]', 'data-page') === 'page-settings',
      '底栏拖过多个图标后松手选中末项');
    await page.locator('.tab[data-page="page-schedule"]').press('Enter');
    check(await visible('#page-schedule'), '键盘也能切换玻璃控件');
    check(await scrub('#schTabs', 0, 2) && await page.getAttribute('[data-stab="done"]', 'aria-pressed') === 'true',
      '拖动状态栏与按钮点击选择同一栏目');
    await tap('.event-main');
    check(await scrub('#dBucketSeg', 2, 1, true) && await page.getAttribute('[data-b="done"]', 'aria-pressed') === 'true',
      '详情中取消拖动不会改动草稿');
    await tap('#detailClose');
    await bucket('unstarted');
    // 鼠标使用浏览器 click，允许松开与 click 之间多帧绘制。
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    for (const selector of ['#schTabs', '.tabbar']) {
      const bar = page.locator(selector);
      const result = await bar.evaluate(async el => {
        const buttons = el.querySelectorAll('button');
        const last = buttons.length - 1, target = buttons[last];
        const box = target.getBoundingClientRect();
        const send = type => target.dispatchEvent(new PointerEvent(type, {
          bubbles: true, isPrimary: true, pointerId: 17, pointerType: 'mouse', button: 0,
          clientX: box.left + box.width/2, clientY: box.top + box.height/2
        }));
        const thumb = getComputedStyle(el, '::before');
        const plate = getComputedStyle(el.querySelector('.glass-plate'));
        const label = getComputedStyle(target);
        const stacked = +plate.zIndex < +label.zIndex && +label.zIndex < +thumb.zIndex &&
          plate.pointerEvents === 'none' && thumb.pointerEvents === 'none' &&
          getComputedStyle(el).backdropFilter === 'none' && plate.backdropFilter.includes('#lens-');
        const field = document.querySelector(el.style.getPropertyValue('--lift').slice(4,-1))
          .querySelector('feDisplacementMap');
        const initial = new DOMMatrixReadOnly(thumb.transform).m22;
        const filter = thumb.backdropFilter;
        const path = [];
        const frames = async ms => {
          const start = performance.now();
          do {
            await new Promise(requestAnimationFrame);
            path.push(parseFloat(thumb.translate) / 100);
          } while (performance.now() - start < ms);
        };
        send('pointerdown');
        await frames(70);
        const lifted = new DOMMatrixReadOnly(thumb.transform).m22 > initial && thumb.backdropFilter === filter;
        const refracting = field.scale.baseVal > 0 && label.transform === 'none';
        send('pointerup');
        await frames(75);
        const pending = el.style.getPropertyValue('--preview') === String(last) && !target.matches('.active');
        target.click();
        await frames(340);
        const forward = path.every((v, i) => !i || v >= path[i-1] - .001);
        const settled = Math.abs(path.at(-1) - last) < .001 && !el.style.getPropertyValue('--preview') &&
          target.matches('.active') && thumb.backdropFilter === filter;
        return { lifted, pending, forward, settled, stacked, refracting, neutral: field.scale.baseVal === 0 };
      });
      const name = selector === '#schTabs' ? '顶栏' : '底栏';
      check(result.lifted && result.pending, name + '按下时玻璃放大，松手后保持目标直到点击生效');
      check(result.forward && result.settled, name + '跨项切换时滑块单向移动并准确停靠');
      check(result.stacked && result.refracting && result.neutral,
        name + '滑块在底板和文字上方折射，按钮布局不变，松手后字形恢复');
      await bar.locator('button').first().tap();
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    check(await page.evaluate(() => {
      const bar = document.querySelector('.tabbar');
      const fab = document.querySelector('#newSchedule');
      const active = getComputedStyle(bar, '::before');
      return active.backgroundColor.startsWith('rgba(255, 255, 255,') &&
        getComputedStyle(fab).backgroundColor.startsWith('rgba(') && getComputedStyle(fab).opacity === '1';
    }), '透明选中态和半透明蓝底不改变图标透明度');
    check(await page.evaluate(() => {
      const colors = sel => [getComputedStyle(document.querySelector(sel + ' .glass-plate')).backgroundColor,
        getComputedStyle(document.querySelector(sel), '::before').backgroundColor].join('/');
      return colors('#schTabs') === colors('.tabbar');
    }),
      '顶栏与底栏共用透光底色和选中态');
    const lenses = await page.evaluate(() => [...document.querySelectorAll('.glass')].filter(el => el.offsetWidth)
      .every(el => getComputedStyle(el.querySelector('.glass-plate') || el).backdropFilter
        .includes('#lens-' + el.offsetWidth + '-' + el.offsetHeight)));
    check(lenses && !await page.locator('.event .glass').count(), '折射按控件尺寸生成，长列表没有逐行滤镜');
    await cdp.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-transparency', value: 'reduce' }
    ] });
    check(await page.evaluate(() => getComputedStyle(document.querySelector('.tabbar .glass-plate')).display === 'none' &&
      +getComputedStyle(document.querySelector('.tabbar'), '::before').zIndex < +getComputedStyle(document.querySelector('.tab')).zIndex &&
      getComputedStyle(document.querySelector('.tabbar'), '::before').backdropFilter === 'none'),
      '减少透明度时同时关闭导航与滑块滤镜');
    await cdp.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-motion', value: 'reduce' }
    ] });

    for (const [width,height] of [[320,640],[393,852],[430,932],[844,390]]) {
      await page.setViewportSize({width,height});
      await tab('schedule');
      check(await page.evaluate(() => ['#schTabs', '.tabbar'].every(sel => {
        const bar = document.querySelector(sel), bounds = bar.getBoundingClientRect();
        const radius = bounds.height / 2;
        const buttons = [...bar.querySelectorAll('button')];
        const at = (x, y) => document.elementFromPoint(bounds.x + x, bounds.y + y)?.closest('button');
        return buttons.every(button => {
          const box = button.getBoundingClientRect();
          const mid = box.x + box.width/2 - bounds.x;
          return [2, bounds.height - 2].every(y => at(Math.max(radius, Math.min(bounds.width-radius, mid)), y) === button);
        }) && !buttons.includes(at(2, 2)) && !buttons.includes(at(bounds.width - 2, 2));
      })), width + 'px 下各项上下边沿可点击，圆角外不触发');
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
    // 与原生启动图交接。手动推进帧时间，检查变形、触底、反弹和收尾，避免依赖测试机帧率。
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 393, height: 852 });
    await page.reload();
    const launch = await page.evaluate(() => {
      const nav = document.querySelector('.tabbar'), fab = document.querySelector('.add-fab');
      const center = el => {
        const {x,y,width:w,height:h} = el.getBoundingClientRect();
        return { x:x+w/2, y:y+h/2, w, h };
      };
      const finalBar = center(nav), finalDot = center(fab);
      // 物理屏幕中心比扣除系统栏后的 WebView 中心高 14px。
      const start = () => launchMotion.prepare(393, 824, 384, 786);
      const nativeFrame = window.requestAnimationFrame;
      let tick;
      try {
        window.requestAnimationFrame = fn => { tick = fn; return 12345; };
        if (!start()) throw Error('启动动画未进入准备状态');
        const logo = center(fab);
        const ready = document.querySelector('.launch-arc') && fab.querySelector('.icon').style.opacity === '0';
        launchMotion.play();
        tick(0);
        tick(440);
        const middle = center(nav), blue = center(fab);
        const straight = !document.querySelector('.launch-arc') && nav.style.opacity === '1';
        tick(735);
        const compressed = center(nav);
        tick(770);
        const landed = center(fab);
        tick(815);
        const bounced = center(nav);
        tick(850);
        const sprung = center(fab);
        tick(1060);
        return [
          ready && Math.abs(logo.x - 196.5) < .05 && Math.abs(logo.y - 412) < .05 && Math.abs(logo.w - 29.625) < .05,
          straight && middle.w < finalBar.w && middle.y > logo.y && middle.y < finalBar.y
            && blue.x > logo.x && blue.y > logo.y && blue.w > logo.w && blue.w < finalDot.w,
          compressed.y > finalBar.y && compressed.h < finalBar.h && bounced.y < finalBar.y && bounced.h > finalBar.h,
          landed.y > finalDot.y && landed.w > finalDot.w && sprung.y < finalDot.y && sprung.w < finalDot.w,
          !document.querySelector('.launching, .landed, .launch-arc') && !start() &&
            JSON.stringify([center(nav),center(fab)]) === JSON.stringify([finalBar,finalDot])
        ];
      } finally { window.requestAnimationFrame = nativeFrame; }
    });
    ['启动首帧对齐系统图标且隐藏加号', '圆环展开成真实底栏，蓝圆同步放大并下落',
      '底栏触底后压缩回弹', '蓝圆稍后触底回弹', '落地后完整恢复布局，同一页面不重播']
      .forEach((description, i) => check(launch[i], description));
    await page.reload();
    check(await page.evaluate(async () => {
      if (!launchMotion.prepare(innerWidth/2, innerHeight/2, 192, innerWidth)) return false;
      launchMotion.play();
      window.dispatchEvent(new Event('pagehide'));
      await launchMotion.settled;
      window.dispatchEvent(new Event('pageshow'));
      return !document.querySelector('.launching, .launch-arc') && !document.querySelector('#newSchedule').style.transform;
    }), '启动中途切后台后清理图层，返回时不续播');
    check(!errors.length, '无界面脚本异常 ' + errors.join(' / '));
    check(!external.length, '未请求真实服务 ' + external.join(', '));
    console.log('通过 ' + count + ' 项界面检查');
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
