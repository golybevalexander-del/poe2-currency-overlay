'use strict';
const fs = require('node:fs');
const path = require('node:path');

function createPreviewFiles(temporaryRoot, png, panel) {
  const directory = fs.mkdtempSync(path.join(temporaryRoot, 'poe2-overlay-preview-'));
  const cleanup = () => fs.rmSync(directory, { recursive: true, force: true });
  try {
    const title = panel ? 'stash-panel.png' : 'game-window.png';
    const image = path.join(directory, title);
    const viewer = path.join(directory, 'view.html');
    fs.writeFileSync(image, png, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(viewer, '<!doctype html><meta charset="utf-8"><title>' + title + '</title>'
      + '<style>html,body{margin:0;height:100%;background:#101010;overflow:hidden}'
      + 'img{width:100%;height:100%;object-fit:contain;-webkit-user-select:none;user-select:none;'
      + '-webkit-user-drag:none;pointer-events:none}</style>'
      + '<img src="' + title + '" alt="">', { flag: 'wx', mode: 0o600 });
    return { directory, image, viewer, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

module.exports = { createPreviewFiles };
