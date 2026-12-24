import { apiRoot } from './config.mjs';
import { sources } from './data.mjs';

const byId = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-tab]')];
const list = byId('schedule-list');
const modal = byId('material-modal');
const chatPanel = byId('panel-chat');
const home = byId('home');
const workspace = byId('workspace');
let day;
let selected;
let homeScroll = 0;
let revision = 0;

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const visibleText = value => String(value).replace(/(?:\u6a21\u62df|\x64\x65\x6d\x6f)/gi, '');
const html = value => visibleText(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const tags = values => values.map(value => '<span class="tag">' + html(value) + '</span>').join('');
const meta = doctor => [doctor.hospital, doctor.department, doctor.title].join(' / ');

async function api(path, data) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(apiRoot + path, {
      ...(data && {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
      }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '请求失败，请重试。');
    return result;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('等待超时，请重试。');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function paintRhythm() {
  const canvas = byId('rhythm');
  const context = canvas.getContext('2d');
  if (!context) return;
  const w = canvas.width;
  const h = canvas.height;
  const glow = context.createRadialGradient(w * .67, h * .49, 5, w * .67, h * .49, w * .42);
  glow.addColorStop(0, '#62458588');
  glow.addColorStop(1, '#62458500');
  context.fillStyle = glow;
  context.fillRect(0, 0, w, h);
  context.lineWidth = .7;
  for (let x = 110; x < w; x += 22) {
    context.strokeStyle = '#af97cd25';
    context.beginPath();
    context.moveTo(x, 17);
    context.lineTo(x, h - 17);
    context.stroke();
  }
  for (let y = 24; y < h; y += 22) {
    context.strokeStyle = '#af97cd25';
    context.beginPath();
    context.moveTo(102, y);
    context.lineTo(w, y);
    context.stroke();
  }
  for (let band = 0; band < 4; band++) {
    context.beginPath();
    const color = context.createLinearGradient(88, 0, w, 0);
    color.addColorStop(0, '#c9b4ed00');
    color.addColorStop(.36, band === 1 ? '#d4baf7d0' : '#c8b1e78a');
    color.addColorStop(1, '#c9b4ed16');
    context.strokeStyle = color;
    context.lineWidth = band === 1 ? 1.5 : .9;
    for (let x = 88; x < w; x += 2) {
      const s = Math.exp(-Math.pow((x - 345 - band * 20) / 94, 2));
      const wave = s * (12 * Math.sin(x * .083 + band * 1.7) + 8 * Math.cos(x * .18 + band));
      const y = 63 + band * 32 + 2 * Math.cos(x * .06) + wave;
      if (x === 88) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  }
  context.strokeStyle = '#ddc9f06e';
  context.setLineDash([2, 4]);
  for (const x of [275, 435]) {
    context.beginPath();
    context.moveTo(x, 23);
    context.lineTo(x, 179);
    context.stroke();
  }
  context.setLineDash([]);
}

function paintDate() {
  const date = new Date(day.date + 'T12:00:00+08:00');
  const options = { timeZone: 'Asia/Shanghai' };
  const full = { ...options, year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' };
  const dateLabel = byId('date-label');
  dateLabel.textContent = new Intl.DateTimeFormat('zh-CN', full).format(date);
  dateLabel.dateTime = day.date;
  byId('count').textContent = day.visits.length;
  byId('hero-count').hidden = false;
}

function paintSchedule() {
  if (!day.visits.length) {
    list.innerHTML = '<p class="status empty-state" role="status">今日暂无拜访安排。</p>';
    return;
  }
  list.innerHTML = '<ol class="visit-list">' + day.visits.map(visit => {
    const { doctor, id, time } = visit;
    return '<li class="visit-slot"><time class="visit-time" datetime="' + html(time) + '">' + html(time) + '</time>' +
      '<a class="visit" data-visit="' + html(id) + '" href="#visit/' + html(id) + '">' +
      '<span class="avatar ' + html(doctor.color) + '" aria-hidden="true">' + html(doctor.initial) + '</span>' +
      '<span class="visit-body"><span class="visit-name">' + html(doctor.name) + '</span><span class="visit-meta">' +
      html(doctor.hospital + ' · ' + doctor.department) + '</span><span class="visit-tags">' + tags(doctor.tags) +
      '</span></span><span class="chevron" aria-hidden="true"></span></a></li>';
  }).join('') + '</ol>';
}

function showTab(tab, focus = false) {
  if (tab !== selected.tab) window.scrollTo(0, 0);
  selected.tab = tab;
  for (const button of buttons) {
    const current = button.dataset.tab === tab;
    button.setAttribute('aria-selected', String(current));
    button.tabIndex = current ? 0 : -1;
    byId(button.getAttribute('aria-controls')).hidden = !current;
    if (current && focus) button.focus();
  }
  if (tab === 'chat') {
    const dialogue = chatPanel.querySelector('.dialogue');
    dialogue.scrollTop = dialogue.scrollHeight;
    fitComposer(chatPanel.querySelector('textarea'));
  }
}

function showVisit(visit) {
  selected = visit;
  home.hidden = true;
  workspace.hidden = false;
  const doctor = visit.doctor;
  byId('doctor-avatar').textContent = doctor.initial;
  byId('doctor-avatar').className = 'avatar big ' + doctor.color;
  byId('doctor-name').textContent = doctor.name;
  byId('doctor-meta').textContent = meta(doctor);
  byId('doctor-tags').innerHTML = tags(doctor.tags);
  byId('doctor-focus').textContent = doctor.focus;
  const time = byId('visit-time');
  time.dateTime = visit.time;
  time.textContent = visit.time + ' 拜访';
  paintPack();
  paintChat();
  showTab(visit.tab || 'materials');
  window.scrollTo(0, 0);
  byId('doctor-name').focus({ preventScroll: true });
}

function showRoute() {
  if (!day) return;
  const id = location.hash.match(/^#visit\/(\d{4}-\d{2}-\d{2}-\d+)$/)?.[1];
  const visit = day.visits.find(item => item.id === id);
  if (visit) {
    if (visit !== selected) showVisit(visit);
    return;
  }
  if (location.hash.startsWith('#visit/')) history.replaceState(null, '', location.pathname + location.search);
  if (!selected) return;
  const previous = selected;
  if (modal.open) modal.close();
  selected = undefined;
  workspace.hidden = true;
  home.hidden = false;
  window.scrollTo(0, homeScroll);
  list.querySelector('[data-visit="' + previous.id + '"]')?.focus({ preventScroll: true });
}

function statusCaption(heading) {
  let status;
  if (selected.pack) {
    status = '<span class="status status-ready" role="status">DeepSeek 已生成</span>';
  } else if (selected.packError) {
    status = '<span class="status" role="status">' + html(selected.packError) +
      ' 当前显示参考资料。 <button class="text-button" data-retry>重试生成</button></span>';
  } else {
    status = '<span class="status" role="status">正在生成专属内容 · 当前显示参考资料</span>';
  }
  return '<div class="panel-caption"><h2>' + heading + '</h2>' + status + '</div>';
}

function paintPack() {
  const { materials, questions } = selected.pack || selected.doctor.reference;
  byId('panel-materials').innerHTML = statusCaption('疾病交流资料') +
    materials.map(([title, body], index) => (
      '<button class="material" data-material="' + index + '"><span class="paper-icon" aria-hidden="true"></span><span>' +
      '<strong>' + html(title) + '</strong><small>' + html(body) + '</small></span><span class="chevron" aria-hidden="true"></span></button>'
    )).join('');
  byId('panel-questions').innerHTML = statusCaption('可带进拜访的提问') +
    questions.map(([question, intent, detail], index) => (
      '<details class="question"><summary><span class="question-number">' + String(index + 1).padStart(2, '0') +
      '</span><span>' + html(question) + '</span></summary><div class="question-body"><span class="tag">' + html(intent) +
      '</span><p>' + html(detail) + '</p><button class="text-button" data-use-question="' + index + '">用于访前问答</button></div></details>'
    )).join('');
}

function openMaterial(index) {
  const [title, body, keys] = (selected.pack || selected.doctor.reference).materials[index];
  byId('material-title').textContent = visibleText(title);
  byId('material-body').textContent = visibleText(body);
  byId('material-sources').innerHTML = keys.filter(key => sources[key]).map(key => (
    '<li><a href="' + sources[key].url + '" target="_blank" rel="noopener noreferrer">' + html(sources[key].label) + '</a></li>'
  )).join('');
  modal.showModal();
}

function paintChat() {
  const { doctor, chat } = selected;
  chatPanel.innerHTML = '<div class="panel-caption"><h2>与' + html(doctor.name) + '交流</h2>' +
    '<button class="text-button" data-reset' + (chat.pending || (!chat.turns.length && !chat.draft) ? ' disabled' : '') + '>重新开始</button></div>' +
    '<div class="dialogue" role="log" aria-label="对话记录" aria-live="polite"></div>' +
    '<div class="prompt-row">' + doctor.prompts.map((prompt, index) =>
      '<button class="prompt" data-prompt="' + index + '">' + html(prompt) + '</button>'
    ).join('') + '</div>' +
    '<div class="chat-controls"><p class="status chat-feedback" role="status"></p>' +
    '<form class="composer"><textarea rows="1" maxlength="500" required aria-label="输入想问医生的问题" placeholder="输入想问医生的问题…"></textarea>' +
    '<button class="primary" type="submit">发送</button></form><p class="chat-note">请勿输入可识别的患者信息。</p></div>';
  chatPanel.querySelector('textarea').value = chat.draft;
  updateChat();
}

function fitComposer(input) {
  if (!input.clientWidth) return;
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight + 2, 116) + 'px';
}

function updateChat() {
  const { doctor, chat } = selected;
  const turn = item => item.role === 'user'
    ? '<div class="turn mine"><p aria-label="我的提问">' + html(item.content) + '</p></div>'
    : '<div class="turn"><span class="avatar ' + html(doctor.color) + '" aria-hidden="true">' + html(doctor.initial) +
      '</span><p aria-label="' + html(doctor.name) + '的回复">' + html(item.content) + '</p></div>';
  const dialogue = chatPanel.querySelector('.dialogue');
  dialogue.innerHTML = [turn({ role: 'assistant', content: doctor.opening }), ...chat.turns.map(turn)].join('');
  dialogue.scrollTop = dialogue.scrollHeight;
  chatPanel.querySelector('.chat-feedback').textContent = chat.pending ? doctor.name + '正在回复…' : chat.error;
  chatPanel.querySelector('button[type="submit"]').disabled = chat.pending;
  chatPanel.querySelector('[data-reset]').disabled = chat.pending || (!chat.turns.length && !chat.draft);
}

function fillDraft(text) {
  showTab('chat');
  const input = chatPanel.querySelector('textarea');
  input.value = visibleText(text);
  fitComposer(input);
  selected.chat.draft = input.value;
  chatPanel.querySelector('[data-reset]').disabled = selected.chat.pending;
  input.focus();
}

async function sendMessage(event) {
  event.preventDefault();
  const visit = selected;
  const { chat } = visit;
  const input = chatPanel.querySelector('textarea');
  const question = visibleText(input.value).trim();
  if (chat.pending || !question) return;
  const userTurn = { role: 'user', content: question };
  chat.turns.push(userTurn);
  chat.draft = '';
  chat.error = '';
  chat.pending = true;
  input.value = '';
  fitComposer(input);
  updateChat();
  try {
    const result = await api('/chat', { date: day.date, visitId: visit.id, turns: chat.turns.slice(-9) });
    chat.turns.push({ role: 'assistant', content: result.reply });
  } catch (error) {
    chat.turns.pop();
    if (!chat.draft) chat.draft = question;
    chat.error = error.name === 'TypeError' ? '连接失败，请检查网络后重试。' : error.message;
  } finally {
    chat.pending = false;
    if (selected === visit) {
      const liveInput = chatPanel.querySelector('textarea');
      if (chat.error && !liveInput.value) {
        liveInput.value = chat.draft;
        fitComposer(liveInput);
      }
      updateChat();
    }
  }
}

async function generate(visit) {
  if (visit.generating || visit.pack) return;
  visit.generating = true;
  visit.packError = '';
  if (selected === visit) paintPack();
  try {
    visit.pack = await api('/pack', { date: day.date, visitId: visit.id });
  } catch (error) {
    visit.packError = error.name === 'TypeError' ? '无法连接智能服务。' : error.message;
  } finally {
    visit.generating = false;
    if (selected === visit) paintPack();
  }
}

async function loadDay() {
  const load = ++revision;
  list.innerHTML = '<p class="status" role="status">正在读取今日计划…</p>';
  try {
    day = await api('/day');
    if (load !== revision) return;
    for (const visit of day.visits) visit.chat = { turns: [], draft: '', pending: false, error: '' };
    paintDate();
    paintSchedule();
    showRoute();
    const queue = selected ? [selected, ...day.visits.filter(visit => visit !== selected)] : [...day.visits];
    const generateFromQueue = async () => {
      while (queue.length && load === revision) await generate(queue.shift());
    };
    await Promise.all([generateFromQueue(), generateFromQueue()]);
  } catch {
    list.innerHTML = '<p class="status" role="status">今日计划读取失败。 <button class="text-button" data-load>重新读取</button></p>';
  }
}

list.addEventListener('click', event => {
  if (event.target.closest('[data-load]')) loadDay();
  const link = event.target.closest('[data-visit]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  homeScroll = window.scrollY;
  history.pushState({ fromPlan: true }, '', link.hash);
  showRoute();
});

byId('back-to-plan').addEventListener('click', event => {
  event.preventDefault();
  if (history.state?.fromPlan) {
    history.back();
  } else {
    history.replaceState(null, '', location.pathname + location.search);
    showRoute();
  }
});
window.addEventListener('hashchange', showRoute);

for (const button of buttons) {
  button.addEventListener('click', () => showTab(button.dataset.tab));
  button.addEventListener('keydown', event => {
    const index = buttons.indexOf(button);
    const move = { ArrowLeft: (index + 2) % 3, ArrowRight: (index + 1) % 3, Home: 0, End: 2 };
    if (move[event.key] === undefined) return;
    event.preventDefault();
    showTab(buttons[move[event.key]].dataset.tab, true);
  });
}

byId('workspace').addEventListener('click', event => {
  const material = event.target.closest('[data-material]');
  const question = event.target.closest('[data-use-question]');
  const prompt = event.target.closest('[data-prompt]');
  if (material) openMaterial(Number(material.dataset.material));
  if (question) fillDraft((selected.pack || selected.doctor.reference).questions[Number(question.dataset.useQuestion)][0]);
  if (prompt) fillDraft(selected.doctor.prompts[Number(prompt.dataset.prompt)]);
  if (event.target.closest('[data-retry]')) generate(selected);
  if (event.target.closest('[data-reset]')) {
    selected.chat = { turns: [], draft: '', pending: false, error: '' };
    paintChat();
    chatPanel.querySelector('textarea').focus();
  }
});

chatPanel.addEventListener('submit', sendMessage);
chatPanel.addEventListener('input', event => {
  if (event.target.tagName !== 'TEXTAREA') return;
  selected.chat.draft = visibleText(event.target.value);
  if (selected.chat.draft !== event.target.value) event.target.value = selected.chat.draft;
  fitComposer(event.target);
  chatPanel.querySelector('[data-reset]').disabled = selected.chat.pending || (!selected.chat.turns.length && !selected.chat.draft);
});
modal.addEventListener('click', event => {
  if (event.target !== modal) return;
  const rect = modal.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) modal.close();
});
paintRhythm();
loadDay();
