require('./env');

// Valores específicos de cada organização vêm do .env (veja .env.example)
module.exports = {
  SF_INSTANCE_URL: process.env.SF_INSTANCE_URL || 'https://sua-empresa.my.salesforce.com',
  SF_REPORT_FILA_ID: process.env.SF_REPORT_FILA_ID || 'ID_DO_RELATORIO_FILA',
  SF_REPORT_CONCLUIDAS_ID: process.env.SF_REPORT_CONCLUIDAS_ID || 'ID_DO_RELATORIO_CONCLUIDAS',
  MASTER_ADMIN_EMAIL: process.env.MASTER_ADMIN_EMAIL || 'admin@example.com'
};
