const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const { app } = require('electron');

// Busca inteligente do .env
const possibleEnvPaths = [
  path.join(__dirname, '..', '..', '.env'), // Raiz do projeto (modo dev)
  path.resolve(process.cwd(), '.env'), // Diretório de execução
  app && app.isPackaged ? path.join(path.dirname(process.execPath), '.env') : null, // Pasta do .exe (modo build)
  app && app.isPackaged ? path.join(process.resourcesPath, '.env') : null, // Pasta resources
  app && app.isPackaged ? path.join(process.resourcesPath, 'app', '.env') : null, // Pasta resources/app
].filter(Boolean);

const envPath = possibleEnvPaths.find(p => fs.existsSync(p));
if (envPath) {
  dotenv.config({ path: envPath });
  console.log(`[Env] .env carregado de: ${envPath}`);
} else {
  console.warn('[Env] AVISO: Arquivo .env não encontrado. Usando valores de exemplo.');
}
