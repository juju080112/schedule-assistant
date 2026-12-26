/* 同一套 24 × 24 线性图标。只引用本地 symbol，离线时也能显示。 */
'use strict';

function icon(name, className = '') {
  return '<svg aria-hidden="true" class="icon ' + className + '" viewBox="0 0 24 24"><use href="#i-' + name + '"/></svg>';
}

(function createIcons() {
  const paths = {
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6.8V12l3.4 2.2"/>',
    agenda: '<rect x="4" y="3.5" width="16" height="17" rx="4"/><path d="M8 2.5v3m8-3v3M4 9h16m-11.5 5 2.2 2.2 4.8-4.5"/>',
    date: '<rect x="3.5" y="4.5" width="17" height="16" rx="4"/><path d="M8 2.5v4m8-4v4M4 9.5h16M8.5 13h2m3 0h2m-7 3.5h2"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 9h18M3 15h18M9 9v12M15 9v12"/>',
    chat: '<path d="M12 3c5.2 0 9.5 3.7 9.5 8.4 0 4.8-4.3 8.5-9.5 8.5a11 11 0 0 1-4.1-.8L3 21l1.2-4.8a7.7 7.7 0 0 1-1.7-4.8C2.5 6.7 6.8 3 12 3Z"/><path stroke-width="2.5" d="M8 11.6h.01m4 0h.01m4 0h.01"/>',
    settings: '<path d="M9.6 3.8a2.7 2.7 0 0 1 4.8 0l.5.9a2.2 2.2 0 0 0 2.1 1.2h1a2.7 2.7 0 0 1 2.5 4.2l-.5.9a2.2 2.2 0 0 0 0 2l.5.9a2.7 2.7 0 0 1-2.5 4.2h-1a2.2 2.2 0 0 0-2.1 1.2l-.5.9a2.7 2.7 0 0 1-4.8 0l-.5-.9A2.2 2.2 0 0 0 7 18.1H6a2.7 2.7 0 0 1-2.5-4.2L4 13a2.2 2.2 0 0 0 0-2l-.5-.9A2.7 2.7 0 0 1 6 5.9h1a2.2 2.2 0 0 0 2.1-1.2Z"/><circle cx="12" cy="12" r="3.3"/>',
    stars: '<path d="M10 4c1 5.8 2.6 7.6 8 8.5-5.4.9-7 2.7-8 8.5-1-5.8-2.6-7.6-8-8.5C7.4 11.6 9 9.8 10 4Z"/><path d="M18.5 2v6m-3-3h6M19 17v4m-2-2h4"/>',
    scan: '<path d="M3 8V6a3 3 0 0 1 3-3h2m8 0h2a3 3 0 0 1 3 3v2M3 16v2a3 3 0 0 0 3 3h2m8 0h2a3 3 0 0 0 3-3v-2M7.5 9h9m-9 6h6M2.5 12h19"/>',
    search: '<circle cx="10.5" cy="10.5" r="7.2"/><path d="m16 16 5 5"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    x: '<path d="m6 6 12 12M6 18 18 6"/>',
    back: '<path d="m14.5 5-7 7 7 7"/>',
    next: '<path d="m9.5 5 7 7-7 7"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    forward: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    send: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
    check: '<path d="m5 12 4.5 4.5L19 7" stroke-width="2.4"/>',
    cloud: '<path d="M7.5 18.5h10a4.5 4.5 0 1 0-.8-9A6.5 6.5 0 1 0 5 13a2.9 2.9 0 1 0 2.5 5.5Z"/>',
    bell: '<path d="M6 9a6 6 0 1 1 12 0c0 4 2 5.4 2 6.8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1C4 14.4 6 13 6 9Zm4 11a2.6 2.6 0 0 0 4 0"/>',
    silent: '<path d="m3 3 18 18M9 4a6 6 0 0 1 9 5l.7 4.5M6 7c0 5-2 7-2 8.8a1 1 0 0 0 1 1h12M10 20a2.6 2.6 0 0 0 4 0"/>',
    folder: '<path d="M3 7a3 3 0 0 1 3-3h3l3 3h6a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3ZM3 10h18"/>',
    book: '<path d="M12 6Q7 3 2.5 5v14Q7 17 12 20q5-3 9.5-1V5Q17 3 12 6Zm0 0v14"/>',
    school: '<path d="m2 9 10-5 10 5-10 5ZM6 11v5q6 5 12 0v-5m3-1v6"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20v-1c0-3 3-5 7.5-5s7.5 2 7.5 5v1"/>',
    pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    image: '<rect x="3" y="3.5" width="18" height="17" rx="4"/><circle cx="8.5" cy="9" r="1.7"/><path d="m5 19 4-4 2 2 5-6 5 5"/>',
    file: '<path d="M5 6a3 3 0 0 1 3-3h6l5 5v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3ZM14 3v5h5m-10 5h6m-6 4h4"/>',
    sync: '<path d="M20 10a8 8 0 0 0-14-3L3.5 10M4 14a8 8 0 0 0 14 3l2.5-3M3.5 5v5h5m12 9v-5h-5"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15.5 5V4a1 1 0 0 0-1-1H6a3 3 0 0 0-3 3v8a1.5 1.5 0 0 0 1.5 1.5H5"/>',
    bin: '<path d="M3 6h18M9 6V3h6v3M5 6l1 12a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3l1-12m-9 4v7m4-7v7"/>',
    edit: '<path d="m15 5 4 4m-1-6 3 3a1 1 0 0 1 0 1.4L9 19.5 3 21l1.5-6L16.6 3a1 1 0 0 1 1.4 0Z"/>',
    newchat: '<path d="M11 4H7a4 4 0 0 0-4 4v9a4 4 0 0 0 4 4h9a4 4 0 0 0 4-4v-4M17 3l4 4-9 9-4 1 1-4Z"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.2M4 12h.2M4 18h.2"/>',
    undo: '<path d="M8 4 3 9l5 5M3 9h12a6 6 0 0 1 0 12h-3"/>',
    inbox: '<path d="m3 13 3-9h12l3 9v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 0h6a3 3 0 0 0 6 0h6"/>'
  };
  const defs = Object.entries(paths).map(([name, content]) =>
    '<symbol viewBox="0 0 24 24" id="i-' + name + '">' + content + '</symbol>').join('');
  document.body.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true" style="position:absolute;width:0;height:0"><defs>' + defs + '</defs></svg>');
  document.querySelectorAll('[data-icon]').forEach(el => {
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  });
})();
