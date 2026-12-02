/* ═══════════════════════════════════════════════════
   WebClone Studio — app.js
   Core: URL fetch, iframe inject, element selection
═══════════════════════════════════════════════════ */

// ── State ─────────────────────────────────────────
const state = {
  currentUrl: null,
  currentHtml: null,
  selectedElement: null,
  selectedPath: null,
  isSelectMode: true,
  viewport: 'desktop',
  editorOpen: true,
  undoStack: [],
  redoStack: [],
  mode: 'url',
};

// Proxy endpoint — works both locally (via server.js) and on Vercel (serverless function)
const LOCAL_PROXY = '/api/proxy?url=';

// ── Init ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Keep the clone controls in the landing area, separate from the top header.
  document.getElementById('mainContent').prepend(document.getElementById('urlBarWrapper'));

  initColorPresets();
  initKeyboardShortcuts();
  initResizablePanel();
  initClickOutsideContextMenu();

  // Enter key on URL input
  document.getElementById('urlInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') cloneWebsite();
  });
});

// ── Mode Switching ───────────────────────────────
function switchMode(mode) {
  state.mode = mode;
  document.getElementById('tabUrl').classList.toggle('active', mode === 'url');
  document.getElementById('tabHtml').classList.toggle('active', mode === 'html');
  document.getElementById('urlInputRow').classList.toggle('hidden', mode !== 'url');
  document.getElementById('htmlInputRow').classList.toggle('hidden', mode !== 'html');
}

// ── Quick Clone (examples) ───────────────────────
function quickClone(url) {
  document.getElementById('urlInput').value = url;
  switchMode('url');
  cloneWebsite();
}

// ── Main Clone Function ───────────────────────────
async function cloneWebsite() {
  const inputVal = document.getElementById('urlInput').value.trim();
  if (!inputVal) { showToast('Please enter a URL', 'warning'); return; }

  let targetUrl = inputVal;
  if (!/^https?:\/\//i.test(targetUrl)) targetUrl = 'https://' + targetUrl;
  document.getElementById('urlInput').value = targetUrl;

  state.currentUrl = targetUrl;
  showWorkspace();
  showLoading(true, 'Cloning website...', 'Fetching via proxy...');

  try {
    // First check that our local server is running
    const proxyUrl = LOCAL_PROXY + encodeURIComponent(targetUrl);
    updateLoadingText('Fetching ' + new URL(targetUrl).hostname + '...', 'Loading HTML + CSS + JS + Images...');

    const res = await fetch(proxyUrl, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`Server returned ${res.status}`);

    const html = await res.text();
    if (!html || html.trim().length < 50) throw new Error('Empty response from server');

    // The server already rewrote all resource URLs — just load into iframe
    state.currentHtml = html;
    loadIntoIframe(html);
    showLoading(false);
    updatePreviewTitle(targetUrl);
    showToast('Website cloned! Click any element to edit.', 'success');

  } catch (err) {
    showLoading(false);
    document.getElementById('urlBarWrapper').classList.remove('hidden');
    console.error('Clone failed:', err);

    if (err.message.includes('fetch') || err.message.includes('NetworkError') || err.message.includes('Failed to fetch')) {
      showToast('⚠️ Proxy fetch failed! Try Paste HTML mode.', 'error');
      switchMode('html');
    } else {
      showToast('Failed: ' + err.message + '. Try Paste HTML mode.', 'error');
      switchMode('html');
    }
  }
}

// ── Load HTML (paste mode) ────────────────────────
function loadHtml() {
  const html = document.getElementById('htmlInput').value.trim();
  if (!html) { showToast('Please paste HTML code first', 'warning'); return; }
  state.currentHtml = html;
  showWorkspace();
  loadIntoIframe(html);
  updatePreviewTitle('Custom HTML');
  showToast('HTML loaded!', 'success');
}

// ── Show server not running error ─────────────
function showServerNotRunningError() {
  const frame = document.getElementById('previewFrame');
  frame.srcdoc = `
  <html><head><style>
    body { margin:0; background:#0a0b0f; display:flex; align-items:center; justify-content:center; height:100vh; font-family:Inter,sans-serif; color:#f1f2f6; }
    .box { text-align:center; padding:40px; max-width:480px; }
    .icon { font-size:48px; margin-bottom:16px; }
    h2 { color:#ef4444; margin-bottom:12px; font-size:20px; }
    p { color:#8b92a9; line-height:1.6; margin-bottom:8px; font-size:14px; }
    code { background:#1e2230; padding:3px 8px; border-radius:5px; color:#6366f1; font-family:monospace; display:block; margin:12px 0; padding:12px; font-size:13px; }
    .note { font-size:12px; color:#4f566b; margin-top:16px; }
  </style></head>
  <body><div class='box'>
    <div class='icon'>⚠️</div>
    <h2>Server Not Running</h2>
    <p>WebClone Studio needs a local server to clone websites properly.</p>
    <p>Open a terminal in the project folder and run:</p>
    <code>node server.js</code>
    <p>Then try cloning again!</p>
    <p class='note'>The server fetches websites server-side, strips security headers,<br>and loads CSS + JS + Images correctly.</p>
  </div></body></html>`;
}


// ── Load HTML into iframe ─────────────────────────
function loadIntoIframe(html) {
  const frame = document.getElementById('previewFrame');

  // Inject our selection script into the HTML
  const injectedScript = `
<script id="webclone-editor-runtime">
(function() {
  var selectedEl = null;
  var selectMode = true;

  // Listen for select mode toggle from parent
  window.addEventListener('message', function(e) {
    if (e.data && e.data.type === 'SET_SELECT_MODE') {
      selectMode = e.data.value;
      if (!selectMode && selectedEl) {
        selectedEl.classList.remove('__wcs_selected__');
        selectedEl = null;
      }
    }
    if (e.data && e.data.type === 'APPLY_STYLE') {
      var el = getElementByPath(e.data.path);
      if (el) {
        var old = el.style[e.data.prop];
        el.style[e.data.prop] = e.data.value;
        window.parent.postMessage({type:'STYLE_APPLIED', prop:e.data.prop, value:e.data.value, oldValue:old, path:e.data.path}, '*');
      }
    }
    if (e.data && e.data.type === 'APPLY_TEXT') {
      var el = getElementByPath(e.data.path);
      if (el) {
        if (e.data.htmlMode) el.innerHTML = e.data.value;
        else el.textContent = e.data.value;
      }
    }
    if (e.data && e.data.type === 'APPLY_ATTR') {
      var el = getElementByPath(e.data.path);
      if (el) el.setAttribute(e.data.attr, e.data.value);
    }
    if (e.data && e.data.type === 'DELETE_ELEMENT') {
      var el = getElementByPath(e.data.path);
      if (el && el.parentNode) { el.parentNode.removeChild(el); selectedEl = null; }
    }
    if (e.data && e.data.type === 'DUPLICATE_ELEMENT') {
      var el = getElementByPath(e.data.path);
      if (el && el.parentNode) {
        var clone = el.cloneNode(true);
        clone.classList.remove('__wcs_selected__');
        el.parentNode.insertBefore(clone, el.nextSibling);
        window.parent.postMessage({type:'DOM_CHANGED'}, '*');
      }
    }
    if (e.data && e.data.type === 'ADD_SIBLING_BEFORE') {
      var el = getElementByPath(e.data.path);
      if (el && el.parentNode) {
        var newEl = document.createElement(e.data.tag || 'div');
        newEl.textContent = 'New ' + (e.data.tag || 'div') + ' element';
        newEl.style.padding = '8px';
        el.parentNode.insertBefore(newEl, el);
        window.parent.postMessage({type:'DOM_CHANGED'}, '*');
      }
    }
    if (e.data && e.data.type === 'ADD_SIBLING_AFTER') {
      var el = getElementByPath(e.data.path);
      if (el && el.parentNode) {
        var newEl = document.createElement(e.data.tag || 'div');
        newEl.textContent = 'New ' + (e.data.tag || 'div') + ' element';
        newEl.style.padding = '8px';
        el.parentNode.insertBefore(newEl, el.nextSibling);
        window.parent.postMessage({type:'DOM_CHANGED'}, '*');
      }
    }
    if (e.data && e.data.type === 'ADD_CHILD') {
      var el = getElementByPath(e.data.path);
      if (el) {
        var newEl = document.createElement(e.data.tag || 'div');
        newEl.textContent = 'New child element';
        newEl.style.padding = '8px';
        el.appendChild(newEl);
        window.parent.postMessage({type:'DOM_CHANGED'}, '*');
      }
    }
    if (e.data && e.data.type === 'MOVE_UP') {
      var el = getElementByPath(e.data.path);
      if (el && el.previousElementSibling) {
        el.parentNode.insertBefore(el, el.previousElementSibling);
        window.parent.postMessage({type:'DOM_CHANGED'}, '*');
      }
    }
    if (e.data && e.data.type === 'MOVE_DOWN') {
      var el = getElementByPath(e.data.path);
      if (el && el.nextElementSibling) {
        el.parentNode.insertBefore(el.nextElementSibling, el);
        window.parent.postMessage({type:'DOM_CHANGED'}, '*');
      }
    }
    if (e.data && e.data.type === 'HIDE_ELEMENT') {
      var el = getElementByPath(e.data.path);
      if (el) {
        el.style.display = el.style.display === 'none' ? '' : 'none';
      }
    }
    if (e.data && e.data.type === 'GET_DOM_TREE') {
      var tree = buildDomTree(document.body, 0);
      window.parent.postMessage({type:'DOM_TREE', tree: tree}, '*');
    }
    if (e.data && e.data.type === 'SELECT_BY_PATH') {
      var el = getElementByPath(e.data.path);
      if (el) {
        if (selectedEl) selectedEl.classList.remove('__wcs_selected__');
        selectedEl = el;
        el.classList.add('__wcs_selected__');
        sendElementInfo(el);
      }
    }
    if (e.data && e.data.type === 'APPLY_CSS_TEXT') {
      var el = getElementByPath(e.data.path);
      if (el) el.style.cssText = e.data.cssText;
    }
  });

  function getElementPath(el) {
    var path = [];
    while (el && el !== document.documentElement) {
      var idx = Array.from(el.parentNode ? el.parentNode.children : []).indexOf(el);
      path.unshift(idx);
      el = el.parentNode;
    }
    return path.join('-');
  }

  function getElementByPath(pathStr) {
    if (!pathStr && pathStr !== 0) return null;
    var parts = String(pathStr).split('-').map(Number);
    var el = document.documentElement;
    for (var i = 0; i < parts.length; i++) {
      if (!el.children[parts[i]]) return null;
      el = el.children[parts[i]];
    }
    return el;
  }

  function sendElementInfo(el) {
    var cs = window.getComputedStyle(el);
    var rect = el.getBoundingClientRect();
    window.parent.postMessage({
      type: 'ELEMENT_SELECTED',
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      className: el.className && typeof el.className === 'string' ? el.className.replace('__wcs_selected__','').trim() : '',
      text: el.textContent ? el.textContent.substring(0, 500) : '',
      innerHTML: el.innerHTML ? el.innerHTML.substring(0, 2000) : '',
      path: getElementPath(el),
      src: el.src || el.getAttribute('src') || '',
      alt: el.alt || '',
      href: el.href || el.getAttribute('href') || '',
      styles: {
        color: el.style.color || cs.color,
        backgroundColor: el.style.backgroundColor || cs.backgroundColor,
        fontSize: el.style.fontSize || cs.fontSize,
        fontFamily: el.style.fontFamily || cs.fontFamily,
        fontWeight: el.style.fontWeight || cs.fontWeight,
        lineHeight: el.style.lineHeight || cs.lineHeight,
        letterSpacing: el.style.letterSpacing || cs.letterSpacing,
        textAlign: el.style.textAlign || cs.textAlign,
        marginTop: cs.marginTop, marginRight: cs.marginRight,
        marginBottom: cs.marginBottom, marginLeft: cs.marginLeft,
        paddingTop: cs.paddingTop, paddingRight: cs.paddingRight,
        paddingBottom: cs.paddingBottom, paddingLeft: cs.paddingLeft,
        width: el.style.width || cs.width,
        height: el.style.height || cs.height,
        display: el.style.display || cs.display,
        opacity: el.style.opacity || cs.opacity,
        borderWidth: cs.borderWidth,
        borderStyle: cs.borderStyle,
        borderColor: cs.borderColor,
        borderRadius: cs.borderRadius,
        boxShadow: el.style.boxShadow || cs.boxShadow,
        inlineStyle: el.getAttribute('style') || '',
      },
      rect: { width: Math.round(rect.width), height: Math.round(rect.height), top: Math.round(rect.top), left: Math.round(rect.left) }
    }, '*');
  }

  function buildDomTree(el, depth) {
    if (!el || depth > 6) return null;
    var children = [];
    for (var i = 0; i < el.children.length && i < 30; i++) {
      var child = buildDomTree(el.children[i], depth + 1);
      if (child) children.push(child);
    }
    return {
      tag: el.tagName ? el.tagName.toLowerCase() : '#text',
      id: el.id || '',
      className: el.className && typeof el.className === 'string' ? el.className.replace('__wcs_selected__','').trim().split(' ').slice(0,3).join(' ') : '',
      path: getElementPath(el),
      children: children,
      hasChildren: el.children.length > 0
    };
  }

  // Inject selection styles
  var style = document.createElement('style');
  style.id = 'webclone-editor-styles';
  style.textContent = '.__wcs_selected__ { outline: 2px solid #6366f1 !important; outline-offset: 2px !important; } .__wcs_hover__ { outline: 1px dashed rgba(99,102,241,0.6) !important; outline-offset: 1px !important; }';
  document.head && document.head.appendChild(style);

  // Click handler
  document.addEventListener('click', function(e) {
    if (!selectMode) return;
    var el = e.target;
    if (!el || el === document.documentElement || el === document.body) return;
    e.preventDefault(); e.stopPropagation();

    if (selectedEl) selectedEl.classList.remove('__wcs_selected__');
    selectedEl = el;
    el.classList.add('__wcs_selected__');
    sendElementInfo(el);
  }, true);

  // Hover handler
  var hoveredEl = null;
  document.addEventListener('mouseover', function(e) {
    if (!selectMode) return;
    if (hoveredEl && hoveredEl !== selectedEl) hoveredEl.classList.remove('__wcs_hover__');
    hoveredEl = e.target;
    if (hoveredEl && hoveredEl !== selectedEl) hoveredEl.classList.add('__wcs_hover__');
  }, true);
  document.addEventListener('mouseout', function(e) {
    if (hoveredEl && hoveredEl !== selectedEl) hoveredEl.classList.remove('__wcs_hover__');
  }, true);

  // Right-click context menu
  document.addEventListener('contextmenu', function(e) {
    if (!selectMode) return;
    var el = e.target;
    if (!el || el === document.documentElement) return;
    e.preventDefault();
    if (selectedEl) selectedEl.classList.remove('__wcs_selected__');
    selectedEl = el;
    el.classList.add('__wcs_selected__');
    sendElementInfo(el);
    window.parent.postMessage({type:'SHOW_CONTEXT_MENU', x: e.clientX, y: e.clientY}, '*');
  }, true);

  // Notify parent that iframe is ready
  window.addEventListener('load', function() {
    window.parent.postMessage({type:'IFRAME_READY'}, '*');
  });
  if (document.readyState === 'complete') {
    window.parent.postMessage({type:'IFRAME_READY'}, '*');
  }
})();
<\/script>`;

  // Inject script before </body> or at end
  let finalHtml = html;
  if (finalHtml.includes('</body>')) {
    finalHtml = finalHtml.replace('</body>', injectedScript + '</body>');
  } else {
    finalHtml += injectedScript;
  }

  frame.srcdoc = finalHtml;

  // Listen to iframe messages
  window.removeEventListener('message', handleIframeMessage);
  window.addEventListener('message', handleIframeMessage);
}

// ── Handle messages from iframe ─────────────────
function handleIframeMessage(e) {
  if (!e.data || !e.data.type) return;

  switch (e.data.type) {
    case 'ELEMENT_SELECTED':
      onElementSelected(e.data);
      break;
    case 'IFRAME_READY':
      console.log('iframe ready');
      break;
    case 'DOM_CHANGED':
      refreshDomTree();
      break;
    case 'SHOW_CONTEXT_MENU':
      showContextMenu(e.data.x, e.data.y);
      break;
    case 'DOM_TREE':
      renderDomTree(e.data.tree);
      break;
    case 'STYLE_APPLIED':
      // could update undo stack
      break;
  }
}

// ── Show workspace ───────────────────────────────
function showWorkspace() {
  document.getElementById('welcomeScreen').classList.add('hidden');
  document.getElementById('workspace').classList.remove('hidden');
  document.getElementById('urlBarWrapper').classList.add('hidden');
  document.getElementById('noSelection').style.display = 'flex';
  document.getElementById('tabProperties').classList.add('hidden');
  document.getElementById('elementInfoBar') && (document.getElementById('elementInfoBar').style.display = 'none');
  document.getElementById('downloadDesignBtn').disabled = false;
}

// Download the live iframe DOM so every visual edit is included in the exported page.
function downloadDesign() {
  const frame = document.getElementById('previewFrame');
  const frameDoc = frame && frame.contentDocument;
  if (!frameDoc || !frameDoc.documentElement) {
    showToast('Load a design before downloading it', 'warning');
    return;
  }

  try {
    const exportedDoc = frameDoc.documentElement.cloneNode(true);
    exportedDoc.querySelector('#webclone-editor-runtime')?.remove();
    exportedDoc.querySelector('#webclone-editor-styles')?.remove();
    exportedDoc.querySelectorAll('.__wcs_selected__, .__wcs_hover__').forEach(el => {
      el.classList.remove('__wcs_selected__', '__wcs_hover__');
    });

    const html = '<!DOCTYPE html>\n' + exportedDoc.outerHTML;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    let name = 'edited-design';
    try { name = new URL(state.currentUrl).hostname.replace(/^www\./, '') || name; } catch (_) {}
    link.href = downloadUrl;
    link.download = `${name}-edited.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(downloadUrl);
    showToast('Edited design downloaded!', 'success');
  } catch (err) {
    console.error('Download failed:', err);
    showToast('Could not export this design', 'error');
  }
}

// ── Loading overlay ───────────────────────────────
function showLoading(show, text = '', sub = '') {
  const ov = document.getElementById('loadingOverlay');
  ov.classList.toggle('hidden', !show);
  if (text) document.getElementById('loaderText').textContent = text;
  if (sub) document.getElementById('loaderSub').textContent = sub;
}
function updateLoadingText(text, sub) {
  document.getElementById('loaderText').textContent = text;
  if (sub) document.getElementById('loaderSub').textContent = sub;
}

// ── Viewport controls ────────────────────────────
function setViewport(type) {
  state.viewport = type;
  const container = document.getElementById('iframeContainer');
  container.className = 'iframe-container';
  if (type !== 'desktop') container.classList.add(`viewport-${type}`);

  document.getElementById('viewportLabel').textContent =
    type.charAt(0).toUpperCase() + type.slice(1);

  ['desktopViewBtn', 'tabletViewBtn', 'mobileViewBtn'].forEach(id => {
    document.getElementById(id).classList.remove('active');
  });
  document.getElementById(type + 'ViewBtn').classList.add('active');
}

// ── Toggle select mode ───────────────────────────
function toggleSelectMode() {
  state.isSelectMode = !state.isSelectMode;
  const btn = document.getElementById('selectModeBtn');
  btn.classList.toggle('active', state.isSelectMode);
  btn.title = state.isSelectMode ? 'Select Mode: ON' : 'Select Mode: OFF';
  postToIframe({ type: 'SET_SELECT_MODE', value: state.isSelectMode });
  showToast(state.isSelectMode ? 'Select mode: ON — Click any element' : 'Select mode: OFF — Normal browsing', 'success');
}

// ── Toggle editor panel ──────────────────────────
function toggleEditor() {
  state.editorOpen = !state.editorOpen;
  document.getElementById('editorPanel').classList.toggle('collapsed', !state.editorOpen);
  document.getElementById('toggleEditorBtn').classList.toggle('active', state.editorOpen);
}

// ── Refresh clone ────────────────────────────────
function refreshClone() {
  if (state.currentHtml) {
    loadIntoIframe(state.currentHtml);
    state.selectedElement = null;
    state.selectedPath = null;
    showToast('Preview refreshed', 'success');
  } else if (state.currentUrl) {
    cloneWebsite();
  }
}

// ── Update preview title ─────────────────────────
function updatePreviewTitle(url) {
  let display = url;
  try { display = new URL(url).hostname; } catch (e) { display = 'Custom HTML'; }
  document.getElementById('previewTitle').textContent = display;
}

// ── Post message to iframe ───────────────────────
function postToIframe(msg) {
  const frame = document.getElementById('previewFrame');
  if (frame && frame.contentWindow) {
    frame.contentWindow.postMessage(msg, '*');
  }
}

// ── Color presets ────────────────────────────────
function initColorPresets() {
  const presets = [
    '#6366f1','#8b5cf6','#ec4899','#ef4444','#f59e0b',
    '#10b981','#22d3ee','#3b82f6','#ffffff','#000000',
    '#1e293b','#334155','#64748b','#f1f5f9','#fef3c7',
  ];
  const container = document.getElementById('presetSwatches');
  presets.forEach(color => {
    const swatch = document.createElement('div');
    swatch.className = 'preset-swatch';
    swatch.style.background = color;
    swatch.title = color;
    swatch.onclick = () => {
      // Apply to text color by default
      document.getElementById('textColor').value = color;
      document.getElementById('textColorHex').value = color;
      applyStyle('color', color);
    };
    container.appendChild(swatch);
  });
}

// ── Keyboard shortcuts ───────────────────────────
function initKeyboardShortcuts() {
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) {
      switch (e.key.toLowerCase()) {
        case 'z':
          if (e.shiftKey) { e.preventDefault(); redoAction(); }
          else { e.preventDefault(); undoAction(); }
          break;
        case 'y': e.preventDefault(); redoAction(); break;
        case 'e': e.preventDefault(); toggleEditor(); break;
      }
    }
  });
}

// ── Resizable editor panel ───────────────────────
function initResizablePanel() {
  const handle = document.getElementById('resizeHandle');
  const editorPanel = document.getElementById('editorPanel');
  let isResizing = false;
  let startX, startWidth;

  handle.addEventListener('mousedown', e => {
    isResizing = true;
    startX = e.clientX;
    startWidth = editorPanel.offsetWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('mousemove', e => {
    if (!isResizing) return;
    const diff = startX - e.clientX;
    const newWidth = Math.min(500, Math.max(240, startWidth + diff));
    editorPanel.style.width = newWidth + 'px';
  });

  document.addEventListener('mouseup', () => {
    if (isResizing) {
      isResizing = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  });
}

// ── Context menu ─────────────────────────────────
function showContextMenu(x, y) {
  const menu = document.getElementById('contextMenu');
  menu.classList.remove('hidden');

  // Adjust position relative to preview panel
  const previewPanel = document.getElementById('previewPanel');
  const previewRect = previewPanel.getBoundingClientRect();

  let menuX = previewRect.left + x;
  let menuY = previewRect.top + y;

  // Keep in viewport
  const menuW = 160, menuH = 160;
  if (menuX + menuW > window.innerWidth) menuX = window.innerWidth - menuW - 10;
  if (menuY + menuH > window.innerHeight) menuY = window.innerHeight - menuH - 10;

  menu.style.left = menuX + 'px';
  menu.style.top = menuY + 'px';
}

function initClickOutsideContextMenu() {
  document.addEventListener('click', () => {
    document.getElementById('contextMenu').classList.add('hidden');
  });
}

// ── DOM Tree ─────────────────────────────────────
function refreshDomTree() {
  if (document.getElementById('eTabDom').classList.contains('active')) {
    postToIframe({ type: 'GET_DOM_TREE' });
  }
}

function renderDomTree(node, container, depth = 0) {
  if (!node) return;

  if (!container) {
    container = document.getElementById('domTreeContainer');
    container.innerHTML = '';
  }

  const nodeEl = document.createElement('div');
  nodeEl.className = 'dom-node' + (node.path === state.selectedPath ? ' selected' : '');
  nodeEl.style.paddingLeft = (depth * 14) + 'px';

  let label = `<span class="dom-tag">&lt;${node.tag}&gt;</span>`;
  if (node.id) label += ` <span class="dom-id">#${node.id}</span>`;
  if (node.className) label += ` <span class="dom-class">.${node.className.replace(/ /g, '.')}</span>`;

  nodeEl.innerHTML = `
    <span class="dom-toggle">${node.children && node.children.length ? '▾' : ' '}</span>
    ${label}
  `;

  nodeEl.addEventListener('click', () => {
    postToIframe({ type: 'SELECT_BY_PATH', path: node.path });
    document.querySelectorAll('.dom-node').forEach(n => n.classList.remove('selected'));
    nodeEl.classList.add('selected');
  });

  container.appendChild(nodeEl);

  if (node.children && node.children.length) {
    const childContainer = document.createElement('div');
    childContainer.className = 'dom-children';
    node.children.forEach(child => renderDomTree(child, childContainer, 0));
    container.appendChild(childContainer);
  }
}

// ── Toast notifications ──────────────────────────
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  const icons = {
    success: '<svg class="toast-icon success" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>',
    error: '<svg class="toast-icon error" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    warning: '<svg class="toast-icon warning" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  };

  toast.innerHTML = `${icons[type] || icons.success}<span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ── Undo / Redo ──────────────────────────────────
function pushUndo(action) {
  state.undoStack.push(action);
  state.redoStack = [];
  updateUndoRedoBtns();
}

function undoAction() {
  if (!state.undoStack.length) return;
  const action = state.undoStack.pop();
  state.redoStack.push(action);
  // Re-apply the reverse
  if (action.type === 'style') {
    postToIframe({ type: 'APPLY_STYLE', path: action.path, prop: action.prop, value: action.oldValue });
  }
  updateUndoRedoBtns();
  showToast('Undone', 'success');
}

function redoAction() {
  if (!state.redoStack.length) return;
  const action = state.redoStack.pop();
  state.undoStack.push(action);
  if (action.type === 'style') {
    postToIframe({ type: 'APPLY_STYLE', path: action.path, prop: action.prop, value: action.newValue });
  }
  updateUndoRedoBtns();
  showToast('Redone', 'success');
}

function updateUndoRedoBtns() {
  document.getElementById('undoBtn').disabled = state.undoStack.length === 0;
  document.getElementById('redoBtn').disabled = state.redoStack.length === 0;
}

// ── Section toggle ───────────────────────────────
function toggleSection(bodyId) {
  const body = document.getElementById(bodyId);
  const header = body.previousElementSibling;
  body.classList.toggle('collapsed');
  header.classList.toggle('collapsed');
}
