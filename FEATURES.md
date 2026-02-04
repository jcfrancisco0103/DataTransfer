# Data Transfer Storage - Features

## Navigation & Folder Management

✅ **Folder Navigation**
- Click on folder to navigate inside it
- Double-click folders to open them
- Breadcrumb navigation at the top shows current path
- Click any breadcrumb item to jump to that folder
- Upload files directly to the current folder

✅ **Create Folders & Files**
- Create new folders in any directory
- Create new files with optional content
- Files created in the current folder

## File Operations

✅ **Upload Files**
- Upload single or multiple files
- Drag & drop support
- Files upload to the current folder
- Automatic chunking for files >100MB
- Progress bar showing upload percentage and file size
- Works with all file types (zip, rar, tar, .deb, etc.)

✅ **Download Files**
- Download individual files
- Download entire folders as zip files

✅ **Delete Files & Folders**
- Delete individual files
- Delete entire folders recursively
- Confirmation dialog before deletion

✅ **Rename Files & Folders**
- Rename any file or folder
- Click rename button on file actions
- Auto-select filename (without extension)
- Duplicate name prevention

✅ **Drag & Drop Transfer**
- Drag files/folders to move them
- Drop onto any folder to transfer
- Visual feedback when hovering over target
- Cannot drop folder onto itself

✅ **Copy / Cut / Paste**
- Copy or cut selected files and folders
- Paste into the current folder
- Works across nested folders

✅ **Compress Files**
- Select multiple files/folders
- Compress them into zip archives
- Custom archive naming
- Creates zip in the current folder

## Media Viewing & Playback

✅ **Image Viewer**
- View images directly in browser
- Supported formats:
  - .jpg, .jpeg, .png, .gif
  - .webp, .svg, .bmp, .ico
- Full-screen modal viewer
- Responsive image scaling

✅ **Media Player**
- Play videos and audio files directly
- Video formats:
  - .mp4, .webm, .ogg, .mov
  - .avi, .mkv, .flv, .wmv
- Audio formats:
  - .mp3, .wav, .ogg, .m4a
  - .aac, .flac, .wma
- HTML5 video/audio controls
- Pause/play, volume control, seeking

## Text File Editing

✅ **Edit Text Files**
- Double-click or click edit button to edit
- Supported formats:
  - .txt, .md, .js, .json, .html, .css
  - .py, .java, .cpp, .c
  - .php, .rb, .sh
  - .sql, .xml
  - .yaml, .yml, .ini
  - .conf, .log, .csv
- Large text editor modal
- Monospace font for code
- Real-time editing
- Save changes back to server
- File size limit: 10MB max for editing

## File Information

✅ **View File Details**
- File name
- File size (formatted as B, KB, MB, GB, TB)
- Folder sizes calculated recursively
- File type (File or Folder)
- Date created
- Date modified
- Full file path

## User Interface

✅ **Modern Dark Theme**
- Professional dark UI
- Responsive design
- Grid and List view modes
- Search functionality
- File type icons
- Breadcrumb navigation

✅ **Progress Tracking**
- Upload progress bar with percentage
- Real-time size information
- Visual feedback for all operations

✅ **Root Access Mode**
- Toggle between Storage and System Root
- Browse and edit files at root scope
- Copy/Cut/Paste supported in root mode

## File Limits & Constraints

- Maximum file size for upload: 5GB
- Maximum file size for editing: 10MB
- Files are streamed to temp directory (not buffered in memory)
- Automatic cleanup of temp files
