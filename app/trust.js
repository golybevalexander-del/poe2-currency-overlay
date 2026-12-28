'use strict';

function isDocument(actual, expected) {
  return typeof actual === 'string' && actual.split(/[?#]/, 1)[0] === expected;
}

function isAppFrame(frame, contents, documentUrl) {
  return !!contents && !contents.isDestroyed() && !!frame
    && frame === contents.mainFrame && isDocument(frame.url, documentUrl);
}

function protectNavigation(contents, documentUrl) {
  const guard = (event, destination) => {
    const url = typeof destination === 'string' ? destination : destination?.url || event.url;
    if (!isDocument(url, documentUrl)) event.preventDefault();
  };
  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function appHandler(ipc, getWindow, documentUrl) {
  return (channel, listener) => ipc.handle(channel, (event, ...args) => {
    const contents = getWindow()?.webContents;
    if (event.sender !== contents || !isAppFrame(event.senderFrame, contents, documentUrl)) {
      console.warn(`IPC request denied: ${channel}`);
      throw new Error('This action requires the application window.');
    }
    return listener(event, ...args);
  });
}

module.exports = { isDocument, isAppFrame, protectNavigation, appHandler };
