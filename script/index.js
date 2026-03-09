const { app, BrowserWindow, ipcMain } = require('electron');
const { autoUpdater } = require("electron-updater");
const path = require('path');

let mainWindow;

// --- CONFIGURAZIONE AUTOUPDATER ---
autoUpdater.logger = console;
// Scarica l'aggiornamento in background appena lo trova
autoUpdater.autoDownload = true; 
autoUpdater.allowPrerelease = false;

// Funzione per inviare messaggi alla finestra HTML (Renderer)
function inviaAWindow(canale, dati) {
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send(canale, dati);
  }
}

// Funzione di log sicura per il debug in console (Ctrl+Shift+I)
function sendLogToWindow(message) {
  if (mainWindow && mainWindow.webContents) {
    const safeMessage = JSON.stringify(`SISTEMA: ${message}`);
    mainWindow.webContents.executeJavaScript(`console.log(${safeMessage})`);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1300,
    height: 900,
    show: false,
    icon: path.join(__dirname, '../BertiClick.ico'), 
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.maximize();
  mainWindow.show();
  mainWindow.loadFile(path.join(__dirname, '../index.html'));

  // Gestione caricamento pagina
  mainWindow.webContents.on('did-finish-load', () => {
  inviaAWindow('app-version', app.getVersion());

  const url = mainWindow.webContents.getURL();
  // Controlla se siamo su index o su pagamenti
  if (url.includes('index.html') || url.includes('pagamenti.html') || url.includes('admin.html')) {
    sendLogToWindow("Pagina principale/pagamenti rilevata. Controllo aggiornamenti...");
    autoUpdater.checkForUpdatesAndNotify();
  }

  if (autoUpdater.updateInfo) {
    inviaAWindow('update-notify', true);
  }
});
}

// --- GESTIONE EVENTI AGGIORNAMENTO ---

autoUpdater.on('checking-for-update', () => {
  sendLogToWindow("Controllo aggiornamenti su Altervista...");
});

autoUpdater.on('update-available', (info) => {
  // info.releaseNotes contiene le novità scritte nel file .yml o durante la build
  // Se non ci sono note, mettiamo un messaggio di default
  const note = info.releaseNotes || "Miglioramenti generali e correzioni di bug.";
  
  inviaAWindow('update-notify', {
    available: true,
    version: info.version,
    notes: note
  });
});

autoUpdater.on('update-not-available', () => {
  sendLogToWindow("Il software è aggiornato.");
});

// Variabile globale nel Main Process per sapere se il download è finito davvero
let downloadCompletato = false;

autoUpdater.on('update-downloaded', (info) => {
  downloadCompletato = true; // Segnamo che il file è pronto sul disco
  sendLogToWindow("File scaricato e verificato dal sistema.");
  inviaAWindow('update-ready', info.version);
});

autoUpdater.on('error', (err) => {
  sendLogToWindow("Errore Updater: " + err);
});

// In script/index.js (eventi autoUpdater)

autoUpdater.on('download-progress', (progressObj) => {
  // Invia la percentuale alla finestra
  inviaAWindow('update-progress', progressObj.percent);
});

autoUpdater.on('update-downloaded', (info) => {
  sendLogToWindow("File scaricato e verificato. Percorso pronto.");
  // Comunichiamo alla finestra che ora è DAVVERO possibile installare
  inviaAWindow('update-ready', info.version);
});

// --- COMANDI IPC (Comunicazione tra HTML e Motore) ---

// Gestione sicura del comando di installazione
ipcMain.on('install-update-now', () => {
  if (downloadCompletato) {
      sendLogToWindow("Chiusura e installazione in corso...");
      // Il primo parametro 'false' evita l'installazione silenziosa se vuoi vedere il progresso di Windows
      // Il secondo 'true' riavvia l'app dopo l'aggiornamento
      autoUpdater.quitAndInstall(false, true);
  } else {
      sendLogToWindow("ERRORE: Il download non è ancora terminato nel processo Main.");
  }
});

// --- AVVIO PROCESSO ---

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});