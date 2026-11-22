/**
 * WebClone Studio — api/proxy.js
 * Vercel Serverless Function
 * Fetches any URL server-side (no CORS restriction)
 * Strips X-Frame-Options and CSP headers
 * Rewrites all resource URLs through /api/proxy
 */

const https = require('https');
const http = require('http');

function makeProxyUrl(resourceUrl, baseUrl) {
  if (!resourceUrl) return resourceUrl;
  resourceUrl = resourceUrl.trim();
  if (
    resourceUrl.startsWith('data:') ||
    resourceUrl.startsWith('javascript:') ||
    resourceUrl.startsWith('#') ||
    resourceUrl.startsWith('/api/proxy?url=') ||
    resourceUrl.startsWith('blob:')
  ) return resourceUrl;

  try {
    const absolute = new URL(resourceUrl, baseUrl).href;
    return `/api/proxy?url=${encodeURIComponent(absolute)}`;
  } catch (e) {
    return resourceUrl;
  }
}

function rewriteHtml(html, baseUrl) {
  // Remove existing <base> tags
  html = html.replace(/<base[^>]*>/gi, '');

  // Remove CSP meta tags
  html = html.replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '');

  // Rewrite <script src>
  html = html.replace(/(<script\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (_, pre, src, post) =>
    pre + makeProxyUrl(src, baseUrl) + post);

  // Rewrite <link href>
  html = html.replace(/(<link\b[^>]*?\bhref\s*=\s*["'])([^"']+)(["'])/gi, (_, pre, href, post) =>
    pre + makeProxyUrl(href, baseUrl) + post);

  // Rewrite <img src>
  html = html.replace(/(<img\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (_, pre, src, post) =>
    pre + makeProxyUrl(src, baseUrl) + post);

  // Rewrite srcset
  html = html.replace(/\bsrcset\s*=\s*["']([^"']+)["']/gi, (_, srcset) => {
    const rewritten = srcset.replace(/([^\s,]+)(\s*[^,]*)?/g, (m, u, descriptor) => {
      if (!u.trim()) return m;
      return makeProxyUrl(u.trim(), baseUrl) + (descriptor || '');
    });
    return `srcset="${rewritten}"`;
  });

  // Rewrite <source src>
  html = html.replace(/(<source\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (_, pre, src, post) =>
    pre + makeProxyUrl(src, baseUrl) + post);

  // Rewrite <video>, <audio>, <iframe> src
  html = html.replace(/(<(?:video|audio|iframe)\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (_, pre, src, post) =>
    pre + makeProxyUrl(src, baseUrl) + post);

  // Rewrite inline style url()
  html = html.replace(/url\s*\(\s*['"]?([^'")}\s]+)['"]?\s*\)/gi, (match, u) => {
    if (u.startsWith('data:') || u.startsWith('#')) return match;
    return `url(${makeProxyUrl(u, baseUrl)})`;
  });

  // Inject WCS selector script before </body>
  const selectorScript = `<script>
(function() {
  var selectedEl = null;
  var selectMode = true;
  window.addEventListener('message', function(e) {
    if (!e.data || !e.data.type) return;
    var d = e.data;
    if (d.type === 'SET_SELECT_MODE') { selectMode = d.value; if (!selectMode && selectedEl) { selectedEl.classList.remove('__wcs_sel__'); selectedEl = null; } }
    if (d.type === 'APPLY_STYLE') { var el = byPath(d.path); if (el) { var old = el.style[d.prop]; el.style[d.prop] = d.value; window.parent.postMessage({type:'STYLE_APPLIED',prop:d.prop,value:d.value,oldValue:old,path:d.path},'*'); } }
    if (d.type === 'APPLY_TEXT') { var el = byPath(d.path); if (el) { if (d.htmlMode) el.innerHTML = d.value; else el.textContent = d.value; } }
    if (d.type === 'APPLY_ATTR') { var el = byPath(d.path); if (el) el.setAttribute(d.attr, d.value); }
    if (d.type === 'DELETE_ELEMENT') { var el = byPath(d.path); if (el && el.parentNode) { el.parentNode.removeChild(el); selectedEl = null; } }
    if (d.type === 'DUPLICATE_ELEMENT') { var el = byPath(d.path); if (el && el.parentNode) { var c = el.cloneNode(true); c.classList.remove('__wcs_sel__'); el.parentNode.insertBefore(c, el.nextSibling); window.parent.postMessage({type:'DOM_CHANGED'},'*'); } }
    if (d.type === 'GET_DOM_TREE') { window.parent.postMessage({type:'DOM_TREE', tree: buildTree(document.body, 0)}, '*'); }
    if (d.type === 'SELECT_BY_PATH') { var el = byPath(d.path); if (el) { if (selectedEl) selectedEl.classList.remove('__wcs_sel__'); selectedEl = el; el.classList.add('__wcs_sel__'); sendInfo(el); } }
    if (d.type === 'APPLY_CSS_TEXT') { var el = byPath(d.path); if (el) el.style.cssText = d.cssText; }
  });
  function getPath(el) { var path = []; while (el && el !== document.documentElement) { var idx = Array.from(el.parentNode ? el.parentNode.children : []).indexOf(el); path.unshift(idx); el = el.parentNode; } return path.join('-'); }
  function byPath(p) { if (p == null) return null; var parts = String(p).split('-').map(Number); var el = document.documentElement; for (var i=0;i<parts.length;i++) { if (!el.children[parts[i]]) return null; el = el.children[parts[i]]; } return el; }
  function sendInfo(el) { var cs = window.getComputedStyle(el); var rect = el.getBoundingClientRect(); window.parent.postMessage({ type:'ELEMENT_SELECTED', tag:el.tagName.toLowerCase(), id:el.id||'', className:(typeof el.className==='string'?el.className.replace('__wcs_sel__','').trim():''), text:(el.textContent||'').substring(0,500), innerHTML:(el.innerHTML||'').substring(0,2000), path:getPath(el), src:el.src||el.getAttribute('src')||'', alt:el.alt||'', href:el.href||el.getAttribute('href')||'', styles:{ color:el.style.color||cs.color, backgroundColor:el.style.backgroundColor||cs.backgroundColor, fontSize:el.style.fontSize||cs.fontSize, fontFamily:el.style.fontFamily||cs.fontFamily, fontWeight:el.style.fontWeight||cs.fontWeight, lineHeight:el.style.lineHeight||cs.lineHeight, letterSpacing:el.style.letterSpacing||cs.letterSpacing, textAlign:el.style.textAlign||cs.textAlign, marginTop:cs.marginTop, marginRight:cs.marginRight, marginBottom:cs.marginBottom, marginLeft:cs.marginLeft, paddingTop:cs.paddingTop, paddingRight:cs.paddingRight, paddingBottom:cs.paddingBottom, paddingLeft:cs.paddingLeft, width:el.style.width||cs.width, height:el.style.height||cs.height, display:el.style.display||cs.display, opacity:el.style.opacity||cs.opacity, borderWidth:cs.borderWidth, borderStyle:cs.borderStyle, borderColor:cs.borderColor, borderRadius:cs.borderRadius, boxShadow:el.style.boxShadow||cs.boxShadow, inlineStyle:el.getAttribute('style')||'' }, rect:{width:Math.round(rect.width),height:Math.round(rect.height),top:Math.round(rect.top),left:Math.round(rect.left)} },'*'); }
  function buildTree(el, depth) { if (!el || depth > 5) return null; var ch = []; for (var i=0;i<el.children.length&&i<25;i++) { var c=buildTree(el.children[i],depth+1); if(c) ch.push(c); } return { tag:el.tagName?el.tagName.toLowerCase():'#text', id:el.id||'', className:(typeof el.className==='string'?el.className.replace('__wcs_sel__','').trim().split(' ').slice(0,3).join(' '):''), path:getPath(el), children:ch }; }
  var style = document.createElement('style');
  style.textContent = '.__wcs_sel__{outline:2.5px solid #6366f1 !important;outline-offset:2px !important;} .__wcs_hov__{outline:1px dashed rgba(99,102,241,0.6)!important;outline-offset:1px!important;}';
  (document.head||document.documentElement).appendChild(style);
  document.addEventListener('click', function(e) { if(!selectMode) return; var el=e.target; if(!el||el===document.documentElement||el===document.body) return; e.preventDefault(); e.stopPropagation(); if(selectedEl) selectedEl.classList.remove('__wcs_sel__'); selectedEl=el; el.classList.add('__wcs_sel__'); sendInfo(el); }, true);
  var hov=null;
  document.addEventListener('mouseover', function(e) { if(!selectMode) return; if(hov&&hov!==selectedEl) hov.classList.remove('__wcs_hov__'); hov=e.target; if(hov&&hov!==selectedEl) hov.classList.add('__wcs_hov__'); }, true);
  document.addEventListener('mouseout', function(e) { if(hov&&hov!==selectedEl) hov.classList.remove('__wcs_hov__'); }, true);
  document.addEventListener('contextmenu', function(e) { if(!selectMode) return; var el=e.target; if(!el) return; e.preventDefault(); if(selectedEl) selectedEl.classList.remove('__wcs_sel__'); selectedEl=el; el.classList.add('__wcs_sel__'); sendInfo(el); window.parent.postMessage({type:'SHOW_CONTEXT_MENU',x:e.clientX,y:e.clientY},'*'); }, true);
  window.parent.postMessage({type:'IFRAME_READY'},'*');
})();
<\/script>`;

  if (html.includes('</body>')) {
    html = html.replace(/<\/body>/i, selectorScript + '</body>');
  } else {
    html += selectorScript;
  }

  return html;
}

function rewriteCss(css, baseUrl) {
  return css.replace(/url\s*\(\s*(['"]?)([^'")\s]+)\1\s*\)/gi, (match, quote, u) => {
    if (u.startsWith('data:') || u.startsWith('#')) return match;
    return `url(${makeProxyUrl(u, baseUrl)})`;
  });
}

function fetchUrl(targetUrl, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Too many redirects'));

    let parsedUrl;
    try { parsedUrl = new URL(targetUrl); } catch (e) { return reject(e); }

    const transport = parsedUrl.protocol === 'https:' ? https : http;

    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'identity',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
      timeout: 25000,
    };

    const req = transport.request(options, (proxyRes) => {
      if ([301, 302, 303, 307, 308].includes(proxyRes.statusCode)) {
        const loc = proxyRes.headers['location'];
        if (loc) {
          let redirectUrl;
          try { redirectUrl = new URL(loc, targetUrl).href; } catch { redirectUrl = loc; }
          proxyRes.resume();
          return fetchUrl(redirectUrl, redirects + 1).then(resolve).catch(reject);
        }
      }

      const chunks = [];
      proxyRes.on('data', chunk => chunks.push(chunk));
      proxyRes.on('end', () => {
        resolve({
          statusCode: proxyRes.statusCode,
          headers: proxyRes.headers,
          body: Buffer.concat(chunks),
          finalUrl: targetUrl,
        });
      });
      proxyRes.on('error', reject);
    });

    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
    req.on('error', reject);
    req.end();
  });
}

module.exports = async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const targetUrl = req.query.url;
  if (!targetUrl) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }

  try {
    const result = await fetchUrl(decodeURIComponent(targetUrl));

    const contentType = result.headers['content-type'] || '';
    res.setHeader('Content-Type', contentType || 'text/plain');
    res.setHeader('Access-Control-Allow-Origin', '*');
    // Intentionally NOT passing: x-frame-options, csp, etc.

    const isHtml = contentType.includes('text/html');
    const isCss = contentType.includes('text/css');

    if (isHtml) {
      let html = result.body.toString('utf8');
      html = rewriteHtml(html, result.finalUrl || targetUrl);
      res.status(result.statusCode || 200).send(html);
    } else if (isCss) {
      let css = result.body.toString('utf8');
      css = rewriteCss(css, result.finalUrl || targetUrl);
      res.status(result.statusCode || 200).send(css);
    } else {
      res.status(result.statusCode || 200).send(result.body);
    }
  } catch (err) {
    console.error('Proxy error:', err.message);
    res.status(502).json({ error: err.message });
  }
};
