import { apiRoot } from './config.mjs';
import { sources } from './data.mjs';

const byId = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-tab]')];
const list = byId('schedule-list');
const modal = byId('material-modal');
const chatPanel = byId('panel-chat');
const home = byId('home');
const workspace = byId('workspace');
const chatScreen = byId('chat-screen');
const doctorPicker = byId('chat-doctor');
const chatReset = byId('chat-reset');
const chatState = byId('chat-state');
const navHome = byId('nav-home');
const navChat = byId('nav-chat');
const pageBase = location.pathname + location.search;
const root = document.documentElement;
let day;
let selected;
let screen = 'home';
let homeScroll = 0;
let revision = 0;
let viewportFrame = 0;
let composerWidth = 0;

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
    list.innerHTML = '<p class="status list-state" role="status">今日暂无拜访安排。</p>';
    return;
  }
  list.innerHTML = '<ol class="visit-list">' + day.visits.map(visit => {
    const { doctor, id, time } = visit;
    return '<li><a class="visit" data-visit="' + html(id) + '" href="#visit/' + html(id) + '">' +
      '<span class="avatar ' + html(doctor.color) + '" aria-hidden="true">' + html(doctor.initial) + '</span>' +
      '<span class="visit-body"><span class="visit-name">' + html(doctor.name) + '</span><span class="visit-meta">' +
      html(doctor.hospital + ' · ' + doctor.department) + '</span><span class="visit-tags">' + tags(doctor.tags) +
      '</span></span><span class="visit-side"><time class="visit-time" datetime="' + html(time) + '">' + html(time) +
      '</time><span class="chevron" aria-hidden="true"></span></span></a></li>';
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
}

function showVisit(visit) {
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
  showTab(visit.tab || 'materials');
  window.scrollTo(0, 0);
  byId('doctor-name').focus({ preventScroll: true });
}

function showChat() {
  byId('chat-profile').hidden = !selected;
  byId('chat-placeholder-title').hidden = Boolean(selected);
  chatPanel.hidden = !selected;
  chatState.hidden = Boolean(selected);
  if (!selected) return;
  doctorPicker.value = selected.id;
  const { doctor, time } = selected;
  byId('chat-avatar').className = 'avatar ' + doctor.color;
  byId('chat-avatar').textContent = doctor.initial;
  byId('chat-name').textContent = doctor.name;
  byId('chat-meta').textContent = doctor.department + ' · ' + time + ' 拜访';
  byId('chat-focus').textContent = doctor.focus;
  paintChat();
  fitComposer(chatPanel.querySelector('textarea'));
}

function nearLatest(dialogue) {
  return dialogue.scrollHeight - dialogue.clientHeight - dialogue.scrollTop <= 36;
}

function layoutChatViewport() {
  if (screen !== 'chat') return;
  const viewport = window.visualViewport;
  const atNormalScale = viewport && Math.abs(viewport.scale - 1) < 0.02;
  const height = atNormalScale ? viewport.height : window.innerHeight;
  const top = atNormalScale ? Math.max(0, viewport.offsetTop) : 0;
  if (height <= 0) return;
  const dialogue = chatPanel.querySelector('.dialogue');
  const follow = dialogue && nearLatest(dialogue);
  root.style.setProperty('--chat-viewport-height', height + 'px');
  root.style.setProperty('--chat-viewport-top', top + 'px');
  root.classList.toggle('chat-compact', height < 465);
  root.classList.toggle('chat-short', height < 325);
  const input = chatPanel.querySelector('textarea');
  if (input?.clientWidth && input.clientWidth !== composerWidth) {
    composerWidth = input.clientWidth;
    fitComposer(input);
  }
  if (follow) dialogue.scrollTop = dialogue.scrollHeight;
}

function scheduleChatLayout() {
  if (screen !== 'chat' || viewportFrame) return;
  viewportFrame = requestAnimationFrame(() => {
    viewportFrame = 0;
    layoutChatViewport();
  });
}

function showRoute() {
  const previousScreen = screen;
  const previousVisit = selected;
  const hash = location.hash;
  const match = hash.match(/^#(visit|chat)\/(\d{4}-\d{2}-\d{2}-\d+)$/);
  const visit = match && day?.visits.find(item => item.id === match[2]);

  if (hash === '#chat' || match?.[1] === 'chat') {
    screen = 'chat';
    selected = visit || selected || day?.visits[0];
  } else if (match?.[1] === 'visit' && visit) {
    screen = 'visit';
    selected = visit;
  } else {
    screen = 'home';
    if (day && hash.startsWith('#visit/')) history.replaceState(null, '', pageBase);
  }

  if (previousScreen === 'chat' && screen !== 'chat' && chatScreen.contains(document.activeElement)) {
    document.activeElement.blur();
  }
  root.classList.toggle('chat-open', screen === 'chat');
  if (screen !== 'chat') root.classList.remove('chat-compact', 'chat-short');
  home.hidden = screen !== 'home';
  workspace.hidden = screen !== 'visit';
  chatScreen.hidden = screen !== 'chat';
  navHome.toggleAttribute('aria-current', screen !== 'chat');
  navChat.toggleAttribute('aria-current', screen === 'chat');
  (screen === 'chat' ? navChat : navHome).setAttribute('aria-current', 'page');
  navChat.hash = selected ? 'chat/' + selected.id : 'chat';

  if (previousScreen !== screen && modal.open) modal.close();
  if (screen === 'visit') {
    if (previousScreen !== 'visit' || previousVisit !== selected) showVisit(selected);
    return;
  }
  if (screen === 'chat') {
    layoutChatViewport();
    if (previousScreen !== 'chat' || previousVisit !== selected) showChat();
    if (previousScreen !== 'chat') {
      window.scrollTo(0, 0);
      byId('chat-title').focus({ preventScroll: true });
    }
    return;
  }
  if (previousScreen !== 'home') {
    window.scrollTo(0, homeScroll);
    if (previousScreen === 'visit') list.querySelector('[data-visit="' + previousVisit.id + '"]')?.focus({ preventScroll: true });
  }
}

function openChat(visit) {
  const hash = visit ? '#chat/' + visit.id : '#chat';
  if (screen === 'chat') {
    if (hash !== location.hash) history.replaceState(null, '', pageBase + hash);
  } else {
    if (screen === 'home') homeScroll = window.scrollY;
    history.pushState(null, '', pageBase + hash);
  }
  showRoute();
}

function statusCaption(heading) {
  const title = '<div class="panel-caption"><h2 class="group-label">' + heading + '</h2>';
  if (selected.pack) {
    return title + '<span class="status status-ready" role="status">DeepSeek 已生成</span></div>';
  }
  if (selected.packError) {
    return title + '</div><div class="feedback"><p class="status" role="status">' + html(selected.packError) +
      '当前显示参考资料。</p><button class="text-button" data-retry>重试生成</button></div>';
  }
  return title + '</div><p class="status feedback" role="status"><span class="spinner" aria-hidden="true"></span>' +
    '正在生成专属内容，可先查看参考资料。</p>';
}

function paintPack(preserveExpanded = false) {
  const { materials, questions } = selected.pack || selected.doctor.reference;
  const questionPanel = byId('panel-questions');
  const expanded = preserveExpanded
    ? [...questionPanel.querySelectorAll('details')].map(item => item.open)
    : [];
  byId('panel-materials').innerHTML = statusCaption('疾病交流资料') + '<div class="cell-group">' +
    materials.map(([title, body], index) => (
      '<button class="material" data-material="' + index + '"><span class="paper-icon" aria-hidden="true"></span><span>' +
      '<strong>' + html(title) + '</strong><small>' + html(body) + '</small></span><span class="chevron" aria-hidden="true"></span></button>'
    )).join('') + '</div>';
  questionPanel.innerHTML = statusCaption('可带进拜访的提问') + '<div class="cell-group">' +
    questions.map(([question, intent, detail], index) => (
      '<details class="question"' + (expanded[index] ? ' open' : '') + '><summary><span class="question-number">' + (index + 1) +
      '</span><span>' + html(question) + '</span><span class="chevron" aria-hidden="true"></span></summary><div class="question-body"><span class="tag">' + html(intent) +
      '</span><p>' + html(detail) + '</p><button class="text-button" data-use-question="' + index + '">用于访前问答</button></div></details>'
    )).join('') + '</div>';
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
  chatPanel.innerHTML = '<div class="dialogue" role="log" aria-label="对话记录" aria-live="polite" tabindex="0"></div>' +
    '<div class="chat-controls"><p class="status chat-feedback" role="status"></p>' +
    '<div class="prompt-row" role="group" aria-label="推荐提问">' + doctor.prompts.map((prompt, index) =>
      '<button class="prompt" data-prompt="' + index + '">' + html(prompt) + '<span class="chevron" aria-hidden="true"></span></button>'
    ).join('') + '</div>' +
    '<form class="composer"><textarea rows="1" maxlength="500" required aria-label="输入想问医生的问题" placeholder="输入想问医生的问题…"></textarea>' +
    '<button class="primary" type="submit">发送</button></form><p class="chat-note">请勿输入可识别的患者信息。</p></div>';
  chatPanel.querySelector('textarea').value = chat.draft;
  updateChat(true);
}

function fitComposer(input) {
  if (!input.clientWidth) return;
  input.style.height = 'auto';
  input.style.height = (input.scrollHeight + 2) + 'px';
}

function syncChatControls(chat) {
  const hasDraft = Boolean(chat.draft.trim());
  const send = chatPanel.querySelector('button[type="submit"]');
  send.disabled = chat.pending || !hasDraft;
  send.textContent = chat.pending ? '发送中' : '发送';
  chatPanel.querySelector('.prompt-row').hidden = chat.turns.length > 0 || hasDraft;
  chatReset.disabled = chat.pending || (!chat.turns.length && !chat.draft);
}

function updateChat(forceFollow = false) {
  const { doctor, chat } = selected;
  const turn = item => item.role === 'user'
    ? '<div class="turn mine"><span class="avatar self-avatar" aria-hidden="true">我</span><p><span class="sr-only">我：</span>' + html(item.content) + '</p></div>'
    : '<div class="turn"><span class="avatar ' + html(doctor.color) + '" aria-hidden="true">' + html(doctor.initial) +
      '</span><p><span class="sr-only">' + html(doctor.name) + '：</span>' + html(item.content) + '</p></div>';
  const dialogue = chatPanel.querySelector('.dialogue');
  const follow = forceFollow || nearLatest(dialogue);
  const previousOffset = dialogue.scrollTop;
  dialogue.innerHTML = [turn({ role: 'assistant', content: doctor.opening }), ...chat.turns.map(turn)].join('');
  syncChatControls(chat);
  chatPanel.querySelector('.chat-feedback').textContent = chat.pending ? doctor.name + '正在回复…' : chat.error;
  dialogue.scrollTop = follow ? dialogue.scrollHeight : previousOffset;
}

function fillDraft(text) {
  if (screen !== 'chat') openChat(selected);
  const input = chatPanel.querySelector('textarea');
  input.value = visibleText(text);
  fitComposer(input);
  selected.chat.draft = input.value;
  syncChatControls(selected.chat);
  input.focus({ preventScroll: true });
  scheduleChatLayout();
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
  updateChat(true);
  try {
    const result = await api('/chat', { date: day.date, visitId: visit.id, turns: chat.turns.slice(-9) });
    chat.turns.push({ role: 'assistant', content: result.reply });
  } catch (error) {
    chat.turns.pop();
    if (!chat.draft) chat.draft = question;
    chat.error = error.name === 'TypeError' ? '连接失败，请检查网络后重试。' : error.message;
  } finally {
    chat.pending = false;
    if (screen === 'chat' && selected === visit) {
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
  if (screen === 'visit' && selected === visit) paintPack(true);
  try {
    visit.pack = await api('/pack', { date: day.date, visitId: visit.id });
  } catch (error) {
    visit.packError = error.name === 'TypeError' ? '无法连接智能服务。' : error.message;
  } finally {
    visit.generating = false;
    if (screen === 'visit' && selected === visit) paintPack(true);
  }
}

async function loadDay() {
  const load = ++revision;
  list.innerHTML = chatState.innerHTML = '<p class="status list-state" role="status"><span class="spinner" aria-hidden="true"></span>正在读取今日计划…</p>';
  try {
    day = await api('/day');
    if (load !== revision) return;
    for (const visit of day.visits) visit.chat = { turns: [], draft: '', pending: false, error: '' };
    paintDate();
    paintSchedule();
    doctorPicker.innerHTML = day.visits.map(({ id, doctor, time }) =>
      '<option value="' + html(id) + '">' + html(doctor.name + ' · ' + time) + '</option>'
    ).join('');
    chatState.innerHTML = '<p class="status list-state" role="status">今日暂无可问答的医生。</p>';
    showRoute();
    const queue = selected ? [selected, ...day.visits.filter(visit => visit !== selected)] : [...day.visits];
    const generateFromQueue = async () => {
      while (queue.length && load === revision) await generate(queue.shift());
    };
    await Promise.all([generateFromQueue(), generateFromQueue()]);
  } catch {
    list.innerHTML = chatState.innerHTML = '<div class="list-state"><p class="status" role="status">今日计划读取失败，请检查网络。</p><button class="text-button" data-load>重新读取</button></div>';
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

function backToPlan(event) {
  event.preventDefault();
  if (screen === 'home') {
    window.scrollTo(0, 0);
    return;
  }
  if (screen === 'visit' && history.state?.fromPlan) {
    history.back();
    return;
  }
  if (screen === 'chat') history.pushState(null, '', pageBase);
  else history.replaceState(null, '', pageBase);
  showRoute();
}

byId('back-to-plan').addEventListener('click', backToPlan);
navHome.addEventListener('click', backToPlan);
navChat.addEventListener('click', event => {
  event.preventDefault();
  if (screen !== 'chat') openChat(selected);
});
doctorPicker.addEventListener('change', () => {
  const visit = day.visits.find(item => item.id === doctorPicker.value);
  if (visit) openChat(visit);
});
chatState.addEventListener('click', event => {
  if (event.target.closest('[data-load]')) loadDay();
});
window.addEventListener('hashchange', showRoute);

for (const button of buttons) {
  button.addEventListener('click', () => showTab(button.dataset.tab));
  button.addEventListener('keydown', event => {
    const index = buttons.indexOf(button);
    const move = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 };
    if (move[event.key] === undefined) return;
    event.preventDefault();
    showTab(buttons[move[event.key]].dataset.tab, true);
  });
}

workspace.addEventListener('click', event => {
  const material = event.target.closest('[data-material]');
  const question = event.target.closest('[data-use-question]');
  if (material) openMaterial(Number(material.dataset.material));
  if (question) fillDraft((selected.pack || selected.doctor.reference).questions[Number(question.dataset.useQuestion)][0]);
  if (event.target.closest('[data-retry]')) generate(selected);
});

chatPanel.addEventListener('click', event => {
  const prompt = event.target.closest('[data-prompt]');
  if (prompt) fillDraft(selected.doctor.prompts[Number(prompt.dataset.prompt)]);
});

chatReset.addEventListener('click', () => {
  selected.chat = { turns: [], draft: '', pending: false, error: '' };
  paintChat();
  chatPanel.querySelector('textarea').focus({ preventScroll: true });
});

chatPanel.addEventListener('submit', sendMessage);
chatPanel.addEventListener('pointerdown', event => {
  if (event.target.closest('button[type="submit"]') && document.activeElement === chatPanel.querySelector('textarea')) {
    event.preventDefault();
  }
});
chatPanel.addEventListener('input', event => {
  if (event.target.tagName !== 'TEXTAREA') return;
  selected.chat.draft = visibleText(event.target.value);
  if (selected.chat.draft !== event.target.value) event.target.value = selected.chat.draft;
  fitComposer(event.target);
  syncChatControls(selected.chat);
});
chatPanel.addEventListener('focusin', scheduleChatLayout);
chatPanel.addEventListener('focusout', scheduleChatLayout);
window.addEventListener('resize', scheduleChatLayout);
window.visualViewport?.addEventListener('resize', scheduleChatLayout);
window.visualViewport?.addEventListener('scroll', scheduleChatLayout);
modal.addEventListener('click', event => {
  if (event.target !== modal) return;
  const rect = modal.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) modal.close();
});
showRoute();
loadDay();
