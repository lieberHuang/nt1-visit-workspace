import { apiRoot } from './config.mjs?v=12';
import { sources, visitDrug } from './data.mjs?v=13';

const byId = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-tab]')];
const list = byId('schedule-list');
const modal = byId('material-modal');
const chatPanel = byId('panel-chat');
const chatTabs = [...chatPanel.querySelectorAll('[data-questioner]')];
const promptRow = chatPanel.querySelector('.prompt-row');
const chatInput = chatPanel.querySelector('textarea');
const dialogue = chatPanel.querySelector('.dialogue');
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
const freshChat = () => ({ turns: [], draft: '', pending: false, error: '' });
const activeChat = () => selected.chats[selected.questioner];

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
  byId('chat-drug').textContent = visitDrug.name;
  byId('chat-label').href = visitDrug.labelUrl;
  byId('chat-label').setAttribute('aria-label', visitDrug.product + '静脉制剂中国版说明书');
  paintChat();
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
  const follow = nearLatest(dialogue);
  root.style.setProperty('--chat-viewport-height', height + 'px');
  root.style.setProperty('--chat-viewport-top', top + 'px');
  root.classList.toggle('chat-compact', height < 465);
  root.classList.toggle('chat-short', height < 325);
  if (chatInput.clientWidth && chatInput.clientWidth !== composerWidth) {
    composerWidth = chatInput.clientWidth;
    fitComposer(chatInput);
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

function paintPack(preserveExpanded = false) {
  const { materials, questions } = selected.pack || selected.doctor.reference;
  const retry = selected.packFailed ? '<div class="pack-retry"><button class="text-button" data-retry>重试生成</button></div>' : '';
  const questionPanel = byId('panel-questions');
  const expanded = preserveExpanded
    ? [...questionPanel.querySelectorAll('details')].map(item => item.open)
    : [];
  byId('panel-materials').innerHTML = retry + '<div class="cell-group">' +
    materials.map(([title, body], index) => (
      '<button class="material" data-material="' + index + '"><span class="paper-icon" aria-hidden="true"></span><span>' +
      '<strong>' + html(title) + '</strong><small>' + html(body) + '</small></span><span class="chevron" aria-hidden="true"></span></button>'
    )).join('') + '</div>';
  questionPanel.innerHTML = retry + '<div class="cell-group">' +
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
  const { doctor, questioner } = selected;
  const chat = activeChat();
  for (const button of chatTabs) {
    const current = button.dataset.questioner === questioner;
    button.setAttribute('aria-selected', String(current));
    button.tabIndex = current ? 0 : -1;
    if (current) byId('role-conversation').setAttribute('aria-labelledby', button.id);
  }
  promptRow.innerHTML = doctor.interviews[questioner].prompts.map((prompt, index) =>
    '<button type="button" class="prompt" data-prompt="' + index + '">' + html(prompt) +
    '<span class="chevron" aria-hidden="true"></span></button>'
  ).join('');
  const label = questioner === 'representative' ? '输入想问医生的问题' : '输入想问代表的问题';
  chatInput.setAttribute('aria-label', label);
  chatInput.placeholder = label + '…';
  chatInput.value = chat.draft;
  fitComposer(chatInput);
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
  promptRow.hidden = chat.turns.length > 0 || hasDraft;
  chatReset.disabled = chat.pending || (!chat.turns.length && !chat.draft);
}

function updateChat(forceFollow = false) {
  const { doctor, questioner } = selected;
  const chat = activeChat();
  const responder = questioner === 'representative'
    ? doctor
    : { name: '医药代表', initial: '代', color: 'self-avatar' };
  const turn = item => item.role === 'user'
    ? '<div class="turn mine"><span class="avatar self-avatar" aria-hidden="true">我</span><p><span class="sr-only">我：</span>' + html(item.content) + '</p></div>'
    : '<div class="turn"><span class="avatar ' + html(responder.color) + '" aria-hidden="true">' + html(responder.initial) +
      '</span><p><span class="sr-only">' + html(responder.name) + '：</span>' + html(item.content) + '</p></div>';
  const follow = forceFollow || nearLatest(dialogue);
  const previousOffset = dialogue.scrollTop;
  const { opening } = doctor.interviews[questioner];
  dialogue.setAttribute('aria-label', '与' + responder.name + '的对话记录');
  dialogue.innerHTML = [turn({ role: 'assistant', content: opening }), ...chat.turns.map(turn)].join('');
  syncChatControls(chat);
  chatPanel.querySelector('.chat-feedback').textContent = chat.pending ? responder.name + '正在回复…' : chat.error;
  dialogue.scrollTop = follow ? dialogue.scrollHeight : previousOffset;
}

function fillDraft(text) {
  if (screen !== 'chat') openChat(selected);
  const chat = activeChat();
  chatInput.value = visibleText(text);
  fitComposer(chatInput);
  chat.draft = chatInput.value;
  syncChatControls(chat);
  chatInput.focus({ preventScroll: true });
  scheduleChatLayout();
}

async function sendMessage(event) {
  event.preventDefault();
  const visit = selected;
  const { questioner } = visit;
  const chat = activeChat();
  const question = visibleText(chatInput.value).trim();
  if (chat.pending || !question) return;
  const userTurn = { role: 'user', content: question };
  chat.turns.push(userTurn);
  chat.draft = '';
  chat.error = '';
  chat.pending = true;
  chatInput.value = '';
  fitComposer(chatInput);
  updateChat(true);
  try {
    const result = await api('/chat', { date: day.date, visitId: visit.id, questioner, turns: chat.turns.slice(-9) });
    chat.turns.push({ role: 'assistant', content: result.reply });
  } catch (error) {
    chat.turns.pop();
    if (!chat.draft) chat.draft = question;
    chat.error = error.name === 'TypeError' ? '连接失败，请检查网络后重试。' : error.message;
  } finally {
    chat.pending = false;
    if (screen === 'chat' && selected === visit && visit.questioner === questioner) {
      if (chat.error && !chatInput.value) {
        chatInput.value = chat.draft;
        fitComposer(chatInput);
      }
      updateChat();
    }
  }
}

async function generate(visit) {
  if (visit.generating || visit.pack) return;
  const retrying = visit.packFailed;
  visit.generating = true;
  visit.packFailed = false;
  if (retrying && screen === 'visit' && selected === visit) paintPack(true);
  try {
    visit.pack = await api('/pack', { date: day.date, visitId: visit.id });
  } catch {
    visit.packFailed = true;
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
    for (const visit of day.visits) {
      visit.questioner = 'representative';
      visit.chats = { representative: freshChat(), doctor: freshChat() };
    }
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
  if (question) {
    selected.questioner = 'representative';
    fillDraft((selected.pack || selected.doctor.reference).questions[Number(question.dataset.useQuestion)][0]);
  }
  if (event.target.closest('[data-retry]')) generate(selected);
});

chatPanel.addEventListener('click', event => {
  const prompt = event.target.closest('[data-prompt]');
  if (prompt) fillDraft(selected.doctor.interviews[selected.questioner].prompts[Number(prompt.dataset.prompt)]);
});

function selectQuestioner(button) {
  const { questioner } = button.dataset;
  if (selected.questioner === questioner) return;
  selected.questioner = questioner;
  paintChat();
}

for (const button of chatTabs) {
  button.addEventListener('click', () => selectQuestioner(button));
  button.addEventListener('keydown', event => {
    const index = chatTabs.indexOf(button);
    const move = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 };
    if (move[event.key] === undefined) return;
    event.preventDefault();
    const next = chatTabs[move[event.key]];
    selectQuestioner(next);
    next.focus({ preventScroll: true });
  });
}

chatReset.addEventListener('click', () => {
  selected.chats[selected.questioner] = freshChat();
  paintChat();
  chatInput.focus({ preventScroll: true });
});

chatPanel.addEventListener('submit', sendMessage);
chatPanel.addEventListener('pointerdown', event => {
  if (event.target.closest('button[type="submit"]') && document.activeElement === chatInput) {
    event.preventDefault();
  }
});
chatPanel.addEventListener('input', event => {
  if (event.target !== chatInput) return;
  const chat = activeChat();
  chat.draft = visibleText(chatInput.value);
  if (chat.draft !== chatInput.value) chatInput.value = chat.draft;
  fitComposer(chatInput);
  syncChatControls(chat);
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
