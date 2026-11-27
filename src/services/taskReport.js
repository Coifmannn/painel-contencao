/**
 * Relatório em PDF das tarefas concluídas em um mês.
 * Os IDs vêm do relatório "concluídas" do Salesforce; os detalhes (comentários,
 * caso, ticket etc.) são consultados via SOQL.
 */
const { getReportData, fetchSalesforceEndpoint, REPORT_CONCLUIDAS_ID } = require('./salesforceReports');

const API_VERSION = 'v61.0';
const TIME_ZONE = 'America/Sao_Paulo';
const BATCH_SIZE = 150; // limita o tamanho da URL da consulta SOQL
const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** 'Novembro 2026' -> { start: '2026-11-01', end: '2026-11-30' } */
function monthRange(monthYear) {
  const [name, year] = String(monthYear || '').trim().split(/\s+/);
  const index = MONTH_NAMES.findIndex(m => m.toLowerCase() === String(name).toLowerCase());
  if (index === -1 || !/^\d{4}$/.test(year || '')) throw new Error('Mês inválido para o relatório.');
  const mm = String(index + 1).padStart(2, '0');
  const lastDay = new Date(Number(year), index + 1, 0).getDate();
  return { start: `${year}-${mm}-01`, end: `${year}-${mm}-${lastDay}` };
}

function extractTaskIds(raw) {
  const ids = new Set();
  Object.values(raw.factMap || {}).forEach(group => {
    (group.rows || []).forEach(row => {
      const cell = (row.dataCells || []).find(c => /^00T[a-zA-Z0-9]{12}([a-zA-Z0-9]{3})?$/.test(String(c && c.value)));
      if (cell) ids.add(cell.value);
    });
  });
  return [...ids];
}

async function queryByIds(select, ids) {
  const records = [];
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const list = ids.slice(i, i + BATCH_SIZE).map(id => `'${id}'`).join(',');
    const soql = `${select} WHERE Id IN (${list})`;
    let page = await fetchSalesforceEndpoint(`/services/data/${API_VERSION}/query?q=${encodeURIComponent(soql)}`);
    records.push(...page.records);
    while (!page.done) {
      page = await fetchSalesforceEndpoint(page.nextRecordsUrl);
      records.push(...page.records);
    }
  }
  return records;
}

/** Busca as tarefas concluídas (sem as canceladas) do mês, ordenadas pela data de conclusão. */
async function fetchMonthTasks(monthYear) {
  const { start, end } = monthRange(monthYear);
  const raw = await getReportData(REPORT_CONCLUIDAS_ID, monthYear);

  // getReportData cai no filtro padrão do relatório se o override falhar: não gerar PDF do período errado
  const filter = (raw.reportMetadata && raw.reportMetadata.standardDateFilter) || {};
  if (filter.startDate !== start || filter.endDate !== end) {
    throw new Error(`O Salesforce não aplicou o filtro de ${monthYear}. Tente novamente.`);
  }
  if (raw.allData === false) {
    throw new Error('O relatório passou do limite de linhas do Salesforce e viria incompleto.');
  }

  const tasks = await queryByIds(
    'SELECT Id, Subject, Status, Owner.Name, CreatedBy.Name, WhatId, What.Name, What.Type, ActivityDate, CompletedDateTime, Description, Fila__c, Caso_Numero__c FROM Task',
    extractTaskIds(raw)
  );
  const caseIds = [...new Set(tasks.map(t => t.WhatId).filter(id => id && id.startsWith('500')))];
  const cases = await queryByIds('SELECT Id, CaseNumber, Owner.Name, FreshdeskTicketNumber__c FROM Case', caseIds);
  const casesById = new Map(cases.map(c => [c.Id, c]));

  return tasks
    .filter(t => t.CompletedDateTime && !/cancel/i.test(t.Status || ''))
    .map(t => {
      const sfCase = casesById.get(t.WhatId);
      return {
        assunto: t.Subject || '(sem assunto)',
        analista: (t.Owner && t.Owner.Name) || '',
        criador: (t.CreatedBy && t.CreatedBy.Name) || '',
        caso: sfCase ? sfCase.CaseNumber : (t.Caso_Numero__c || ''),
        proprietarioCaso: (sfCase && sfCase.Owner && sfCase.Owner.Name) || '',
        ticketFreshdesk: (sfCase && sfCase.FreshdeskTicketNumber__c) || '',
        relativoA: !sfCase && t.What ? `${t.What.Type}: ${t.What.Name}` : '',
        fila: t.Fila__c || '',
        vencimento: t.ActivityDate || '',
        conclusao: t.CompletedDateTime,
        comentarios: (t.Description || '').trim()
      };
    })
    .sort((a, b) => a.conclusao.localeCompare(b.conclusao));
}

const escapeHtml = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const formatDateTime = value => new Date(value)
  .toLocaleString('pt-BR', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  .replace(',', '');

const formatDate = iso => iso ? iso.split('-').reverse().join('/') : '';

const field = (label, value) => `<div><span>${label}</span><b>${escapeHtml(value || '—')}</b></div>`;

function renderTask(task, index) {
  // Cartões muito longos podem quebrar entre páginas; os demais ficam inteiros
  const long = task.comentarios.length > 2500 || task.comentarios.split('\n').length > 40;
  return `<div class="t${long ? ' long' : ''}">
    <div class="h">${index + 1}. ${escapeHtml(task.assunto)}</div>
    <div class="g">
      ${field('Nº do caso', task.caso)}${field('Ticket Freshdesk', task.ticketFreshdesk)}${field('Realizada por (atribuído a)', task.analista)}${field('Proprietário do caso', task.proprietarioCaso)}
      ${field('Tarefa criada por', task.criador)}${field('Data de vencimento', formatDate(task.vencimento))}${field('Concluída em', formatDateTime(task.conclusao))}${field('Fila', task.fila)}
      ${task.relativoA ? field('Relativo a', task.relativoA) : ''}
    </div>
    <div class="c"><span>Comentários</span>${escapeHtml(task.comentarios) || '—'}</div></div>`;
}

function renderReportHtml(monthYear, tasks, generatedAt = new Date()) {
  const { start, end } = monthRange(monthYear);
  // No mês em andamento, o período vai só até hoje
  const today = generatedAt.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
  const periodEnd = today >= start && today < end ? today : end;

  const perAnalyst = tasks.reduce((acc, t) => acc.set(t.analista || '—', (acc.get(t.analista || '—') || 0) + 1), new Map());
  const summaryRows = [...perAnalyst]
    .sort((a, b) => b[1] - a[1])
    .map(([name, total]) => `<tr><td>${escapeHtml(name)}</td><td class="n">${total}</td></tr>`)
    .join('');

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório Contenção - ${escapeHtml(monthYear)}</title><style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font:9px/1.4 "Segoe UI",Arial,sans-serif;color:#1a2230}
  h1{font-size:20px;color:#0b2e59}
  .sub{color:#55657a;margin:2px 0 12px;font-size:10px}
  table{border-collapse:collapse;width:60%;margin-bottom:16px;font-size:10px}
  th,td{border-bottom:1px solid #d5dde8;padding:4px 8px;text-align:left}
  th{background:#0b2e59;color:#fff}
  td.n,th.n{text-align:right}
  .t{border:1px solid #c9d3e0;border-radius:4px;margin-bottom:7px;break-inside:avoid}
  .t.long{break-inside:auto}
  .h{background:#eaf0f8;padding:4px 8px;font-weight:600;font-size:10px;break-after:avoid;overflow-wrap:anywhere}
  .g{display:grid;grid-template-columns:repeat(4,1fr);gap:3px 12px;padding:5px 8px;break-inside:avoid}
  .g span{display:block;color:#66768c;font-size:7.5px;text-transform:uppercase}
  .g b{font-weight:500;overflow-wrap:anywhere}
  .c{border-top:1px solid #e1e7f0;padding:5px 8px;white-space:pre-wrap;overflow-wrap:anywhere}
  .c span{color:#66768c;font-size:7.5px;text-transform:uppercase;display:block}
  </style></head><body>
  <h1>Relatório de Tarefas Concluídas — Contenção</h1>
  <div class="sub">${escapeHtml(monthYear)} (${formatDate(start)} a ${formatDate(periodEnd)}) · ${tasks.length} tarefas · Dados extraídos do Salesforce em ${formatDateTime(generatedAt)} · Ordenado pela data de conclusão · Tarefas canceladas não incluídas</div>
  <table><tr><th>Analista que realizou</th><th class="n">Tarefas</th></tr>${summaryRows}<tr><td><b>Total</b></td><td class="n"><b>${tasks.length}</b></td></tr></table>
  ${tasks.map(renderTask).join('')}
  </body></html>`;
}

module.exports = {
  fetchMonthTasks,
  renderReportHtml
};
