/* Adds the Huddle page layout to a Figma file, checks it, and exports it for Huddle. LAYOUT is added by the build. */
/* global figma, LAYOUT, __html__ */
const SLOTS = Object.keys(LAYOUT.slots);
const COLOURS = Object.keys(LAYOUT.colors);
const REQUIRED = ['title', 'date', 'venue', 'register'];
const MARKER = new RegExp(`\\{\\s*(${[...SLOTS, ...COLOURS].join('|')})\\s*\\}`, 'i');

figma.showUI(__html__, { width: 320, height: 420, themeColors: true });

function paint(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return [{ type: 'SOLID', color: { r, g, b } }];
}

const STYLES = { 400: 'Regular', 500: 'Medium', 700: 'Bold' };

async function font(family, weight) {
  for (const name of [{ family, style: STYLES[weight] || 'Regular' }, { family, style: 'Regular' }, { family: 'Inter', style: 'Regular' }]) {
    try {
      await figma.loadFontAsync(name);
      return name;
    } catch (error) {
      // Not available in this file: try the next one.
    }
  }
  throw new Error('No font could be loaded.');
}

function add(frame, node, name, box) {
  frame.appendChild(node);
  node.name = name;
  node.x = box.x;
  node.y = box.y;
  return node;
}

async function addText(frame, characters, box, style) {
  const node = figma.createText();
  node.fontName = await font(style.font, style.weight);
  node.characters = characters;
  node.fontSize = style.size;
  node.fills = paint(style.color);
  node.textAutoResize = 'NONE';
  node.textAlignHorizontal = style.align || 'LEFT';
  node.resize(box.w, box.h);
  return add(frame, node, characters, box);
}

function isDark(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 <= 150;
}

async function createLayout() {
  const frame = figma.createFrame();
  frame.name = 'Huddle page layout';
  frame.resize(LAYOUT.width, LAYOUT.height);
  frame.clipsContent = true;
  frame.x = Math.round(figma.viewport.center.x - LAYOUT.width / 2);
  frame.y = Math.round(figma.viewport.center.y - LAYOUT.height / 2);

  for (const a of LAYOUT.art) {
    const node = a.kind === 'rect' ? figma.createRectangle() : figma.createEllipse();
    node.resize(a.w, a.h);
    node.fills = paint(a.fill);
    add(frame, node, a.name, a);
  }
  const w = LAYOUT.width / COLOURS.length;
  for (const [i, name] of COLOURS.entries()) {
    const { label, value } = LAYOUT.colors[name];
    const box = { x: i * w, y: LAYOUT.headerHeight, w, h: LAYOUT.height - LAYOUT.headerHeight };
    const node = figma.createRectangle();
    node.resize(box.w, box.h);
    node.fills = paint(value);
    add(frame, node, label, box);
    const style = { font: 'DM Sans', color: isDark(value) ? '#ffffff' : '#32142f', align: 'CENTER' };
    await addText(frame, `{${name}}`, { x: box.x, y: box.y + 62, w, h: 44 }, { ...style, size: 32, weight: 700 });
    await addText(frame, label, { x: box.x, y: box.y + 112, w, h: 30 }, { ...style, size: 20, weight: 400 });
  }
  for (const name of SLOTS) await addText(frame, `{${name}}`, LAYOUT.slots[name], LAYOUT.slots[name]);

  figma.currentPage.selection = [frame];
  figma.viewport.scrollAndZoomIntoView([frame]);
}

/** The selected frame, or the frame around the selected layer, or the only Huddle frame on the page. */
function findFrame() {
  let node = figma.currentPage.selection[0];
  while (node && node.parent && node.parent.type !== 'PAGE') node = node.parent;
  if (node && node.type === 'FRAME') return node;
  const frames = figma.currentPage.children.filter((n) => n.type === 'FRAME' && n.findOne((c) => c.type === 'TEXT' && c.characters === '{title}'));
  return frames.length === 1 ? frames[0] : null;
}

function markers(frame) {
  const found = new Map();
  for (const node of frame.findAll((n) => n.type === 'TEXT' && n.visible)) {
    const match = MARKER.exec(node.characters);
    if (match && !found.has(match[1].toLowerCase())) found.set(match[1].toLowerCase(), node);
  }
  return found;
}

function check() {
  const frame = findFrame();
  if (!frame) return { problem: 'Select your Huddle frame, or add the layout first.' };
  const found = markers(frame);
  const shape = Math.abs(frame.height / frame.width - LAYOUT.height / LAYOUT.width) < 0.02;
  return {
    frame: frame.name,
    shape,
    items: [...SLOTS, ...COLOURS].map((name) => ({ name, found: found.has(name), required: REQUIRED.includes(name) })),
    ready: shape && REQUIRED.every((name) => found.has(name)),
  };
}

async function exportLayout() {
  const frame = findFrame();
  if (!frame || !check().ready) return figma.ui.postMessage({ type: 'status', status: check() });
  const scale = LAYOUT.width / frame.width;
  const origin = frame.absoluteBoundingBox;
  const boxes = [];
  for (const [name, node] of markers(frame)) {
    // The exported layer is found by its name.
    node.name = node.characters.trim();
    if (!SLOTS.includes(name)) continue;
    const b = node.absoluteBoundingBox;
    const fontName = node.fontName === figma.mixed ? node.getRangeFontName(0, 1) : node.fontName;
    const size = node.fontSize === figma.mixed ? node.getRangeFontSize(0, 1) : node.fontSize;
    const weight = node.fontWeight === figma.mixed ? node.getRangeFontWeight(0, 1) : node.fontWeight;
    boxes.push({
      name,
      x: (b.x - origin.x) * scale,
      y: (b.y - origin.y) * scale,
      w: b.width * scale,
      h: b.height * scale,
      size: size * scale,
      weight,
      font: fontName.family,
      align: { CENTER: 'center', RIGHT: 'right' }[node.textAlignHorizontal] || 'left',
    });
  }
  const svg = await frame.exportAsync({ format: 'SVG_STRING', svgOutlineText: true, svgIdAttribute: true });
  const data = JSON.stringify(boxes).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  figma.ui.postMessage({ type: 'file', name: 'huddle-design.svg', svg: svg.replace('</svg>', `<metadata id="huddle-layout">${data}</metadata></svg>`) });
}

const actions = { create: createLayout, export: exportLayout, check: async () => {} };

figma.ui.onmessage = async ({ type }) => {
  try {
    await actions[type]();
  } catch (error) {
    figma.notify(error.message || 'Something went wrong. Try again.', { error: true });
  }
  figma.ui.postMessage({ type: 'status', status: check() });
};
figma.on('selectionchange', () => figma.ui.postMessage({ type: 'status', status: check() }));
