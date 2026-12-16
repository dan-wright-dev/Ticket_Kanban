const boardView = document.getElementById("board-view");
const STATUSES = ["todo", "doing", "done"];

function makeButton(label, ariaLabel, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel);
  button.addEventListener("click", onClick);
  return button;
}

function addCardToDom(card) {
  const el = document.createElement("div");
  el.className = "card";
  el.dataset.id = card.id;

  el.draggable = true;

  el.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("text/plain", card.id);
    el.classList.add("dragging");
  });

  el.addEventListener("dragend", () => {
    el.classList.remove("dragging");
  });

  const title = document.createElement("p");
  title.textContent = card.title;
  el.appendChild(title);
  if (card.description) {
    const description = document.createElement("p");
    description.className = "description";
    description.textContent = card.description;
    el.appendChild(description);
  }

  const actions = document.createElement("div");
  actions.className = "actions";

  const position = STATUSES.indexOf(card.status);

  if (position > 0) {
    actions.appendChild(
      makeButton("◀", "Move back", () =>
        moveCard(card.id, STATUSES[position - 1]),
      ),
    );
  }
  if (position < STATUSES.length - 1) {
    actions.appendChild(
      makeButton("▶", "Move forward", () =>
        moveCard(card.id, STATUSES[position + 1]),
      ),
    );
  }
  actions.appendChild(
    makeButton("Edit", "Edit card", () => startEdit(card, el)),
  );
  const deleteButton = makeButton("Delete", "Delete card", () =>
    deleteCard(card.id),
  );
  deleteButton.classList.add("delete");
  actions.appendChild(deleteButton);

  el.appendChild(actions);

  const column = document.querySelector(
    `.column[data-status="${card.status}"] .cards`,
  );
  column.appendChild(el);
}

async function loadCards() {
  const { data, error } = await db
    .from("cards")
    .select("*")
    .order("position")
    .order("created_at");

  if (error) {
    document.getElementById("board-error").textContent = error.message;
    return;
  }

  document.querySelectorAll(".cards").forEach((column) => {
    column.textContent = "";
  });

  data.forEach(addCardToDom);
}
function startEdit(card, cardEl) {
  const form = document.createElement("form");
  form.className = "edit-form";

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.value = card.title;
  titleInput.maxLength = 200;
  titleInput.required = true;
  titleInput.setAttribute("aria-label", "Title");

  const descriptionInput = document.createElement("textarea");
  descriptionInput.value = card.description || "";
  descriptionInput.rows = 3;
  descriptionInput.maxLength = 2000;
  descriptionInput.placeholder = "Description (optional)";
  descriptionInput.setAttribute("aria-label", "Description");

  const buttons = document.createElement("div");
  buttons.className = "actions";

  const saveButton = document.createElement("button");
  saveButton.type = "submit";
  saveButton.textContent = "Save";
  saveButton.classList.add("save");

  const cancelButton = makeButton("Cancel", "Cancel editing", () =>
    loadCards(),
  );

  buttons.appendChild(saveButton);
  buttons.appendChild(cancelButton);

  form.appendChild(titleInput);
  form.appendChild(descriptionInput);
  form.appendChild(buttons);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const title = titleInput.value.trim();
    if (!title) return;
    const description = descriptionInput.value.trim();

    const { error } = await db
      .from("cards")
      .update({ title, description: description || null })
      .eq("id", card.id);

    if (error) {
      document.getElementById("board-error").textContent = error.message;
      return;
    }
    loadCards();
  });

  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape") loadCards();
  });

  cardEl.draggable = false;
  cardEl.textContent = "";
  cardEl.appendChild(form);
  titleInput.focus();
}
async function nextPosition(status) {
  const { data, error } = await db
    .from("cards")
    .select("position")
    .eq("status", status)
    .order("position", { ascending: false })
    .limit(1);

  if (error || data.length === 0) return 0;
  return data[0].position + 1;
}
async function moveCard(id, status) {
    const position = await nextPosition(status);
    const { error } = await db.from('cards').update({ status, position }).eq('id', id);

    if (error) {
        document.getElementById('board-error').textContent = error.message;
        return;
    }
    loadCards();
}

async function deleteCard(id) {
  const { error } = await db.from("cards").delete().eq("id", id);

  if (error) {
    document.getElementById("board-error").textContent = error.message;
    return;
  }
  loadCards();
}
document
  .getElementById("add-form")
  .addEventListener("submit", async (event) => {
    event.preventDefault();

    const input = document.getElementById("new-title");
    const title = input.value.trim();
    if (!title) return;

    const position = await nextPosition("todo");
    const { error } = await db.from("cards").insert({ title, position });

    if (error) {
      document.getElementById("board-error").textContent = error.message;
      return;
    }

    input.value = "";
    loadCards();
  });

async function start() {
  const { data } = await db.auth.getSession();

  if (!data.session) {
    window.location.href = "login.html";
    return;
  }

  boardView.hidden = false;
  await loadCards();
}

document.getElementById("signout").addEventListener("click", async () => {
  await db.auth.signOut();
  window.location.href = "login.html";
});
const dropLine = document.createElement("div");
dropLine.className = "drop-line";

function getCardAfter(container, y) {
  const cards = [...container.querySelectorAll(".card:not(.dragging)")];
  return (
    cards.find((card) => {
      const box = card.getBoundingClientRect();
      return y < box.top + box.height / 2;
    }) || null
  );
}

async function placeCard(id, status, orderedIds) {
  const updates = orderedIds.map((cardId, index) => {
    const changes = { position: index };
    if (cardId === id) changes.status = status;
    return db.from("cards").update(changes).eq("id", cardId);
  });

  const results = await Promise.all(updates);
  const failed = results.find((result) => result.error);
  if (failed) {
    document.getElementById("board-error").textContent = failed.error.message;
  }
  loadCards();
}

document.querySelectorAll(".column").forEach((column) => {
  const container = column.querySelector(".cards");

  column.addEventListener("dragover", (event) => {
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

    const after = getCardAfter(container, event.clientY);
    const ids = [...container.querySelectorAll(".card:not(.dragging)")].map(
      (card) => card.dataset.id,
    );
    const index = after ? ids.indexOf(after.dataset.id) : ids.length;
    ids.splice(index, 0, id);

    dropLine.remove();
    placeCard(id, column.dataset.status, ids);
  });
});

start();
