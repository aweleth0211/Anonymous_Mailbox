import {
  BRANCHES,
  BRANCH_BY_KEY,
  DEFAULT_PROFILE,
  EXTRA_NOTICE,
  HIDE_ELIGIBLE_LEAF,
  UNLOCK_THRESHOLD,
  isValidBranchPath,
  labelForPath,
} from "./catalog.js";

const MAX_LENGTH = 500;
const MAX_ANSWER_LENGTH = 1000;
const MAX_NAME_LENGTH = 24;
const DEFAULT_AVATAR = "./assets/avatar.jpg";
const MAX_AVATAR_FILE_BYTES = 12 * 1024 * 1024;
const LOGIN_WARNING_TEXT = "不许再试了！互不打扰是基础的礼貌。";

const byId = (id) => document.getElementById(id);

const els = {
  app: byId("app"),
  landingScreen: byId("landingScreen"),
  boxScreen: byId("boxScreen"),
  openBoxBtn: byId("openBoxBtn"),
  landingSubtitle: byId("landingSubtitle"),
  profileButton: byId("profileButton"),
  avatarImage: byId("avatarImage"),
  profileName: byId("profileName"),
  viewToggleBtn: byId("viewToggleBtn"),
  boxContent: byId("boxContent"),
  askPanel: byId("askPanel"),
  listPanel: byId("listPanel"),
  directTab: byId("directTab"),
  branchTab: byId("branchTab"),
  directPanel: byId("directPanel"),
  branchPanel: byId("branchPanel"),
  directForm: byId("directForm"),
  directText: byId("directText"),
  directCounter: byId("directCounter"),
  directSubmit: byId("directSubmit"),
  branchTrail: byId("branchTrail"),
  branchOptions: byId("branchOptions"),
  branchForm: byId("branchForm"),
  branchNotice: byId("branchNotice"),
  hideOption: byId("hideOption"),
  hideCheckbox: byId("hideCheckbox"),
  branchText: byId("branchText"),
  branchCounter: byId("branchCounter"),
  branchSubmit: byId("branchSubmit"),
  listCount: byId("listCount"),
  orderViewTab: byId("orderViewTab"),
  branchViewTab: byId("branchViewTab"),
  questionList: byId("questionList"),
  toast: byId("toast"),
  gateDialog: byId("gateDialog"),
  gateTitle: byId("gateTitle"),
  gateText: byId("gateText"),
  gateOwnerBtn: byId("gateOwnerBtn"),
  authDialog: byId("authDialog"),
  authForm: byId("authForm"),
  passcode: byId("passcode"),
  togglePassBtn: byId("togglePassBtn"),
  authError: byId("authError"),
  authSubmit: byId("authSubmit"),
  studioDialog: byId("studioDialog"),
  profileForm: byId("profileForm"),
  avatarPreview: byId("avatarPreview"),
  avatarInput: byId("avatarInput"),
  resetAvatarBtn: byId("resetAvatarBtn"),
  avatarFileNote: byId("avatarFileNote"),
  profileNameInput: byId("profileNameInput"),
  profileError: byId("profileError"),
  saveProfileBtn: byId("saveProfileBtn"),
  logoutBtn: byId("logoutBtn"),
  classifyDialog: byId("classifyDialog"),
  classifyQuestion: byId("classifyQuestion"),
  classifyTrail: byId("classifyTrail"),
  classifyOptions: byId("classifyOptions"),
  classifyError: byId("classifyError"),
  classifyFooter: byId("classifyFooter"),
  classifyToDirectBtn: byId("classifyToDirectBtn"),
  answerDialog: byId("answerDialog"),
  answerForm: byId("answerForm"),
  answerTitle: byId("answerTitle"),
  answerQuestion: byId("answerQuestion"),
  answerText: byId("answerText"),
  answerCounter: byId("answerCounter"),
  answerError: byId("answerError"),
  answerSaveBtn: byId("answerSaveBtn"),
  confirmDialog: byId("confirmDialog"),
  confirmTitle: byId("confirmTitle"),
  confirmText: byId("confirmText"),
  confirmCancelBtn: byId("confirmCancelBtn"),
  confirmOkBtn: byId("confirmOkBtn"),
  warningDialog: byId("warningDialog"),
  warningTitle: byId("warningTitle"),
  warningOkBtn: byId("warningOkBtn"),
};

const state = {
  screen: "landing",
  boxView: "ask",
  askMode: "direct",
  branchPath: [],
  branchHidden: false,
  site: {
    profile: { ...DEFAULT_PROFILE },
    visibleCount: 0,
    threshold: UNLOCK_THRESHOLD,
    unlocked: false,
    owner: false,
  },
  questions: [],
  ownerList: false,
  listView: "order",
  submitting: false,
  authIntent: "view",
  authSubmitting: false,
  draftAvatar: undefined,
  profileSaving: false,
  loggingOut: false,
  classify: { questionId: null, branchKey: null, saving: false },
  answer: { questionId: null, saving: false },
  confirm: { type: null, questionId: null, saving: false },
};

let toastTimer = 0;
let listRequestId = 0;
let siteRequestId = 0;

/* ---------- 基础工具 ---------- */

function svgIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#icon-${name}`);
  svg.append(use);
  return svg;
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function replayAnimation(node) {
  node.classList.remove("is-entering");
  void node.offsetWidth;
  node.classList.add("is-entering");
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, 2800);
}

function shake(node) {
  node.classList.remove("is-shaking");
  void node.offsetWidth;
  node.classList.add("is-shaking");
  window.setTimeout(() => node.classList.remove("is-shaking"), 420);
}

async function api(path, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, data: { error: "network", message: "网络开小差了，再试一次" } };
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  return { ok: response.ok, status: response.status, data };
}

/* ---------- 网站资料 / 头部 ---------- */

async function refreshSite({ render = true } = {}) {
  const id = ++siteRequestId;
  const response = await api("/api/site");
  if (!response.ok) throw new Error(response.data?.message || "无法读取提问箱资料");
  if (id !== siteRequestId) return state.site;
  state.site = {
    ...state.site,
    ...response.data,
    threshold: response.data.threshold || UNLOCK_THRESHOLD,
  };
  if (render) renderSite();
  return state.site;
}

function taglineFromName(name) {
  return String(name || DEFAULT_PROFILE.name).trim() || DEFAULT_PROFILE.name;
}

function renderSite() {
  const owner = Boolean(state.site.owner);
  const name = state.site.profile?.name || DEFAULT_PROFILE.name;
  const avatar = state.site.profile?.avatar || DEFAULT_AVATAR;
  if (els.avatarImage.getAttribute("src") !== avatar) els.avatarImage.src = avatar;
  els.avatarImage.alt = "";
  els.profileName.textContent = name;
  els.profileButton.setAttribute("aria-label", owner ? "主包设置" : "主包入口");
  els.profileButton.title = owner ? "主包设置" : "主包入口";
  const tagline = taglineFromName(name);
  els.landingSubtitle.textContent = tagline;
  document.title = `匿名提问箱 · ${tagline}`;
  document.body.classList.toggle("is-owner", owner);
  updateViewToggle();
}

function updateViewToggle() {
  const onList = state.boxView === "list";
  els.viewToggleBtn.textContent = onList ? "去提问" : "查看";
  els.viewToggleBtn.dataset.view = state.boxView;
}

/* ---------- 第一屏 → 第二屏 ---------- */

function showBox() {
  if (state.screen === "box") return;
  state.screen = "box";
  els.landingScreen.hidden = true;
  els.boxScreen.hidden = false;
  replayAnimation(els.boxScreen);
  setBoxView("ask", { scrollTop: true });
  window.requestAnimationFrame(() => els.boxScreen.focus({ preventScroll: true }));
}

function setBoxView(view, { scrollTop = true } = {}) {
  state.boxView = view;
  const asking = view === "ask";
  els.askPanel.hidden = !asking;
  els.listPanel.hidden = asking;
  updateViewToggle();
  if (asking) {
    renderAskMode();
  } else {
    renderListViewTabs();
    fetchQuestions();
  }
  if (scrollTop) els.boxContent.scrollTop = 0;
}

function renderListViewTabs() {
  const order = state.listView === "order";
  els.orderViewTab.setAttribute("aria-pressed", String(order));
  els.orderViewTab.classList.toggle("is-active", order);
  els.branchViewTab.setAttribute("aria-pressed", String(!order));
  els.branchViewTab.classList.toggle("is-active", !order);
}

function setListView(view, { focus = false } = {}) {
  if (view !== "order" && view !== "branch") return;
  state.listView = view;
  renderListViewTabs();
  if (els.questionList.getAttribute("aria-busy") !== "true") renderQuestionList();
  if (focus) (view === "order" ? els.orderViewTab : els.branchViewTab).focus();
  els.boxContent.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- 自主自由提问 / 选择方向提问 ---------- */

function setAskMode(mode, { focusTab = false } = {}) {
  if (mode !== "direct" && mode !== "branch") return;
  state.askMode = mode;
  renderAskMode();
  if (focusTab) (mode === "direct" ? els.directTab : els.branchTab).focus();
  els.boxContent.scrollTop = 0;
}

function renderAskMode() {
  const direct = state.askMode === "direct";
  els.directTab.setAttribute("aria-selected", String(direct));
  els.directTab.tabIndex = direct ? 0 : -1;
  els.directTab.classList.toggle("is-active", direct);
  els.branchTab.setAttribute("aria-selected", String(!direct));
  els.branchTab.tabIndex = direct ? -1 : 0;
  els.branchTab.classList.toggle("is-active", !direct);
  els.directPanel.hidden = !direct;
  els.branchPanel.hidden = direct;
  refreshComposerUI();
}

function setCharCounter(node, length) {
  node.textContent = `${length} / ${MAX_LENGTH}`;
  node.classList.toggle("is-near-limit", length >= MAX_LENGTH - 40);
}

function refreshComposerUI() {
  const directLength = els.directText.value.length;
  setCharCounter(els.directCounter, directLength);
  els.directSubmit.disabled = state.submitting || directLength === 0 || els.directText.value.trim().length === 0;

  const branchLength = els.branchText.value.length;
  setCharCounter(els.branchCounter, branchLength);
  const hasLeaf = state.branchPath.length === 2;
  els.branchSubmit.disabled =
    state.submitting || !hasLeaf || branchLength === 0 || els.branchText.value.trim().length === 0;
}

function setSubmitLoading(button, loading) {
  const label = button.querySelector(".submit-btn__label");
  if (!label) return;
  if (!button.dataset.idleLabel) button.dataset.idleLabel = label.textContent;
  label.textContent = loading ? "投递中…" : button.dataset.idleLabel;
  button.classList.toggle("is-loading", loading);
}

/* ---------- 分支渲染 ---------- */

function createTrailStep({ marker, text, kind = "branch", button = false, label, onClick }) {
  const node = document.createElement(button ? "button" : "span");
  node.className = "trail-step";
  node.dataset.kind = kind;
  if (button) {
    node.type = "button";
    if (label) node.setAttribute("aria-label", label);
    node.addEventListener("click", onClick);
  } else {
    node.setAttribute("aria-current", "step");
  }
  node.append(make("span", "trail-step__mark", marker), make("span", "trail-step__text", text));
  return node;
}

function appendTrailArrow(container) {
  const arrow = make("span", "trail-arrow");
  arrow.setAttribute("aria-hidden", "true");
  arrow.append(svgIcon("chevron"));
  container.append(arrow);
}

function createOptionButton({ keyText, label, optionKey, current = false, disabled = false, onClick }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "option-btn";
  if (current) button.classList.add("is-current");
  if (optionKey) button.dataset.optionKey = optionKey;
  button.disabled = disabled;
  button.append(make("span", "option-btn__key", keyText), make("span", "option-btn__text", label));
  if (current) {
    button.append(make("span", "option-current", "当前"));
    button.setAttribute("aria-label", `${keyText} ${label}（当前方向）`);
  } else {
    const chevron = make("span", "option-btn__chevron");
    chevron.setAttribute("aria-hidden", "true");
    chevron.append(svgIcon("chevron"));
    button.append(chevron);
    button.setAttribute("aria-label", `${keyText} ${label}`);
  }
  button.addEventListener("click", onClick);
  return button;
}

function renderBranch() {
  const path = state.branchPath;
  els.branchTrail.replaceChildren();
  els.branchOptions.replaceChildren();
  els.branchTrail.hidden = path.length === 0;
  els.branchOptions.hidden = path.length === 2;
  els.branchForm.hidden = path.length !== 2;

  if (path.length === 0) {
    els.branchOptions.classList.add("branch-options--roots");
    for (const branch of BRANCHES) {
      els.branchOptions.append(
        createOptionButton({
          keyText: branch.key,
          label: branch.label,
          optionKey: branch.key,
          onClick: () => {
            state.branchPath = [branch.key];
            state.branchHidden = false;
            renderBranch();
            scrollToTopOfBranch();
          },
        }),
      );
    }
    refreshComposerUI();
    return;
  }

  const branch = BRANCH_BY_KEY.get(path[0]);
  if (!branch) {
    state.branchPath = [];
    renderBranch();
    return;
  }

  // 已选的大方向永远保留；点它可回到大方向重选。
  els.branchTrail.append(
    createTrailStep({
      marker: branch.key,
      text: branch.label,
      kind: "branch",
      button: true,
      label: `重选大方向：${branch.label}`,
      onClick: () => {
        state.branchPath = path.length === 1 ? [] : [branch.key];
        state.branchHidden = false;
        els.hideCheckbox.checked = false;
        renderBranch();
        scrollToTopOfBranch();
      },
    }),
  );

  if (path.length === 1) {
    els.branchOptions.classList.remove("branch-options--roots");
    for (const leaf of branch.children) {
      els.branchOptions.append(
        createOptionButton({
          keyText: leaf.key.slice(branch.key.length),
          label: leaf.label,
          optionKey: leaf.key,
          onClick: () => {
            state.branchPath = [branch.key, leaf.key];
            state.branchHidden = false;
            els.hideCheckbox.checked = false;
            els.branchNotice.textContent = "";
            renderBranch();
            scrollToTopOfBranch();
          },
        }),
      );
    }
    refreshComposerUI();
    return;
  }

  const leaf = branch.children.find((item) => item.key === path[1]);
  if (!leaf) {
    state.branchPath = [branch.key];
    renderBranch();
    return;
  }

  appendTrailArrow(els.branchTrail);
  els.branchTrail.append(
    createTrailStep({
      marker: leaf.key,
      text: leaf.label,
      kind: "leaf",
      button: false,
    }),
  );

  const notice = EXTRA_NOTICE[leaf.key];
  els.branchNotice.hidden = !notice;
  els.branchNotice.replaceChildren();
  if (notice) {
    els.branchNotice.append(svgIcon("heart"), make("span", "branch-notice__text", notice));
  }

  const canHide = leaf.key === HIDE_ELIGIBLE_LEAF;
  els.hideOption.hidden = !canHide;
  if (!canHide) {
    state.branchHidden = false;
    els.hideCheckbox.checked = false;
  } else {
    els.hideCheckbox.checked = state.branchHidden;
  }
  refreshComposerUI();
}

function scrollToTopOfBranch() {
  window.requestAnimationFrame(() => {
    els.boxContent.scrollTo({ top: 0, behavior: "smooth" });
  });
}

/* ---------- 提交问题 ---------- */

async function submitQuestion(payload) {
  if (state.submitting) return;
  if (!payload.text || payload.text.length > MAX_LENGTH) return;
  state.submitting = true;
  const activeButton = payload.mode === "direct" ? els.directSubmit : els.branchSubmit;
  setSubmitLoading(activeButton, true);
  refreshComposerUI();

  let response;
  try {
    response = await api("/api/questions", { method: "POST", body: payload });
    if (response.ok) {
      const wasHidden = Boolean(response.data.hidden);
      if (payload.mode === "direct") {
        els.directText.value = "";
      } else {
        els.branchText.value = "";
        state.branchPath = [];
        state.branchHidden = false;
        els.hideCheckbox.checked = false;
      }
      state.site.visibleCount = Number(response.data.visibleCount ?? state.site.visibleCount);
      state.site.unlocked =
        Boolean(state.site.owner) || state.site.visibleCount >= (response.data.threshold || state.site.threshold);
      renderSite();
      if (state.askMode === "branch") renderBranch();
      showToast(wasHidden ? "收到啦，已经替你藏好" : "收到啦，问题已投进信箱");
    } else if (response.status === 0) {
      showToast("网络开小差了，问题还在原处");
    } else {
      showToast(response.data?.message || "没有投递成功，再试一次");
    }
  } finally {
    state.submitting = false;
    setSubmitLoading(activeButton, false);
    refreshComposerUI();
  }
}

/* ---------- 查看已存在的问题 ---------- */

function openGate() {
  const count = state.site.visibleCount;
  const remaining = Math.max(0, state.site.threshold - count);
  els.gateTitle.textContent = count === 0 ? "信箱还在等第一个问题" : `还差 ${remaining} 个问题`;
  els.gateText.textContent = "五个问题以内暂不开放查看，再等等吧。";
  showDialog(els.gateDialog, els.gateOwnerBtn);
}

let viewBusy = false;
async function handleViewToggle() {
  if (viewBusy) return;
  if (state.boxView === "list") {
    setBoxView("ask");
    return;
  }

  viewBusy = true;
  els.viewToggleBtn.disabled = true;
  try {
    try {
      await refreshSite({ render: true });
    } catch {
      // 断网时仍允许用已缓存的资料尝试打开；后续请求会给出提示。
    }
    if (state.site.owner || state.site.unlocked || state.site.visibleCount >= state.site.threshold) {
      setBoxView("list");
    } else {
      openGate();
    }
  } finally {
    viewBusy = false;
    els.viewToggleBtn.disabled = false;
  }
}

function loadingSkeletonCard() {
  return make("div", "loading-card");
}

function renderListLoading() {
  els.listCount.hidden = true;
  els.questionList.setAttribute("aria-busy", "true");
  els.questionList.replaceChildren(loadingSkeletonCard(), loadingSkeletonCard(), loadingSkeletonCard());
}

function renderListError(message) {
  els.listCount.hidden = true;
  els.questionList.setAttribute("aria-busy", "false");
  const box = make("div", "list-message");
  box.append(make("span", "", message || "没有翻开，再试一次"));
  const retry = make("button", "tool-btn", "重试");
  retry.type = "button";
  retry.dataset.action = "retry-list";
  retry.append(svgIcon("refresh"));
  box.append(retry);
  els.questionList.replaceChildren(box);
}

async function fetchQuestions() {
  const requestId = ++listRequestId;
  renderListLoading();
  const response = await api("/api/questions");
  if (requestId !== listRequestId || state.boxView !== "list") return;

  if (response.ok) {
    state.questions = Array.isArray(response.data.questions) ? response.data.questions : [];
    state.ownerList = Boolean(response.data.owner);
    if (Number.isFinite(response.data.visibleCount)) state.site.visibleCount = response.data.visibleCount;
    state.site.owner = state.ownerList;
    state.site.unlocked = state.ownerList || state.site.visibleCount >= state.site.threshold;
    renderSite();
    renderQuestionList();
    return;
  }

  if (response.status === 423) {
    state.questions = [];
    state.ownerList = false;
    els.questionList.replaceChildren();
    els.listCount.hidden = true;
    try {
      await refreshSite({ render: true });
    } catch {
      state.site.owner = false;
      state.site.unlocked = false;
      renderSite();
    }
    if (state.boxView === "list") {
      setBoxView("ask");
      openGate();
    }
    return;
  }

  renderListError(response.data?.message);
}

function buildRoute(q, info) {
  const route = make("div", "question-route");
  route.append(make("span", "question-route__key", info.leafKey), make("span", "question-route__label", info.leafLabel));
  return route;
}

function buildAnswerBox(answer) {
  const box = make("div", "answer-box");
  const head = make("div", "answer-box__head");
  head.append(svgIcon("heart"), make("span", "", "主包的回答"));
  box.append(head, make("p", "answer-box__text", answer.text));
  return box;
}

function buildQuestionCard(question, index, owner) {
  const info =
    question.mode === "branch" && isValidBranchPath(question.path) ? labelForPath(question.path) : null;
  const card = make("article", "question-card");
  card.dataset.id = String(question.id);
  card.style.setProperty("--i", String(Math.min(index, 8)));
  if (!info) card.classList.add("is-direct");
  if (question.hidden) card.classList.add("is-hidden");

  const meta = make("div", "question-meta");
  meta.append(make("span", "question-number", `#${String(question.id).padStart(2, "0")}`));
  if (info) {
    meta.append(make("span", "tag tag--branch", `${info.branchKey} ${info.branchLabel}`));
  } else {
    meta.append(make("span", "tag tag--direct", "自由提问"));
  }
  if (question.hidden) meta.append(make("span", "tag tag--hidden", "已隐藏"));
  card.append(meta);

  if (info) card.append(buildRoute(question, info));
  card.append(make("p", "question-text", question.text));
  if (question.answer?.text) card.append(buildAnswerBox(question.answer));

  if (owner) {
    const tools = make("div", "question-tools");
    const actions = make("div", "question-tools__actions");

    const answer = make("button", "tool-btn");
    answer.type = "button";
    answer.dataset.action = "answer";
    answer.append(svgIcon("heart"), make("span", "", question.answer?.text ? "改回答" : "写回答"));
    actions.append(answer);

    if (question.answer?.text) {
      const deleteAnswer = make("button", "tool-btn tool-btn--danger");
      deleteAnswer.type = "button";
      deleteAnswer.dataset.action = "delete-answer";
      deleteAnswer.append(svgIcon("close"), make("span", "", "删除回答"));
      actions.append(deleteAnswer);
      const lineBreak = make("span", "question-tools__break");
      lineBreak.setAttribute("aria-hidden", "true");
      actions.append(lineBreak);
    }

    const classify = make("button", "tool-btn");
    classify.type = "button";
    classify.dataset.action = "classify";
    classify.append(svgIcon("pen"), make("span", "", info ? "调整方向" : "归入方向"));
    actions.append(classify);

    const remove = make("button", "tool-btn tool-btn--danger");
    remove.type = "button";
    remove.dataset.action = "delete-question";
    remove.append(svgIcon("close"), make("span", "", "删除"));
    actions.append(remove);
    tools.append(actions);

    if (info && info.leafKey === HIDE_ELIGIBLE_LEAF) {
      const toggle = make("button", "visibility-toggle");
      toggle.type = "button";
      toggle.dataset.action = "toggle-hidden";
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(Boolean(question.hidden)));
      toggle.setAttribute("aria-label", "仅自己可见");
      const track = make("span", "switch-track");
      track.setAttribute("aria-hidden", "true");
      track.append(make("span", "switch-knob"));
      toggle.append(track, make("span", "", "仅自己可见"));
      tools.append(toggle);
    }
    card.append(tools);
  }
  return card;
}

function buildEmptyState(owner) {
  const empty = make("div", "empty-state");
  const seal = make("div", "empty-state__seal");
  seal.append(svgIcon("send"));
  empty.append(seal, make("p", "", owner ? "信箱还是空的" : "还没有问题"));
  empty.append(make("span", "", owner ? "等第一条来信" : "再等等看吧"));
  return empty;
}

function buildBranchGroups(questions) {
  const groups = [];
  const isGrouped = (question) => question.mode === "branch" && isValidBranchPath(question.path);
  for (const branch of BRANCHES) {
    const items = questions
      .filter((question) => isGrouped(question) && question.path[0] === branch.key)
      .sort((a, b) => a.path[1].localeCompare(b.path[1]) || a.id - b.id);
    if (items.length) {
      groups.push({ key: branch.key, mark: branch.key, label: branch.label, items });
    }
  }
  const directItems = questions.filter((question) => !isGrouped(question)).sort((a, b) => a.id - b.id);
  if (directItems.length) {
    groups.push({ key: "direct", mark: "自", label: "自由提问", items: directItems });
  }
  return groups;
}

function buildQuestionGroup(group, startIndex, owner) {
  const section = make("section", "question-group");
  section.dataset.group = group.key;
  const header = make("div", "question-group__header");
  const line = make("span", "question-group__line");
  line.setAttribute("aria-hidden", "true");
  header.append(
    make("span", "question-group__mark", group.mark),
    make("span", "question-group__label", group.label),
    line,
    make("span", "question-group__count", `${group.items.length} 条`),
  );
  const cards = make("div", "question-group__cards");
  group.items.forEach((question, index) => cards.append(buildQuestionCard(question, startIndex + index, owner)));
  section.append(header, cards);
  return section;
}

function renderQuestionList() {
  els.questionList.setAttribute("aria-busy", "false");
  renderListViewTabs();
  const questions = [...state.questions].sort((a, b) => a.id - b.id);
  els.listCount.hidden = false;
  els.listCount.textContent = `${questions.length} 条`;
  els.questionList.replaceChildren();
  if (questions.length === 0) {
    els.questionList.append(buildEmptyState(state.ownerList));
    return;
  }
  const fragment = document.createDocumentFragment();
  if (state.listView === "branch") {
    let cardIndex = 0;
    for (const group of buildBranchGroups(questions)) {
      fragment.append(buildQuestionGroup(group, cardIndex, state.ownerList));
      cardIndex += group.items.length;
    }
  } else {
    questions.forEach((question, index) => fragment.append(buildQuestionCard(question, index, state.ownerList)));
  }
  els.questionList.append(fragment);
}

function replaceQuestion(updated) {
  const index = state.questions.findIndex((item) => item.id === updated.id);
  if (index >= 0) state.questions[index] = updated;
}

async function toggleQuestionHidden(question, button) {
  if (!question || button.disabled) return;
  button.disabled = true;
  const nextHidden = !question.hidden;
  const response = await api(`/api/admin/questions/${question.id}`, {
    method: "PATCH",
    body: { hidden: nextHidden },
  });

  if (response.ok) {
    replaceQuestion(response.data.question);
    state.site.visibleCount = Number(response.data.visibleCount ?? state.site.visibleCount);
    state.site.unlocked = state.site.owner || state.site.visibleCount >= state.site.threshold;
    renderSite();
    const scrollTop = els.boxContent.scrollTop;
    renderQuestionList();
    els.boxContent.scrollTop = scrollTop;
    showToast(nextHidden ? "已经藏好啦" : "重新公开啦");
    const again = els.questionList.querySelector(
      `.question-card[data-id="${question.id}"] [data-action="toggle-hidden"]`,
    );
    if (again) again.focus({ preventScroll: true });
  } else if (response.status === 401) {
    await handleUnauthorized("view");
  } else {
    button.disabled = false;
    showToast(response.data?.message || "没有改成功，再试一次");
  }
}

/* ---------- 主包：回答与删除 ---------- */

function currentAnswerQuestion() {
  return state.questions.find((question) => question.id === state.answer.questionId) || null;
}

function refreshAnswerUI() {
  const length = els.answerText.value.length;
  els.answerCounter.textContent = `${length} / ${MAX_ANSWER_LENGTH}`;
  els.answerCounter.classList.toggle("is-near-limit", length >= MAX_ANSWER_LENGTH - 80);
  els.answerSaveBtn.disabled = state.answer.saving || els.answerText.value.trim().length === 0;
}

function openAnswerDialog(question) {
  state.answer.questionId = question.id;
  state.answer.saving = false;
  const editing = Boolean(question.answer?.text);
  els.answerTitle.textContent = editing ? "改回答" : "写回答";
  els.answerQuestion.textContent = `“${question.text}”`;
  els.answerText.value = question.answer?.text || "";
  els.answerError.textContent = "";
  els.answerSaveBtn.textContent = editing ? "保存修改" : "保存回答";
  els.answerSaveBtn.disabled = false;
  refreshAnswerUI();
  showDialog(els.answerDialog, els.answerText);
}

async function handleAnswerSubmit() {
  if (state.answer.saving) return;
  const question = currentAnswerQuestion();
  if (!question) {
    els.answerDialog.close();
    return;
  }
  const text = els.answerText.value.replace(/\r\n?/g, "\n").trim();
  els.answerError.textContent = "";
  if (!text) {
    els.answerError.textContent = "还没有写下回答哦";
    els.answerText.focus();
    shake(els.answerDialog.querySelector(".sheet"));
    return;
  }
  if (text.length > MAX_ANSWER_LENGTH) {
    els.answerError.textContent = `回答最多 ${MAX_ANSWER_LENGTH} 个字`;
    els.answerText.focus();
    return;
  }

  const editing = Boolean(question.answer?.text);
  state.answer.saving = true;
  els.answerSaveBtn.disabled = true;
  els.answerSaveBtn.textContent = "保存中…";
  const response = await api(`/api/admin/questions/${question.id}/answer`, {
    method: "PUT",
    body: { text },
  });
  state.answer.saving = false;

  if (response.ok) {
    replaceQuestion(response.data.question);
    state.site.visibleCount = Number(response.data.visibleCount ?? state.site.visibleCount);
    state.site.unlocked = state.site.owner || state.site.visibleCount >= state.site.threshold;
    renderSite();
    els.answerDialog.close();
    const scrollTop = els.boxContent.scrollTop;
    renderQuestionList();
    els.boxContent.scrollTop = scrollTop;
    showToast(editing ? "回答已更新" : "回答已发布");
    const again = els.questionList.querySelector(
      `.question-card[data-id="${question.id}"] [data-action="answer"]`,
    );
    if (again) again.focus({ preventScroll: true });
  } else if (response.status === 401) {
    els.answerDialog.close();
    await handleUnauthorized("view");
  } else {
    els.answerSaveBtn.textContent = editing ? "保存修改" : "保存回答";
    els.answerError.textContent =
      response.status === 0 ? "网络开小差了，再试一次" : response.data?.message || "回答没有保存成功，再试一次";
    refreshAnswerUI();
    shake(els.answerDialog.querySelector(".sheet"));
  }
}

function openConfirm(type, question) {
  state.confirm.type = type;
  state.confirm.questionId = question.id;
  state.confirm.saving = false;
  if (type === "delete-question") {
    els.confirmTitle.textContent = "删除这个问题？";
    els.confirmText.textContent = "问题和回答都会被删除，无法恢复。";
    els.confirmOkBtn.textContent = "删除问题";
  } else {
    els.confirmTitle.textContent = "删除这条回答？";
    els.confirmText.textContent = "回答会被移除，问题本身会保留。";
    els.confirmOkBtn.textContent = "删除回答";
  }
  els.confirmOkBtn.disabled = false;
  els.confirmCancelBtn.disabled = false;
  showDialog(els.confirmDialog, els.confirmCancelBtn);
}

async function executeConfirm() {
  if (!state.confirm.type || state.confirm.saving) return;
  const { type, questionId } = state.confirm;
  const question = state.questions.find((item) => item.id === questionId);
  if (!question) {
    els.confirmDialog.close();
    return;
  }
  state.confirm.saving = true;
  els.confirmOkBtn.disabled = true;
  els.confirmCancelBtn.disabled = true;
  const idleLabel = els.confirmOkBtn.textContent;
  els.confirmOkBtn.textContent = "处理中…";
  const response =
    type === "delete-question"
      ? await api(`/api/admin/questions/${questionId}`, { method: "DELETE", body: {} })
      : await api(`/api/admin/questions/${questionId}/answer`, { method: "DELETE", body: {} });
  state.confirm.saving = false;
  els.confirmOkBtn.disabled = false;
  els.confirmCancelBtn.disabled = false;
  els.confirmOkBtn.textContent = idleLabel;

  if (response.ok) {
    els.confirmDialog.close();
    if (type === "delete-question") {
      state.questions = state.questions.filter((item) => item.id !== questionId);
      state.site.visibleCount = Number(response.data.visibleCount ?? state.site.visibleCount);
      state.site.unlocked = state.site.owner || state.site.visibleCount >= state.site.threshold;
      renderSite();
      const scrollTop = els.boxContent.scrollTop;
      renderQuestionList();
      els.boxContent.scrollTop = scrollTop;
      showToast("问题已删除");
    } else {
      replaceQuestion(response.data.question);
      const scrollTop = els.boxContent.scrollTop;
      renderQuestionList();
      els.boxContent.scrollTop = scrollTop;
      showToast("回答已删除");
      const again = els.questionList.querySelector(
        `.question-card[data-id="${questionId}"] [data-action="answer"]`,
      );
      if (again) again.focus({ preventScroll: true });
    }
  } else if (response.status === 401) {
    els.confirmDialog.close();
    await handleUnauthorized("view");
  } else {
    els.confirmDialog.close();
    showToast(
      response.status === 0 ? "网络开小差了，再试一次" : response.data?.message || "没有删除成功，再试一次",
    );
  }
}

/* ---------- 主包：口令、资料、归类 ---------- */

async function handleUnauthorized(intent) {
  state.questions = [];
  state.ownerList = false;
  listRequestId += 1;
  els.questionList.replaceChildren();
  els.listCount.hidden = true;
  try {
    await refreshSite({ render: true });
  } catch {
    state.site.owner = false;
    state.site.unlocked = state.site.visibleCount >= state.site.threshold;
    renderSite();
  }
  if (state.boxView === "list") {
    if (state.site.unlocked) await fetchQuestions();
    else setBoxView("ask");
  }
  openAuth(intent);
}

function updatePasscodeToggle() {
  const shown = els.passcode.type === "text";
  els.togglePassBtn.textContent = shown ? "隐藏" : "显示";
  els.togglePassBtn.setAttribute("aria-label", shown ? "隐藏口令" : "显示口令");
}

function openAuth(intent) {
  state.authIntent = intent;
  els.authForm.reset();
  els.passcode.value = "";
  els.passcode.type = "password";
  updatePasscodeToggle();
  els.authError.textContent = "";
  els.authSubmit.disabled = false;
  els.authSubmit.textContent = "进入";
  showDialog(els.authDialog, els.passcode);
}

function openWarning(message) {
  window.clearTimeout(toastTimer);
  els.toast.classList.remove("is-visible");
  const text = message || LOGIN_WARNING_TEXT;
  els.warningTitle.replaceChildren();
  const breakAt = text.indexOf("！");
  if (breakAt > 0 && breakAt < text.length - 1) {
    els.warningTitle.append(make("span", "", text.slice(0, breakAt + 1)), make("span", "", text.slice(breakAt + 1)));
  } else {
    els.warningTitle.append(make("span", "", text));
  }
  showDialog(els.warningDialog, els.warningOkBtn);
}

async function handleAuthSubmit() {
  if (state.authSubmitting) return;
  const passcode = els.passcode.value;
  els.authError.textContent = "";
  if (!passcode) {
    els.authError.textContent = "请输入口令";
    els.passcode.focus();
    shake(els.authDialog.querySelector(".sheet"));
    return;
  }

  state.authSubmitting = true;
  els.authSubmit.disabled = true;
  els.authSubmit.textContent = "进入中…";
  const response = await api("/api/auth/login", { method: "POST", body: { passcode } });
  state.authSubmitting = false;
  els.authSubmit.disabled = false;
  els.authSubmit.textContent = "进入";

  if (response.ok) {
    els.authDialog.close();
    try {
      await refreshSite({ render: true });
    } catch {
      state.site.owner = true;
      renderSite();
    }
    if (state.authIntent === "studio") openStudio();
    else setBoxView("list");
    return;
  }

  if (response.status === 429) {
    els.authDialog.close();
    openWarning(response.data?.message || LOGIN_WARNING_TEXT);
    return;
  }

  let message = response.data?.message || "没有进去，再试一次";
  if (response.status === 401) message = "口令不对，再想想";
  if (response.status === 0) message = "网络开小差了，再试一次";
  els.authError.textContent = message;
  shake(els.authDialog.querySelector(".sheet"));
  els.passcode.focus();
  els.passcode.select();
}

function openStudio() {
  state.draftAvatar = undefined;
  els.profileForm.reset();
  els.profileNameInput.value = state.site.profile?.name || DEFAULT_PROFILE.name;
  els.avatarPreview.src = state.site.profile?.avatar || DEFAULT_AVATAR;
  els.avatarPreview.alt = "当前头像预览";
  els.avatarInput.value = "";
  els.avatarFileNote.textContent = "";
  els.profileError.textContent = "";
  els.saveProfileBtn.disabled = false;
  els.saveProfileBtn.textContent = "保存";
  els.logoutBtn.disabled = false;
  showDialog(els.studioDialog, els.profileNameInput);
}

async function decodeAvatarFile(file) {
  const allowedTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/jpg"]);
  if (!allowedTypes.has(file.type)) throw new Error("请选择 JPG、PNG 或 WebP 图片");
  if (file.size > MAX_AVATAR_FILE_BYTES) throw new Error("图片太大啦，换一张小一点的吧");

  let source;
  let objectUrl = "";
  try {
    if ("createImageBitmap" in window) {
      source = await createImageBitmap(file);
    } else {
      objectUrl = URL.createObjectURL(file);
      source = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("图片读不出来了，换一张试试"));
        image.src = objectUrl;
      });
    }
  } catch (error) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    throw new Error("图片读不出来了，换一张试试");
  }

  try {
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    if (!width || !height) throw new Error("图片读不出来了，换一张试试");
    const side = Math.min(width, height);
    const sx = Math.round((width - side) / 2);
    const sy = Math.round((height - side) / 2);
    const canvas = document.createElement("canvas");
    const edge = 384;
    canvas.width = edge;
    canvas.height = edge;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器无法处理这张图片");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, sx, sy, side, side, 0, 0, edge, edge);

    let blob = null;
    for (const quality of [0.88, 0.78, 0.68]) {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
      if (blob && blob.size <= 460_000) break;
    }
    if (!blob) throw new Error("浏览器无法处理这张图片");
    if (blob.size > 495_000) throw new Error("图片太大啦，换一张小一点的吧");
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("图片读不出来了，换一张试试"));
      reader.readAsDataURL(blob);
    });
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) throw new Error("图片格式不支持");
    return dataUrl;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (source && typeof source.close === "function") source.close();
  }
}

async function handleAvatarInput() {
  const file = els.avatarInput.files?.[0];
  els.profileError.textContent = "";
  if (!file) return;
  els.avatarFileNote.textContent = "正在处理头像…";
  try {
    const dataUrl = await decodeAvatarFile(file);
    state.draftAvatar = dataUrl;
    els.avatarPreview.src = dataUrl;
    els.avatarFileNote.textContent = "新头像已选好，记得保存";
  } catch (error) {
    els.avatarInput.value = "";
    els.avatarFileNote.textContent = "";
    els.profileError.textContent = error.message || "图片读不出来了，换一张试试";
  }
}

function resetAvatarDraft() {
  state.draftAvatar = null;
  els.avatarPreview.src = DEFAULT_AVATAR;
  els.avatarInput.value = "";
  els.avatarFileNote.textContent = "已换回默认头像，记得保存";
  els.profileError.textContent = "";
}

async function handleProfileSave() {
  if (state.profileSaving) return;
  const name = els.profileNameInput.value.replace(/\s+/g, " ").trim();
  els.profileError.textContent = "";
  if (!name) {
    els.profileError.textContent = "名字不能为空";
    els.profileNameInput.focus();
    shake(els.studioDialog.querySelector(".sheet"));
    return;
  }
  if (Array.from(name).length > MAX_NAME_LENGTH) {
    els.profileError.textContent = `名字最多 ${MAX_NAME_LENGTH} 个字`;
    els.profileNameInput.focus();
    return;
  }

  const payload = { name };
  if (state.draftAvatar !== undefined) payload.avatar = state.draftAvatar;

  state.profileSaving = true;
  els.saveProfileBtn.disabled = true;
  els.saveProfileBtn.textContent = "保存中…";
  const response = await api("/api/admin/profile", { method: "PATCH", body: payload });
  state.profileSaving = false;
  els.saveProfileBtn.disabled = false;
  els.saveProfileBtn.textContent = "保存";

  if (response.ok) {
    state.site.profile = { ...response.data.profile };
    renderSite();
    els.studioDialog.close();
    showToast("已经保存好啦");
  } else if (response.status === 401) {
    els.studioDialog.close();
    await handleUnauthorized("studio");
  } else {
    els.profileError.textContent =
      response.status === 0 ? "网络开小差了，再试一次" : response.data?.message || "没有保存成功，再试一次";
    shake(els.studioDialog.querySelector(".sheet"));
  }
}

async function handleLogout() {
  if (state.loggingOut) return;
  state.loggingOut = true;
  els.logoutBtn.disabled = true;
  const response = await api("/api/auth/logout", { method: "POST", body: {} });
  state.loggingOut = false;
  els.logoutBtn.disabled = false;
  if (!response.ok) {
    els.profileError.textContent = "没有退出成功，再试一次";
    return;
  }
  els.studioDialog.close();
  // 退出时立刻抹掉此前的（可能包含悄悄话的）列表 DOM，不等下一次请求。
  state.questions = [];
  state.ownerList = false;
  listRequestId += 1;
  els.questionList.replaceChildren();
  els.listCount.hidden = true;
  try {
    await refreshSite({ render: true });
  } catch {
    state.site.owner = false;
    state.site.unlocked = state.site.visibleCount >= state.site.threshold;
    renderSite();
  }
  if (state.boxView === "list") {
    if (state.site.unlocked) await fetchQuestions();
    else setBoxView("ask");
  }
  showToast("已退出主包模式");
}

/* ---------- 主包：给问题改方向 / 隐藏 ---------- */

function classifyQuestion() {
  return state.questions.find((question) => question.id === state.classify.questionId) || null;
}

function openClassify(question) {
  state.classify.questionId = question.id;
  state.classify.branchKey =
    question.mode === "branch" && isValidBranchPath(question.path) ? question.path[0] : null;
  state.classify.saving = false;
  els.classifyQuestion.textContent = `“${question.text}”`;
  els.classifyError.textContent = "";
  els.classifyToDirectBtn.hidden = question.mode !== "branch";
  els.classifyFooter.hidden = question.mode !== "branch";
  renderClassify();
  showDialog(els.classifyDialog, () => {
    const first = els.classifyOptions.querySelector("button:not(:disabled)");
    if (first) first.focus({ preventScroll: true });
    else els.classifyTrail.querySelector("button")?.focus({ preventScroll: true });
  });
}

function renderClassify() {
  const question = classifyQuestion();
  if (!question) return;
  const saving = state.classify.saving;
  const branchKey = state.classify.branchKey;
  els.classifyTrail.replaceChildren();
  els.classifyOptions.replaceChildren();
  els.classifyToDirectBtn.hidden = question.mode !== "branch";
  els.classifyFooter.hidden = question.mode !== "branch";
  els.classifyToDirectBtn.disabled = saving;

  if (!branchKey) {
    els.classifyOptions.classList.add("branch-options--roots");
    for (const branch of BRANCHES) {
      els.classifyOptions.append(
        createOptionButton({
          keyText: branch.key,
          label: branch.label,
          optionKey: branch.key,
          disabled: saving,
          onClick: () => {
            if (state.classify.saving) return;
            state.classify.branchKey = branch.key;
            els.classifyError.textContent = "";
            renderClassify();
            window.requestAnimationFrame(() => {
              const first = els.classifyOptions.querySelector("button");
              if (first) first.focus({ preventScroll: true });
            });
          },
        }),
      );
    }
    return;
  }

  const branch = BRANCH_BY_KEY.get(branchKey);
  if (!branch) {
    state.classify.branchKey = null;
    renderClassify();
    return;
  }
  els.classifyOptions.classList.remove("branch-options--roots");
  els.classifyTrail.append(
    createTrailStep({
      marker: branch.key,
      text: branch.label,
      kind: "branch",
      button: true,
      label: `重选大方向：${branch.label}`,
      onClick: () => {
        if (state.classify.saving) return;
        state.classify.branchKey = null;
        els.classifyError.textContent = "";
        renderClassify();
        window.requestAnimationFrame(() => {
          const first = els.classifyOptions.querySelector("button");
          if (first) first.focus({ preventScroll: true });
        });
      },
    }),
  );

  for (const leaf of branch.children) {
    const current = question.mode === "branch" && question.path?.[1] === leaf.key;
    els.classifyOptions.append(
      createOptionButton({
        keyText: leaf.key.slice(branch.key.length),
        label: leaf.label,
        optionKey: leaf.key,
        current,
        disabled: saving,
        onClick: () => commitClassify([branch.key, leaf.key]),
      }),
    );
  }
}

async function commitClassify(path) {
  if (state.classify.saving) return;
  const id = state.classify.questionId;
  if (!id) return;
  state.classify.saving = true;
  els.classifyError.textContent = "";
  renderClassify();
  const body = path === null ? { mode: "direct" } : { mode: "branch", path };
  const response = await api(`/api/admin/questions/${id}`, { method: "PATCH", body });
  if (response.ok) {
    state.classify.saving = false;
    replaceQuestion(response.data.question);
    state.site.visibleCount = Number(response.data.visibleCount ?? state.site.visibleCount);
    state.site.unlocked = state.site.owner || state.site.visibleCount >= state.site.threshold;
    els.classifyDialog.close();
    renderSite();
    const scrollTop = els.boxContent.scrollTop;
    renderQuestionList();
    els.boxContent.scrollTop = scrollTop;
    showToast(path === null ? "已改回自由提问" : "已经归好方向啦");
  } else if (response.status === 401) {
    state.classify.saving = false;
    els.classifyDialog.close();
    await handleUnauthorized("view");
  } else {
    state.classify.saving = false;
    els.classifyError.textContent =
      response.status === 0 ? "网络开小差了，再试一次" : response.data?.message || "没有改成功，再试一次";
    renderClassify();
  }
}

/* ---------- 原生弹窗辅助 ---------- */

function showDialog(dialog, focusTarget) {
  if (dialog.open) return;
  dialog.showModal();
  window.requestAnimationFrame(() => {
    if (!dialog.open) return;
    const target = typeof focusTarget === "function" ? focusTarget() : focusTarget;
    if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
  });
}

/* ---------- 事件绑定 ---------- */

function bindEvents() {
  els.openBoxBtn.addEventListener("click", showBox);
  els.viewToggleBtn.addEventListener("click", handleViewToggle);
  els.profileButton.addEventListener("click", () => {
    if (state.site.owner) openStudio();
    else openAuth("studio");
  });
  els.orderViewTab.addEventListener("click", () => setListView("order"));
  els.branchViewTab.addEventListener("click", () => setListView("branch"));

  els.directTab.addEventListener("click", () => setAskMode("direct"));
  els.branchTab.addEventListener("click", () => setAskMode("branch"));
  const tabs = [els.directTab, els.branchTab];
  for (const tab of tabs) {
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const next = tab === els.directTab ? "branch" : "direct";
      setAskMode(next, { focusTab: true });
    });
  }

  els.directText.addEventListener("input", refreshComposerUI);
  els.branchText.addEventListener("input", refreshComposerUI);
  els.hideCheckbox.addEventListener("change", () => {
    state.branchHidden = els.hideCheckbox.checked;
  });

  els.directForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = els.directText.value.trim();
    if (!text) {
      els.directText.focus();
      return;
    }
    submitQuestion({ mode: "direct", text });
  });
  els.branchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = els.branchText.value.trim();
    if (!text) {
      els.branchText.focus();
      return;
    }
    if (state.branchPath.length !== 2) {
      showToast("先选好一个方向吧");
      return;
    }
    const path = [...state.branchPath];
    const hidden = path[1] === HIDE_ELIGIBLE_LEAF && state.branchHidden;
    submitQuestion({ mode: "branch", text, path, hidden });
  });
  for (const textarea of [els.directText, els.branchText]) {
    textarea.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        textarea.form?.requestSubmit();
      }
    });
  }

  els.questionList.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    if (target.dataset.action === "retry-list") {
      fetchQuestions();
      return;
    }
    const card = target.closest(".question-card");
    if (!card) return;
    const id = Number(card.dataset.id);
    const question = state.questions.find((item) => item.id === id);
    if (!question || !state.ownerList) return;
    if (target.dataset.action === "classify") openClassify(question);
    else if (target.dataset.action === "toggle-hidden") toggleQuestionHidden(question, target);
    else if (target.dataset.action === "answer") openAnswerDialog(question);
    else if (target.dataset.action === "delete-answer") openConfirm("delete-answer", question);
    else if (target.dataset.action === "delete-question") openConfirm("delete-question", question);
  });

  els.answerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleAnswerSubmit();
  });
  els.answerText.addEventListener("input", refreshAnswerUI);
  els.answerText.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      els.answerForm.requestSubmit();
    }
  });
  els.answerDialog.addEventListener("close", () => {
    state.answer.questionId = null;
    state.answer.saving = false;
    els.answerText.value = "";
    els.answerError.textContent = "";
    els.answerSaveBtn.disabled = false;
  });
  els.confirmOkBtn.addEventListener("click", executeConfirm);
  els.confirmCancelBtn.addEventListener("click", () => els.confirmDialog.close());
  els.confirmDialog.addEventListener("close", () => {
    state.confirm.type = null;
    state.confirm.questionId = null;
    state.confirm.saving = false;
  });

  els.gateOwnerBtn.addEventListener("click", () => {
    els.gateDialog.close();
    openAuth("view");
  });

  els.authForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleAuthSubmit();
  });
  els.togglePassBtn.addEventListener("click", () => {
    const show = els.passcode.type === "password";
    els.passcode.type = show ? "text" : "password";
    updatePasscodeToggle();
    els.passcode.focus();
  });
  els.authDialog.addEventListener("close", () => {
    els.passcode.value = "";
    els.passcode.type = "password";
    updatePasscodeToggle();
    els.authError.textContent = "";
  });
  els.warningOkBtn.addEventListener("click", () => els.warningDialog.close());

  els.avatarInput.addEventListener("change", handleAvatarInput);
  els.resetAvatarBtn.addEventListener("click", resetAvatarDraft);
  els.profileForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleProfileSave();
  });
  els.logoutBtn.addEventListener("click", handleLogout);
  els.profileNameInput.addEventListener("input", () => {
    els.profileError.textContent = "";
  });

  els.classifyToDirectBtn.addEventListener("click", () => commitClassify(null));
  els.classifyDialog.addEventListener("close", () => {
    state.classify.questionId = null;
    state.classify.branchKey = null;
    state.classify.saving = false;
    els.classifyError.textContent = "";
  });

  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    for (const closeButton of dialog.querySelectorAll("[data-close-dialog]")) {
      closeButton.addEventListener("click", () => dialog.close());
    }
  }
}

/* ---------- 启动 ---------- */

function init() {
  bindEvents();
  renderSite();
  renderListViewTabs();
  renderBranch();
  renderAskMode();
  refreshSite({ render: true }).catch(() => {});
}

init();
