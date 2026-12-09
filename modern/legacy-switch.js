/* Standalone interface selector; no Legacy module, CSS, player or business code is imported. */
(function () {
  'use strict';
  var a = document.createElement('a');
  a.href = '/modern';
  a.textContent = 'Modern';
  a.style.cssText = 'position:fixed;bottom:80px;right:24px;z-index:90;padding:12px 20px;background:#aee6cf;color:#091612;border-radius:12px;font:600 16px system-ui;text-decoration:none';
  a.onclick = function () { document.cookie = 'iptv_ui=modern; path=/; SameSite=Lax; max-age=31536000'; };
  function show() { a.hidden = !/^#\/settings(?:[/?]|$)/.test(location.hash); }
  document.body.appendChild(a); window.addEventListener('hashchange', show); show();
})();
