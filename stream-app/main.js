// Full-screen kiosk window for Vagon Streams: the cloud GPU machine runs this .exe,
// Vagon streams its screen to visitors whose own device is too weak to render the venue.
const { app, BrowserWindow, Menu } = require("electron");

// Site to show. ?render=local stops the site from redirecting the stream machine to the stream.
const SITE = process.env.SELA_URL || "https://sela-rose.vercel.app/?render=local";

// Always use the cloud machine's GPU, even if Chromium has it on its blocklist.
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("force_high_performance_gpu");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

Menu.setApplicationMenu(null);

app.whenReady().then(() => {
  const win = new BrowserWindow({
    fullscreen: true,
    kiosk: true,
    autoHideMenuBar: true,
    backgroundColor: "#000000",
    webPreferences: { backgroundThrottling: false },
  });
  win.loadURL(SITE);
  // reload if the page or GPU process dies so a stream never sits on a blank screen
  win.webContents.on("render-process-gone", () => win.loadURL(SITE));
  win.webContents.on("did-fail-load", () => setTimeout(() => win.loadURL(SITE), 3000));
});

app.on("window-all-closed", () => app.quit());
