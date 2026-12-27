'use strict';
const { chromium } = require('playwright-core');
const fs = require('node:fs'), path = require('node:path');
const project = path.resolve(__dirname, '..');
const res = path.join(project, 'android/app/src/main/res');
const executablePath = [
  process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find(file => file && fs.existsSync(file));

// 用同一套玻璃材质生成桌面图标。node tools/render-icon.js [可选的 1024px PNG 路径]
async function glassRing() {
  // 缩到桌面尺寸后边沿只有约一像素，适当加宽反光，保持内部透亮。
  const strength = 1.24, broad = 1.25, shadowGain = 1.34;
  const ring = document.querySelector('#ring');
  const style = getComputedStyle(document.querySelector('#material'));
  const map = new Image();
  map.src = style.getPropertyValue('--reflection').trim().slice(4,-1).replaceAll('"','');
  await map.decode();
  const field = document.createElement('canvas');
  field.width = field.height = map.width;
  const source = field.getContext('2d');
  source.drawImage(map,0,0);
  const n = map.width, pixels = source.getImageData(0,0,n,n).data;
  const g = ring.getContext('2d');
  const size = ring.width, scale = size / 1024, R = 258, half = 62;
  const deg = Math.PI / 180, start = -35 * deg, stop = -100 * deg;
  const A = [R * Math.cos(start), R * Math.sin(start)];
  const B = [R * Math.cos(stop), R * Math.sin(stop)];
  const arc = new Path2D();
  arc.arc(size/2, size/2, R*scale, start, stop);
  g.lineCap = 'round';
  // 胶囊形控件的中轴线换成圆弧，两个圆头与内外边缘连续相接。
  const unit = half/25 * scale;
  for (const [dy,blur,spread,alpha] of [[0,0,.55,.098],[2,5,-1,.102],[6,19,-3,.14],[12,29,-9,.094]]) {
    g.shadowColor = 'rgba(25,36,48,'+alpha*shadowGain+')';
    g.shadowOffsetY = dy*unit;
    g.shadowBlur = blur*unit;
    g.lineWidth = 2*(half*scale + spread*unit);
    g.strokeStyle = blur ? '#fff' : g.shadowColor;
    if (!blur) g.shadowColor = 'transparent';
    g.stroke(arc);
  }
  g.shadowColor = 'transparent';
  g.lineWidth = 2*half*scale;
  g.strokeStyle = '#fff';
  g.stroke(arc);
  g.strokeStyle = style.getPropertyValue('--tint');
  g.stroke(arc);
  // 把应用实际计算出的法线反射贴到弧形截面，只处理距边缘 7 个控件像素以内的光。
  const frame = g.getImageData(0,0,size,size), out = frame.data;
  for (let j=0, k=0; j<size; j++) {
    const y=(j+.5)/scale-512;
    for (let i=0; i<size; i++, k+=4) {
      const x=(i+.5)/scale-512, r=Math.sqrt(x*x+y*y);
      if (Math.abs(r-R)>half+1) continue;
      let dx, dy;
      const angle = Math.atan2(y,x);
      if (angle>stop && angle<start) {
        const p = angle < (stop+start)*.5 ? B : A;
        dx=x-p[0]; dy=y-p[1];
      } else {
        dx=x*(1-R/r); dy=y*(1-R/r);
      }
      const len=Math.sqrt(dx*dx+dy*dy), depth=half-len;
      if (depth<0 || depth>half*.32*broad) continue;
      const factor=(1-depth/(half*broad))*n/(2*len);
      const sx=n/2+dx*factor-.5, sy=n/2+dy*factor-.5;
      const u=Math.floor(sx),v=Math.floor(sy),fx=sx-u,fy=sy-v;
      const a = 4*(Math.max(0,Math.min(n-1,u)) + n*Math.max(0,Math.min(n-1,v)));
      const c = u>=0 && u<n-1 ? 4 : 0, d=v>=0 && v<n-1 ? 4*n : 0;
      for(let b=0;b<3;b++){
        const mix = p => (pixels[p+b]-out[k+b])*pixels[p+3]/255;
        const change=(mix(a)*(1-fx)+mix(a+c)*fx)*(1-fy)+(mix(a+d)*(1-fx)+mix(a+d+c)*fx)*fy;
        out[k+b]+=change*strength;
      }
    }
  }
  g.putImageData(frame,0,0);
}

async function exportIcons(png) {
  const master = new Image();
  master.src = png;
  await master.decode();
  const files = {};
  function render(size, kind) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    // 自适应图标的 108dp 图层内有 72dp 可见范围。白底交给系统单独绘制。
    const adaptive = kind === 'foreground';
    const width = adaptive ? size * 2/3 : size;
    const offset = (size - width) / 2;
    if (!adaptive) {
      g.fillStyle = '#fff';
      const radius = kind === 'round' ? size / 2 : kind === 'legacy' ? size * .24 : 0;
      g.beginPath();
      g.roundRect(0, 0, size, size, radius);
      g.fill();
    }
    g.imageSmoothingQuality = 'high';
    g.drawImage(master, offset, offset, width, width);
    return canvas.toDataURL('image/png').split(',')[1];
  }
  for (const [density, factor] of Object.entries({mdpi:1, hdpi:1.5, xhdpi:2, xxhdpi:3, xxxhdpi:4})) {
    const prefix = 'mipmap-' + density + '/ic_launcher';
    files[prefix + '.png'] = render(48 * factor, 'legacy');
    files[prefix + '_round.png'] = render(48 * factor, 'round');
    files[prefix + '_foreground.png'] = render(108 * factor, 'foreground');
  }
  files['drawable-nodpi/splash.png'] = render(864, 'foreground');
  return { files, icon: render(1024, 'square') };
}

async function make() {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 2 });
    // 直接渲染应用中的新建按钮，省略加号。64px 按钮等比放到 158px。
    await page.setContent('<!doctype html><div id="material" class="glass"></div>' +
      '<canvas id="ring" width="2048" height="2048"></canvas><button class="glass add-fab"></button>');
    await page.addStyleTag({path: path.join(project, 'www/css/style.css')});
    await page.addStyleTag({content:
      'html,body{background:transparent} #material{position:absolute;left:-220px;top:0;width:50px;height:50px}' +
      '#ring{display:block;width:1024px;height:1024px}' +
      '.add-fab{position:absolute;left:480px;top:480px;transform:scale(2.46875);transition:none}'});
    await page.addScriptTag({path: path.join(project, 'www/js/glass.js')});
    await page.waitForFunction(() => [...document.querySelectorAll('.glass')].every(el =>
      el.style.getPropertyValue('--reflection').startsWith('url(')));
    await page.evaluate(glassRing);
    const raw = await page.screenshot({omitBackground: true});
    const { files, icon } = await page.evaluate(exportIcons, 'data:image/png;base64,' + raw.toString('base64'));
    for (const [name, data] of Object.entries(files)) {
      const output = path.join(res, name);
      fs.mkdirSync(path.dirname(output), {recursive: true});
      fs.writeFileSync(output, Buffer.from(data, 'base64'));
    }
    if (process.argv[2]) fs.writeFileSync(process.argv[2], Buffer.from(icon, 'base64'));
    console.log('已生成 ' + Object.keys(files).length + ' 个 Android 图标资源');
  } finally {
    await browser.close();
  }
}
make().catch(error => { console.error(error); process.exitCode = 1; });
