/* 液态玻璃 2.0（v1.9.63）
 * 仅对两枚固定悬浮胶囊（顶栏三栏切换、底部导航）启用真光学折射（边缘位移 + RGB 色散）。
 * 折射层 .lg-lens 与高光层 .lg-rim 同为胶囊 inset:0 子层，结构上保证外框内框零错位。
 * 卡片用普通 blur 玻璃砖，不逐卡跑 SVG 折射，保证滚动性能。
 */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var instances = [];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* 圆角矩形 SDF：负值在内部，0 在边界 */
  function sdfRoundRect(x, y, w, h, r) {
    var cx = w / 2, cy = h / 2;
    var qx = Math.abs(x - cx) - (w / 2 - r);
    var qy = Math.abs(y - cy) - (h / 2 - r);
    var ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
  }

  /* 生成边缘弯折位移图：R/G 存 X/Y 位移，B 置 128；band 像素内平滑弯曲，中心恒为 128 完全平整 */
  function buildLensMap(w, h, radius, band, strengthPx) {
    w = Math.max(4, Math.round(w));
    h = Math.max(4, Math.round(h));
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(w, h);
    var data = img.data;
    var scale = strengthPx * 2.2; /* 与 feDisplacementMap scale 对应 */

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var px = x + 0.5, py = y + 0.5;
        var d = sdfRoundRect(px, py, w, h, radius); /* <=0 在内部 */
        var depth = -d; /* 距外边缘向内的距离 px */
        var bend = 0, dx = 0, dy = 0;
        if (depth < band && depth > -2) {
          var t = clamp(depth / band, 0, 1);
          /* 边缘处弯折最大、向内快速收敛到 0，带平滑起步 */
          var curve = Math.pow(1 - t, 2.3) * (0.85 + 0.15 * Math.cos(t * Math.PI * 0.5));
          var gx = sdfRoundRect(px + 1, py, w, h, radius) - sdfRoundRect(px - 1, py, w, h, radius);
          var gy = sdfRoundRect(px, py + 1, w, h, radius) - sdfRoundRect(px, py - 1, w, h, radius);
          var len = Math.hypot(gx, gy) || 1;
          dx = -(gx / len) * curve * strengthPx;
          dy = -(gy / len) * curve * strengthPx;
        }
        var r = clamp(Math.round((0.5 + dx / scale) * 255), 0, 255);
        var g = clamp(Math.round((0.5 + dy / scale) * 255), 0, 255);
        var idx = (y * w + x) * 4;
        data[idx] = r; data[idx + 1] = g; data[idx + 2] = 128; data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return { url: cv.toDataURL('image/png'), scale: scale, w: w, h: h };
  }

  function svgEl(tag, attrs) {
    var el = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { el.setAttribute(k, String(attrs[k])); });
    return el;
  }

  function makeLensFilter(id) {
    var f = svgEl('filter', {
      id: id,
      x: '0%', y: '0%', width: '100%', height: '100%',
      filterUnits: 'objectBoundingBox',
      primitiveUnits: 'userSpaceOnUse',
      'color-interpolation-filters': 'sRGB'
    });
    f.appendChild(svgEl('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '2.6', result: 'softSrc', class: 'lens-blur' }));
    var img = svgEl('feImage', { result: 'lensMap', preserveAspectRatio: 'none' });
    img.setAttribute('x', '0'); img.setAttribute('y', '0');
    f.appendChild(img);

    /* RGB 三通道使用微差 scale 做镜头色散。
       注意：alpha 行必须用 0 0 0 1 0 透传源 alpha（若写常数 1，premultiplied 合成会把 G/B 抹成纯红——已实测）。
       输入先做轻度柔化，避免底下滚动的黑字清晰叠在导航文字上，同时光带/弧线仍弯折可见。 */
    var chans = [
      { name: 'r', scaleMul: 1.06, mat: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
      { name: 'g', scaleMul: 1.0,  mat: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
      { name: 'b', scaleMul: 0.94, mat: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' }
    ];
    chans.forEach(function (c) {
      f.appendChild(svgEl('feDisplacementMap', {
        in: 'softSrc', in2: 'lensMap', scale: '10',
        xChannelSelector: 'R', yChannelSelector: 'G', result: 'disp_' + c.name
      }));
      f.appendChild(svgEl('feColorMatrix', {
        in: 'disp_' + c.name, type: 'matrix', values: c.mat, result: 'ch_' + c.name
      }));
    });
    f.appendChild(svgEl('feComposite', { in: 'ch_r', in2: 'ch_g', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0', result: 'rg' }));
    f.appendChild(svgEl('feComposite', { in: 'rg', in2: 'ch_b', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0', result: 'rgb' }));
    f.appendChild(svgEl('feColorMatrix', { in: 'rgb', type: 'saturate', values: '1.15', result: 'rgbSat' }));
    var bright = svgEl('feComponentTransfer', { in: 'rgbSat', result: 'rgbOut' });
    bright.appendChild(svgEl('feFuncR', { type: 'linear', slope: '1.04', intercept: '0.005' }));
    bright.appendChild(svgEl('feFuncG', { type: 'linear', slope: '1.04', intercept: '0.005' }));
    bright.appendChild(svgEl('feFuncB', { type: 'linear', slope: '1.04', intercept: '0.006' }));
    f.appendChild(bright);
    f.appendChild(svgEl('feComposite', { in: 'rgbOut', in2: 'SourceGraphic', operator: 'atop' }));
    return f;
  }

  var SVG_DEFS_ID = 'lgLensDefs';
  function ensureSvgDefs() {
    var old = document.getElementById(SVG_DEFS_ID);
    if (old) old.remove();
    var svg = svgEl('svg', { id: SVG_DEFS_ID, width: '0', height: '0', style: 'position:fixed;left:0;top:0;pointer-events:none;opacity:0' });
    svg.appendChild(makeLensFilter('lgLensTop'));
    svg.appendChild(makeLensFilter('lgLensBar'));
    document.body.appendChild(svg);
  }

  function applyFilterTo(instance, map) {
    var f = document.getElementById(instance.filterId);
    if (!f) return;
    var feImg = f.querySelector('feImage');
    if (feImg) {
      /* 必须用绝对像素尺寸，不能 width=100% 拉伸映射图（旧版模糊/不一致的根因） */
      feImg.setAttribute('href', map.url);
      feImg.setAttribute('width', String(map.w));
      feImg.setAttribute('height', String(map.h));
      feImg.setAttribute('x', '0');
      feImg.setAttribute('y', '0');
      feImg.setAttribute('preserveAspectRatio', 'none');
    }
    var gb = f.querySelector('feGaussianBlur');
    if (gb) gb.setAttribute('stdDeviation', String(instance.opts.softness != null ? instance.opts.softness : 2.6));
    var dms = f.querySelectorAll('feDisplacementMap');
    var muls = [1.06, 1.0, 0.94];
    dms.forEach(function (dm, i) { dm.setAttribute('scale', String(map.scale * muls[i])); });
  }

  function setupCapsule(el, filterId, opts) {
    if (!el) return null;
    var inst = {
      el: el, filterId: filterId, opts: opts, lens: null, rim: null,
      mapUrl: null
    };
    if (root.getComputedStyle(el).position === 'static') el.style.position = 'relative';
    var lens = el.querySelector(':scope > .lg-lens');
    var rim = el.querySelector(':scope > .lg-rim');
    if (!lens) {
      lens = document.createElement('div');
      lens.className = 'lg-lens';
      el.insertBefore(lens, el.firstChild);
    }
    if (!rim) {
      rim = document.createElement('div');
      rim.className = 'lg-rim';
      el.insertBefore(rim, lens.nextSibling);
    }
    inst.lens = lens; inst.rim = rim;

    function refresh() {
      var rect = el.getBoundingClientRect();
      var w = rect.width, h = rect.height;
      if (w < 10 || h < 10) return;
      var cs = root.getComputedStyle(el);
      var radius = Math.min(w / 2, h / 2, parseFloat(cs.borderRadius) || opts.radius || 26);
      var map = buildLensMap(w, h, radius, opts.band, opts.strength);
      applyFilterTo(inst, map);
      var bf = 'url(#' + filterId + ')';
      lens.style.backdropFilter = bf;
      lens.style.webkitBackdropFilter = bf;
      lens.style.background = 'transparent';
    }
    inst.refresh = refresh;

    /* 桌面浏览器若不支持 url() backdrop-filter，退回清透磨砂玻璃 */
    if (!(root.CSS && root.CSS.supports && root.CSS.supports('backdrop-filter', 'url(#' + filterId + ')'))) {
      inst.refresh = function () {
        lens.style.backdropFilter = 'blur(18px) saturate(175%) brightness(1.08)';
        lens.style.webkitBackdropFilter = lens.style.backdropFilter;
      };
    }
    refresh();
    return inst;
  }

  var timer = null;
  function refreshAll() {
    instances.forEach(function (i) { if (i && i.refresh) i.refresh(); });
  }
  function scheduleRefresh() {
    clearTimeout(timer);
    timer = setTimeout(refreshAll, 90);
  }

  function init() {
    /* 清理旧版可能残留的玻璃层（本版 GlassFX 已是 noop） */
    document.querySelectorAll('.lg-warp, .lg-tint, .lg-snapshot').forEach(function (n) { n.remove(); });
    ensureSvgDefs();

    var topEl = document.getElementById('schTabs');
    var barEl = document.querySelector('.tabbar');
    instances = [
      setupCapsule(topEl, 'lgLensTop', { radius: 26, band: 11, strength: 13, softness: 2.0 }),
      setupCapsule(barEl, 'lgLensBar', { radius: 32, band: 13, strength: 16, softness: 3.4 })
    ].filter(Boolean);

    window.addEventListener('resize', scheduleRefresh);
    window.addEventListener('orientationchange', scheduleRefresh);
    setTimeout(refreshAll, 350);
    setTimeout(refreshAll, 1200);
  }

  root.LiquidGlass = { refresh: refreshAll, instances: function () { return instances; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
