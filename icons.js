/* Minimal stroke icon sprite (24x24). Stroke/fill come from CSS:
   .ico { fill:none; stroke:currentColor; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round; }
   Usage: ico('home', 'extra-class') -> <svg class="ico extra-class"><use href="#i-home"/></svg> */
(function () {
  var S = {
    home: '<path d="M3 11 L12 4 L21 11"/><path d="M5 9.5 V20 H19 V9.5"/><path d="M10 20 V14 H14 V20"/><circle cx="12" cy="4" r="1" fill="currentColor"/>',
    courses: '<path d="M4 5 L12 3 L20 5 V19 L12 21 L4 19 Z"/><path d="M12 3 V21"/>',
    trophy: '<path d="M7 4 H17 V10 L12 14 L7 10 Z"/><path d="M7 6 H4 V8 L7 10"/><path d="M17 6 H20 V8 L17 10"/><path d="M12 14 V18"/><path d="M8 21 H16 L15 18 H9 Z"/>',
    settings: '<path d="M3 6 H6 M10 6 H21"/><rect x="6" y="4" width="4" height="4"/><path d="M3 12 H14 M18 12 H21"/><rect x="14" y="10" width="4" height="4"/><path d="M3 18 H9 M13 18 H21"/><rect x="9" y="16" width="4" height="4"/>',
    cloud: '<path d="M7 18 L3.5 14 L6 9 L11 6.5 L17 8 L20.5 12 L18.5 18 Z"/>',
    'cloud-check': '<path d="M7 18 L3.5 14 L6 9 L11 6.5 L17 8 L20.5 12 L18.5 18 Z"/><path d="M9 13 L11 15 L15 11"/>',
    'cloud-off': '<path d="M7 18 L3.5 14 L6 9 L11 6.5 L17 8 L20.5 12 L18.5 18 Z"/><path d="M3 3 L21 21"/>',
    sync: '<path d="M20 11 A8 8 0 0 0 6 6.5 L4 9"/><path d="M4 4 V9 H9"/><path d="M4 13 A8 8 0 0 0 18 17.5 L20 15"/><path d="M20 20 V15 H15"/>',
    alert: '<path d="M12 3 L22 20 H2 Z"/><path d="M12 9 V14"/><circle cx="12" cy="17" r="0.8" fill="currentColor"/>',
    flame: '<path d="M12 21 L7 16 L8 11 L11 13 L12 3 L17 10 L17 16 Z"/><path d="M12 21 V15"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    check: '<path d="M4 12 L9 17 L20 6"/>',
    undo: '<path d="M9 14 L4 9 L9 4"/><path d="M4 9 H14 a6 6 0 0 1 0 12 H10"/>',
    play: '<path d="M7 4 L19 12 L7 20 Z"/>',
    folder: '<path d="M3 6 H10 L12 8 H21 V19 H3 Z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12 H21"/><path d="M12 3 L16 12 L12 21 L8 12 Z"/>',
    edit: '<path d="M4 20 L8 19 L19 8 L16 5 L5 16 Z"/><path d="M14 7 L17 10"/>',
    refresh: '<path d="M20 12 A8 8 0 1 1 17.7 6.3"/><path d="M20 4 V9 H15"/>',
    trash: '<path d="M4 7 H20"/><path d="M9 7 V4 H15 V7"/><path d="M6 7 L7 21 H17 L18 7"/><path d="M10 11 V17"/><path d="M14 11 V17"/>',
    download: '<path d="M12 3 V15"/><path d="M7 10 L12 15 L17 10"/><path d="M4 20 H20"/>',
    upload: '<path d="M12 15 V3"/><path d="M7 8 L12 3 L17 8"/><path d="M4 20 H20"/>',
    plus: '<path d="M12 5 V19 M5 12 H19"/>',
    back: '<path d="M20 12 H5"/><path d="M11 6 L5 12 L11 18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7 V12 L15 14"/>',
    key: '<circle cx="8" cy="12" r="4"/><path d="M12 12 H21"/><path d="M17 12 V15"/><path d="M20 12 V14"/>',
    crown: '<path d="M3 8 L7 13 L12 6 L17 13 L21 8 L19 18 H5 Z"/>',
    flag: '<path d="M5 21 V3"/><path d="M5 4 H19 L16 9 L19 14 H5"/>',
    peak: '<path d="M2 20 L9 8 L13 14 L16 10 L22 20 Z"/><path d="M9 8 V2"/><path d="M9 2 L13 3.5 L9 5"/>',
    bolt: '<path d="M13 2 L4 14 H11 L10 22 L20 9 H13 Z"/>',
    star: '<path d="M12 3 L14.6 9 L21 9.5 L16 13.6 L17.6 20 L12 16.6 L6.4 20 L8 13.6 L3 9.5 L9.4 9 Z"/>',
    moon: '<path d="M20 14.5 A8.5 8.5 0 1 1 9.5 4 A7 7 0 0 0 20 14.5 Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2 V4 M12 20 V22 M2 12 H4 M20 12 H22 M4.9 4.9 L6.3 6.3 M17.7 17.7 L19.1 19.1 M4.9 19.1 L6.3 17.7 M17.7 6.3 L19.1 4.9"/>',
    sunrise: '<path d="M3 17 H21"/><path d="M7 17 A5 5 0 0 1 17 17"/><path d="M12 5 V8"/><path d="M4.9 9.9 L6.9 11.9"/><path d="M19.1 9.9 L17.1 11.9"/><path d="M3 21 H21"/>',
    calendar: '<path d="M3 5 H21 V21 H3 Z"/><path d="M3 10 H21"/><path d="M8 3 V7"/><path d="M16 3 V7"/>',
    layers: '<path d="M12 3 L21 8 L12 13 L3 8 Z"/><path d="M3 12.5 L12 17.5 L21 12.5"/><path d="M3 16.5 L12 21.5 L21 16.5"/>',
    book: '<path d="M4 4 H19 V20 H6 A2 2 0 0 1 4 18 Z"/><path d="M8 4 V15"/>',
    'link-out': '<path d="M10 4 H4 V20 H20 V14"/><path d="M14 4 H20 V10"/><path d="M20 4 L11 13"/>',
    video: '<path d="M3 6 H15 V18 H3 Z"/><path d="M15 10 L21 6 V18 L15 14"/>',
    x: '<path d="M5 5 L19 19 M19 5 L5 19"/>',
    mute: '<path d="M3 9 H7 L12 5 V19 L7 15 H3 Z"/><path d="M16 9 L21 15 M21 9 L16 15"/>',
    sound: '<path d="M3 9 H7 L12 5 V19 L7 15 H3 Z"/><path d="M15.5 8.5 L17 12 L15.5 15.5"/><path d="M18.5 5.5 L21 12 L18.5 18.5"/>'
  };

  function mount() {
    var out = '<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">';
    for (var name in S) {
      if (Object.prototype.hasOwnProperty.call(S, name)) {
        out += '<symbol id="i-' + name + '" viewBox="0 0 24 24">' + S[name] + '</symbol>';
      }
    }
    out += '</svg>';
    document.body.insertAdjacentHTML('afterbegin', out);
  }

  if (document.body) { mount(); }
  else { document.addEventListener('DOMContentLoaded', mount); }

  window.ico = (name, cls = '') => '<svg class="ico ' + cls + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
})();
