const { BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

/** Renderiza o HTML em uma janela oculta e devolve o PDF (A4 paisagem, com numeração de páginas). */
async function htmlToPdf(html, footerLabel) {
  // Arquivo temporário porque o HTML de um mês inteiro é grande demais para uma data URL
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contencao-relatorio-'));
  const file = path.join(dir, 'relatorio.html');
  let win = null;
  try {
    fs.writeFileSync(file, html, 'utf-8');
    win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
    await win.loadFile(file);
    return await win.webContents.printToPDF({
      pageSize: 'A4',
      landscape: true,
      printBackground: true,
      margins: { top: 0.4, bottom: 0.55, left: 0.4, right: 0.4 },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#666">${footerLabel} · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>`
    });
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { htmlToPdf };
