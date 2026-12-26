/* Lets the CEO dashboard, written as a Zoho Books widget, run on the CPG Studio server.
   Inside Studio the sign-in of Studio is used. Inside a Zoho Books web tab, Books sends a signed token. */
(function () {
  var BOOKS = /^https:\/\/books\.zoho\.(com|ca)$/, inStudio = window.parent === window;
  try { inStudio = inStudio || window.parent.location.origin === location.origin; } catch (e) { /* another site: Zoho Books */ }
  var token = '', home = '', got = null, asking = null;
  window.addEventListener('message', function (e) {
    if (inStudio || e.source !== window.parent || !BOOKS.test(e.origin) || !e.data || e.data.type !== 'ZOHO_WEBTAB_AUTH_TOKENS') return;
    token = e.data.jwt_token || ''; home = e.origin;
    if (token && got) got();
  });
  /* Five reports are read at once: one request for a new token serves them all. */
  function newToken() {
    if (asking) return asking;
    asking = new Promise(function (ok, no) {
      var t = setTimeout(function () { no(new Error('Zoho Books n’a pas confirmé votre accès. Rechargez l’onglet, ou ouvrez le tableau de bord dans CPG Studio.')); }, 15000);
      got = function () { clearTimeout(t); ok(); };
      if (home) window.parent.postMessage({ type: 'ZOHO_WEBTAB_REQUEST_TOKEN_REFRESH' }, home);
    });
    var end = function () { asking = got = null; };
    asking.then(end, end);
    return asking;
  }
  function get(url, again) {
    var used = token;
    return fetch(url, { credentials: 'same-origin', headers: token ? { Authorization: 'Bearer ' + token } : {} }).then(function (r) {
      if (r.status === 401 && !inStudio && !again) return (token && token !== used ? Promise.resolve() : newToken()).then(function () { return get(url, true); });
      return r.text().then(function (body) {
        if (r.ok) return body;
        var why = ''; try { why = JSON.parse(body).detail; } catch (e) { /* not JSON */ }
        throw new Error(typeof why === 'string' && why ? why : 'Erreur ' + r.status);
      });
    });
  }
  window.ZFAPPS = {
    extension: { init: function () { return inStudio || token ? Promise.resolve() : newToken(); } },
    get: function () { return Promise.resolve({ organization: { organization_id: '' } }); },
    request: function (o) {
      var q = new URLSearchParams();
      o.url_query.forEach(function (x) { if (x.key !== 'organization_id') q.set(x.key, x.value); }); // the server knows the organization
      return get('/api/finance/reports/' + o.url.split('/').pop() + '?' + q).then(function (body) { return { data: { body: body } }; });
    },
  };
})();
