# Data Transfer Storage

Self-hosted web UI to upload, download, edit, move, compress, view images, and play media files.

## Quick Start
1. Install dependencies
   ```bash
   npm install
   ```
2. Run the server
   ```bash
   npm start
   ```
3. Open http://localhost:3000 in your browser.

## Key Features
- Upload single or multiple files (chunked for large files)
- Download files or entire folders (folders zip automatically)
- Create/delete folders and files
- Rename files/folders
- Drag-and-drop move between folders
- Copy/Cut/Paste selected items
- Compress selected items into zip
- Text file editing with save (up to 10MB)
- Image viewer (jpg/png/gif/webp/svg/bmp/ico)
- Media player (mp4/webm/ogg/mov/avi/mkv/flv/wmv + mp3/wav/ogg/m4a/aac/flac/wma)
- Breadcrumb navigation and search
- Progress bars for each upload
- Root access toggle to browse/edit system root (Linux)

## Limits
- Upload size: 5GB per file (configurable in server.js)
- Editable text size: 10MB

## Root Access
Root access is enabled by default. To disable it, set an environment variable:

- `ALLOW_ROOT_ACCESS=false`
