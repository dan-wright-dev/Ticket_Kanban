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
async function moveCard(id, status) {
  const { error } = await db.from("cards").update({ status }).eq("id", id);

  if (error) {
    document.getElementById("board-error").textContent = error.message;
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

    const { error } = await db.from("cards").insert({ title });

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
document.querySelectorAll(".column").forEach((column) => {
  column.addEventListener("dragover", (event) => {
    event.preventDefault();
    column.classList.add("over");
  });

  column.addEventListener("dragleave", () => {
    column.classList.remove("over");
  });

  column.addEventListener("drop", (event) => {
    event.preventDefault();
    column.classList.remove("over");

    const id = event.dataTransfer.getData("text/plain");
    if (id) moveCard(id, column.dataset.status);
  });
});
start();
