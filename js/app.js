// Estado centralizado de la interfaz
const state = {
  mode: 'select', // 'select' | 'draw'
  selectedItem: null,
  isDraggingItem: false,
  dragOffset: { x: 0, y: 0 },
  isDrawing: false,
  drawStart: { x: 0, y: 0 },
  cursorCoords: { x: 0, y: 0 },
  zoom: 1,
  topZIndex: 10
};

// Referencias al DOM
const boardViewport = document.querySelector('.board-viewport');
const board = document.getElementById('planogram-board');
const canvas = document.getElementById('zones-canvas');
const ctx = canvas.getContext('2d');
const statusBar = document.getElementById('status-bar');
const contextMenu = document.getElementById('context-menu');

const btnSelect = document.getElementById('btn-mode-select');
const btnDraw = document.getElementById('btn-mode-draw');
const btnClear = document.getElementById('btn-clear-canvas');
const btnSave = document.getElementById('btn-save');
const btnExport = document.getElementById('btn-export');

// Ajuste inicial de la resolución del canvas
function resizeCanvas() {
  canvas.width = board.clientWidth;
  canvas.height = board.clientHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// --- PASO 1: Coordenadas relativas (ajustadas al zoom) y monitorización ---
function getBoardCoords(e) {
  const rect = board.getBoundingClientRect();
  return {
    x: Math.round((e.clientX - rect.left) / state.zoom),
    y: Math.round((e.clientY - rect.top) / state.zoom)
  };
}

// TODO: Actualizar state.cursorCoords al mover el puntero por el tablero
board.addEventListener('pointermove', (e) => {
  state.cursorCoords = getBoardCoords(e);
});

// --- PASO 2: Arrastrar y soltar desde el catálogo ---
// TODO: Configurar dragstart en .catalog-item, dragover / drop en board y createPlacedItem(data, x, y)

// 2.1 - Origen: cada producto del catálogo empaqueta sus datos al empezar a arrastrar
document.querySelectorAll('.catalog-item').forEach((item) => {
  item.addEventListener('dragstart', (e) => {
    const data = {
      name: item.textContent.trim(),
      type: item.dataset.type,
      color: item.dataset.color
    };
    e.dataTransfer.setData('application/json', JSON.stringify(data));
  });
});

// 2.2 - Destino: sin preventDefault() en dragover, el navegador no deja soltar
board.addEventListener('dragover', (e) => {
  e.preventDefault();
});

board.addEventListener('drop', (e) => {
  e.preventDefault();

  // Paso 8: si lo que se suelta son archivos del escritorio, se gestionan aparte
  if (handleFileDrop(e)) return;

  const json = e.dataTransfer.getData('application/json');
  if (!json) return; // no viene del catálogo

  const data = JSON.parse(json);
  const { x, y } = getBoardCoords(e);
  createPlacedItem(data, x, y);
});

// Crea un .placed-item centrado en (x, y) dentro del tablero
function createPlacedItem(data, x, y) {
  const el = document.createElement('div');
  el.className = 'placed-item';
  el.textContent = data.name;

  // Guardamos los datos en el propio elemento (los usarán los pasos 6 y 9)
  el.dataset.baseName = data.name;
  el.dataset.type = data.type;
  el.dataset.color = data.color;
  el.style.backgroundColor = data.color;

  // Paso 8: si viene una imagen local, se muestra como fondo
  if (data.imageUrl) {
    el.dataset.imageUrl = data.imageUrl;
    el.style.backgroundImage = `url(${data.imageUrl})`;
    el.style.backgroundSize = 'cover';
  }

  board.appendChild(el);

  // Paso 6: registrar el elemento en el ResizeObserver (cálculo de facings)
  resizeObserver.observe(el);

  // Centrado respecto al cursor: restamos la mitad del tamaño
  el.style.left = `${x - el.offsetWidth / 2}px`;
  el.style.top = `${y - el.offsetHeight / 2}px`;

  return el;
}

// --- PASO 3: Selección y movimiento libre (Pointer Events) ---
// TODO: Gestionar pointerdown, pointermove y pointerup para mover .placed-item

// Marca un elemento como seleccionado (desmarcando el anterior)
function selectItem(el) {
  if (state.selectedItem && state.selectedItem !== el) {
    state.selectedItem.classList.remove('selected');
  }
  state.selectedItem = el;
  el.classList.add('selected');
}

function deselectAll() {
  board.querySelectorAll('.placed-item.selected').forEach((it) => it.classList.remove('selected'));
  state.selectedItem = null;
}

// Coloca un elemento en (left, top) sin dejar que salga de los límites del tablero
function moveItemTo(el, left, top) {
  const maxLeft = board.clientWidth - el.offsetWidth;
  const maxTop = board.clientHeight - el.offsetHeight;
  el.style.left = `${Math.min(Math.max(0, left), maxLeft)}px`;
  el.style.top = `${Math.min(Math.max(0, top), maxTop)}px`;
}

board.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'select') return;
  if (e.button !== 0) return; // solo botón izquierdo (el derecho es para el menú del paso 7)

  // Delegación de eventos: buscamos el .placed-item más cercano al elemento pulsado
  const item = e.target.closest('.placed-item');
  if (!item) {
    deselectAll(); // clic en el fondo del tablero
    return;
  }

  selectItem(item);

  // Si se pulsa en la esquina de redimensionar (resize: horizontal), no arrastramos
  const r = item.getBoundingClientRect();
  if (e.clientX > r.right - 16 && e.clientY > r.bottom - 16) return;

  // Offset interno: dónde hemos pulsado dentro de la caja, para que no "salte"
  const { x, y } = getBoardCoords(e);
  state.dragOffset = { x: x - item.offsetLeft, y: y - item.offsetTop };
  state.isDraggingItem = true;
  item.setPointerCapture(e.pointerId);
});

board.addEventListener('pointermove', (e) => {
  if (!state.isDraggingItem || !state.selectedItem) return;
  const { x, y } = getBoardCoords(e);
  moveItemTo(state.selectedItem, x - state.dragOffset.x, y - state.dragOffset.y);
});

function endItemDrag(e) {
  if (!state.isDraggingItem) return;
  state.isDraggingItem = false;
  const el = state.selectedItem;
  if (el && el.hasPointerCapture(e.pointerId)) {
    el.releasePointerCapture(e.pointerId);
  }
}
board.addEventListener('pointerup', endItemDrag);
board.addEventListener('pointercancel', endItemDrag);

// --- PASO 4: Control mediante teclado (Keyboard Events) ---
// TODO: Mover con las flechas (+ Shift para desplazamientos de 10px) y borrar con Delete/Backspace

window.addEventListener('keydown', (e) => {
  const el = state.selectedItem;
  if (!el) return;

  const step = e.shiftKey ? 10 : 1;

  switch (e.key) {
    case 'ArrowUp':
      e.preventDefault(); // evita que la página haga scroll
      moveItemTo(el, el.offsetLeft, el.offsetTop - step);
      break;
    case 'ArrowDown':
      e.preventDefault();
      moveItemTo(el, el.offsetLeft, el.offsetTop + step);
      break;
    case 'ArrowLeft':
      e.preventDefault();
      moveItemTo(el, el.offsetLeft - step, el.offsetTop);
      break;
    case 'ArrowRight':
      e.preventDefault();
      moveItemTo(el, el.offsetLeft + step, el.offsetTop);
      break;
    case 'Delete':
    case 'Backspace':
      e.preventDefault();
      deleteItem(el);
      break;
  }
});

// Elimina un elemento del DOM (lo usan el teclado y el menú contextual)
function deleteItem(el) {
  resizeObserver.unobserve(el);
  el.remove();

  // Paso 8: liberar la memoria de la imagen si ningún otro elemento la usa (p. ej. un duplicado)
  const url = el.dataset.imageUrl;
  if (url && !board.querySelector(`.placed-item[data-image-url="${url}"]`)) {
    URL.revokeObjectURL(url);
  }

  if (state.selectedItem === el) state.selectedItem = null;
}

// --- PASO 5: Dibujo en Canvas y requestAnimationFrame ---
// TODO: Cambiar de modo, dibujar rectángulos con vista previa, etiquetar y crear un bucle rAF

// 5.1 - Cambio de modo
function setMode(mode) {
  state.mode = mode;
  btnSelect.classList.toggle('active', mode === 'select');
  btnDraw.classList.toggle('active', mode === 'draw');
  canvas.style.pointerEvents = mode === 'draw' ? 'auto' : 'none';
  if (mode === 'draw') deselectAll();
}

btnSelect.addEventListener('click', () => setMode('select'));
btnDraw.addEventListener('click', () => setMode('draw'));
btnClear.addEventListener('click', () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
});

// 5.2 - Dibujo de rectángulos con vista previa
let canvasSnapshot = null; // "fotografía" del canvas antes de empezar a dibujar

board.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'draw' || e.button !== 0) return;
  state.isDrawing = true;
  state.drawStart = getBoardCoords(e);
  canvasSnapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.setPointerCapture(e.pointerId);
});

board.addEventListener('pointermove', (e) => {
  if (!state.isDrawing) return;
  const { x, y } = getBoardCoords(e);
  const start = state.drawStart;

  // Restauramos la foto (borra el rectángulo provisional anterior) y dibujamos el nuevo
  ctx.putImageData(canvasSnapshot, 0, 0);
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2;
  ctx.strokeRect(start.x, start.y, x - start.x, y - start.y);
});

board.addEventListener('pointerup', (e) => {
  if (!state.isDrawing) return;
  state.isDrawing = false;
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }

  const start = state.drawStart;
  const end = getBoardCoords(e);
  // Normalizamos por si se dibuja "hacia atrás" (de derecha a izquierda o de abajo arriba)
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const w = Math.abs(end.x - start.x);
  const h = Math.abs(end.y - start.y);

  ctx.putImageData(canvasSnapshot, 0, 0);
  if (w < 5 || h < 5) return; // un simple clic no crea zona

  // Rectángulo definitivo
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  // Etiqueta en la esquina superior izquierda
  const name = prompt('Nom de la zona:');
  if (name && name.trim()) {
    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(name.trim(), x + 6, y + 6);
  }
});

// 5.3 - Bucle de renderizado con requestAnimationFrame
let lastStatusText = '';

function updateStatusLoop() {
  const { x, y } = state.cursorCoords;
  const selected = state.selectedItem ? state.selectedItem.dataset.baseName : 'Cap';
  const text = `Coords: X: ${x}, Y: ${y} | Zoom: ${Math.round(state.zoom * 100)}% | Seleccionat: ${selected}`;

  // Solo tocamos el DOM si el texto ha cambiado
  if (text !== lastStatusText) {
    statusBar.textContent = text;
    lastStatusText = text;
  }

  requestAnimationFrame(updateStatusLoop);
}
requestAnimationFrame(updateStatusLoop);

// --- PASO 6: ResizeObserver (facings) y WheelEvent (zoom) ---
// TODO: Observar la anchura de .placed-item e implementar Ctrl + rueda del ratón

// 6.1 - Facings: cuántos bloques de 110px ocupa cada producto
const FACING_WIDTH = 110;

const resizeObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const el = entry.target;
    const facings = Math.max(1, Math.round(entry.contentRect.width / FACING_WIDTH));
    const base = el.dataset.baseName;
    const text = facings > 1 ? `${base} (x${facings})` : base;
    if (el.textContent !== text) el.textContent = text;
  }
});

// 6.2 - Zoom con Ctrl + rueda
boardViewport.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return; // sin Ctrl, scroll normal
  e.preventDefault();     // evita el zoom de toda la página

  const delta = e.deltaY < 0 ? 0.1 : -0.1; // rueda hacia arriba = acercar
  const newZoom = Math.round((state.zoom + delta) * 10) / 10; // evita 1.2000000002
  state.zoom = Math.min(2, Math.max(0.5, newZoom));
  board.style.transform = `scale(${state.zoom})`;
}, { passive: false });

// --- PASO 7: Menú contextual personalizado (contextmenu) ---
// TODO: Mostrar #context-menu al hacer clic con el botón derecho e implementar duplicar, traer al frente y eliminar

board.addEventListener('contextmenu', (e) => {
  const item = e.target.closest('.placed-item');
  if (!item) return; // fuera de un producto se deja el menú nativo

  e.preventDefault();
  selectItem(item);
  contextMenu.hidden = false;
  contextMenu.style.left = `${e.clientX}px`; // #context-menu es position: fixed
  contextMenu.style.top = `${e.clientY}px`;
});

// Cualquier clic en la ventana oculta el menú
window.addEventListener('click', () => {
  contextMenu.hidden = true;
});

// Acciones del menú (delegación: un solo listener para los tres <li>)
contextMenu.addEventListener('click', (e) => {
  const option = e.target.closest('li[data-action]');
  const el = state.selectedItem;
  if (!option || !el) return;

  switch (option.dataset.action) {
    case 'duplicate': {
      const clone = el.cloneNode(true);
      board.appendChild(clone);
      moveItemTo(clone, el.offsetLeft + 20, el.offsetTop + 20);
      resizeObserver.observe(clone);
      selectItem(clone);
      break;
    }
    case 'front':
      state.topZIndex++;
      el.style.zIndex = state.topZIndex;
      break;
    case 'delete':
      deleteItem(el);
      break;
  }
});

// --- PASO 8: Importación de imágenes locales (dataTransfer.files + ObjectURL) ---
// TODO: Permitir arrastrar archivos de imagen desde el escritorio hasta la zona de drop de board

// La llama el 'drop' del paso 2. Devuelve true si el drop traía archivos (y ya está gestionado)
function handleFileDrop(e) {
  const files = e.dataTransfer.files;
  if (!(files && files.length > 0)) return false;

  const file = files[0];
  if (file.type.startsWith('image/')) {
    const url = URL.createObjectURL(file); // referencia temporal en memoria
    const { x, y } = getBoardCoords(e);
    createPlacedItem({
      name: file.name.replace(/\.[^.]+$/, ''), // nombre sin extensión
      type: 'Imatge',
      color: '#64748b',
      imageUrl: url
    }, x, y);
  }
  return true; // si no es imagen, se ignora
}

// --- PASO 9: Persistencia (localStorage), beforeunload y exportación PNG ---
// TODO: Avisar al salir, guardar/cargar el estado y exportar la composición a PNG

// 9.1 - Protección de salida
window.addEventListener('beforeunload', (e) => {
  if (board.querySelector('.placed-item')) {
    e.preventDefault();
    e.returnValue = ''; // necesario en algunos navegadores antiguos
  }
});

// 9.2 - Guardar y cargar con localStorage
const STORAGE_KEY = 'planograma_data';

btnSave.addEventListener('click', () => {
  const items = [...board.querySelectorAll('.placed-item')].map((el) => ({
    baseName: el.dataset.baseName,
    type: el.dataset.type,
    color: el.dataset.color,
    left: el.offsetLeft,
    top: el.offsetTop,
    width: el.offsetWidth,
    zIndex: el.style.zIndex
  }));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));

  btnSave.textContent = 'Desat ✓';
  setTimeout(() => { btnSave.textContent = 'Desar'; }, 1500);
});

function loadPlanogram() {
  let items;
  try {
    items = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return; // datos corruptos: no cargamos nada
  }
  if (!Array.isArray(items)) return; // no hay nada guardado

  items.forEach((it) => {
    const el = createPlacedItem({ name: it.baseName, type: it.type, color: it.color }, 0, 0);
    el.style.left = `${it.left}px`;
    el.style.top = `${it.top}px`;
    el.style.width = `${it.width}px`;
    if (it.zIndex) {
      el.style.zIndex = it.zIndex;
      state.topZIndex = Math.max(state.topZIndex, Number(it.zIndex));
    }
  });
}
loadPlanogram();

// 9.3 - Exportar a PNG
btnExport.addEventListener('click', () => {
  const out = document.createElement('canvas'); // canvas auxiliar en memoria
  out.width = board.clientWidth;
  out.height = board.clientHeight;
  const octx = out.getContext('2d');

  // 1. Fondo blanco
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, out.width, out.height);

  // 2. Zonas dibujadas
  octx.drawImage(canvas, 0, 0);

  // 3. Productos, en orden de z-index para respetar qué queda delante
  const items = [...board.querySelectorAll('.placed-item')]
    .sort((a, b) => (Number(a.style.zIndex) || 0) - (Number(b.style.zIndex) || 0));

  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.font = '600 13px system-ui, sans-serif';

  items.forEach((el) => {
    octx.fillStyle = el.dataset.color;
    octx.fillRect(el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight);
    octx.fillStyle = '#ffffff';
    octx.fillText(
      el.textContent,
      el.offsetLeft + el.offsetWidth / 2,
      el.offsetTop + el.offsetHeight / 2,
      el.offsetWidth - 8 // ancho máximo del texto
    );
  });

  // 4. Descarga simulando un clic en un <a download>
  const a = document.createElement('a');
  a.href = out.toDataURL('image/png');
  a.download = 'planograma.png';
  a.click();
});