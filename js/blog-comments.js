(function (window, document) {
  'use strict';

  var version = '3.17.0';
  var libraryPromise = null;
  var assetPromises = Object.create(null);
  var activeSection = null;
  var instance = null;
  var generation = 0;

  function release() {
    generation++;
    if (instance) instance.destroy();
    instance = null;
    activeSection = null;
  }

  function loadAsset(id, url, stylesheet) {
    if (assetPromises[id]) return assetPromises[id];
    assetPromises[id] = new Promise(function (resolve, reject) {
      var existing = document.getElementById(id);
      if (existing && existing.dataset.loaded === 'true') return resolve();
      var element = document.createElement(stylesheet ? 'link' : 'script');
      element.id = id;
      if (stylesheet) {
        element.rel = 'stylesheet';
        element.href = url;
      } else {
        element.src = url;
        element.async = true;
      }
      var timer = window.setTimeout(function () { finish(new Error('Comment asset timed out')); }, 15000);
      var settled = false;
      function finish(error) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        element.onload = element.onerror = null;
        if (error) {
          delete assetPromises[id];
          element.remove();
          reject(error);
        } else {
          element.dataset.loaded = 'true';
          resolve();
        }
      }
      element.onload = function () { finish(); };
      element.onerror = function () { finish(new Error('Comment asset failed to load')); };
      document.head.appendChild(element);
    });
    return assetPromises[id];
  }

  function loadLibrary() {
    if (!libraryPromise) {
      libraryPromise = Promise.all([
        loadAsset('blog-waline-css', '/css/vendor/waline-' + version + '.css', true),
        loadAsset('blog-waline-js', '/js/vendor/waline-' + version + '.umd.js', false)
      ]).then(function () {
        if (!window.Waline || typeof window.Waline.init !== 'function') throw new Error('Waline unavailable');
        return window.Waline;
      }).catch(function (error) {
        libraryPromise = null;
        throw error;
      });
    }
    return libraryPromise;
  }

  function serverAddress(value) {
    if (!value || !value.trim()) return null;
    var url = new URL(value);
    var local = ['localhost', '127.0.0.1', '[::1]'].indexOf(url.hostname) !== -1;
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
      throw new Error('Invalid comment server URL');
    }
    return url.href.replace(/\/+$/, '');
  }

  function mount() {
    var section = document.querySelector('.blog-comments');
    if (section === activeSection) return;
    release();
    if (!section) return;
    activeSection = section;
    var current = generation;
    var status = section.querySelector('.blog-comments-status');
    var retry = section.querySelector('.blog-comments-retry');
    var management = section.querySelector('.blog-comments-management');
    retry.hidden = true;
    status.hidden = false;
    retry.onclick = function () {
      if (section !== activeSection) return;
      release();
      mount();
    };

    function failed() {
      if (current !== generation || section !== activeSection) return;
      status.textContent = '留言暂时没能加载出来，请稍后重试。';
      status.hidden = false;
      retry.hidden = false;
    }

    var serverURL;
    try { serverURL = serverAddress(section.dataset.serverUrl); } catch (error) { failed(); return; }
    if (!serverURL) {
      status.textContent = '留言板正在整理，稍后再来聊聊吧。';
      return;
    }
    if (management) {
      management.querySelector('a').href = serverURL + '/ui';
      management.hidden = false;
    }
    status.textContent = '正在加载留言…';
    loadLibrary().then(function (waline) {
      if (current !== generation || section !== activeSection || !section.isConnected) return;
      instance = waline.init({
        el: section.querySelector('#waline'),
        serverURL: serverURL,
        path: window.location.pathname,
        lang: 'zh-CN',
        meta: ['nick', 'mail'],
        requiredMeta: ['nick'],
        login: 'enable',
        locale: { placeholder: section.dataset.placeholder },
        pageSize: 10,
        comment: false,
        pageview: false,
        imageUploader: false,
        search: false,
        emoji: false,
        highlighter: false,
        texRenderer: false,
        copyright: true
      });
      status.hidden = true;
    }).catch(failed);
  }

  // This script lives outside #page; keep one lifecycle across PJAX navigation.
  window.initBlogComments = mount;
  if (window.jQuery) {
    window.jQuery(document).on('pjax:beforeReplace.blogComments', release);
    window.jQuery(document).on('pjax:complete.blogComments', mount);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})(window, document);
