'use strict';

const state = {
  files: [],
  outputDir: '',
  mode: 'auto',
  overwrite: false,
  openAfter: false,
  converting: false,
  lastOutputDir: '',
};

const els = {};

const MODE_HELP = {
  auto: 'Detecta automáticamente: Wise → Cuentas → Genérico → Literal.',
  wise: 'Extracto Wise: cabecera, tabla (concepto/comisión/importe) y pie legal.',
  cuentas: 'Extractos bancarios genéricos: detecta cabecera, tabla de movimientos y pie.',
  generic: 'Tablas y texto: reconstruye columnas por posición (mejor detección).',
  literal: 'Fidelidad visual: replica posición, tamaño de fuente y espaciado exacto del PDF.',
};

function formatBytes(bytes) {
  if (!bytes || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dirname(filePath) {
  if (!filePath) return '';
  const normalized = filePath.replace(/\//g, '\\');
  const index = normalized.lastIndexOf('\\');
  return index > 0 ? normalized.slice(0, index) : '';
}

function basename(filePath) {
  if (!filePath) return '';
  return filePath.replace(/\//g, '\\').split('\\').pop();
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function loadSettings() {
  try {
    const raw = localStorage.getItem('pdfaexcel.settings');
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (typeof saved.outputDir === 'string') state.outputDir = saved.outputDir;
    if (['auto', 'wise', 'cuentas', 'generic', 'literal'].includes(saved.mode)) state.mode = saved.mode;
    if (typeof saved.overwrite === 'boolean') state.overwrite = saved.overwrite;
    if (typeof saved.openAfter === 'boolean') state.openAfter = saved.openAfter;
  } catch {
    // Ignorar ajustes corruptos.
  }
}

function saveSettings() {
  try {
    localStorage.setItem('pdfaexcel.settings', JSON.stringify({
      outputDir: state.outputDir,
      mode: state.mode,
      overwrite: state.overwrite,
      openAfter: state.openAfter,
    }));
  } catch {
    // Sin persistencia si localStorage no está disponible.
  }
}

function updateConvertButton() {
  els.convertBtn.disabled = state.files.length === 0 || state.converting;
  els.clearFiles.hidden = state.files.length === 0 || state.converting;
}

function updateStatusIdle() {
  if (state.converting) return;
  if (!state.files.length) {
    els.statusText.textContent = 'Añade uno o varios PDF para empezar.';
  } else {
    const count = state.files.length;
    els.statusText.textContent = count === 1
      ? '1 PDF listo para convertir.'
      : `${count} PDF listos para convertir.`;
  }
}

function statusLabel(file) {
  switch (file.status) {
    case 'running':
      return 'Convirtiendo…';
    case 'done':
      return file.note || 'Convertido';
    case 'error':
      return 'Error';
    default:
      return 'Pendiente';
  }
}

function renderFiles() {
  els.fileCount.textContent = String(state.files.length);
  updateConvertButton();

  if (!state.files.length) {
    els.fileList.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h4l2 2h5A2.5 2.5 0 0 1 20 9.5v7A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" stroke="currentColor" stroke-width="1.7"/></svg>
        </div>
        <p>Todavía no has añadido ningún PDF.</p>
        <span>El resultado se guardará en la carpeta que elijas.</span>
      </div>`;
    updateStatusIdle();
    return;
  }

  els.fileList.innerHTML = state.files.map((file, index) => {
    const status = file.status || 'pending';
    const subParts = [];
    if (file.size) subParts.push(formatBytes(file.size));
    if (status === 'done' && file.result) {
      subParts.push(file.result.mode === 'wise'
        ? `Wise · ${file.result.transactions} movimientos`
        : `Genérico · ${file.result.pages} páginas`);
    } else if (status === 'error') {
      subParts.push(file.error || 'No se pudo convertir');
    } else if (status === 'running') {
      subParts.push('Extrayendo los datos…');
    } else {
      subParts.push('Listo para convertir');
    }

    return `
      <div class="file-item ${status === 'running' ? 'running' : ''} ${status === 'error' ? 'failed' : ''}" data-index="${index}">
        <div class="file-icon" aria-hidden="true">PDF</div>
        <div class="file-meta">
          <div class="file-name" title="${escapeHtml(file.path)}">${escapeHtml(file.name)}</div>
          <div class="file-sub">${escapeHtml(subParts.join(' · '))}</div>
        </div>
        <span class="file-status ${status}"><span class="status-dot"></span>${escapeHtml(statusLabel(file))}</span>
        ${state.converting ? '' : `<button class="remove-file" type="button" data-remove="${index}" aria-label="Quitar ${escapeHtml(file.name)}">×</button>`}
      </div>`;
  }).join('');

  updateStatusIdle();
}

function findFileIndexByPath(filePath) {
  return state.files.findIndex((file) => file.path.toLowerCase() === String(filePath).toLowerCase());
}

function setFileStatus(filePath, status, note = '', error = '') {
  const index = findFileIndexByPath(filePath);
  if (index === -1) return;
  const file = state.files[index];
  file.status = status;
  file.note = note;
  file.error = error;
  if (status === 'done' && note) file.note = note;
  renderFiles();
}

async function addPaths(paths) {
  const cleanPaths = (Array.isArray(paths) ? paths : [])
    .filter((value) => typeof value === 'string' && value.trim())
    .map((value) => value.trim());

  if (!cleanPaths.length) return;

  let inspected = [];
  try {
    inspected = await window.api.inspectFiles(cleanPaths);
  } catch (error) {
    showToast(error.message || 'No se pudieron leer los archivos.', 'error');
    return;
  }

  const existing = new Set(state.files.map((file) => file.path.toLowerCase()));
  let added = 0;

  for (const item of inspected) {
    if (!item.ok || !/\.pdf$/i.test(item.path)) continue;
    if (existing.has(item.path.toLowerCase())) continue;
    existing.add(item.path.toLowerCase());
    state.files.push({
      path: item.path,
      name: item.name,
      size: item.size,
      status: 'pending',
      note: '',
      error: '',
      result: null,
    });
    added += 1;
  }

  if (!state.outputDir && state.files.length) {
    state.outputDir = dirname(state.files[0].path);
    els.outputDir.value = state.outputDir;
    saveSettings();
  }

  if (added) {
    renderFiles();
    const label = added === 1 ? 'PDF añadido' : `${added} PDF añadidos`;
    els.statusText.textContent = `${label}. Pulsa «Convertir a Excel».`;
    els.progressWrap.hidden = true;
  } else if (inspected.length) {
    showToast('Esos PDF ya están en la lista.', 'info');
  } else {
    showToast('No se encontró ningún PDF válido.', 'error');
  }
}

async function openFileDialog() {
  if (state.converting) return;
  try {
    const paths = await window.api.openPdfs();
    if (paths && paths.length) await addPaths(paths);
  } catch (error) {
    showToast(error.message || 'No se pudo abrir el selector de archivos.', 'error');
  }
}

async function chooseOutputFolder() {
  if (state.converting) return;
  try {
    const folder = await window.api.chooseFolder();
    if (folder) {
      state.outputDir = folder;
      els.outputDir.value = folder;
      saveSettings();
    }
  } catch (error) {
    showToast(error.message || 'No se pudo elegir la carpeta.', 'error');
  }
}

function setProgress(percent, message) {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  els.progressBar.style.width = `${value}%`;
  if (message) els.statusText.textContent = message;
}

function setBusy(busy) {
  state.converting = busy;
  document.body.classList.toggle('busy', busy);
  els.convertBtn.classList.toggle('loading', busy);
  els.convertBtn.querySelector('.btn-label').textContent = busy ? 'Convirtiendo…' : 'Convertir a Excel';
  els.chooseFolder.disabled = busy;
  els.mode.disabled = busy;
  els.overwrite.disabled = busy;
  els.openAfter.disabled = busy;
  if (busy) {
    els.progressWrap.hidden = false;
    setProgress(0, 'Preparando la conversión…');
  }
  renderFiles();
}

function showToast(message, type = 'info', timeout = 4200) {
  els.toast.textContent = message;
  els.toast.className = `toast ${type === 'error' ? 'error' : ''}`;
  els.toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    els.toast.hidden = true;
  }, timeout);
}

function showModal(results, outputDir) {
  const okCount = results.filter((result) => result.ok).length;
  const failedCount = results.length - okCount;
  const allOk = failedCount === 0;

  els.modalIcon.textContent = allOk ? '✓' : '!';
  els.modalIcon.className = `modal-icon ${allOk ? '' : failedCount === results.length ? 'error' : 'warn'}`;
  els.modalTitle.textContent = allOk
    ? 'Conversión completada'
    : failedCount === results.length
      ? 'No se pudo convertir'
      : 'Conversión completada con avisos';
  els.modalSubtitle.textContent = allOk
    ? `${okCount} archivo${okCount === 1 ? '' : 's'} convertido${okCount === 1 ? '' : 's'} correctamente.`
    : `${okCount} de ${results.length} archivos convertidos. Revisa los errores.`;

  els.openFolderBtn.hidden = !outputDir;
  state.lastOutputDir = outputDir || '';

  els.resultList.innerHTML = results.map((result) => {
    if (result.ok) {
      return `
        <div class="result-item">
          <div class="result-badge">✓</div>
          <div class="result-meta">
            <div class="result-name" title="${escapeHtml(result.fileName)}">${escapeHtml(result.fileName)}</div>
            <div class="result-path" title="${escapeHtml(result.output)}">${escapeHtml(result.output)}</div>
          </div>
          <div class="result-actions">
            <button class="secondary" type="button" data-open="${escapeHtml(result.output)}">Abrir</button>
            <button class="secondary" type="button" data-folder="${escapeHtml(result.output)}">Carpeta</button>
          </div>
        </div>`;
    }

    return `
      <div class="result-item failed">
        <div class="result-badge">×</div>
        <div class="result-meta">
          <div class="result-name" title="${escapeHtml(result.fileName)}">${escapeHtml(result.fileName)}</div>
          <div class="result-path" title="${escapeHtml(result.error)}">${escapeHtml(result.error)}</div>
        </div>
      </div>`;
  }).join('');

  els.modal.hidden = false;
  document.body.classList.add('modal-open');
}

function closeModal() {
  els.modal.hidden = true;
  document.body.classList.remove('modal-open');
}

async function startConversion() {
  if (state.converting || !state.files.length) return;

  state.files.forEach((file) => {
    file.status = 'pending';
    file.note = '';
    file.error = '';
    file.result = null;
  });
  renderFiles();
  setBusy(true);

  try {
    const response = await window.api.convert({
      files: state.files.map((file) => file.path),
      outputDir: state.outputDir,
      mode: state.mode,
      overwrite: state.overwrite,
      openAfter: state.openAfter,
    });

    const results = response.results || [];
    for (const result of results) {
      const index = findFileIndexByPath(result.input);
      if (index === -1) continue;
      if (result.ok) {
        state.files[index].status = 'done';
        state.files[index].result = result;
        state.files[index].note = '';
      } else {
        state.files[index].status = 'error';
        state.files[index].error = result.error;
      }
    }

    renderFiles();
    setProgress(100, 'Conversión finalizada.');

    const okCount = results.filter((result) => result.ok).length;
    if (okCount === 0) {
      showToast('No se pudo convertir ningún archivo.', 'error');
    } else {
      showToast(`${okCount} archivo${okCount === 1 ? '' : 's'} convertido${okCount === 1 ? '' : 's'}.`, 'info');
    }

    showModal(results, response.outputDir);
    if (response.warnings && response.warnings.length) {
      showToast(response.warnings[0], 'info', 6000);
    }
  } catch (error) {
    showToast(error.message || 'Ocurrió un error inesperado.', 'error', 6000);
    setProgress(0, 'No se pudo completar la conversión.');
  } finally {
    setBusy(false);
  }
}

function attachEvents() {
  els.dropzone.addEventListener('click', openFileDialog);
  els.dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openFileDialog();
    }
  });

  ['dragenter', 'dragover'].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!state.converting) els.dropzone.classList.add('dragover');
    });
  });

  ['dragleave', 'dragend'].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.relatedTarget && els.dropzone.contains(event.relatedTarget)) return;
      els.dropzone.classList.remove('dragover');
    });
  });

  els.dropzone.addEventListener('drop', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    els.dropzone.classList.remove('dragover');
    if (state.converting) return;
    const files = Array.from(event.dataTransfer.files || []);
    const paths = files.map((file) => {
      try {
        return window.api.pathForFile(file);
      } catch {
        return '';
      }
    }).filter(Boolean);
    await addPaths(paths);
  });

  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', (event) => event.preventDefault());

  els.fileList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove]');
    if (!button || state.converting) return;
    const index = Number(button.getAttribute('data-remove'));
    if (!Number.isInteger(index) || index < 0 || index >= state.files.length) return;
    state.files.splice(index, 1);
    renderFiles();
    saveSettings();
  });

  els.clearFiles.addEventListener('click', () => {
    if (state.converting) return;
    state.files = [];
    renderFiles();
    setProgress(0);
    els.progressWrap.hidden = true;
    updateStatusIdle();
  });

  els.chooseFolder.addEventListener('click', chooseOutputFolder);
  els.convertBtn.addEventListener('click', startConversion);

  els.mode.addEventListener('change', () => {
    state.mode = els.mode.value;
    els.modeHelp.textContent = MODE_HELP[state.mode] || MODE_HELP.auto;
    saveSettings();
  });

  els.outputDir.addEventListener('click', () => {
    if (!state.outputDir) chooseOutputFolder();
  });

  els.overwrite.addEventListener('change', () => {
    state.overwrite = els.overwrite.checked;
    saveSettings();
  });

  els.openAfter.addEventListener('change', () => {
    state.openAfter = els.openAfter.checked;
    saveSettings();
  });

  els.modalClose.addEventListener('click', closeModal);
  els.modalAccept.addEventListener('click', closeModal);
  els.modal.addEventListener('click', (event) => {
    if (event.target === els.modal) closeModal();
  });

  els.openFolderBtn.addEventListener('click', async () => {
    if (!state.lastOutputDir) return;
    try {
      await window.api.openPath(state.lastOutputDir);
    } catch (error) {
      showToast(error.message || 'No se pudo abrir la carpeta.', 'error');
    }
  });

  els.resultList.addEventListener('click', async (event) => {
    const openButton = event.target.closest('[data-open]');
    if (openButton) {
      try {
        await window.api.openPath(openButton.getAttribute('data-open'));
      } catch (error) {
        showToast(error.message || 'No se pudo abrir el archivo.', 'error');
      }
      return;
    }

    const folderButton = event.target.closest('[data-folder]');
    if (folderButton) {
      try {
        await window.api.showItemInFolder(folderButton.getAttribute('data-folder'));
      } catch (error) {
        showToast(error.message || 'No se pudo abrir la carpeta.', 'error');
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.modal.hidden) {
      closeModal();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      startConversion();
    }
  });

  window.api.onProgress((data) => {
    if (!data) return;

    if (data.phase === 'file-start') {
      setFileStatus(data.file, 'running');
      setProgress(data.percent, `Convirtiendo ${data.index + 1} de ${data.total}: ${basename(data.file)}`);
      return;
    }

    if (data.phase === 'file-done') {
      setProgress(data.percent, `${basename(data.file)} convertido.`);
      return;
    }

    if (data.phase === 'file-error') {
      setProgress(data.percent, `${basename(data.file)}: error.`);
      return;
    }

    if (typeof data.percent === 'number') {
      const label = data.index != null
        ? `Convirtiendo ${data.index + 1} de ${data.total}: ${basename(data.file)}`
        : 'Convirtiendo…';
      setProgress(data.percent, `${label} · ${data.message || ''}`.trim());
    }
  });

  window.api.onAddFiles(() => openFileDialog());
  window.api.onChooseFolder(() => chooseOutputFolder());

  els.modeHelp.textContent = MODE_HELP[state.mode] || MODE_HELP.auto;
}

function init() {
  els.dropzone = document.getElementById('dropzone');
  els.fileList = document.getElementById('fileList');
  els.fileCount = document.getElementById('fileCount');
  els.clearFiles = document.getElementById('clearFiles');
  els.mode = document.getElementById('mode');
  els.modeHelp = document.getElementById('modeHelp');
  els.outputDir = document.getElementById('outputDir');
  els.chooseFolder = document.getElementById('chooseFolder');
  els.overwrite = document.getElementById('overwrite');
  els.openAfter = document.getElementById('openAfter');
  els.convertBtn = document.getElementById('convertBtn');
  els.statusText = document.getElementById('statusText');
  els.progressWrap = document.getElementById('progressWrap');
  els.progressBar = document.getElementById('progressBar');
  els.toast = document.getElementById('toast');
  els.modal = document.getElementById('modal');
  els.modalIcon = document.getElementById('modalIcon');
  els.modalTitle = document.getElementById('modalTitle');
  els.modalSubtitle = document.getElementById('modalSubtitle');
  els.resultList = document.getElementById('resultList');
  els.modalClose = document.getElementById('modalClose');
  els.modalAccept = document.getElementById('modalAccept');
  els.openFolderBtn = document.getElementById('openFolderBtn');

  loadSettings();

  els.mode.value = state.mode;
  els.modeHelp.textContent = MODE_HELP[state.mode] || MODE_HELP.auto;
  els.outputDir.value = state.outputDir;
  els.overwrite.checked = state.overwrite;
  els.openAfter.checked = state.openAfter;

  attachEvents();
  renderFiles();

  if (!state.outputDir && state.files.length) {
    state.outputDir = dirname(state.files[0].path);
    els.outputDir.value = state.outputDir;
  }

  // Pequeño enlace de ayuda para pruebas automatizadas y capturas.
  window.__pdfaexcel = {
    addPaths,
    startConversion,
    setOutputDir: (folder) => {
      state.outputDir = folder;
      els.outputDir.value = folder;
      saveSettings();
    },
    setMode: (mode) => {
      if (!['auto', 'wise', 'generic'].includes(mode)) return;
      state.mode = mode;
      els.mode.value = mode;
      els.modeHelp.textContent = MODE_HELP[mode] || MODE_HELP.auto;
      saveSettings();
    },
    getState: () => ({
      files: state.files.map((file) => ({ ...file })),
      outputDir: state.outputDir,
      mode: state.mode,
      converting: state.converting,
    }),
  };
}

document.addEventListener('DOMContentLoaded', init);
