const express = require('express');
const fileUpload = require('express-fileupload');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

const STORAGE_DIR = path.join(__dirname, 'storage');
const TEMP_DIR = path.join(__dirname, 'tmp');
const ALLOW_ROOT_ACCESS = process.env.ALLOW_ROOT_ACCESS !== 'false';
const ROOT_DIR = path.parse(process.cwd()).root;

if (!fs.existsSync(STORAGE_DIR)) fs.mkdirSync(STORAGE_DIR, { recursive: true });
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(fileUpload({
  createParentPath: true,
  useTempFiles: true,
  tempFileDir: TEMP_DIR,
  safeFileNames: true,
  preserveExtension: true,
  limits: { fileSize: 5 * 1024 * 1024 * 1024 }
}));
app.use(express.static('public'));

// Avoid 404 errors for default favicon requests
// (original behavior) no explicit favicon handler

// Securely resolve paths within the storage directory to prevent traversal
// (original behavior) direct path joins without validation

function getScope(req) {
  const scope = (req.query.scope || req.body.scope || 'storage').toString().toLowerCase();
  if (scope === 'root') {
    if (!ALLOW_ROOT_ACCESS) {
      const err = new Error('Root access is disabled');
      err.statusCode = 403;
      throw err;
    }
    return 'root';
  }
  return 'storage';
}

function isPathInsideBase(targetPath, basePath) {
  const relative = path.relative(basePath, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function resolveScopedPath(scope, subPath = '') {
  const baseDir = scope === 'root' ? ROOT_DIR : STORAGE_DIR;
  const cleaned = scope === 'root' ? subPath.replace(/^\/+/g, '') : subPath;
  const resolved = path.resolve(baseDir, cleaned || '');
  if (!isPathInsideBase(resolved, baseDir)) {
    const err = new Error('Invalid path');
    err.statusCode = 400;
    throw err;
  }
  return { baseDir, resolved, cleaned };
}

function copyRecursive(source, destination) {
  const stats = fs.statSync(source);
  if (stats.isDirectory()) {
    if (!fs.existsSync(destination)) fs.mkdirSync(destination, { recursive: true });
    const entries = fs.readdirSync(source);
    entries.forEach(entry => {
      const src = path.join(source, entry);
      const dest = path.join(destination, entry);
      copyRecursive(src, dest);
    });
  } else {
    const parent = path.dirname(destination);
    if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true });
    fs.copyFileSync(source, destination);
  }
}

function getFileInfo(filePath, relativePath) {
  const stats = fs.statSync(filePath);
  return {
    name: path.basename(filePath),
    path: relativePath,
    size: stats.size,
    isDirectory: stats.isDirectory(),
    modified: stats.mtime,
    created: stats.birthtime
  };
}

function getFolderSize(dirPath) {
  let size = 0;
  let files = [];
  try {
    files = fs.readdirSync(dirPath);
  } catch {
    return size;
  }
  files.forEach(file => {
    try {
      const fp = path.join(dirPath, file);
      const stats = fs.statSync(fp);
      if (stats.isDirectory()) size += getFolderSize(fp);
      else size += stats.size;
    } catch {
      return;
    }
  });
  return size;
}

function getDirectoryContents(dirPath, basePath = '', options = {}) {
  const items = [];
  const { computeDirSize = true } = options;
  let files = [];
  try {
    files = fs.readdirSync(dirPath);
  } catch {
    return items;
  }
  files.forEach(file => {
    try {
      const fp = path.join(dirPath, file);
      const rel = path.join(basePath, file);
      const stats = fs.statSync(fp);
      const size = stats.isDirectory()
        ? (computeDirSize ? getFolderSize(fp) : null)
        : stats.size;
      items.push({
        name: file,
        path: rel,
        size,
        isDirectory: stats.isDirectory(),
        modified: stats.mtime,
        created: stats.birthtime
      });
    } catch {
      return;
    }
  });
  return items;
}

app.get('/api/files', (req, res) => {
  try {
    const scope = getScope(req);
    const subPath = req.query.path || '';
    const { resolved, cleaned } = resolveScopedPath(scope, subPath);
    const target = resolved;
    if (!fs.existsSync(target)) return res.status(404).json({ error: 'Path not found' });
    const items = getDirectoryContents(target, cleaned, { computeDirSize: scope !== 'root' });
    res.json({ items, currentPath: cleaned, scope });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.get('/api/file-info', (req, res) => {
  try {
    const scope = getScope(req);
    const filePath = req.query.path;
    if (!filePath) return res.status(400).json({ error: 'Path is required' });
    const { resolved } = resolveScopedPath(scope, filePath);
    const target = resolved;
    if (!fs.existsSync(target)) return res.status(404).json({ error: 'File not found' });
    res.json(getFileInfo(target, filePath));
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.get('/api/file-content', (req, res) => {
  try {
    const scope = getScope(req);
    const filePath = req.query.path;
    if (!filePath) return res.status(400).json({ error: 'Path is required' });
    const { resolved } = resolveScopedPath(scope, filePath);
    const target = resolved;
    if (!fs.existsSync(target)) return res.status(404).json({ error: 'File not found' });
    const ext = path.extname(filePath).toLowerCase();
    const textExt = ['.txt','.md','.js','.json','.html','.css','.py','.java','.cpp','.c','.php','.rb','.sh','.sql','.xml','.yaml','.yml','.ini','.conf','.log','.csv'];
    if (!textExt.includes(ext)) return res.status(400).json({ error: 'File type not editable' });
    const stats = fs.statSync(target);
    if (stats.size > 10 * 1024 * 1024) return res.status(400).json({ error: 'File too large to edit' });
    const content = fs.readFileSync(target, 'utf-8');
    res.json({ content, fileName: path.basename(filePath), path: filePath, size: stats.size });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/file-save', (req, res) => {
  try {
    const scope = getScope(req);
    const { path: filePath, content } = req.body;
    if (!filePath) return res.status(400).json({ error: 'Path is required' });
    const { resolved } = resolveScopedPath(scope, filePath);
    const target = resolved;
    if (!fs.existsSync(target)) return res.status(404).json({ error: 'File not found' });
    const stats = fs.statSync(target);
    if (stats.isDirectory()) return res.status(400).json({ error: 'Cannot save to directory' });
    fs.writeFileSync(target, content, 'utf-8');
    res.json({ message: 'File saved successfully', path: filePath });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/upload', async (req, res) => {
  try {
    if (!req.files || Object.keys(req.files).length === 0) return res.status(400).json({ error: 'No files uploaded' });
    const scope = getScope(req);
    const uploadPath = req.body.path || '';
    const { resolved } = resolveScopedPath(scope, uploadPath);
    const destDir = resolved;
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

    const files = Array.isArray(req.files.files) ? req.files.files : Object.values(req.files);
    const uploaded = [];
    for (const file of files) {
      const dest = path.join(destDir, file.name);
      await file.mv(dest);
      uploaded.push({ name: file.name });
    }
    res.json({ message: `${uploaded.length} file(s) uploaded successfully`, files: uploaded });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/upload-chunk', async (req, res) => {
  try {
    if (!req.files || !req.files.chunk) return res.status(400).json({ error: 'No chunk uploaded' });
    const scope = getScope(req);
    const chunkIndex = parseInt(req.body.chunkIndex, 10);
    const totalChunks = parseInt(req.body.totalChunks, 10);
    const fileName = req.body.fileName;
    const uploadPath = req.body.path || '';
    const { resolved } = resolveScopedPath(scope, uploadPath);
    const targetDir = resolved;
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

    const chunkDir = path.join(targetDir, '.chunks');
    if (!fs.existsSync(chunkDir)) fs.mkdirSync(chunkDir, { recursive: true });

    // Clean up any previous stale parts for this file when starting a new upload
    if (chunkIndex === 0) {
      const existingParts = fs.readdirSync(chunkDir).filter(f => f.startsWith(`${fileName}.part`));
      existingParts.forEach(part => {
        const partPath = path.join(chunkDir, part);
        if (fs.existsSync(partPath)) fs.rmSync(partPath, { force: true });
      });
    }

    const chunkFileName = `${fileName}.part${chunkIndex}`;
    const chunkDest = path.join(chunkDir, chunkFileName);
    await req.files.chunk.mv(chunkDest);

    // If last chunk, combine (original behavior)
    if (chunkIndex === totalChunks - 1) {
      const finalPath = path.join(targetDir, fileName);
      const writeStream = fs.createWriteStream(finalPath);
      for (let i = 0; i < totalChunks; i++) {
        const partPath = path.join(chunkDir, `${fileName}.part${i}`);
        if (!fs.existsSync(partPath)) return res.status(400).json({ error: 'Missing chunk ' + i });
        const data = fs.readFileSync(partPath);
        writeStream.write(data);
      }
      writeStream.end();
      writeStream.on('finish', () => {
        fs.rmSync(chunkDir, { recursive: true, force: true });
        res.json({ message: 'File uploaded successfully' });
      });
      writeStream.on('error', (e) => {
        return res.status(500).json({ error: e.message });
      });
      return;
    }

    res.json({ message: 'Chunk received' });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.get('/api/download', (req, res) => {
  try {
    const scope = getScope(req);
    const filePath = req.query.path;
    if (!filePath) return res.status(400).json({ error: 'Path is required' });
    const { resolved } = resolveScopedPath(scope, filePath);
    const target = resolved;
    if (!fs.existsSync(target)) return res.status(404).json({ error: 'File not found' });
    const stats = fs.statSync(target);
    if (stats.isDirectory()) {
      res.setHeader('Content-Disposition', `attachment; filename=${path.basename(filePath)}.zip`);
      const archive = archiver('zip', { zlib: { level: 9 } });
      archive.on('error', err => res.status(500).send({ error: err.message }));
      archive.pipe(res);
      archive.directory(target, false);
      archive.finalize();
    } else {
      res.download(target);
    }
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/create-folder', (req, res) => {
  try {
    const scope = getScope(req);
    const { name, path: currentPath = '' } = req.body;
    if (!name) return res.status(400).json({ error: 'Folder name is required' });
    const { resolved } = resolveScopedPath(scope, currentPath);
    const baseDir = resolved;
    const target = path.join(baseDir, name);
    if (fs.existsSync(target)) return res.status(400).json({ error: 'Folder already exists' });
    fs.mkdirSync(target, { recursive: true });
    res.json({ message: 'Folder created successfully', name });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/create-file', (req, res) => {
  try {
    const scope = getScope(req);
    const { name, content = '', path: currentPath = '' } = req.body;
    if (!name) return res.status(400).json({ error: 'File name is required' });
    const { resolved } = resolveScopedPath(scope, currentPath);
    const baseDir = resolved;
    const target = path.join(baseDir, name);
    if (fs.existsSync(target)) return res.status(400).json({ error: 'File already exists' });
    fs.writeFileSync(target, content);
    res.json({ message: 'File created successfully', name });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.delete('/api/delete', (req, res) => {
  try {
    const scope = getScope(req);
    const filePath = req.body.path;
    if (!filePath) return res.status(400).json({ error: 'Path is required' });
    const { resolved } = resolveScopedPath(scope, filePath);
    const target = resolved;
    if (!fs.existsSync(target)) return res.status(404).json({ error: 'File or folder not found' });
    const stats = fs.statSync(target);
    if (stats.isDirectory()) fs.rmSync(target, { recursive: true, force: true });
    else fs.unlinkSync(target);
    res.json({ message: 'Deleted successfully' });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/compress', (req, res) => {
  try {
    const scope = getScope(req);
    const { files, name, path: currentPath = '' } = req.body;
    if (!files || !Array.isArray(files) || files.length === 0) return res.status(400).json({ error: 'Files array is required' });
    if (!name) return res.status(400).json({ error: 'Archive name is required' });
    const { resolved } = resolveScopedPath(scope, currentPath);
    const baseDir = resolved;
    const archivePath = path.join(baseDir, `${name}.zip`);
    const output = fs.createWriteStream(archivePath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => res.json({ message: 'Compressed successfully', size: archive.pointer() }));
    archive.on('error', err => res.status(500).json({ error: err.message }));

    archive.pipe(output);
    files.forEach(f => {
      const { resolved: target } = resolveScopedPath(scope, path.join(currentPath, f));
      const stats = fs.statSync(target);
      if (stats.isDirectory()) archive.directory(target, f);
      else archive.file(target, { name: f });
    });
    archive.finalize();
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/rename', (req, res) => {
  try {
    const scope = getScope(req);
    const { oldPath, newName } = req.body;
    if (!oldPath || !newName) return res.status(400).json({ error: 'Old path and new name are required' });
    const { resolved: oldFull } = resolveScopedPath(scope, oldPath);
    if (!fs.existsSync(oldFull)) return res.status(404).json({ error: 'File or folder not found' });
    const directory = path.dirname(oldFull);
    const newFull = path.join(directory, newName);
    if (fs.existsSync(newFull)) return res.status(400).json({ error: 'A file or folder with that name already exists' });
    fs.renameSync(oldFull, newFull);
    res.json({ message: 'Renamed successfully', newName });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/transfer', (req, res) => {
  try {
    const scope = getScope(req);
    const { files, destination } = req.body;
    if (!files || !Array.isArray(files) || files.length === 0) return res.status(400).json({ error: 'Files array is required' });
    if (!destination) return res.status(400).json({ error: 'Destination path is required' });
    const { resolved: destDir } = resolveScopedPath(scope, destination);
    if (!fs.existsSync(destDir)) return res.status(404).json({ error: 'Destination does not exist' });

    const transferred = [];
    const errors = [];
    files.forEach(f => {
      try {
        const { resolved: source } = resolveScopedPath(scope, f);
        if (!fs.existsSync(source)) throw new Error('Source not found');
        const base = path.basename(f);
        const dest = path.join(destDir, base);
        if (fs.existsSync(dest)) throw new Error('Destination already has item');
        fs.renameSync(source, dest);
        transferred.push(base);
      } catch (e) {
        errors.push({ file: f, error: e.message });
      }
    });
    res.json({ message: 'Transfer complete', transferred, errors });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/copy', (req, res) => {
  try {
    const scope = getScope(req);
    const { files, destination } = req.body;
    if (!files || !Array.isArray(files) || files.length === 0) return res.status(400).json({ error: 'Files array is required' });
    if (!destination) return res.status(400).json({ error: 'Destination path is required' });
    const { resolved: destDir } = resolveScopedPath(scope, destination);
    if (!fs.existsSync(destDir)) return res.status(404).json({ error: 'Destination does not exist' });

    const copied = [];
    const errors = [];
    files.forEach(f => {
      try {
        const { resolved: source } = resolveScopedPath(scope, f);
        if (!fs.existsSync(source)) throw new Error('Source not found');
        const base = path.basename(f);
        const dest = path.join(destDir, base);
        if (fs.existsSync(dest)) throw new Error('Destination already has item');
        copyRecursive(source, dest);
        copied.push(base);
      } catch (e) {
        errors.push({ file: f, error: e.message });
      }
    });
    res.json({ message: 'Copy complete', copied, errors });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
