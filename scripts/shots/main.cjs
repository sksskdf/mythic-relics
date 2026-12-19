const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-angle', 'swiftshader')
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.whenReady().then(() => {
  const [w, h] = (process.env.WIN_SIZE || '1280x720').split('x').map(Number)
  const win = new BrowserWindow({ width: w, height: h, useContentSize: true, show: true, autoHideMenuBar: true })
  win.loadURL(process.env.START_URL || 'about:blank')
})
