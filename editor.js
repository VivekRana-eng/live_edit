/* ═══════════════════════════════════════════════════
   WebClone Studio — editor.js
   All editor controls: properties, DOM tree, CSS
═══════════════════════════════════════════════════ */

// ── Current element data ─────────────────────────
let currentElement = null;
let isHtmlMode = false;

// ── When element is selected from iframe ─────────
function onElementSelected(data) {
  currentElement = data;
  state.selectedPath = data.path;

  // Show properties panel
  document.getElementById('noSelection').style.display = 'none';
  document.getElementById('elementInfoBar').style.display = 'flex';
  document.getElementById('tabProperties').classList.remove('hidden');

  // Update element info bar
  document.getElementById('elTagName').textContent = `<${data.tag}>`;
  document.getElementById('elIdName').textContent = data.id ? `#${data.id}` : '';
  document.getElementById('elClassName').textContent =
    data.className ? `.${data.className.replace(/ +/g, '.')}` : '';

  // Populate all controls
  populateTextSection(data);
  populateTypographySection(data.styles);
  populateColorSection(data.styles);
  populateSpacingSection(data.styles);
  populateBorderSection(data.styles);
  populateImageSection(data);
  populateCssTab(data);

  // Switch to properties tab
  switchEditorTab('properties');
}

// ── TEXT SECTION ─────────────────────────────────
function populateTextSection(data) {
  const textarea = document.getElementById('textContent');
  if (isHtmlMode) {
    textarea.value = data.innerHTML || '';
  } else {
    textarea.value = data.text || '';
  }
}

function applyText() {
  if (!state.selectedPath) return;
  const val = document.getElementById('textContent').value;
  postToIframe({
    type: 'APPLY_TEXT',
    path: state.selectedPath,
    value: val,
    htmlMode: isHtmlMode
  });
}

function toggleHtmlMode() {
  isHtmlMode = document.getElementById('editHtmlMode').checked;
  if (currentElement) populateTextSection(currentElement);
}

// ── TYPOGRAPHY SECTION ─────────────────────────────
function populateTypographySection(styles) {
  if (!styles) return;

  // Font family
  const ff = document.getElementById('fontFamily');
  ff.value = '';
  for (let opt of ff.options) {
    if (styles.fontFamily && styles.fontFamily.includes(opt.value.split(',')[0].replace(/'/g,''))) {
      ff.value = opt.value; break;
    }
  }

  // Font size (strip 'px')
  const fsPx = parseFloat(styles.fontSize);
  document.getElementById('fontSize').value = isNaN(fsPx) ? '' : Math.round(fsPx);

  // Font weight
  const fw = document.getElementById('fontWeight');
  const fwVal = parseInt(styles.fontWeight) || 400;
  fw.value = fwVal.toString();

  // Line height
  document.getElementById('lineHeight').value = parseFloat(styles.lineHeight) || '';

  // Letter spacing
  const lsPx = parseFloat(styles.letterSpacing);
  document.getElementById('letterSpacing').value = isNaN(lsPx) ? '' : lsPx;

  // Text decorations
  updateDecorationBtns(styles);
}

function updateDecorationBtns(styles) {
  const isB = (parseInt(styles.fontWeight) >= 700);
  const isI = styles.fontStyle === 'italic';
  const isU = styles.textDecoration && styles.textDecoration.includes('underline');
  const isS = styles.textDecoration && styles.textDecoration.includes('line-through');
  document.getElementById('boldBtn').classList.toggle('active', isB);
  document.getElementById('italicBtn').classList.toggle('active', isI);
  document.getElementById('underlineBtn').classList.toggle('active', isU);
  document.getElementById('strikeBtn').classList.toggle('active', isS);
}

function toggleTextDecoration(type) {
  if (!state.selectedPath) return;
  switch (type) {
    case 'bold': {
      const btn = document.getElementById('boldBtn');
      const isActive = btn.classList.contains('active');
      applyStyle('fontWeight', isActive ? '400' : '700');
      btn.classList.toggle('active', !isActive);
      break;
    }
    case 'italic': {
      const btn = document.getElementById('italicBtn');
      const isActive = btn.classList.contains('active');
      applyStyle('fontStyle', isActive ? 'normal' : 'italic');
      btn.classList.toggle('active', !isActive);
      break;
    }
    case 'underline': {
      const btn = document.getElementById('underlineBtn');
      const isActive = btn.classList.contains('active');
      applyStyle('textDecoration', isActive ? 'none' : 'underline');
      btn.classList.toggle('active', !isActive);
      break;
    }
    case 'strikethrough': {
      const btn = document.getElementById('strikeBtn');
      const isActive = btn.classList.contains('active');
      applyStyle('textDecoration', isActive ? 'none' : 'line-through');
      btn.classList.toggle('active', !isActive);
      break;
    }
  }
}

// ── COLOR SECTION ─────────────────────────────────
function populateColorSection(styles) {
  if (!styles) return;

  const textColor = rgbToHex(styles.color) || '#000000';
  document.getElementById('textColor').value = textColor;
  document.getElementById('textColorHex').value = textColor;

  const bgColor = rgbToHex(styles.backgroundColor) || '#ffffff';
  if (bgColor !== 'transparent') {
    document.getElementById('bgColor').value = bgColor;
    document.getElementById('bgColorHex').value = bgColor;
  } else {
    document.getElementById('bgColorHex').value = 'transparent';
  }

  const borderColor = rgbToHex(styles.borderColor) || '#cccccc';
  document.getElementById('borderColor').value = borderColor;
  document.getElementById('borderColorHex').value = borderColor;
}

function syncColor(inputId, hexValue) {
  const isValid = /^#[0-9a-f]{3,6}$/i.test(hexValue);
  if (isValid) {
    document.getElementById(inputId).value = hexValue;
    // Auto-apply
    if (inputId === 'textColor') applyStyle('color', hexValue);
    if (inputId === 'bgColor') applyStyle('backgroundColor', hexValue);
    if (inputId === 'borderColor') applyBorderColor(hexValue);
  }
}

function applyBorderColor(color) {
  applyStyle('borderColor', color);
}

// ── SPACING SECTION ─────────────────────────────
function populateSpacingSection(styles) {
  if (!styles) return;

  document.getElementById('marginTop').value = parseFloat(styles.marginTop) || '';
  document.getElementById('marginRight').value = parseFloat(styles.marginRight) || '';
  document.getElementById('marginBottom').value = parseFloat(styles.marginBottom) || '';
  document.getElementById('marginLeft').value = parseFloat(styles.marginLeft) || '';

  document.getElementById('paddingTop').value = parseFloat(styles.paddingTop) || '';
  document.getElementById('paddingRight').value = parseFloat(styles.paddingRight) || '';
  document.getElementById('paddingBottom').value = parseFloat(styles.paddingBottom) || '';
  document.getElementById('paddingLeft').value = parseFloat(styles.paddingLeft) || '';

  document.getElementById('elWidth').value = styles.width !== 'auto' ? styles.width : '';
  document.getElementById('elHeight').value = styles.height !== 'auto' ? styles.height : '';

  const display = document.getElementById('elDisplay');
  display.value = styles.display || 'block';

  const opacity = parseFloat(styles.opacity);
  document.getElementById('elOpacity').value = isNaN(opacity) ? 1 : opacity;
  document.getElementById('opacityVal').textContent = Math.round((isNaN(opacity) ? 1 : opacity) * 100) + '%';
}

function applyBox(prop, val) {
  if (!state.selectedPath) return;
  const unit = /^\d+$/.test(val) ? val + 'px' : val;
  applyStyle(prop, unit);
}

// ── BORDER SECTION ───────────────────────────────
function populateBorderSection(styles) {
  if (!styles) return;

  const bw = parseFloat(styles.borderWidth) || 0;
  document.getElementById('borderWidth').value = bw;

  document.getElementById('borderStyle').value = styles.borderStyle || 'solid';

  const br = parseFloat(styles.borderRadius) || 0;
  document.getElementById('borderRadius').value = br;
  document.getElementById('borderRadiusVal').textContent = br + 'px';
}

function applyBorderWidth(val) {
  applyStyle('borderWidth', val + 'px');
  // Also set style to solid if none
  if (parseInt(val) > 0) {
    const bs = document.getElementById('borderStyle').value;
    if (bs === 'none') {
      document.getElementById('borderStyle').value = 'solid';
      applyStyle('borderStyle', 'solid');
    }
  }
}

function applyShadow(val) {
  applyStyle('boxShadow', val);
}

// ── IMAGE SECTION ───────────────────────────────
function populateImageSection(data) {
  const imgSection = document.getElementById('sectionImage');
  if (data.tag === 'img') {
    imgSection.classList.remove('hidden');
    document.getElementById('imgSrc').value = data.src || '';
    document.getElementById('imgAlt').value = data.alt || '';
    document.getElementById('imgObjectFit').value = (data.styles && data.styles.objectFit) || 'fill';
  } else {
    imgSection.classList.add('hidden');
  }
}

function applyImageSrc(val) {
  if (!state.selectedPath) return;
  postToIframe({ type: 'APPLY_ATTR', path: state.selectedPath, attr: 'src', value: val });
}

function applyAttr(attr, val) {
  if (!state.selectedPath) return;
  postToIframe({ type: 'APPLY_ATTR', path: state.selectedPath, attr: attr, value: val });
}

function uploadImage(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = (e) => {
    const dataUrl = e.target.result;
    document.getElementById('imgSrc').value = 'data:image uploaded';
    applyImageSrc(dataUrl);
    showToast('Image uploaded!', 'success');
  };
  reader.readAsDataURL(file);
}

// ── CSS TAB ──────────────────────────────────────
function populateCssTab(data) {
  document.getElementById('cssElTag').textContent = `<${data.tag}>${data.id ? ' #'+data.id : ''}`;
  if (data.styles && data.styles.inlineStyle) {
    document.getElementById('cssEditor').value = formatCssText(data.styles.inlineStyle);
  } else {
    document.getElementById('cssEditor').value = '';
  }

  // Show computed styles
  if (data.styles) {
    const list = document.getElementById('computedList');
    list.innerHTML = '';
    const keyProps = ['color','backgroundColor','fontSize','fontFamily','fontWeight',
                      'display','width','height','padding','margin','borderRadius','boxShadow'];
    keyProps.forEach(prop => {
      const val = data.styles[prop];
      if (val && val !== 'none' && val !== 'normal' && val !== 'auto') {
        const item = document.createElement('div');
        item.className = 'computed-item';
        item.innerHTML = `<span class="computed-prop">${camelToKebab(prop)}</span><span class="computed-val">${val}</span>`;
        list.appendChild(item);
      }
    });
  }
}

function applyCustomCSS() {
  if (!state.selectedPath) return;
  const cssText = document.getElementById('cssEditor').value;
  postToIframe({ type: 'APPLY_CSS_TEXT', path: state.selectedPath, cssText: cssText });
  showToast('CSS applied!', 'success');
}

function formatCssText(inlineStyle) {
  if (!inlineStyle) return '';
  return inlineStyle.split(';')
    .map(s => s.trim())
    .filter(Boolean)
    .join(';\n') + ';';
}

// ── ELEMENT ACTIONS ───────────────────────────────
function duplicateElement() {
  if (!state.selectedPath) return;
  postToIframe({ type: 'DUPLICATE_ELEMENT', path: state.selectedPath });
  showToast('Element duplicated', 'success');
}

function addSiblingBefore() {
  if (!state.selectedPath) return;
  const tag = document.getElementById('newElementType').value;
  postToIframe({ type: 'ADD_SIBLING_BEFORE', path: state.selectedPath, tag });
  showToast(`Added <${tag}> before element`, 'success');
}

function addSiblingAfter() {
  if (!state.selectedPath) return;
  const tag = document.getElementById('newElementType').value;
  postToIframe({ type: 'ADD_SIBLING_AFTER', path: state.selectedPath, tag });
  showToast(`Added <${tag}> after element`, 'success');
}

function addChild() {
  if (!state.selectedPath) return;
  const tag = document.getElementById('newElementType').value;
  postToIframe({ type: 'ADD_CHILD', path: state.selectedPath, tag });
  showToast(`Added child <${tag}>`, 'success');
}

function moveElementUp() {
  if (!state.selectedPath) return;
  postToIframe({ type: 'MOVE_UP', path: state.selectedPath });
  showToast('Moved up', 'success');
}

function moveElementDown() {
  if (!state.selectedPath) return;
  postToIframe({ type: 'MOVE_DOWN', path: state.selectedPath });
  showToast('Moved down', 'success');
}

function deleteElement() {
  if (!state.selectedPath) return;
  postToIframe({ type: 'DELETE_ELEMENT', path: state.selectedPath });
  state.selectedPath = null;
  currentElement = null;
  document.getElementById('noSelection').style.display = 'flex';
  document.getElementById('tabProperties').classList.add('hidden');
  document.getElementById('elementInfoBar').style.display = 'none';
  showToast('Element deleted', 'success');
}

function hideElement() {
  if (!state.selectedPath) return;
  postToIframe({ type: 'HIDE_ELEMENT', path: state.selectedPath });
  showToast('Element visibility toggled', 'success');
}

// ── Core: apply style ────────────────────────────
function applyStyle(prop, value) {
  if (!state.selectedPath) return;

  // Push to undo stack
  const oldValue = currentElement && currentElement.styles ? currentElement.styles[prop] : '';
  pushUndo({ type: 'style', path: state.selectedPath, prop, oldValue, newValue: value });

  postToIframe({
    type: 'APPLY_STYLE',
    path: state.selectedPath,
    prop: prop,
    value: value
  });
}

// ── Editor tab switching ─────────────────────────
function switchEditorTab(tabName) {
  // Update tab buttons
  document.querySelectorAll('.editor-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('eTab' + tabName.charAt(0).toUpperCase() + tabName.slice(1)).classList.add('active');

  // Show/hide tab content
  document.getElementById('tabProperties').classList.toggle('hidden', tabName !== 'properties');
  document.getElementById('tabDom').classList.toggle('hidden', tabName !== 'dom');
  document.getElementById('tabCss').classList.toggle('hidden', tabName !== 'css');

  // Load DOM tree if needed
  if (tabName === 'dom') {
    postToIframe({ type: 'GET_DOM_TREE' });
  }
}

// ── Helpers ──────────────────────────────────────
function rgbToHex(rgb) {
  if (!rgb) return null;
  if (rgb.startsWith('#')) return rgb;
  if (rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return null;

  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return null;

  const r = parseInt(match[1]).toString(16).padStart(2, '0');
  const g = parseInt(match[2]).toString(16).padStart(2, '0');
  const b = parseInt(match[3]).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

function camelToKebab(str) {
  return str.replace(/([A-Z])/g, '-$1').toLowerCase();
}
