const STATUSES = ['backlog', 'todo', 'doing', 'review', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];
const TAG_COLOR_COUNT = 6;
const MOBILE_BREAKPOINT = 820;

const boardView = document.getElementById('board-view');
const boardList = document.getElementById('board-list');
const boardSidebar = document.getElementById('board-sidebar');
const boardsToggle = document.getElementById('boards-toggle');
const closeSidebarBtn = document.getElementById('close-sidebar');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');

const boardError = document.getElementById('board-error');
const boardTitleEl = document.getElementById('board-title');
const boardSummaryEl = document.getElementById('board-summary');

const searchInput = document.getElementById('card-search');
const clearSearchBtn = document.getElementById('clear-search');

const trashToggle = document.getElementById('trash-toggle');
const trashDrawer = document.getElementById('trash-drawer');
const trashList = document.getElementById('trash-list');

let boardsCache = [];
let currentBoardId = null;
let loadedCards = [];
let searchQuery = '';

function showError(error) {
    boardError.textContent = error ? error.message : '';
}

function isMobileViewport() {
    return window.innerWidth <= MOBILE_BREAKPOINT;
}

function setSidebarOpen(open) {
    if (!boardSidebar) return;

    if (isMobileViewport()) {
        boardSidebar.classList.remove('is-collapsed');
        boardSidebar.classList.toggle('is-open', open);
        if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
    } else {
        boardSidebar.classList.remove('is-open');
        boardSidebar.classList.toggle('is-collapsed', !open);
        if (sidebarBackdrop) sidebarBackdrop.hidden = true;
    }

    boardsToggle?.setAttribute('aria-expanded', String(open));
}

function syncSidebarForViewport() {
    if (!boardSidebar) return;
    if (isMobileViewport()) {
        const wasOpen = boardSidebar.classList.contains('is-open');
        setSidebarOpen(wasOpen);
    } else {
        const wasCollapsed = boardSidebar.classList.contains('is-collapsed');
        setSidebarOpen(!wasCollapsed);
    }
}

boardsToggle?.addEventListener('click', () => {
    const isOpen = isMobileViewport()
        ? boardSidebar.classList.contains('is-open')
        : !boardSidebar.classList.contains('is-collapsed');
    setSidebarOpen(!isOpen);
});

closeSidebarBtn?.addEventListener('click', () => setSidebarOpen(false));
sidebarBackdrop?.addEventListener('click', () => setSidebarOpen(false));
window.addEventListener('resize', syncSidebarForViewport);

// ---------- Boards ----------
const STATUS_LABELS = {
    backlog: 'Backlog',
    todo: 'To do',
    doing: 'Doing',
    review: 'Review',
    done: 'Done',
    deleted: 'Deleted',
};

function getCurrentBoard() {
    return boardsCache.find((board) => board.id === currentBoardId) || null;
}

function renderBoardList() {
    if (!boardList) return;
    boardList.textContent = '';

    boardsCache.forEach((board) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'board-item';
        btn.textContent = board.name;
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(board.id === currentBoardId));

        btn.addEventListener('click', async () => {
            if (board.id === currentBoardId) {
                if (isMobileViewport()) setSidebarOpen(false);
                return;
            }
            currentBoardId = board.id;
            localStorage.setItem('Kanban-board', currentBoardId);
            renderBoardList();
            updateBoardHeading([]);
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
    const title = (card.title || '').toLowerCase();
    const description = (card.description || '').toLowerCase();
    const tags = Array.isArray(card.tags) ? card.tags.join(' ').toLowerCase() : '';
    return title.includes(query) || description.includes(query) || tags.includes(query);
}

function updateBoardHeading(cards = loadedCards) {
    const current = getCurrentBoard();
    const boardName = current ? current.name : 'Board';
    if (boardTitleEl) {
        boardTitleEl.textContent = boardName;
    }

    const totalCompleted = cards.filter((card) => card.status === 'done').length;
    const totalActive = cards.filter((card) => card.status !== 'done' && card.status !== 'deleted').length;
    const activeWord = totalActive === 1 ? 'active task' : 'active tasks';

    if (!boardSummaryEl) return;

    if (searchQuery) {
        const matched = cards.filter((card) => cardMatchesQuery(card, searchQuery)).length;
        const matchWord = matched === 1 ? 'match' : 'matches';
        boardSummaryEl.textContent = `${matched} ${matchWord} · ${totalActive} ${activeWord} and ${totalCompleted} completed`;
    } else {
        boardSummaryEl.textContent = `${totalActive} ${activeWord} and ${totalCompleted} completed`;
    }
}

function updateColumnCounts() {
    document.querySelectorAll('.column').forEach((column) => {
        const count = column.querySelectorAll('.cards .card:not([hidden])').length;
        const badge = column.querySelector('.count');
        if (!badge) return;
        badge.textContent = String(count);
        badge.setAttribute('aria-label', `${count} ${count === 1 ? 'card' : 'cards'}`);
    });
}

function applySearchFilter() {
    const query = searchQuery.trim().toLowerCase();
    searchQuery = query;

    if (clearSearchBtn) {
        clearSearchBtn.hidden = !query;
    }

    const cardById = new Map(loadedCards.map((card) => [String(card.id), card]));

    document.querySelectorAll('.column .cards .card').forEach((el) => {
        const card = cardById.get(el.dataset.id);
        const matches = card ? cardMatchesQuery(card, query) : true;
        el.hidden = !matches;
        if (!matches) {
            el.draggable = false;
        } else if (!el.querySelector('.edit-form')) {
            el.draggable = true;
        }
    });

    updateColumnCounts();
    updateBoardHeading(loadedCards);
}

searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    applySearchFilter();
});

clearSearchBtn?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    searchQuery = '';
    applySearchFilter();
    searchInput?.focus();
});

async function refreshTrashCount() {
    if (!currentBoardId || !trashToggle) return;
    const { count, error } = await db
        .from('cards')
        .select('id', { count: 'exact', head: true })
        .eq('board_id', currentBoardId)
        .eq('status', 'deleted');

    if (error) return;
    trashToggle.textContent = `Trash (${count ?? 0})`;
}

async function toggleHistory(card, cardEl) {
    const existing = cardEl.querySelector('.history');
    if (existing) {
        existing.remove();
        return;
    }

    const panel = document.createElement('ul');
    panel.className = 'history';
    cardEl.appendChild(panel);

    const { data, error } = await db
        .from('card_events')
        .select('*')
        .eq('card_id', card.id)
        .order('moved_at');

    if (error) {
        showError(error);
        panel.remove();
        return;
    }

    if (data.length === 0) {
        const empty = document.createElement('li');
        empty.textContent = 'No history yet';
        panel.appendChild(empty);
        return;
    }

    data.forEach((event) => {
        const to = STATUS_LABELS[event.to_status] || event.to_status;
        const from = event.from_status ? (STATUS_LABELS[event.from_status] || event.from_status) : null;

        const item = document.createElement('li');
        item.textContent = from ? `${from} → ${to} ` : `Created in ${to} `;

        const time = document.createElement('time');
        time.dateTime = event.moved_at;
        time.textContent = new Date(event.moved_at).toLocaleString('en-GB', {
            dateStyle: 'medium',
            timeStyle: 'short',
        });

        item.appendChild(time);
        panel.appendChild(item);
    });
}

async function loadBoards(selectId) {
    const { data, error } = await db.from('boards').select('*').order('created_at');

    if (error) {
        showError(error);
        return;
    }

    let boards = data;

    if (boards.length === 0) {
        const { data: created, error: createError } = await db
            .from('boards')
            .insert({ name: 'My board' })
            .select()
            .single();

        if (createError) {
            showError(createError);
            return;
        }
        boards = [created];
    }

    boardsCache = boards;
    const wanted = selectId || localStorage.getItem('Kanban-board');
    currentBoardId = boards.some((board) => board.id === wanted) ? wanted : boards[0].id;
    localStorage.setItem('Kanban-board', currentBoardId);

    renderBoardList();
    updateBoardHeading([]);
}

document.getElementById('new-board').addEventListener('click', async () => {
    const name = prompt('Name for the new board?');
    if (!name || !name.trim()) return;

    const { data, error } = await db.from('boards').insert({ name: name.trim() }).select().single();

    if (error) {
        showError(error);
        return;
    }
    await loadBoards(data.id);
    await loadCards();
    if (trashDrawer && !trashDrawer.hidden) await loadTrash();
    if (isMobileViewport()) setSidebarOpen(false);
});

document.getElementById('rename-board').addEventListener('click', async () => {
    const current = getCurrentBoard();
    if (!current) return;

    const name = prompt('New name for this board?', current.name);
    if (!name || !name.trim() || name.trim() === current.name) return;

    const { error } = await db.from('boards').update({ name: name.trim() }).eq('id', currentBoardId);

    if (error) {
        showError(error);
        return;
    }
    await loadBoards(currentBoardId);
    await loadCards();
});

document.getElementById('delete-board').addEventListener('click', async () => {
    if (boardsCache.length <= 1) {
        boardError.textContent = 'You need at least one board.';
        return;
    }

    const current = getCurrentBoard();
    const name = current ? current.name : 'this board';
    if (!confirm(`Delete "${name}" and all its cards? This can't be undone.`)) return;

    const { error } = await db.from('boards').delete().eq('id', currentBoardId);

    if (error) {
        showError(error);
        return;
    }
    await loadBoards();
    await loadCards();
    if (trashDrawer && !trashDrawer.hidden) await loadTrash();
});

// ---------- Showing cards ----------

function makeButton(label, ariaLabel, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-label', ariaLabel);
    button.addEventListener('click', onClick);
    return button;
}

function makePriorityBadge(priority) {
    const value = PRIORITIES.includes(priority) ? priority : 'medium';
    const badge = document.createElement('span');
    badge.className = `priority-badge priority-${value}`;
    badge.textContent = value;
    badge.setAttribute('aria-label', `Priority: ${value}`);
    return badge;
}

function parseDateParts(isoDate) {
    if (!isoDate || typeof isoDate !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
    if (!match) return null;
    return {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
    };
}

function isDueOverdue(dueDate, status) {
    if (status === 'done' || status === 'deleted') return false;
    const parts = parseDateParts(dueDate);
    if (!parts) return false;

    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const dueUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
    return dueUtc < todayUtc;
}

function makeDueDateBadge(dueDate, status) {
    const parts = parseDateParts(dueDate);
    if (!parts) return null;

    const overdue = isDueOverdue(dueDate, status);
    const formatted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });

    const el = document.createElement('time');
    el.className = overdue ? 'due-date overdue' : 'due-date';
    el.dateTime = dueDate;
    el.textContent = overdue ? `Overdue · ${formatted}` : `Due ${formatted}`;
    return el;
}

function parseTags(raw) {
    const parts = Array.isArray(raw) ? raw : String(raw || '').split(',');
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

    const wrap = document.createElement('div');
    wrap.className = 'tags';
    tags.forEach((tag) => {
        const chip = document.createElement('span');
        chip.className = `tag-chip tag-color-${tagColorIndex(tag)}`;
        chip.textContent = tag;
        wrap.appendChild(chip);
    });
    return wrap;
}

function closeAllCardMenus() {
    document.querySelectorAll('.card-menu-dropdown').forEach((dropdown) => {
        dropdown.hidden = true;
    });
    document.querySelectorAll('.card-menu-toggle').forEach((toggle) => {
        toggle.setAttribute('aria-expanded', 'false');
    });
}

document.addEventListener('click', (event) => {
    if (!event.target.closest('.card-menu')) {
        closeAllCardMenus();
    }
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        closeAllCardMenus();
        if (isMobileViewport() && boardSidebar?.classList.contains('is-open')) {
            setSidebarOpen(false);
        }
    }
});

function addCardToDom(card) {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.id = card.id;
    el.draggable = true;

    el.addEventListener('dragstart', (event) => {
        closeAllCardMenus();
        event.dataTransfer.setData('text/plain', card.id);
        el.classList.add('dragging');
    });

    el.addEventListener('dragend', () => {
        el.classList.remove('dragging');
    });

    const meta = document.createElement('div');
    meta.className = 'card-meta';

    const ticket = document.createElement('p');
    ticket.className = 'ticket';
    ticket.textContent = `#${card.ticket_number}`;

    meta.append(ticket, makePriorityBadge(card.priority));
    el.appendChild(meta);

    const title = document.createElement('p');
    title.textContent = card.title;
    el.appendChild(title);

    if (card.description) {
        const description = document.createElement('p');
        description.className = 'description';
        description.textContent = card.description;
        el.appendChild(description);
    }

    const dueEl = makeDueDateBadge(card.due_date, card.status);
    if (dueEl) el.appendChild(dueEl);

    const tagsEl = makeTagsList(card.tags);
    if (tagsEl) el.appendChild(tagsEl);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const position = STATUSES.indexOf(card.status);

    if (position > 0) {
        actions.appendChild(makeButton('◀', 'Move back', () => moveCard(card.id, STATUSES[position - 1])));
    }
    if (position !== -1 && position < STATUSES.length - 1) {
        actions.appendChild(makeButton('▶', 'Move forward', () => moveCard(card.id, STATUSES[position + 1])));
    }
    actions.appendChild(makeButton('History', 'Show history', () => toggleHistory(card, el)));

    const menu = document.createElement('div');
    menu.className = 'card-menu';

    const menuToggle = document.createElement('button');
    menuToggle.type = 'button';
    menuToggle.className = 'card-menu-toggle';
    menuToggle.textContent = '⋯';
    menuToggle.setAttribute('aria-label', 'Card actions');
    menuToggle.setAttribute('aria-expanded', 'false');

    const dropdown = document.createElement('div');
    dropdown.className = 'card-menu-dropdown';
    dropdown.hidden = true;

    const editButton = makeButton('Edit', 'Edit card', () => {
        closeAllCardMenus();
        startEdit(card, el);
    });

    const deleteButton = makeButton('Delete', 'Delete card', () => {
        closeAllCardMenus();
        deleteCard(card);
    });
    deleteButton.classList.add('delete');

    dropdown.append(editButton, deleteButton);
    menu.append(menuToggle, dropdown);

    menuToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        const opening = dropdown.hidden;
        closeAllCardMenus();
        dropdown.hidden = !opening;
        menuToggle.setAttribute('aria-expanded', String(opening));
    });

    actions.appendChild(menu);
    el.appendChild(actions);

    const column = document.querySelector(`.column[data-status="${card.status}"] .cards`);
    if (column) {
        column.appendChild(el);
    }
}

async function loadCards() {
    const { data, error } = await db
        .from('cards')
        .select('*')
        .eq('board_id', currentBoardId)
        .neq('status', 'deleted')
        .order('position')
        .order('created_at');

    if (error) {
        showError(error);
        return;
    }

    showError(null);
    loadedCards = data;

    document.querySelectorAll('.cards').forEach((column) => {
        column.textContent = '';
    });

    data.forEach(addCardToDom);
    applySearchFilter();
    await refreshTrashCount();
}

// ---------- Trash drawer ----------

async function loadTrash() {
    const { data, error } = await db
        .from('cards')
        .select('*')
        .eq('board_id', currentBoardId)
        .eq('status', 'deleted')
        .order('position', { ascending: false });

    if (error) {
        showError(error);
        return;
    }

    trashList.textContent = '';
    if (!data.length) {
        const empty = document.createElement('p');
        empty.className = 'trash-empty';
        empty.textContent = 'No deleted cards on this board.';
        trashList.appendChild(empty);
        return;
    }

    data.forEach((card) => {
        const item = document.createElement('div');
        item.className = 'card';

        const meta = document.createElement('div');
        meta.className = 'card-meta';

        const ticket = document.createElement('p');
        ticket.className = 'ticket';
        ticket.textContent = `#${card.ticket_number}`;
        meta.append(ticket, makePriorityBadge(card.priority));

        const title = document.createElement('p');
        title.textContent = card.title;

        const dueEl = makeDueDateBadge(card.due_date, card.status);
        const tagsEl = makeTagsList(card.tags);

        const actions = document.createElement('div');
        actions.className = 'actions';
        actions.appendChild(makeButton('Restore', 'Restore card', () => restoreCard(card.id, 'backlog')));

        const purgeBtn = makeButton('Delete forever', 'Permanently delete card', () => purgeCard(card.id));
        purgeBtn.classList.add('delete');
        actions.appendChild(purgeBtn);

        item.append(meta, title);
        if (dueEl) item.appendChild(dueEl);
        if (tagsEl) item.appendChild(tagsEl);
        item.appendChild(actions);
        trashList.appendChild(item);
    });
}

async function restoreCard(id, targetStatus = 'backlog') {
    const position = await nextPosition(targetStatus);
    const { error } = await db
        .from('cards')
        .update({ status: targetStatus, position })
        .eq('id', id);

    if (error) {
        showError(error);
        return;
    }
    await Promise.all([loadCards(), loadTrash()]);
}

async function purgeCard(id) {
    if (!confirm("Permanently delete this card? This can't be undone.")) return;
    const { error } = await db.from('cards').delete().eq('id', id);
    if (error) {
        showError(error);
        return;
    }
    await Promise.all([loadTrash(), refreshTrashCount()]);
}

trashToggle?.addEventListener('click', async () => {
    const opening = trashDrawer.hidden;
    trashDrawer.hidden = !opening;
    trashToggle.setAttribute('aria-expanded', String(opening));
    if (opening) await loadTrash();
});

document.getElementById('close-trash')?.addEventListener('click', () => {
    trashDrawer.hidden = true;
    trashToggle.setAttribute('aria-expanded', 'false');
});

// ---------- Adding, editing, moving, deleting ----------

async function nextPosition(status) {
    const { data, error } = await db
        .from('cards')
        .select('position')
        .eq('board_id', currentBoardId)
        .eq('status', status)
        .order('position', { ascending: false })
        .limit(1);

    if (error || data.length === 0) return 0;
    return data[0].position + 1;
}

document.getElementById('add-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const input = document.getElementById('new-title');
    const title = input.value.trim();
    if (!title) return;

    const position = await nextPosition('todo');
    const { error } = await db.from('cards').insert({ title, position, board_id: currentBoardId });

    if (error) {
        showError(error);
        return;
    }

    input.value = '';
    loadCards();
});

function openInlineAdd(column, status) {
    const container = column.querySelector('.cards');
    const existing = container.querySelector('.inline-add-form input');
    if (existing) {
        existing.focus();
        return;
    }

    const label = STATUS_LABELS[status] || status;
    const form = document.createElement('form');
    form.className = 'inline-add-form';

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = `Add to ${label}...`;
    input.maxLength = 200;
    input.required = true;
    input.setAttribute('aria-label', `New card in ${label}`);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.textContent = 'Add';

    const cancelBtn = makeButton('Cancel', 'Cancel adding card', () => form.remove());

    actions.appendChild(submitBtn);
    actions.appendChild(cancelBtn);
    form.appendChild(input);
    form.appendChild(actions);

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const title = input.value.trim();
        if (!title) return;

        const position = await nextPosition(status);
        const { error } = await db
            .from('cards')
            .insert({ title, status, position, board_id: currentBoardId });

        if (error) {
            showError(error);
            return;
        }
        await loadCards();
    });

    form.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') form.remove();
    });

    container.prepend(form);
    input.focus();
}

document.querySelectorAll('.column').forEach((column) => {
    const addBtn = column.querySelector('.column-add');
    if (addBtn) {
        addBtn.addEventListener('click', () => openInlineAdd(column, column.dataset.status));
    }
});

function startEdit(card, cardEl) {
    const form = document.createElement('form');
    form.className = 'edit-form';

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.value = card.title;
    titleInput.maxLength = 200;
    titleInput.required = true;
    titleInput.setAttribute('aria-label', 'Title');

    const descriptionInput = document.createElement('textarea');
    descriptionInput.value = card.description || '';
    descriptionInput.rows = 3;
    descriptionInput.maxLength = 2000;
    descriptionInput.placeholder = 'Description (optional)';
    descriptionInput.setAttribute('aria-label', 'Description');

    const prioritySelect = document.createElement('select');
    prioritySelect.setAttribute('aria-label', 'Priority');
    PRIORITIES.forEach((level) => {
        const option = document.createElement('option');
        option.value = level;
        option.textContent = level.charAt(0).toUpperCase() + level.slice(1);
        prioritySelect.appendChild(option);
    });
    prioritySelect.value = PRIORITIES.includes(card.priority) ? card.priority : 'medium';

    const dueLabel = document.createElement('label');
    dueLabel.textContent = 'Due date';
    const dueInput = document.createElement('input');
    dueInput.type = 'date';
    dueInput.value = parseDateParts(card.due_date) ? card.due_date : '';
    dueInput.setAttribute('aria-label', 'Due date');
    dueLabel.appendChild(dueInput);

    const tagsInput = document.createElement('input');
    tagsInput.type = 'text';
    tagsInput.value = Array.isArray(card.tags) ? card.tags.join(', ') : '';
    tagsInput.placeholder = 'Tags (comma separated)';
    tagsInput.setAttribute('aria-label', 'Tags (comma separated)');

    const buttons = document.createElement('div');
    buttons.className = 'actions';

    const saveButton = document.createElement('button');
    saveButton.type = 'submit';
    saveButton.textContent = 'Save';
    saveButton.classList.add('save');

    const cancelButton = makeButton('Cancel', 'Cancel editing', () => loadCards());

    buttons.appendChild(saveButton);
    buttons.appendChild(cancelButton);

    form.appendChild(titleInput);
    form.appendChild(descriptionInput);
    form.appendChild(prioritySelect);
    form.appendChild(dueLabel);
    form.appendChild(tagsInput);
    form.appendChild(buttons);

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const title = titleInput.value.trim();
        if (!title) return;
        const description = descriptionInput.value.trim();
        const priority = prioritySelect.value;
        const due_date = dueInput.value || null;
        const tags = parseTags(tagsInput.value);

        const { error } = await db
            .from('cards')
            .update({ title, description: description || null, priority, due_date, tags })
            .eq('id', card.id);

        if (error) {
            showError(error);
            return;
        }
        loadCards();
    });

    form.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') loadCards();
    });

    cardEl.draggable = false;
    cardEl.textContent = '';
    cardEl.appendChild(form);
    titleInput.focus();
}

async function moveCard(id, status) {
    const position = await nextPosition(status);
    const { error } = await db.from('cards').update({ status, position }).eq('id', id);

    if (error) {
        showError(error);
        return;
    }
    loadCards();
}

async function deleteCard(card) {
    if (!confirm(`Move "${card.title}" to Trash?`)) return;

    const position = await nextPosition('deleted');
    const { error } = await db
        .from('cards')
        .update({ status: 'deleted', position })
        .eq('id', card.id);

    if (error) {
        showError(error);
        return;
    }
    await loadCards();
    if (trashDrawer && !trashDrawer.hidden) await loadTrash();
}

// ---------- Drag and drop ----------

const dropLine = document.createElement('div');
dropLine.className = 'drop-line';

function getCardAfter(container, y) {
    const cards = [...container.querySelectorAll('.card:not(.dragging):not([hidden])')];
    return cards.find((card) => {
        const box = card.getBoundingClientRect();
        return y < box.top + box.height / 2;
    }) || null;
}

async function placeCard(id, status, orderedIds) {
    const updates = orderedIds.map((cardId, index) => {
        const changes = { position: index };
        if (cardId === id) changes.status = status;
        return db.from('cards').update(changes).eq('id', cardId);
    });

    const results = await Promise.all(updates);
    const failed = results.find((result) => result.error);
    if (failed) showError(failed.error);

    loadCards();
}

document.querySelectorAll('.column').forEach((column) => {
    const container = column.querySelector('.cards');

    column.addEventListener('dragover', (event) => {
        event.preventDefault();
        column.classList.add('over');
        const after = getCardAfter(container, event.clientY);
        container.insertBefore(dropLine, after);
    });

    column.addEventListener('dragleave', (event) => {
        if (!column.contains(event.relatedTarget)) {
            column.classList.remove('over');
            dropLine.remove();
        }
    });

    column.addEventListener('drop', (event) => {
        event.preventDefault();
        column.classList.remove('over');

        const id = event.dataTransfer.getData('text/plain');
        if (!id) return;

        const after = getCardAfter(container, event.clientY);
        const ids = [...container.querySelectorAll('.card:not(.dragging):not([hidden])')].map((card) => card.dataset.id);
        const index = after ? ids.indexOf(after.dataset.id) : ids.length;
        ids.splice(index, 0, id);

        dropLine.remove();
        placeCard(id, column.dataset.status, ids);
    });
});

// ---------- Sign out and start-up ----------

document.getElementById('signout').addEventListener('click', async () => {
    await db.auth.signOut();
    window.location.href = 'login.html';
});

async function start() {
    const { data } = await db.auth.getSession();

    if (!data.session) {
        window.location.href = 'login.html';
        return;
    }

    boardView.hidden = false;
    syncSidebarForViewport();
    await loadBoards();
    await loadCards();
}

start();