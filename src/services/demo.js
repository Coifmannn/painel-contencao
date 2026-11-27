/**
 * Modo demonstração (npm run demo): gera tarefas fictícias em memória.
 * Não acessa Salesforce nem Firebase e não grava cache.
 */
const { getRoster, getMonthWorkdays, calculateHorasEPontos, classifyPriorityCategory, parseMonthYear } = require('./businessRules');

// Percentual da previsão atingido por cada analista (na ordem da equipe)
const PERFORMANCE = [1.18, 1.07, 1.02, 0.98, 0.93, 0.84];

const SUBJECTS = [
  'Alteração - Baixa', 'Alteração - Média', 'Alteração - Alta', 'Alteração - Urgente',
  'Criação de blog', 'Erro no blog', 'Alterar token', 'Backup do site', 'Chatbot', 'Plano de ação'
];

const pad = n => String(n).padStart(2, '0');
const br = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

function weekdays(year, month, lastDay) {
  const days = [];
  for (let day = 1; day <= lastDay; day++) {
    const d = new Date(year, month, day);
    if (d.getDay() !== 0 && d.getDay() !== 6) days.push(d);
  }
  return days;
}

function buildTask(id, analista, subject, date, category) {
  const delivery = category === 'concluidas' ? br(date) : '';
  const status = category === 'concluidas' ? 'Concluída' : 'Aberta';
  const taskId = `00TDEMO${String(id).padStart(8, '0')}`;
  const priorityCategory = classifyPriorityCategory(subject, '');
  const { horas, pontos } = calculateHorasEPontos(taskId, analista, subject, '', 0, 0, false, status, delivery);
  return {
    taskId,
    analista,
    subject: `${subject} - www.cliente-${(id % 12) + 1}.example.com`,
    tipo: priorityCategory,
    priorityCategory,
    horas,
    pontos,
    isRework: false,
    status,
    dataVencimento: br(date),
    dataEntrega: delivery,
    category,
    semana: `Semana ${Math.min(5, Math.ceil((date.getDate() + new Date(date.getFullYear(), date.getMonth(), 1).getDay()) / 7))}`,
    monthYear: category === 'concluidas' ? parseMonthYear(delivery) : 'Outros'
  };
}

function generateDemoTasks(today = new Date()) {
  const tasks = [];
  const team = getRoster().filter(a => a.enabled !== false);
  let id = 1;

  // Mês atual e os dois anteriores
  for (let back = 0; back < 3; back++) {
    const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const year = first.getFullYear();
    const month = first.getMonth();
    const days = weekdays(year, month, back === 0 ? today.getDate() : new Date(year, month + 1, 0).getDate());
    if (days.length === 0) continue;
    const { currentWorkday } = getMonthWorkdays(year, month);

    team.forEach((analyst, i) => {
      const goal = analyst.cargaPadrao * currentWorkday * PERFORMANCE[(i + back) % PERFORMANCE.length];
      let hours = 0;
      days.forEach((day, d) => {
        const target = goal * (d + 1) / days.length;
        while (hours < target) {
          const task = buildTask(id, analyst.name, SUBJECTS[(id * 7 + i) % SUBJECTS.length], day, 'concluidas');
          tasks.push(task);
          hours += task.horas || 1;
          id++;
        }
      });
    });
  }

  // Fila em aberto, com algumas tarefas atrasadas
  for (let n = 0; n < 19; n++) {
    const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (n % 8) - 2);
    tasks.push(buildTask(id, team[n % team.length].name, SUBJECTS[n % SUBJECTS.length], due, 'fila'));
    id++;
  }
  return tasks;
}

/** Tarefas do mês no formato usado pelo relatório em PDF. */
function toReportTasks(tasks, monthYear) {
  return tasks
    .filter(t => t.category === 'concluidas' && t.monthYear === monthYear)
    .map((t, i) => {
      const [day, month, year] = t.dataEntrega.split('/');
      return {
        assunto: t.subject,
        analista: t.analista,
        criador: 'Usuário Demo',
        caso: String(10000 + i),
        proprietarioCaso: t.analista,
        ticketFreshdesk: String(5000 + i),
        relativoA: '',
        fila: 'Fila Demo',
        vencimento: `${year}-${month}-${day}`,
        conclusao: `${year}-${month}-${day}T15:00:00.000Z`,
        comentarios: 'Tarefa fictícia gerada pelo modo demonstração.'
      };
    })
    .sort((a, b) => a.conclusao.localeCompare(b.conclusao));
}

module.exports = { generateDemoTasks, toReportTasks };
