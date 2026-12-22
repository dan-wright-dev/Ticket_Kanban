const STATUSES = ["backlog", "todo", "doing", "review", "done"];
const PRIORITIES = ["low", "medium", "high"];
const TICKET_TYPES = [
  "feature",
  "bug",
  "enhancement",
  "chore",
  "spike",
  "docs",
];
const TAG_COLOR_COUNT = 6;
const MOBILE_BREAKPOINT = 820;
const DAY_MS = 24 * 60 * 60 * 1000;
const SPRINT_FILTER_ALL = "all";
const SPRINT_FILTER_NONE = "none";
const AGE_STALE_DAYS = 14;
const AGE_OLD_DAYS = 30;

const boardView = document.getElementById("board-view");
const boardList = document.getElementById("board-list");
const boardSidebar = document.getElementById("board-sidebar");
const boardsToggle = document.getElementById("boards-toggle");
const closeSidebarBtn = document.getElementById("close-sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");

const boardError = document.getElementById("board-error");
const boardTitleEl = document.getElementById("board-title");
const boardSummaryEl = document.getElementById("board-summary");
const sprintDetailsEl = document.getElementById("sprint-details");

const searchInput = document.getElementById("card-search");
const clearSearchBtn = document.getElementById("clear-search");

const sprintFilterSelect = document.getElementById("sprint-filter");
const createSprintBtn = document.getElementById("create-sprint");
const editSprintBtn = document.getElementById("edit-sprint");
const deleteSprintBtn = document.getElementById("delete-sprint");
const addSprintSelect = document.getElementById("add-sprint");
const sprintDialog = document.getElementById("sprint-dialog");
const sprintForm = document.getElementById("sprint-form");
const sprintDialogTitle = document.getElementById("sprint-dialog-title");
const sprintNameInput = document.getElementById("sprint-name");
const sprintStartInput = document.getElementById("sprint-start");
const sprintEndInput = document.getElementById("sprint-end");
const sprintDialogError = document.getElementById("sprint-dialog-error");
const sprintCancelBtn = document.getElementById("sprint-cancel");

const trashToggle = document.getElementById("trash-toggle");
const trashDrawer = document.getElementById("trash-drawer");
const trashList = document.getElementById("trash-list");

const cardPanel = document.getElementById("card-panel");
const cardPanelBackdrop = document.getElementById("card-panel-backdrop");
const cardPanelTicket = document.getElementById("card-panel-ticket");
const cardPanelStatus = document.getElementById("card-panel-status");
const cardPanelBody = document.getElementById("card-panel-body");
const closeCardPanelBtn = document.getElementById("close-card-panel");

let boardsCache = [];
let sprintsCache = [];
let currentBoardId = null;
let currentSprintFilter = SPRINT_FILTER_ALL;
let sprintDialogMode = "create";
let loadedCards = [];
let searchQuery = "";
let activePanelCardId = null;
let draggingCardId = null;
let commentCounts = new Map();
function showError(error) {
  boardError.textContent = error ? error.message : "";
}

function isMobileViewport() {
  return window.innerWidth <= MOBILE_BREAKPOINT;
}

function setSidebarOpen(open) {
  if (!boardSidebar) return;

  if (isMobileViewport()) {
    boardSidebar.classList.remove("is-collapsed");
    boardSidebar.classList.toggle("is-open", open);
    if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
  } else {
    boardSidebar.classList.remove("is-open");
    boardSidebar.classList.toggle("is-collapsed", !open);
    if (sidebarBackdrop) sidebarBackdrop.hidden = true;
  }

  boardsToggle?.setAttribute("aria-expanded", String(open));
}

function syncSidebarForViewport() {
  if (!boardSidebar) return;
  if (isMobileViewport()) {
    const wasOpen = boardSidebar.classList.contains("is-open");
    setSidebarOpen(wasOpen);
  } else {
    const wasCollapsed = boardSidebar.classList.contains("is-collapsed");
    setSidebarOpen(!wasCollapsed);
  }
}

function syncStickyOffsets() {
  const header = document.querySelector("header");
  const headerHeight = header
    ? Math.round(header.getBoundingClientRect().height)
    : 70;
  document.documentElement.style.setProperty(
    "--header-height",
    `${headerHeight}px`,
  );

  if (header && window.innerWidth > 760) {
    header.style.position = "sticky";
    header.style.top = "0";
  } else if (header) {
    header.style.position = "static";
    header.style.top = "";
  }

  const stickyTop = document.querySelector(".board-top-sticky");
  if (stickyTop) {
    if (window.innerWidth > 760) {
      stickyTop.style.position = "sticky";
      stickyTop.style.top = `${headerHeight}px`;
    } else {
      stickyTop.style.position = "static";
      stickyTop.style.top = "";
    }
  }

  if (boardSidebar) {
    if (window.innerWidth > 820) {
      boardSidebar.style.position = "sticky";
      boardSidebar.style.top = `${headerHeight}px`;
      boardSidebar.style.height = `calc(100vh - ${headerHeight}px)`;
    } else {
      boardSidebar.style.position = "";
      boardSidebar.style.top = "";
      boardSidebar.style.height = "";
    }
  }
}

boardsToggle?.addEventListener("click", () => {
  const isOpen = isMobileViewport()
    ? boardSidebar.classList.contains("is-open")
    : !boardSidebar.classList.contains("is-collapsed");
  setSidebarOpen(!isOpen);
});

closeSidebarBtn?.addEventListener("click", () => setSidebarOpen(false));
sidebarBackdrop?.addEventListener("click", () => setSidebarOpen(false));
window.addEventListener("resize", () => {
  syncSidebarForViewport();
  syncStickyOffsets();
});

// ---------- Labels ----------
const STATUS_LABELS = {
  backlog: "Backlog",
  todo: "To do",
  doing: "Doing",
  review: "Review",
  done: "Done",
  deleted: "Deleted",
};

const TYPE_LABELS = {
  feature: "Feature",
  bug: "Bug",
  enhancement: "Enhancement",
  chore: "Chore",
  spike: "Spike",
  docs: "Docs",
};

const SPRINT_STATUS_LABELS = {
  upcoming: "Upcoming",
  active: "Active",
  ended: "Ended",
};

function normalizeType(type) {
  return TICKET_TYPES.includes(type) ? type : "feature";
}

function getCurrentBoard() {
  return boardsCache.find((board) => board.id === currentBoardId) || null;
}

function getCardById(id) {
  return loadedCards.find((card) => String(card.id) === String(id)) || null;
}

// ---------- Sprints: helpers ----------

function isSprintId(value) {
  return value !== SPRINT_FILTER_ALL && value !== SPRINT_FILTER_NONE;
}

function getSprint(id) {
  if (!id) return null;
  return sprintsCache.find((sprint) => sprint.id === id) || null;
}

function sprintFilterKey() {
  return `Kanban-sprint-${currentBoardId}`;
}

function loadSavedSprintFilter() {
  return localStorage.getItem(sprintFilterKey());
}

function saveSprintFilter() {
  if (currentBoardId)
    localStorage.setItem(sprintFilterKey(), currentSprintFilter);
}

function isBacklogView() {
  return currentSprintFilter === SPRINT_FILTER_NONE;
}

function cardInCurrentSprint(card) {
  if (currentSprintFilter === SPRINT_FILTER_ALL) return true;
  if (currentSprintFilter === SPRINT_FILTER_NONE) return !card.sprint_id;
  return card.sprint_id === currentSprintFilter;
}

function defaultSprintIdForNewCard() {
  return isSprintId(currentSprintFilter) ? currentSprintFilter : null;
}

function sprintBounds(sprint) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const startParts = parseDateParts(sprint.start_date);
  const endParts = parseDateParts(sprint.end_date);
  const start = startParts
    ? Date.UTC(startParts.year, startParts.month - 1, startParts.day)
    : null;
  const end = endParts
    ? Date.UTC(endParts.year, endParts.month - 1, endParts.day)
    : null;
  return { today, start, end };
}

function dayAfterLatestSprintEnd() {
  const ends = sprintsCache
    .map((sprint) => sprint.end_date)
    .filter((date) => parseDateParts(date));

  if (ends.length === 0) return "";

  const latest = ends.reduce((a, b) => (b > a ? b : a));
  const parts = parseDateParts(latest);
  const next = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day) + DAY_MS,
  );
  return next.toISOString().slice(0, 10);
}

function sprintStatus(sprint) {
  const { today, start, end } = sprintBounds(sprint);
  if (start === null && end === null) return "upcoming";
  if (start !== null && today < start) return "upcoming";
  if (end !== null && today > end) return "ended";
  return "active";
}

function isSprintEnded(sprint) {
  return Boolean(sprint) && sprintStatus(sprint) === "ended";
}

// Returns a message if a card can't be added to this sprint/status, else null.
function addBlockReason(sprintId, status) {
  if (sprintId) {
    if (isSprintEnded(getSprint(sprintId))) {
      return "That sprint has ended, so cards can't be added to it.";
    }
    return null;
  }
  if (status !== "backlog") {
    return "Cards outside a sprint can only be in Backlog. Assign a sprint to use other columns.";
  }
  return null;
}

function canMoveCard(card) {
  return Boolean(card.sprint_id && getSprint(card.sprint_id));
}

function moveBlockReason(card, targetStatus) {
  if (!targetStatus || targetStatus === card.status) return null;
  if (!canMoveCard(card) && targetStatus !== "backlog") {
    return "Cards outside a sprint can only be moved to Backlog. Assign a sprint to use other columns.";
  }
  return null;
}

function sprintTimingText(sprint) {
  const { today, start, end } = sprintBounds(sprint);
  const status = sprintStatus(sprint);

  if (start === null && end === null) return "No dates set";

  if (status === "upcoming") {
    const days = Math.round((start - today) / DAY_MS);
    return `Starts in ${days} ${days === 1 ? "day" : "days"}`;
  }
  if (status === "ended") return "Ended";
  if (end === null) return "In progress";

  const days = Math.round((end - today) / DAY_MS);
  if (days === 0) return "Ends today";
  return `${days} ${days === 1 ? "day" : "days"} left`;
}

function formatSprintDate(isoDate) {
  const parts = parseDateParts(isoDate);
  if (!parts) return null;
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day),
  ).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatSprintRange(sprint) {
  const start = formatSprintDate(sprint.start_date);
  const end = formatSprintDate(sprint.end_date);
  if (start && end) return `${start} – ${end}`;
  if (start) return `From ${start}`;
  if (end) return `Until ${end}`;
  return null;
}

function makeOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function makeSprintOption(sprint) {
  const ended = isSprintEnded(sprint);
  const option = makeOption(
    sprint.id,
    ended ? `${sprint.name} (ended)` : sprint.name,
  );
  option.disabled = ended;
  return option;
}

function renderSprintControls() {
  sprintFilterSelect.textContent = "";
  sprintFilterSelect.append(
    makeOption(SPRINT_FILTER_ALL, "All cards"),
    makeOption(SPRINT_FILTER_NONE, "Backlog"),
  );
  sprintsCache.forEach((sprint) => {
    const label = `${sprint.name} (${SPRINT_STATUS_LABELS[sprintStatus(sprint)]})`;
    sprintFilterSelect.appendChild(makeOption(sprint.id, label));
  });
  sprintFilterSelect.value = currentSprintFilter;

  addSprintSelect.textContent = "";
  addSprintSelect.appendChild(makeOption("", "No sprint"));
  sprintsCache.forEach((sprint) => {
    addSprintSelect.appendChild(makeSprintOption(sprint));
  });
  const selectedSprint = getSprint(currentSprintFilter);
  addSprintSelect.value =
    selectedSprint && !isSprintEnded(selectedSprint) ? selectedSprint.id : "";

  const hasSelected =
    isSprintId(currentSprintFilter) && Boolean(getSprint(currentSprintFilter));
  editSprintBtn.disabled = !hasSelected;
  deleteSprintBtn.disabled = !hasSelected;
}

function renderSprintDetails(scopedCards) {
  if (!sprintDetailsEl) return;

  if (isBacklogView()) {
    const count = scopedCards.length;
    sprintDetailsEl.textContent = `Backlog · ${count} ${count === 1 ? "card" : "cards"} not in a sprint`;
    sprintDetailsEl.hidden = false;
    return;
  }

  const sprint = isSprintId(currentSprintFilter)
    ? getSprint(currentSprintFilter)
    : null;
  if (!sprint) {
    sprintDetailsEl.hidden = true;
    sprintDetailsEl.textContent = "";
    return;
  }

  const done = scopedCards.filter((card) => card.status === "done").length;
  const parts = [SPRINT_STATUS_LABELS[sprintStatus(sprint)]];

  const range = formatSprintRange(sprint);
  if (range) parts.push(range);

  parts.push(sprintTimingText(sprint));
  parts.push(`${done} of ${scopedCards.length} done`);

  sprintDetailsEl.textContent = `${sprint.name} · ${parts.join(" · ")}`;
  sprintDetailsEl.hidden = false;
}

async function loadSprints() {
  if (!currentBoardId) {
    sprintsCache = [];
    renderSprintControls();
    return;
  }

  const { data, error } = await db
    .from("sprints")
    .select("*")
    .eq("board_id", currentBoardId)
    .order("start_date", { ascending: true, nullsFirst: false })
    .order("created_at");

  if (error) {
    showError(error);
    return;
  }

  sprintsCache = data;

  if (localStorage.getItem(sprintFilterKey()) === null) {
    // Nothing chosen for this board yet: default to its active sprint.
    const active = sprintsCache.find(
      (sprint) => sprintStatus(sprint) === "active",
    );
    currentSprintFilter = active ? active.id : SPRINT_FILTER_ALL;
  } else {
    const valid =
      currentSprintFilter === SPRINT_FILTER_ALL ||
      currentSprintFilter === SPRINT_FILTER_NONE ||
      Boolean(getSprint(currentSprintFilter));

    if (!valid) {
      currentSprintFilter = SPRINT_FILTER_ALL;
      saveSprintFilter();
    }
  }

  renderSprintControls();
}

function setSprintFilter(value) {
  currentSprintFilter = value;
  saveSprintFilter();
  renderSprintControls();
  applySearchFilter();
}

// ---------- Sprint dialog ----------

function openSprintDialog(mode) {
  sprintDialogMode = mode;
  const sprint = mode === "edit" ? getSprint(currentSprintFilter) : null;

  sprintDialogTitle.textContent =
    mode === "edit" ? "Edit sprint" : "New sprint";
  sprintNameInput.value = sprint ? sprint.name : "";
  sprintStartInput.value = sprint
    ? sprint.start_date || ""
    : dayAfterLatestSprintEnd();
  sprintEndInput.value = sprint?.end_date || "";
  sprintDialogError.textContent = "";

  sprintDialog.showModal();
  sprintNameInput.focus();
}

createSprintBtn?.addEventListener("click", () => openSprintDialog("create"));
editSprintBtn?.addEventListener("click", () => {
  if (isSprintId(currentSprintFilter)) openSprintDialog("edit");
});

sprintCancelBtn?.addEventListener("click", () => sprintDialog.close());

sprintForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = sprintNameInput.value.trim();
  const start = sprintStartInput.value || null;
  const end = sprintEndInput.value || null;

  if (!name) {
    sprintDialogError.textContent = "Give the sprint a name.";
    return;
  }
  if (start && end && end < start) {
    sprintDialogError.textContent =
      "The end date must be on or after the start date.";
    return;
  }

  const payload = { name, start_date: start, end_date: end };

  if (sprintDialogMode === "edit") {
    const { error } = await db
      .from("sprints")
      .update(payload)
      .eq("id", currentSprintFilter);
    if (error) {
      sprintDialogError.textContent = error.message;
      return;
    }
    sprintDialog.close();
    await loadSprints();
    await loadCards();
    return;
  }

  const { data, error } = await db
    .from("sprints")
    .insert({ ...payload, board_id: currentBoardId })
    .select()
    .single();

  if (error) {
    sprintDialogError.textContent = error.message;
    return;
  }

  sprintDialog.close();
  await loadSprints();
  currentSprintFilter = data.id;
  saveSprintFilter();
  await loadCards();
});

deleteSprintBtn?.addEventListener("click", async () => {
  const sprint = isSprintId(currentSprintFilter)
    ? getSprint(currentSprintFilter)
    : null;
  if (!sprint) return;

  if (
    !confirm(
      `Delete sprint "${sprint.name}"? Its cards will move to No sprint.`,
    )
  )
    return;

  const { error } = await db.from("sprints").delete().eq("id", sprint.id);
  if (error) {
    showError(error);
    return;
  }

  currentSprintFilter = SPRINT_FILTER_ALL;
  saveSprintFilter();
  await loadSprints();
  await loadCards();
});

sprintFilterSelect?.addEventListener("change", () => {
  setSprintFilter(sprintFilterSelect.value);
});

// ---------- Boards ----------

function renderBoardList() {
  if (!boardList) return;
  boardList.textContent = "";

  boardsCache.forEach((board) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "board-item";
    btn.textContent = board.name;
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(board.id === currentBoardId));

    btn.addEventListener("click", async () => {
      if (board.id === currentBoardId) {
        if (isMobileViewport()) setSidebarOpen(false);
        return;
      }
      closeCardPanel();
      currentBoardId = board.id;
      localStorage.setItem("Kanban-board", currentBoardId);
      currentSprintFilter = loadSavedSprintFilter() || SPRINT_FILTER_ALL;
      renderBoardList();
      updateBoardHeading([]);
      await loadSprints();
      await loadCards();
      if (trashDrawer && !trashDrawer.hidden) await loadTrash();
      if (isMobileViewport()) setSidebarOpen(false);
    });

    li.appendChild(btn);
    boardList.appendChild(li);
  });
}

function cardMatchesQuery(card, query) {
  if (!query) return true;
  const title = (card.title || "").toLowerCase();
  const description = (card.description || "").toLowerCase();
  const tags = Array.isArray(card.tags)
    ? card.tags.join(" ").toLowerCase()
    : "";
  const type = normalizeType(card.type).toLowerCase();
  return (
    title.includes(query) ||
    description.includes(query) ||
    tags.includes(query) ||
    type.includes(query)
  );
}

function updateBoardHeading(cards = loadedCards) {
  const current = getCurrentBoard();
  const boardName = current ? current.name : "Board";
  if (boardTitleEl) {
    boardTitleEl.textContent = boardName;
  }

  const scoped = cards.filter(cardInCurrentSprint);
  const totalCompleted = scoped.filter((card) => card.status === "done").length;
  const totalActive = scoped.filter(
    (card) => card.status !== "done" && card.status !== "deleted",
  ).length;
  const activeWord = totalActive === 1 ? "active task" : "active tasks";

  if (boardSummaryEl) {
    if (searchQuery) {
      const matched = scoped.filter((card) =>
        cardMatchesQuery(card, searchQuery),
      ).length;
      const matchWord = matched === 1 ? "match" : "matches";
      boardSummaryEl.textContent = `${matched} ${matchWord} · ${totalActive} ${activeWord} and ${totalCompleted} completed`;
    } else {
      boardSummaryEl.textContent = `${totalActive} ${activeWord} and ${totalCompleted} completed`;
    }
  }

  renderSprintDetails(scoped);
  syncStickyOffsets();
}

function updateColumnCounts() {
  document.querySelectorAll(".column").forEach((column) => {
    const count = column.querySelectorAll(".cards .card:not([hidden])").length;
    const badge = column.querySelector(".count");
    if (!badge) return;
    badge.textContent = String(count);
    badge.setAttribute(
      "aria-label",
      `${count} ${count === 1 ? "card" : "cards"}`,
    );
  });
}

// In the backlog view (No sprint selected), only the Backlog column is shown.
function applyBoardLayout() {
  const backlogView = isBacklogView();

  document.querySelectorAll(".column").forEach((column) => {
    column.hidden = backlogView && column.dataset.status !== "backlog";
  });

  const board = document.querySelector(".board");
  if (board) {
    board.style.gridTemplateColumns = backlogView ? "minmax(17rem, 48rem)" : "";
  }
}
function updateBacklogVisibility() {
  const sprintSelected = isSprintId(currentSprintFilter);
  const backlogColumn = document.querySelector(
    '.column[data-status="backlog"]',
  );
  if (backlogColumn) backlogColumn.hidden = sprintSelected;
  document
    .querySelector(".board")
    ?.classList.toggle("no-backlog", sprintSelected);
}
function applySearchFilter() {
  const query = searchQuery.trim().toLowerCase();
  searchQuery = query;

  if (clearSearchBtn) {
    clearSearchBtn.hidden = !query;
  }

  const cardById = new Map(loadedCards.map((card) => [String(card.id), card]));

  document.querySelectorAll(".column .cards .card").forEach((el) => {
    const card = cardById.get(el.dataset.id);
    const matches = card
      ? cardInCurrentSprint(card) && cardMatchesQuery(card, query)
      : true;
    el.hidden = !matches;
    if (!matches) {
      el.draggable = false;
    } else if (!el.querySelector(".edit-form")) {
      el.draggable = true;
    }
  });

  applyBoardLayout();
  updateBacklogVisibility();
  updateColumnCounts();
  updateBoardHeading(loadedCards);
}

searchInput?.addEventListener("input", () => {
  searchQuery = searchInput.value.trim().toLowerCase();
  applySearchFilter();
});

clearSearchBtn?.addEventListener("click", () => {
  if (searchInput) searchInput.value = "";
  searchQuery = "";
  applySearchFilter();
  searchInput?.focus();
});

async function refreshTrashCount() {
  if (!currentBoardId || !trashToggle) return;
  const { count, error } = await db
    .from("cards")
    .select("id", { count: "exact", head: true })
    .eq("board_id", currentBoardId)
    .eq("status", "deleted");

  if (error) return;
  trashToggle.textContent = `Trash (${count ?? 0})`;
}

async function fetchCardHistoryList(cardId) {
  const list = document.createElement("ul");
  list.className = "history";

  const { data, error } = await db
    .from("card_events")
    .select("*")
    .eq("card_id", cardId)
    .order("moved_at");

  if (error) {
    showError(error);
    const errItem = document.createElement("li");
    errItem.textContent = "Could not load history.";
    list.appendChild(errItem);
    return list;
  }

  if (data.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "No history yet";
    list.appendChild(empty);
    return list;
  }

  data.forEach((event) => {
    const item = document.createElement("li");

    if (event.event_type === "sprint") {
      const from = event.from_sprint_name;
      const to = event.to_sprint_name;

      if (from && to) {
        item.textContent = `Sprint: ${from} → ${to} `;
      } else if (to) {
        item.textContent = `Added to ${to} `;
      } else if (from) {
        item.textContent = `Removed from ${from} `;
      } else {
        item.textContent = "Sprint changed ";
      }
    } else {
      const to = STATUS_LABELS[event.to_status] || event.to_status;
      const from = event.from_status
        ? STATUS_LABELS[event.from_status] || event.from_status
        : null;

      item.textContent = from ? `${from} → ${to} ` : `Created in ${to} `;
    }

    const time = document.createElement("time");
    time.dateTime = event.moved_at;
    time.textContent = new Date(event.moved_at).toLocaleString("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    });

    item.appendChild(time);
    list.appendChild(item);
  });

  return list;
}

async function toggleHistory(card, cardEl) {
  const existing = cardEl.querySelector(".history");
  if (existing) {
    existing.remove();
    return;
  }

  const panel = await fetchCardHistoryList(card.id);
  cardEl.appendChild(panel);
}
// ---------- Comments ----------

async function refreshCommentCounts(cardIds) {
  commentCounts = new Map();
  if (!cardIds.length) return;

  const { data, error } = await db
    .from("comments")
    .select("card_id")
    .in("card_id", cardIds);

  if (error) {
    showError(error);
    return;
  }

  data.forEach((row) => {
    const key = String(row.card_id);
    commentCounts.set(key, (commentCounts.get(key) || 0) + 1);
  });
}

function makeCommentCount(cardId) {
  const count = commentCounts.get(String(cardId)) || 0;
  const el = document.createElement("span");
  el.className = "comment-count";
  el.textContent = `💬 ${count}`;
  const label = `${count} ${count === 1 ? "comment" : "comments"}`;
  el.title = label;
  el.setAttribute("aria-label", label);
  return el;
}

async function fetchComments(cardId) {
  const { data, error } = await db
    .from("comments")
    .select("*")
    .eq("card_id", cardId)
    .order("created_at");

  if (error) throw error;
  return data;
}

async function renderCommentsSection(card) {
  const section = document.createElement("div");
  section.className = "panel-section comments-section";

  const label = document.createElement("p");
  label.className = "panel-section-title";
  label.textContent = "Comments";
  section.appendChild(label);

  const list = document.createElement("ul");
  list.className = "comment-list";
  section.appendChild(list);

  const form = document.createElement("form");
  form.className = "comment-form";

  const input = document.createElement("textarea");
  input.rows = 2;
  input.maxLength = 2000;
  input.required = true;
  input.placeholder = "Write a comment...";
  input.setAttribute("aria-label", "New comment");

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.textContent = "Add comment";

  form.append(input, submitBtn);
  section.appendChild(form);

  async function afterChange() {
    await loadCards();
    await refresh();
  }

  async function refresh() {
    list.textContent = "";

    let comments;
    try {
      comments = await fetchComments(card.id);
    } catch (error) {
      showError(error);
      return;
    }

    if (!comments.length) {
      const empty = document.createElement("li");
      empty.className = "comment-empty";
      empty.textContent = "No comments yet";
      list.appendChild(empty);
      return;
    }

    comments.forEach((comment) => {
      const item = document.createElement("li");
      item.className = "comment-item";

      const meta = document.createElement("div");
      meta.className = "comment-meta";

      const time = document.createElement("time");
      time.dateTime = comment.created_at;
      time.textContent = new Date(comment.created_at).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "comment-delete";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", async () => {
        if (!confirm("Delete this comment?")) return;
        const { error } = await db
          .from("comments")
          .delete()
          .eq("id", comment.id);
        if (error) {
          showError(error);
          return;
        }
        await afterChange();
      });

      meta.append(time, deleteBtn);

      const body = document.createElement("p");
      body.className = "comment-body";
      body.textContent = comment.body;

      item.append(meta, body);
      list.appendChild(item);
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body) return;

    const { error } = await db
      .from("comments")
      .insert({ card_id: card.id, body });

    if (error) {
      showError(error);
      return;
    }
    input.value = "";
    await afterChange();
  });

  await refresh();
  return section;
}
// ---------- Card detail panel ----------

function closeCardPanel() {
  if (!cardPanel) return;
  activePanelCardId = null;
  cardPanel.hidden = true;
  if (cardPanelBackdrop) cardPanelBackdrop.hidden = true;
  cardPanelBody.textContent = "";
}

async function renderCardPanelView(card) {
  cardPanelTicket.textContent = `#${card.ticket_number}`;
  cardPanelStatus.textContent = STATUS_LABELS[card.status] || card.status;
  cardPanelBody.textContent = "";

  const titleEl = document.createElement("h3");
  titleEl.className = "panel-title";
  titleEl.textContent = card.title;
  cardPanelBody.appendChild(titleEl);

  const metaGrid = document.createElement("div");
  metaGrid.className = "panel-meta-grid";
  metaGrid.append(makeTypeBadge(card.type), makePriorityBadge(card.priority));

  const sprintEl = makeSprintChip(card.sprint_id);
  if (sprintEl) metaGrid.appendChild(sprintEl);

  const dueEl = makeDueDateBadge(card.due_date, card.status);
  if (dueEl) metaGrid.appendChild(dueEl);
  cardPanelBody.appendChild(metaGrid);

  const tagsEl = makeTagsList(card.tags);
  if (tagsEl) {
    const tagsSection = document.createElement("div");
    tagsSection.className = "panel-section";
    const tagsLabel = document.createElement("p");
    tagsLabel.className = "panel-section-title";
    tagsLabel.textContent = "Tags";
    tagsSection.append(tagsLabel, tagsEl);
    cardPanelBody.appendChild(tagsSection);
  }

  const descSection = document.createElement("div");
  descSection.className = "panel-section";
  const descLabel = document.createElement("p");
  descLabel.className = "panel-section-title";
  descLabel.textContent = "Description";
  const descText = document.createElement("p");
  descText.className = card.description
    ? "panel-description"
    : "panel-description empty";
  descText.textContent = card.description || "No description yet.";
  descSection.append(descLabel, descText);
  cardPanelBody.appendChild(descSection);

  const actions = document.createElement("div");
  actions.className = "panel-actions";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.textContent = "Edit card";
  editBtn.addEventListener("click", () => renderCardPanelEdit(card));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "delete";
  deleteBtn.textContent = "Delete";
  deleteBtn.addEventListener("click", async () => {
    const deleted = await deleteCard(card);
    if (deleted) closeCardPanel();
  });

  actions.append(editBtn, deleteBtn);
  cardPanelBody.appendChild(actions);

  const historySection = document.createElement("div");
  historySection.className = "panel-section";
  const historyLabel = document.createElement("p");
  historyLabel.className = "panel-section-title";
  historyLabel.textContent = "History";
  historySection.appendChild(historyLabel);
  cardPanelBody.appendChild(historySection);
  const historyList = await fetchCardHistoryList(card.id);
  if (activePanelCardId === card.id) {
    historySection.appendChild(historyList);
  }

  const commentsSection = await renderCommentsSection(card);
  if (activePanelCardId === card.id) {
    cardPanelBody.appendChild(commentsSection);
  }
}

function renderCardPanelEdit(card) {
  cardPanelTicket.textContent = `#${card.ticket_number}`;
  cardPanelStatus.textContent = STATUS_LABELS[card.status] || card.status;
  cardPanelBody.textContent = "";

  const form = document.createElement("form");
  form.className = "panel-edit-form";

  const titleLabel = document.createElement("label");
  titleLabel.textContent = "Title";
  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.value = card.title;
  titleInput.maxLength = 200;
  titleInput.required = true;
  titleLabel.appendChild(titleInput);

  const descLabel = document.createElement("label");
  descLabel.textContent = "Description";
  const descInput = document.createElement("textarea");
  descInput.value = card.description || "";
  descInput.rows = 5;
  descInput.maxLength = 2000;
  descInput.placeholder = "Add details about this task...";
  descLabel.appendChild(descInput);

  const row = document.createElement("div");
  row.className = "panel-row-2";

  const statusLabel = document.createElement("label");
  statusLabel.textContent = "Column";
  const statusSelect = document.createElement("select");
  STATUSES.forEach((status) => {
    const option = document.createElement("option");
    option.value = status;
    option.textContent = STATUS_LABELS[status] || status;
    statusSelect.appendChild(option);
  });

  statusSelect.value = STATUSES.includes(card.status) ? card.status : "todo";
  // Remove: statusSelect.disabled = !canMoveCard(card);
  statusLabel.appendChild(statusSelect);

  const typeLabel = document.createElement("label");
  typeLabel.textContent = "Type";
  const typeSelect = document.createElement("select");
  TICKET_TYPES.forEach((type) => {
    const option = document.createElement("option");
    option.value = type;
    option.textContent = TYPE_LABELS[type] || type;
    typeSelect.appendChild(option);
  });
  typeSelect.value = normalizeType(card.type);
  typeLabel.appendChild(typeSelect);

  row.append(statusLabel, typeLabel);

  const priorityLabel = document.createElement("label");
  priorityLabel.textContent = "Priority";
  const prioritySelect = document.createElement("select");
  PRIORITIES.forEach((level) => {
    const option = document.createElement("option");
    option.value = level;
    option.textContent = level.charAt(0).toUpperCase() + level.slice(1);
    prioritySelect.appendChild(option);
  });
  prioritySelect.value = PRIORITIES.includes(card.priority)
    ? card.priority
    : "medium";
  priorityLabel.appendChild(prioritySelect);

  const dueLabel = document.createElement("label");
  dueLabel.textContent = "Due date";
  const dueInput = document.createElement("input");
  dueInput.type = "date";
  dueInput.value = parseDateParts(card.due_date) ? card.due_date : "";
  dueLabel.appendChild(dueInput);

  const metaRow = document.createElement("div");
  metaRow.className = "panel-row-2";
  metaRow.append(priorityLabel, dueLabel);

  const sprintLabel = document.createElement("label");
  sprintLabel.textContent = "Sprint";
  const sprintSelect = document.createElement("select");
  sprintSelect.appendChild(makeOption("", "No sprint"));
  sprintsCache.forEach((sprint) => {
    sprintSelect.appendChild(makeSprintOption(sprint));
  });
  sprintSelect.value = getSprint(card.sprint_id) ? card.sprint_id : "";
  sprintLabel.appendChild(sprintSelect);

  const tagsLabel = document.createElement("label");
  tagsLabel.textContent = "Tags (comma separated)";
  const tagsInput = document.createElement("input");
  tagsInput.type = "text";
  tagsInput.value = Array.isArray(card.tags) ? card.tags.join(", ") : "";
  tagsInput.placeholder = "e.g. design, urgent, backend";
  tagsLabel.appendChild(tagsInput);

  const actions = document.createElement("div");
  actions.className = "panel-actions";

  const saveBtn = document.createElement("button");
  saveBtn.type = "submit";
  saveBtn.textContent = "Save changes";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "secondary";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", () => renderCardPanelView(card));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "delete";
  deleteBtn.textContent = "Delete";
  deleteBtn.addEventListener("click", async () => {
    const deleted = await deleteCard(card);
    if (deleted) closeCardPanel();
  });

  actions.append(saveBtn, cancelBtn, deleteBtn);
  form.append(
    titleLabel,
    descLabel,
    row,
    metaRow,
    sprintLabel,
    tagsLabel,
    actions,
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const title = titleInput.value.trim();
    if (!title) return;

    const targetStatus = statusSelect.value;
    const newSprintId = sprintSelect.value || null;

    if (newSprintId !== (card.sprint_id || null)) {
      const sprintReason = addBlockReason(newSprintId, targetStatus);
      if (sprintReason) {
        showError({ message: sprintReason });
        return;
      }
    }

    const moveReason = moveBlockReason(card, targetStatus);
    if (moveReason) {
      showError({ message: moveReason });
      return;
    }

    const updates = {
      title,
      description: descInput.value.trim() || null,
      type: typeSelect.value,
      priority: prioritySelect.value,
      due_date: dueInput.value || null,
      sprint_id: newSprintId,
      tags: parseTags(tagsInput.value),
    };

    if (targetStatus !== card.status) {
      updates.status = targetStatus;
      updates.position = await nextPosition(targetStatus);
    }

    const { data: updated, error } = await db
      .from("cards")
      .update(updates)
      .eq("id", card.id)
      .select()
      .single();

    if (error) {
      showError(error);
      return;
    }

    await loadCards();
    if (activePanelCardId === card.id) {
      await renderCardPanelView(updated);
    }
  });

  cardPanelBody.appendChild(form);
  titleInput.focus();
}

function openCardPanel(card, startInEdit = false) {
  if (!cardPanel) return;
  closeAllCardMenus();
  activePanelCardId = card.id;
  cardPanel.hidden = false;
  if (cardPanelBackdrop) cardPanelBackdrop.hidden = false;

  if (startInEdit) {
    renderCardPanelEdit(card);
  } else {
    renderCardPanelView(card);
  }
}

closeCardPanelBtn?.addEventListener("click", closeCardPanel);
cardPanelBackdrop?.addEventListener("click", closeCardPanel);

async function loadBoards(selectId) {
  const { data, error } = await db
    .from("boards")
    .select("*")
    .order("created_at");

  if (error) {
    showError(error);
    return;
  }

  let boards = data;

  if (boards.length === 0) {
    const { data: created, error: createError } = await db
      .from("boards")
      .insert({ name: "My board" })
      .select()
      .single();

    if (createError) {
      showError(createError);
      return;
    }
    boards = [created];
  }

  boardsCache = boards;
  const wanted = selectId || localStorage.getItem("Kanban-board");
  currentBoardId = boards.some((board) => board.id === wanted)
    ? wanted
    : boards[0].id;
  localStorage.setItem("Kanban-board", currentBoardId);
  currentSprintFilter = loadSavedSprintFilter() || SPRINT_FILTER_ALL;
  renderBoardList();
  updateBoardHeading([]);
  await loadSprints();
}

document.getElementById("new-board")?.addEventListener("click", async () => {
  const name = prompt("Name for the new board?");
  if (!name || !name.trim()) return;

  const { data, error } = await db
    .from("boards")
    .insert({ name: name.trim() })
    .select()
    .single();

  if (error) {
    showError(error);
    return;
  }
  closeCardPanel();
  await loadBoards(data.id);
  await loadCards();
  if (trashDrawer && !trashDrawer.hidden) await loadTrash();
  if (isMobileViewport()) setSidebarOpen(false);
});

document.getElementById("rename-board")?.addEventListener("click", async () => {
  const current = getCurrentBoard();
  if (!current) return;

  const name = prompt("New name for this board?", current.name);
  if (!name || !name.trim() || name.trim() === current.name) return;

  const { error } = await db
    .from("boards")
    .update({ name: name.trim() })
    .eq("id", currentBoardId);

  if (error) {
    showError(error);
    return;
  }
  await loadBoards(currentBoardId);
  await loadCards();
});

document.getElementById("delete-board")?.addEventListener("click", async () => {
  if (boardsCache.length <= 1) {
    boardError.textContent = "You need at least one board.";
    return;
  }

  const current = getCurrentBoard();
  const name = current ? current.name : "this board";
  if (!confirm(`Delete "${name}" and all its cards? This can't be undone.`))
    return;

  const { error } = await db.from("boards").delete().eq("id", currentBoardId);

  if (error) {
    showError(error);
    return;
  }
  closeCardPanel();
  await loadBoards();
  await loadCards();
  if (trashDrawer && !trashDrawer.hidden) await loadTrash();
});

// ---------- Showing cards ----------

function makeButton(label, ariaLabel, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick(event);
  });
  return button;
}

function makeTypeBadge(type) {
  const value = normalizeType(type);
  const badge = document.createElement("span");
  badge.className = `type-badge type-${value}`;
  badge.textContent = TYPE_LABELS[value] || value;
  badge.setAttribute("aria-label", `Type: ${TYPE_LABELS[value] || value}`);
  return badge;
}

function makePriorityBadge(priority) {
  const value = PRIORITIES.includes(priority) ? priority : "medium";
  const badge = document.createElement("span");
  badge.className = `priority-badge priority-${value}`;
  badge.textContent = value;
  badge.setAttribute("aria-label", `Priority: ${value}`);
  return badge;
}

function makeSprintChip(sprintId) {
  const sprint = getSprint(sprintId);
  if (!sprint) return null;

  const chip = document.createElement("span");
  chip.className = "sprint-chip";
  chip.textContent = sprint.name;
  chip.title = `Sprint: ${sprint.name}`;
  chip.setAttribute("aria-label", `Sprint: ${sprint.name}`);
  return chip;
}

function parseDateParts(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function isDueOverdue(dueDate, status) {
  if (status === "done" || status === "deleted") return false;
  const parts = parseDateParts(dueDate);
  if (!parts) return false;

  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dueUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
  return dueUtc < todayUtc;
}

function cardAgeDays(card) {
  if (!card.created_at) return null;
  const created = new Date(card.created_at).getTime();
  if (Number.isNaN(created)) return null;
  return Math.max(0, Math.floor((Date.now() - created) / DAY_MS));
}

function makeAgeBadge(card) {
  const days = cardAgeDays(card);
  if (days === null) return null;

  let tier = "fresh";
  if (days >= AGE_OLD_DAYS) tier = "old";
  else if (days >= AGE_STALE_DAYS) tier = "stale";

  const el = document.createElement("span");
  el.className = `age-badge age-${tier}`;
  el.textContent = days === 0 ? "Today" : `${days}d old`;
  el.title = `Created ${new Date(card.created_at).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
  el.setAttribute(
    "aria-label",
    `Created ${days} ${days === 1 ? "day" : "days"} ago`,
  );
  return el;
}

function makeDueDateBadge(dueDate, status) {
  const parts = parseDateParts(dueDate);
  if (!parts) return null;

  const overdue = isDueOverdue(dueDate, status);
  const formatted = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day),
  ).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  const el = document.createElement("time");
  el.className = overdue ? "due-date overdue" : "due-date";
  el.dateTime = dueDate;
  el.textContent = overdue ? `Overdue · ${formatted}` : `Due ${formatted}`;
  return el;
}

function parseTags(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || "").split(",");
  const seen = new Set();
  const tags = [];
  for (const part of parts) {
    const clean = String(part).trim().toLowerCase().slice(0, 24);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    tags.push(clean);
  }
  return tags;
}

function tagColorIndex(tag) {
  let hash = 0;
  for (let i = 0; i < tag.length; i += 1) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  return hash % TAG_COLOR_COUNT;
}

function makeTagsList(rawTags) {
  const tags = parseTags(rawTags);
  if (!tags.length) return null;

  const wrap = document.createElement("div");
  wrap.className = "tags";
  tags.forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = `tag-chip tag-color-${tagColorIndex(tag)}`;
    chip.textContent = tag;
    wrap.appendChild(chip);
  });
  return wrap;
}

function closeAllCardMenus() {
  document.querySelectorAll(".card-menu-dropdown").forEach((dropdown) => {
    dropdown.hidden = true;
  });
  document.querySelectorAll(".card-menu-toggle").forEach((toggle) => {
    toggle.setAttribute("aria-expanded", "false");
  });
}

document.addEventListener("click", (event) => {
  if (!event.target.closest(".card-menu")) {
    closeAllCardMenus();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeAllCardMenus();
    if (cardPanel && !cardPanel.hidden) {
      closeCardPanel();
      return;
    }
    if (isMobileViewport() && boardSidebar?.classList.contains("is-open")) {
      setSidebarOpen(false);
    }
  }
});
function addCardToDom(card) {
  const el = document.createElement("div");
  el.className = "card";
  el.dataset.id = card.id;
  el.draggable = true;

  el.addEventListener("click", (event) => {
    if (event.target.closest("button, .card-menu, .edit-form, .history"))
      return;
    openCardPanel(card);
  });

  el.addEventListener("dragstart", (event) => {
    closeAllCardMenus();
    draggingCardId = card.id;
    event.dataTransfer.setData("text/plain", card.id);
    el.classList.add("dragging");
  });

  el.addEventListener("dragend", () => {
    draggingCardId = null;
    el.classList.remove("dragging");
  });

  const meta = document.createElement("div");
  meta.className = "card-meta";

  const metaLeft = document.createElement("div");
  metaLeft.className = "card-meta-left";

  const ticket = document.createElement("p");
  ticket.className = "ticket";
  ticket.textContent = `#${card.ticket_number}`;

  metaLeft.append(ticket, makeTypeBadge(card.type));
  const ageBadge = makeAgeBadge(card);
  if (ageBadge) metaLeft.appendChild(ageBadge);
  const sprintChip = makeSprintChip(card.sprint_id);
  if (sprintChip) metaLeft.appendChild(sprintChip);

  meta.append(metaLeft, makePriorityBadge(card.priority));
  el.appendChild(meta);

  const title = document.createElement("p");
  title.textContent = card.title;
  el.appendChild(title);

  if (card.description) {
    const description = document.createElement("p");
    description.className = "description";
    description.textContent = card.description;
    el.appendChild(description);
  }

  const dueEl = makeDueDateBadge(card.due_date, card.status);
  if (dueEl) el.appendChild(dueEl);

  const tagsEl = makeTagsList(card.tags);
  if (tagsEl) el.appendChild(tagsEl);

  el.appendChild(makeCommentCount(card.id));

  const actions = document.createElement("div");
  actions.className = "actions";

  const position = STATUSES.indexOf(card.status);

  if (canMoveCard(card)) {
    if (position > 0) {
      actions.appendChild(
        makeButton("◀", "Move back", () =>
          moveCard(card.id, STATUSES[position - 1]),
        ),
      );
    }
    if (position !== -1 && position < STATUSES.length - 1) {
      actions.appendChild(
        makeButton("▶", "Move forward", () =>
          moveCard(card.id, STATUSES[position + 1]),
        ),
      );
    }
  }
  actions.appendChild(
    makeButton("History", "Show history", () => toggleHistory(card, el)),
  );

  const menu = document.createElement("div");
  menu.className = "card-menu";

  const menuToggle = document.createElement("button");
  menuToggle.type = "button";
  menuToggle.className = "card-menu-toggle";
  menuToggle.textContent = "⋯";
  menuToggle.setAttribute("aria-label", "Card actions");
  menuToggle.setAttribute("aria-expanded", "false");

  const dropdown = document.createElement("div");
  dropdown.className = "card-menu-dropdown";
  dropdown.hidden = true;

  const editButton = makeButton("Edit", "Edit card", () => {
    closeAllCardMenus();
    openCardPanel(card, true);
  });

  const deleteButton = makeButton("Delete", "Delete card", () => {
    closeAllCardMenus();
    deleteCard(card);
  });
  deleteButton.classList.add("delete");

  dropdown.append(editButton, deleteButton);
  menu.append(menuToggle, dropdown);

  menuToggle.addEventListener("click", (event) => {
    event.stopPropagation();
    const opening = dropdown.hidden;
    closeAllCardMenus();
    dropdown.hidden = !opening;
    menuToggle.setAttribute("aria-expanded", String(opening));
  });

  actions.appendChild(menu);
  el.appendChild(actions);

  const column = document.querySelector(
    `.column[data-status="${card.status}"] .cards`,
  );
  if (column) {
    column.appendChild(el);
  }
}

async function loadCards() {
  const { data, error } = await db
    .from("cards")
    .select("*")
    .eq("board_id", currentBoardId)
    .neq("status", "deleted")
    .order("position")
    .order("created_at");

  if (error) {
    showError(error);
    return;
  }

  showError(null);
  loadedCards = data;
  await refreshCommentCounts(data.map((card) => card.id));

  document.querySelectorAll(".cards").forEach((column) => {
    column.textContent = "";
  });

  data.forEach(addCardToDom);
  applySearchFilter();
  await refreshTrashCount();
}

// ---------- Trash drawer ----------

async function loadTrash() {
  const { data, error } = await db
    .from("cards")
    .select("*")
    .eq("board_id", currentBoardId)
    .eq("status", "deleted")
    .order("position", { ascending: false });

  if (error) {
    showError(error);
    return;
  }

  trashList.textContent = "";
  if (!data.length) {
    const empty = document.createElement("p");
    empty.className = "trash-empty";
    empty.textContent = "No deleted cards on this board.";
    trashList.appendChild(empty);
    return;
  }

  data.forEach((card) => {
    const item = document.createElement("div");
    item.className = "card";

    const meta = document.createElement("div");
    meta.className = "card-meta";

    const metaLeft = document.createElement("div");
    metaLeft.className = "card-meta-left";

    const ticket = document.createElement("p");
    ticket.className = "ticket";
    ticket.textContent = `#${card.ticket_number}`;
    metaLeft.append(ticket, makeTypeBadge(card.type));
    meta.append(metaLeft, makePriorityBadge(card.priority));

    const title = document.createElement("p");
    title.textContent = card.title;

    const dueEl = makeDueDateBadge(card.due_date, card.status);
    const tagsEl = makeTagsList(card.tags);

    const actions = document.createElement("div");
    actions.className = "actions";
    actions.appendChild(
      makeButton("Restore", "Restore card", () =>
        restoreCard(card.id, "backlog"),
      ),
    );

    const purgeBtn = makeButton(
      "Delete forever",
      "Permanently delete card",
      () => purgeCard(card.id),
    );
    purgeBtn.classList.add("delete");
    actions.appendChild(purgeBtn);

    item.append(meta, title);
    if (dueEl) item.appendChild(dueEl);
    if (tagsEl) item.appendChild(tagsEl);
    item.appendChild(actions);
    trashList.appendChild(item);
  });
}

async function restoreCard(id, targetStatus = "backlog") {
  const position = await nextPosition(targetStatus);
  const { error } = await db
    .from("cards")
    .update({ status: targetStatus, position })
    .eq("id", id);

  if (error) {
    showError(error);
    return;
  }
  await Promise.all([loadCards(), loadTrash()]);
}

async function purgeCard(id) {
  if (!confirm("Permanently delete this card? This can't be undone.")) return;
  const { error } = await db.from("cards").delete().eq("id", id);
  if (error) {
    showError(error);
    return;
  }
  await Promise.all([loadTrash(), refreshTrashCount()]);
}

trashToggle?.addEventListener("click", async () => {
  const opening = trashDrawer.hidden;
  trashDrawer.hidden = !opening;
  trashToggle.setAttribute("aria-expanded", String(opening));
  if (opening) await loadTrash();
});

document.getElementById("close-trash")?.addEventListener("click", () => {
  trashDrawer.hidden = true;
  trashToggle.setAttribute("aria-expanded", "false");
});

// ---------- Adding, editing, moving, deleting ----------

async function nextPosition(status) {
  const { data, error } = await db
    .from("cards")
    .select("position")
    .eq("board_id", currentBoardId)
    .eq("status", status)
    .order("position", { ascending: false })
    .limit(1);

  if (error || data.length === 0) return 0;
  return data[0].position + 1;
}

document
  .getElementById("add-form")
  ?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const input = document.getElementById("new-title");
    const typeSelect = document.getElementById("new-type");
    const title = input.value.trim();
    if (!title) return;

    const type = normalizeType(typeSelect?.value);
    const sprintId = addSprintSelect.value || null;
    const status = sprintId ? "todo" : "backlog";

    const reason = addBlockReason(sprintId, status);
    if (reason) {
      showError({ message: reason });
      return;
    }

    const position = await nextPosition(status);
    const { error } = await db.from("cards").insert({
      title,
      type,
      status,
      position,
      board_id: currentBoardId,
      sprint_id: sprintId,
    });

    if (error) {
      showError(error);
      return;
    }

    input.value = "";
    loadCards();
  });

function openInlineAdd(column, status) {
  const container = column.querySelector(".cards");
  const existing = container.querySelector(".inline-add-form input");
  if (existing) {
    existing.focus();
    return;
  }

  const reason = addBlockReason(defaultSprintIdForNewCard(), status);
  if (reason) {
    showError({ message: reason });
    return;
  }

  const label = STATUS_LABELS[status] || status;
  const form = document.createElement("form");
  form.className = "inline-add-form";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = `Add to ${label}...`;
  input.maxLength = 200;
  input.required = true;
  input.setAttribute("aria-label", `New card in ${label}`);

  const typeSelect = document.createElement("select");
  typeSelect.setAttribute("aria-label", "Ticket type");
  TICKET_TYPES.forEach((type) => {
    const option = document.createElement("option");
    option.value = type;
    option.textContent = TYPE_LABELS[type] || type;
    typeSelect.appendChild(option);
  });

  const actions = document.createElement("div");
  actions.className = "actions";

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.textContent = "Add";

  const cancelBtn = makeButton("Cancel", "Cancel adding card", () =>
    form.remove(),
  );

  actions.appendChild(submitBtn);
  actions.appendChild(cancelBtn);
  form.append(input, typeSelect, actions);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;

    const sprintId = defaultSprintIdForNewCard();
    const submitReason = addBlockReason(sprintId, status);
    if (submitReason) {
      showError({ message: submitReason });
      return;
    }

    const type = normalizeType(typeSelect.value);
    const position = await nextPosition(status);
    const { error } = await db.from("cards").insert({
      title,
      type,
      status,
      position,
      board_id: currentBoardId,
      sprint_id: sprintId,
    });

    if (error) {
      showError(error);
      return;
    }
    await loadCards();
  });

  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape") form.remove();
  });

  container.prepend(form);
  input.focus();
}

document.querySelectorAll(".column").forEach((column) => {
  const addBtn = column.querySelector(".column-add");
  if (addBtn) {
    addBtn.addEventListener("click", () =>
      openInlineAdd(column, column.dataset.status),
    );
  }
});

async function moveCard(id, status) {
  const card = getCardById(id);
  const reason = card ? moveBlockReason(card, status) : null;
  if (reason) {
    showError({ message: reason });
    return;
  }

  const position = await nextPosition(status);
  const { error } = await db
    .from("cards")
    .update({ status, position })
    .eq("id", id);

  if (error) {
    showError(error);
    return;
  }
  loadCards();
}

async function deleteCard(card) {
  if (!confirm(`Move "${card.title}" to Trash?`)) return false;

  const position = await nextPosition("deleted");
  const { error } = await db
    .from("cards")
    .update({ status: "deleted", position })
    .eq("id", card.id);

  if (error) {
    showError(error);
    return false;
  }
  await loadCards();
  if (trashDrawer && !trashDrawer.hidden) await loadTrash();
  return true;
}

// ---------- Drag and drop ----------

const dropLine = document.createElement("div");
dropLine.className = "drop-line";

function getCardAfter(container, y) {
  const cards = [
    ...container.querySelectorAll(".card:not(.dragging):not([hidden])"),
  ];
  return (
    cards.find((card) => {
      const box = card.getBoundingClientRect();
      return y < box.top + box.height / 2;
    }) || null
  );
}

function canDropOnColumn(column) {
  const card = getCardById(draggingCardId);
  if (!card) return false;
  return !moveBlockReason(card, column.dataset.status);
}

async function placeCard(id, status, orderedIds) {
  const updates = orderedIds.map((cardId, index) => {
    const changes = { position: index };
    if (String(cardId) === String(id)) changes.status = status;
    return db.from("cards").update(changes).eq("id", cardId);
  });

  const results = await Promise.all(updates);
  const failed = results.find((result) => result.error);
  if (failed) showError(failed.error);

  loadCards();
}

document.querySelectorAll(".column").forEach((column) => {
  const container = column.querySelector(".cards");

  column.addEventListener("dragover", (event) => {
    if (!canDropOnColumn(column)) return;
    event.preventDefault();
    column.classList.add("over");
    const after = getCardAfter(container, event.clientY);
    container.insertBefore(dropLine, after);
  });

  column.addEventListener("dragleave", (event) => {
    if (!column.contains(event.relatedTarget)) {
      column.classList.remove("over");
      dropLine.remove();
    }
  });

  column.addEventListener("drop", (event) => {
    event.preventDefault();
    column.classList.remove("over");

    const id = event.dataTransfer.getData("text/plain");
    if (!id) return;

    const card = getCardById(id);
    const reason = card ? moveBlockReason(card, column.dataset.status) : null;
    if (reason) {
      dropLine.remove();
      showError({ message: reason });
      return;
    }

    const after = getCardAfter(container, event.clientY);
    const visibleIds = [
      ...container.querySelectorAll(".card:not(.dragging):not([hidden])"),
    ].map((card) => card.dataset.id);
    const hiddenIds = [...container.querySelectorAll(".card[hidden]")].map(
      (card) => card.dataset.id,
    );

    const index = after
      ? visibleIds.indexOf(after.dataset.id)
      : visibleIds.length;
    visibleIds.splice(index, 0, id);

    dropLine.remove();
    placeCard(id, column.dataset.status, [...visibleIds, ...hiddenIds]);
  });
});

// ---------- Sign out and start-up ----------

document.getElementById("signout")?.addEventListener("click", async () => {
  await db.auth.signOut();
  window.location.href = "login.html";
});

async function start() {
  const { data, error } = await db.auth.getSession();

  if (error || !data?.session) {
    window.location.href = "login.html";
    return;
  }

  boardView.hidden = false;
  syncSidebarForViewport();
  await loadBoards();
  await loadCards();
  syncStickyOffsets();
}

start();