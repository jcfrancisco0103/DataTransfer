// Global state
let currentPath = '';
let allFiles = [];
let selectedFiles = new Set();
let currentView = 'grid';
let uploadProgressMap = new Map();
let fileToRename = null;
let uploadControllers = new Map(); // track ongoing uploads (xhr or abort controllers)
let canceledUploads = new Set();
let currentScope = 'storage';
let clipboard = { mode: null, items: [] };

const CHUNK_SIZE = 10 * 1024 * 1024; // 10MB

// Initialize
window.addEventListener('DOMContentLoaded', () => {
    loadFiles();
    setupEventListeners();
    updateClipboardUI();
    updateScopeUI();
});

function setupEventListeners() {
    document.getElementById('uploadBtn').addEventListener('click', () => document.getElementById('fileInput').click());
    document.getElementById('fileInput').addEventListener('change', handleFileSelect);
    document.getElementById('createFolderBtn').addEventListener('click', () => openModal('createFolderModal'));
    document.getElementById('createFileBtn').addEventListener('click', () => openModal('createFileModal'));
    document.getElementById('compressBtn').addEventListener('click', () => selectedFiles.size > 0 && showCompressModal());
    document.getElementById('copyBtn').addEventListener('click', () => setClipboard('copy'));
    document.getElementById('cutBtn').addEventListener('click', () => setClipboard('cut'));
    document.getElementById('pasteBtn').addEventListener('click', pasteClipboard);
    document.getElementById('confirmCreateFolder').addEventListener('click', createFolder);
    document.getElementById('confirmCreateFile').addEventListener('click', createFile);
    document.getElementById('confirmCompress').addEventListener('click', compressFiles);
    document.getElementById('saveFileBtn').addEventListener('click', saveFile);
    document.getElementById('confirmRename').addEventListener('click', confirmRename);
    document.getElementById('scopeToggleBtn').addEventListener('click', toggleScope);

    document.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', () => closeModal(btn.dataset.modal));
    });
    document.querySelectorAll('[data-modal]')
        .forEach(btn => btn.addEventListener('click', () => closeModal(btn.dataset.modal)));

    document.getElementById('searchInput').addEventListener('input', e => {
        const term = e.target.value.toLowerCase();
        const filtered = allFiles.filter(f => f.name.toLowerCase().includes(term));
        renderFiles(filtered);
    });

    document.querySelectorAll('.view-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentView = btn.dataset.view;
            renderFiles(allFiles);
        });
    });

    const dropZone = document.getElementById('dropZone');
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) handleFileDrop(e.dataTransfer.files);
    });

    document.getElementById('selectAll').addEventListener('change', e => {
        const checked = e.target.checked;
        selectedFiles = new Set();
        document.querySelectorAll('.file-checkbox').forEach(cb => {
            cb.checked = checked;
            if (checked) selectedFiles.add(cb.dataset.file);
        });
        updateSelectedCount();
    });
}

function getScopeQuery() {
    return `scope=${encodeURIComponent(currentScope)}`;
}

async function loadFiles(path = '') {
    try {
        showLoading();
        const resp = await fetch(`/api/files?path=${encodeURIComponent(path)}&${getScopeQuery()}`);
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Failed to load files');
        currentPath = data.currentPath || '';
        currentScope = data.scope || currentScope;
        allFiles = data.items;
        renderFiles(allFiles);
        updateBreadcrumb();
        updateScopeUI();
    } catch (err) {
        showNotification(err.message, 'error');
    } finally {
        hideLoading();
    }
}

function renderFiles(files) {
    const fileList = document.getElementById('fileList');
    fileList.innerHTML = '';
    fileList.className = `file-list ${currentView}`;

    const filtered = files || [];
    if (filtered.length === 0) {
        fileList.innerHTML = '<div class="empty-state"><i class="fas fa-folder-open"></i><p>No files or folders</p></div>';
        document.getElementById('fileCount').textContent = '0 items';
        return;
    }

    filtered.forEach(file => fileList.appendChild(createFileItem(file)));
    document.getElementById('fileCount').textContent = `${filtered.length} items`;
}

function createFileItem(file) {
    const div = document.createElement('div');
    div.className = 'file-item';
    div.draggable = true;

    const icon = getFileIcon(file);
    const size = formatFileSize(file.size);
    const date = new Date(file.modified).toLocaleDateString();

    const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    const editableExt = ['.txt','.md','.js','.json','.html','.css','.py','.java','.cpp','.c','.php','.rb','.sh','.sql','.xml','.yaml','.yml','.ini','.conf','.log','.csv'];
    const imageExt = ['.jpg','.jpeg','.png','.gif','.webp','.svg','.bmp','.ico'];
    const videoExt = ['.mp4','.webm','.ogg','.mov','.avi','.mkv','.flv','.wmv'];
    const audioExt = ['.mp3','.wav','.ogg','.m4a','.aac','.flac','.wma'];

    const isEditable = !file.isDirectory && editableExt.includes(fileExt) && file.size < 10 * 1024 * 1024;
    const isImage = !file.isDirectory && imageExt.includes(fileExt);
    const isVideo = !file.isDirectory && videoExt.includes(fileExt);
    const isAudio = !file.isDirectory && audioExt.includes(fileExt);
    const isMedia = isVideo || isAudio;

    const downloadTitle = file.isDirectory ? 'Download Folder (zip)' : 'Download';
    const downloadIcon = file.isDirectory ? 'fas fa-file-archive' : 'fas fa-download';

    div.innerHTML = `
        <div class="file-select">
            <input type="checkbox" class="file-checkbox" data-file="${file.name}">
        </div>
        <div class="file-icon">
            <i class="${icon}"></i>
        </div>
        <div class="file-info">
            <div class="file-name" title="${file.name}">${file.name}</div>
            <div class="file-meta">
                <span class="file-size">${size}</span>
                <span class="file-date">${date}</span>
            </div>
        </div>
        <div class="file-actions">
            <button class="action-btn" onclick="downloadFile('${file.name}')" title="${downloadTitle}"><i class="${downloadIcon}"></i></button>
            ${isImage ? `<button class="action-btn" onclick="viewImage('${file.name}')" title="View Image"><i class="fas fa-eye"></i></button>` : ''}
            ${isMedia ? `<button class="action-btn" onclick="playMedia('${file.name}')" title="Play Media"><i class="fas fa-play"></i></button>` : ''}
            ${isEditable ? `<button class="action-btn" onclick="editFile('${file.name}')" title="Edit"><i class="fas fa-edit"></i></button>` : ''}
            <button class="action-btn" onclick="showFileInfo('${file.name}')" title="Info"><i class="fas fa-info-circle"></i></button>
            <button class="action-btn" onclick="renameFile('${file.name}')" title="Rename"><i class="fas fa-signature"></i></button>
            <button class="action-btn delete-btn" onclick="deleteFile('${file.name}')" title="Delete"><i class="fas fa-trash"></i></button>
        </div>
    `;

    if (file.isDirectory) {
        div.addEventListener('dblclick', () => navigateToFolder(file.name));
    } else if (isEditable) {
        div.addEventListener('dblclick', () => editFile(file.name));
    }

    const checkbox = div.querySelector('.file-checkbox');
    checkbox.addEventListener('change', e => {
        if (e.target.checked) selectedFiles.add(file.name);
        else selectedFiles.delete(file.name);
        updateSelectedCount();
    });

    div.addEventListener('dragstart', e => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ fileName: file.name, isDirectory: file.isDirectory }));
        div.style.opacity = '0.6';
    });
    div.addEventListener('dragend', () => { div.style.opacity = '1'; });

    if (file.isDirectory) {
        div.addEventListener('dragover', e => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            div.classList.add('drag-over');
        });
        div.addEventListener('dragenter', e => { e.preventDefault(); div.classList.add('drag-over'); });
        div.addEventListener('dragleave', () => div.classList.remove('drag-over'));
        div.addEventListener('drop', async e => {
            e.preventDefault(); e.stopPropagation();
            div.classList.remove('drag-over');
            try {
                const dragged = JSON.parse(e.dataTransfer.getData('text/plain'));
                if (dragged.fileName === file.name) { showNotification('Cannot move into itself', 'error'); return; }
                const source = currentPath ? `${currentPath}/${dragged.fileName}` : dragged.fileName;
                const dest = currentPath ? `${currentPath}/${file.name}` : file.name;
                await transferFiles([source], dest);
            } catch (err) { console.error(err); }
        });
    }

    return div;
}

function getFileIcon(file) {
    if (file.isDirectory) return 'fas fa-folder';
    const ext = file.name.split('.').pop().toLowerCase();
    const map = {
        zip:'fas fa-file-archive', rar:'fas fa-file-archive', tar:'fas fa-file-archive', gz:'fas fa-file-archive', '7z':'fas fa-file-archive',
        deb:'fas fa-box',
        pdf:'fas fa-file-pdf', doc:'fas fa-file-word', docx:'fas fa-file-word', xls:'fas fa-file-excel', xlsx:'fas fa-file-excel', ppt:'fas fa-file-powerpoint', pptx:'fas fa-file-powerpoint', txt:'fas fa-file-alt',
        jpg:'fas fa-file-image', jpeg:'fas fa-file-image', png:'fas fa-file-image', gif:'fas fa-file-image', webp:'fas fa-file-image', svg:'fas fa-file-image', bmp:'fas fa-file-image', ico:'fas fa-file-image',
        mp4:'fas fa-file-video', webm:'fas fa-file-video', mov:'fas fa-file-video', avi:'fas fa-file-video', mkv:'fas fa-file-video', mp3:'fas fa-file-audio', wav:'fas fa-file-audio', ogg:'fas fa-file-audio', m4a:'fas fa-file-audio'
    };
    return map[ext] || 'fas fa-file';
}

function formatFileSize(bytes) {
    if (bytes === null || bytes === undefined) return '—';
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B','KB','MB','GB','TB'];
    const i = Math.floor(Math.log(bytes)/Math.log(k));
    const value = bytes / Math.pow(k, i);
    return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${sizes[i]}`;
}

async function handleFileSelect(e) {
    const files = e.target.files;
    if (files && files.length) await uploadFiles(files);
    e.target.value = '';
}

async function handleFileDrop(files) {
    if (files && files.length) await uploadFiles(files);
}

async function uploadFiles(fileList) {
    const files = Array.from(fileList);
    for (const file of files) {
        if (file.size > 100 * 1024 * 1024) await uploadFileInChunks(file);
        else await uploadFileNormal(file);
    }
}

async function uploadFileNormal(file) {
    return new Promise((resolve, reject) => {
        const formData = new FormData();
        formData.append('files', file);
        formData.append('path', currentPath);
        formData.append('scope', currentScope);

        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/upload');
        xhr.upload.onprogress = e => updateProgressBar(file.name, e.loaded, e.total);
        xhr.onload = () => {
            removeProgressItem(file.name);
            if (xhr.status === 200) { showNotification('Upload complete', 'success'); loadFiles(currentPath); resolve(); }
            else { showNotification('Upload failed', 'error'); reject(); }
        };
        xhr.onerror = () => { showNotification('Upload error', 'error'); reject(); };
        xhr.onabort = () => { removeProgressItem(file.name); showNotification('Upload canceled', 'error'); reject(new Error('canceled')); };
        xhr.send(formData);
        updateProgressBar(file.name, 0, file.size);
        uploadControllers.set(file.name, xhr);
    });
}

async function uploadFileInChunks(file) {
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    let uploaded = 0;
    const controller = new AbortController();
    uploadControllers.set(file.name, controller);
    for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const chunk = file.slice(start, end);
        const formData = new FormData();
        formData.append('chunk', chunk);
        formData.append('chunkIndex', i);
        formData.append('totalChunks', totalChunks);
        formData.append('fileName', file.name);
        formData.append('path', currentPath);
        formData.append('scope', currentScope);
        if (canceledUploads.has(file.name)) throw new Error('canceled');
        await fetch('/api/upload-chunk', { method:'POST', body: formData, signal: controller.signal });
        uploaded = end;
        updateProgressBar(file.name, uploaded, file.size);
    }
    removeProgressItem(file.name);
    showNotification('Upload complete', 'success');
    loadFiles(currentPath);
}

function updateProgressBar(fileName, loaded, total) {
    const container = document.getElementById('progressContainer');
    const list = document.getElementById('progressBarList');
    container.style.display = 'block';
    if (!uploadProgressMap.has(fileName)) {
        const item = document.createElement('div');
        item.className = 'progress-item';
        item.dataset.file = fileName;
        item.innerHTML = `
            <div class="progress-header">
                <span class="progress-name">${fileName}</span>
                <div class="progress-actions">
                    <span class="progress-percent">0%</span>
                    <button class="action-btn" data-cancel="${fileName}" title="Cancel upload">✕</button>
                </div>
            </div>
            <div class="progress-track"><div class="progress-fill"></div></div>
            <div class="progress-meta"><span class="progress-size">0 / ${formatFileSize(total)}</span><span class="progress-speed">Uploading...</span></div>
        `;
        item.querySelector('[data-cancel]').addEventListener('click', () => cancelUpload(fileName));
        list.appendChild(item);
        uploadProgressMap.set(fileName, { element: item });
    }
    const entry = uploadProgressMap.get(fileName);
    const percent = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
    entry.element.querySelector('.progress-percent').textContent = `${percent}%`;
    entry.element.querySelector('.progress-fill').style.width = `${percent}%`;
    entry.element.querySelector('.progress-size').textContent = `${formatFileSize(loaded)} / ${formatFileSize(total)}`;
    if (uploadProgressMap.size === 0) container.style.display = 'none';
}

function removeProgressItem(fileName) {
    const entry = uploadProgressMap.get(fileName);
    if (entry) {
        entry.element.remove();
        uploadProgressMap.delete(fileName);
    }
    if (uploadProgressMap.size === 0) document.getElementById('progressContainer').style.display = 'none';
}

function cancelUpload(fileName) {
    canceledUploads.add(fileName);
    const controller = uploadControllers.get(fileName);
    if (controller) {
        if (controller.abort) controller.abort();
        if (controller.readyState !== undefined && controller.readyState !== 4) controller.abort(); // xhr
    }
    uploadControllers.delete(fileName);
    removeProgressItem(fileName);
    showNotification('Upload canceled', 'error');
}

function downloadFile(fileName) {
    const filePath = currentPath ? `${currentPath}/${fileName}` : fileName;
    window.location.href = `/api/download?path=${encodeURIComponent(filePath)}&${getScopeQuery()}`;
}

async function showFileInfo(fileName) {
    const filePath = currentPath ? `${currentPath}/${fileName}` : fileName;
    const resp = await fetch(`/api/file-info?path=${encodeURIComponent(filePath)}&${getScopeQuery()}`);
    const data = await resp.json();
    if (!resp.ok) { showNotification(data.error, 'error'); return; }
    const body = document.getElementById('fileInfoBody');
    body.innerHTML = `
        <div class="info-item"><strong>Name:</strong> ${data.name}</div>
        <div class="info-item"><strong>Type:</strong> ${data.isDirectory ? 'Folder' : 'File'}</div>
        <div class="info-item"><strong>Size:</strong> ${formatFileSize(data.size)}</div>
        <div class="info-item"><strong>Modified:</strong> ${new Date(data.modified).toLocaleString()}</div>
        <div class="info-item"><strong>Created:</strong> ${new Date(data.created).toLocaleString()}</div>
        <div class="info-item"><strong>Path:</strong> ${data.path}</div>
    `;
    openModal('fileInfoModal');
}

async function deleteFile(fileName) {
    if (!confirm(`Delete ${fileName}?`)) return;
    const filePath = currentPath ? `${currentPath}/${fileName}` : fileName;
    const resp = await fetch('/api/delete', { method:'DELETE', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ path: filePath, scope: currentScope }) });
    const data = await resp.json();
    if (resp.ok) { showNotification('Deleted', 'success'); loadFiles(currentPath); }
    else showNotification(data.error, 'error');
}

async function createFolder() {
    const name = document.getElementById('folderName').value.trim();
    if (!name) { showNotification('Please enter a folder name', 'error'); return; }
    const resp = await fetch('/api/create-folder', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, path: currentPath, scope: currentScope }) });
    const data = await resp.json();
    if (resp.ok) { showNotification('Folder created', 'success'); closeModal('createFolderModal'); document.getElementById('folderName').value=''; loadFiles(currentPath); }
    else showNotification(data.error, 'error');
}

async function createFile() {
    const name = document.getElementById('fileName').value.trim();
    const content = document.getElementById('fileContent').value;
    if (!name) return showNotification('Enter file name', 'error');
    const resp = await fetch('/api/create-file', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, content, path: currentPath, scope: currentScope }) });
    const data = await resp.json();
    if (resp.ok) { showNotification('File created', 'success'); closeModal('createFileModal'); document.getElementById('fileName').value=''; document.getElementById('fileContent').value=''; loadFiles(currentPath); }
    else showNotification(data.error, 'error');
}

function showCompressModal() {
    const list = document.getElementById('selectedFilesList');
    list.innerHTML = '<h4>Selected Files:</h4>';
    selectedFiles.forEach(f => {
        const div = document.createElement('div');
        div.textContent = f;
        list.appendChild(div);
    });
    openModal('compressModal');
}

async function compressFiles() {
    const archiveName = document.getElementById('archiveName').value.trim();
    if (!archiveName) return showNotification('Enter archive name', 'error');
    const resp = await fetch('/api/compress', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ files: Array.from(selectedFiles), name: archiveName, path: currentPath, scope: currentScope }) });
    const data = await resp.json();
    if (resp.ok) { showNotification('Compressed', 'success'); closeModal('compressModal'); selectedFiles.clear(); updateSelectedCount(); loadFiles(currentPath); }
    else showNotification(data.error, 'error');
}

function navigateToFolder(folderName) {
    const newPath = currentPath ? `${currentPath}/${folderName}` : folderName;
    selectedFiles.clear();
    loadFiles(newPath);
}

function updateBreadcrumb() {
    const breadcrumb = document.querySelector('.breadcrumb');
    breadcrumb.innerHTML = '';
    const home = document.createElement('span');
    home.className = 'breadcrumb-item';
    home.innerHTML = currentScope === 'root' ? '<i class="fas fa-folder-tree"></i> Root' : '<i class="fas fa-home"></i> Home';
    home.addEventListener('click', () => loadFiles(''));
    breadcrumb.appendChild(home);
    if (currentPath) {
        const parts = currentPath.split('/');
        let acc = '';
        parts.forEach((part, idx) => {
            acc += (idx ? '/' : '') + part;
            const sep = document.createElement('span'); sep.className = 'breadcrumb-separator'; sep.textContent = '/';
            breadcrumb.appendChild(sep);
            const s = document.createElement('span'); s.className = 'breadcrumb-item'; s.textContent = part; s.addEventListener('click', () => loadFiles(acc));
            breadcrumb.appendChild(s);
        });
    }
}

function updateSelectedCount() {
    document.getElementById('selectedCount').textContent = selectedFiles.size ? `${selectedFiles.size} selected` : '';
    document.getElementById('compressBtn').disabled = selectedFiles.size === 0;
    document.getElementById('copyBtn').disabled = selectedFiles.size === 0;
    document.getElementById('cutBtn').disabled = selectedFiles.size === 0;
}

async function editFile(fileName) {
    const filePath = currentPath ? `${currentPath}/${fileName}` : fileName;
    const resp = await fetch(`/api/file-content?path=${encodeURIComponent(filePath)}&${getScopeQuery()}`);
    const data = await resp.json();
    if (!resp.ok) { showNotification(data.error, 'error'); return; }
    document.getElementById('editFileName').textContent = fileName;
    document.getElementById('fileEditor').value = data.content;
    document.getElementById('fileEditor').dataset.path = filePath;
    openModal('editFileModal');
}

async function saveFile() {
    const pathAttr = document.getElementById('fileEditor').dataset.path;
    const content = document.getElementById('fileEditor').value;
    const resp = await fetch('/api/file-save', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ path: pathAttr, content, scope: currentScope }) });
    const data = await resp.json();
    if (resp.ok) { showNotification('Saved', 'success'); closeModal('editFileModal'); loadFiles(currentPath); }
    else showNotification(data.error, 'error');
}

function renameFile(fileName) {
    fileToRename = fileName;
    const input = document.getElementById('newFileName');
    input.value = fileName;
    openModal('renameModal');
    const lastDot = fileName.lastIndexOf('.');
    setTimeout(() => {
        input.focus();
        if (lastDot > 0) input.setSelectionRange(0, lastDot);
        else input.select();
    }, 50);
}

async function confirmRename() {
    const newName = document.getElementById('newFileName').value.trim();
    if (!newName) return showNotification('Enter new name', 'error');
    if (!fileToRename) return;
    if (newName === fileToRename) { closeModal('renameModal'); return; }
    const oldPath = currentPath ? `${currentPath}/${fileToRename}` : fileToRename;
    const resp = await fetch('/api/rename', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ oldPath, newName, scope: currentScope }) });
    const data = await resp.json();
    if (resp.ok) { showNotification('Renamed', 'success'); closeModal('renameModal'); loadFiles(currentPath); }
    else showNotification(data.error, 'error');
}

function viewImage(fileName) {
    const filePath = currentPath ? `${currentPath}/${fileName}` : fileName;
    const url = `/api/download?path=${encodeURIComponent(filePath)}&${getScopeQuery()}`;
    document.getElementById('imageViewerTitle').textContent = fileName;
    document.getElementById('imageViewerImg').src = url;
    openModal('imageViewerModal');
}

function playMedia(fileName) {
    const filePath = currentPath ? `${currentPath}/${fileName}` : fileName;
    const url = `/api/download?path=${encodeURIComponent(filePath)}&${getScopeQuery()}`;
    const ext = fileName.substring(fileName.lastIndexOf('.')).toLowerCase();
    const videoExt = ['.mp4','.webm','.ogg','.mov','.avi','.mkv','.flv','.wmv'];
    const isVideo = videoExt.includes(ext);
    const video = document.getElementById('mediaPlayerVideo');
    const audio = document.getElementById('mediaPlayerAudio');
    if (isVideo) {
        video.src = url; video.style.display='block'; audio.style.display='none'; audio.pause(); audio.src='';
    } else {
        audio.src = url; audio.style.display='block'; video.style.display='none'; video.pause(); video.src='';
    }
    document.getElementById('mediaPlayerTitle').textContent = fileName;
    openModal('mediaPlayerModal');
}

async function transferFiles(files, destinationPath) {
    if (!files.length) { showNotification('No files to transfer', 'error'); return; }
    showLoading();
    try {
        const resp = await fetch('/api/transfer', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ files, destination: destinationPath, scope: currentScope }) });
        const data = await resp.json();
        if (resp.ok) { showNotification(`${data.transferred.length} item(s) moved`, 'success'); loadFiles(currentPath); }
        else showNotification(data.error || 'Transfer failed', 'error');
    } catch (err) {
        showNotification(err.message, 'error');
    } finally { hideLoading(); }
}

async function copyFiles(files, destinationPath) {
    if (!files.length) { showNotification('No files to copy', 'error'); return; }
    showLoading();
    try {
        const resp = await fetch('/api/copy', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ files, destination: destinationPath, scope: currentScope }) });
        const data = await resp.json();
        if (resp.ok) { showNotification(`${data.copied.length} item(s) copied`, 'success'); loadFiles(currentPath); }
        else showNotification(data.error || 'Copy failed', 'error');
    } catch (err) {
        showNotification(err.message, 'error');
    } finally { hideLoading(); }
}

function setClipboard(mode) {
    if (selectedFiles.size === 0) return;
    const items = Array.from(selectedFiles).map(name => (currentPath ? `${currentPath}/${name}` : name));
    clipboard = { mode, items };
    updateClipboardUI();
    showNotification(mode === 'copy' ? 'Copied to clipboard' : 'Cut to clipboard', 'success');
}

async function pasteClipboard() {
    if (!clipboard.items.length) return;
    const destination = currentPath || '';
    if (clipboard.mode === 'copy') {
        await copyFiles(clipboard.items, destination);
    } else if (clipboard.mode === 'cut') {
        await transferFiles(clipboard.items, destination);
        clipboard = { mode: null, items: [] };
        updateClipboardUI();
    }
}

function updateClipboardUI() {
    const pasteBtn = document.getElementById('pasteBtn');
    pasteBtn.disabled = clipboard.items.length === 0;
    const label = clipboard.mode === 'copy' ? 'Paste' : clipboard.mode === 'cut' ? 'Paste (Move)' : 'Paste';
    pasteBtn.innerHTML = `<i class="fas fa-paste"></i> ${label}`;
}

function toggleScope() {
    currentScope = currentScope === 'root' ? 'storage' : 'root';
    selectedFiles.clear();
    updateSelectedCount();
    clipboard = { mode: null, items: [] };
    updateClipboardUI();
    loadFiles('');
}

function updateScopeUI() {
    const btn = document.getElementById('scopeToggleBtn');
    if (currentScope === 'root') {
        btn.classList.add('active');
        btn.innerHTML = '<i class="fas fa-shield-alt"></i> Root Access: On';
    } else {
        btn.classList.remove('active');
        btn.innerHTML = '<i class="fas fa-shield-alt"></i> Root Access: Off';
    }
}

function openModal(id) { document.getElementById(id).classList.add('show'); }
function closeModal(id) { document.getElementById(id).classList.remove('show'); }
function showLoading() { document.getElementById('loadingOverlay').classList.add('show'); }
function hideLoading() { document.getElementById('loadingOverlay').classList.remove('show'); }

function showNotification(message, type='success') {
    const note = document.getElementById('notification');
    const icon = note.querySelector('i');
    icon.className = type === 'success' ? 'fas fa-check-circle' : 'fas fa-exclamation-circle';
    icon.style.color = type === 'success' ? 'var(--success)' : 'var(--error)';
    document.getElementById('notificationMessage').textContent = message;
    note.classList.add('show');
    setTimeout(() => note.classList.remove('show'), 2500);
}

window.navigateToFolder = navigateToFolder;
window.downloadFile = downloadFile;
window.showFileInfo = showFileInfo;
window.deleteFile = deleteFile;
window.editFile = editFile;
window.viewImage = viewImage;
window.playMedia = playMedia;
window.renameFile = renameFile;
