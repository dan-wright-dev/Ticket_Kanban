# Kanabn

A personal Kanban board for tracking tickets. Sign in, create boards, and move cards between **To do**, **Doing** and **Done**.

Live site: https://dan-wright-dev.github.io/Ticket_Kanban/

## Features

- Login with email and password (its own page, no public sign-up)
- Multiple boards: create, rename and delete
- Cards with a title and optional description
- Add, edit, move and delete cards
- Drag and drop between columns, and reorder within a column
- Arrow buttons as a backup to dragging
- Your data is private: every user only sees their own boards and cards

## Built with

- Plain HTML, CSS and JavaScript (no build step)
- [Supabase](https://supabase.com) for the database and logins
- GitHub Pages for hosting

## Files

| File | What it does |
| --- | --- |
| `login.html` | The sign-in page |
| `login.js` | Handles the sign-in form and redirects to the board |
| `index.html` | The board page |
| `board.js` | All board logic: boards, cards, editing, drag and drop, sign out |
| `supabase-client.js` | Creates the Supabase connection used by both pages |
| `style.css` | Styles for both pages |

Script order matters on both pages: the Supabase library first, then `supabase-client.js`, then the page's own script.

## Setting it up from scratch

### 1. Create a Supabase project

Note the **Project URL** and the **publishable key** from **Project Settings → API Keys**, and put them in `supabase-client.js`.

The publishable key is designed to be public, because Row Level Security protects the data. **Never** put the secret or `service_role` key, or the database password, in any file in this repo.

### 2. Create the tables

Run this in the Supabase **SQL Editor**:

```sql
create table boards (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    name text not null,
    created_at timestamptz not null default now()
);

create table cards (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    board_id uuid not null references boards(id) on delete cascade,
    title text not null,
    description text,
    status text not null default 'todo' check (status in ('todo','doing','done')),
    position integer not null default 0,
    created_at timestamptz not null default now()
);

alter table boards enable row level security;
alter table cards enable row level security;

grant select, insert, update, delete on table public.boards to authenticated;
grant select, insert, update, delete on table public.cards to authenticated;

create policy "own boards: select" on boards for select to authenticated using (user_id = auth.uid());
create policy "own boards: insert" on boards for insert to authenticated with check (user_id = auth.uid());
create policy "own boards: update" on boards for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own boards: delete" on boards for delete to authenticated using (user_id = auth.uid());

create policy "own cards: select" on cards for select to authenticated using (user_id = auth.uid());
create policy "own cards: delete" on cards for delete to authenticated using (user_id = auth.uid());

create policy "own cards: insert" on cards for insert to authenticated
with check (
    user_id = auth.uid()
    and exists (select 1 from boards where boards.id = cards.board_id and boards.user_id = auth.uid())
);

create policy "own cards: update" on cards for update to authenticated
using (user_id = auth.uid())
with check (
    user_id = auth.uid()
    and exists (select 1 from boards where boards.id = cards.board_id and boards.user_id = auth.uid())
);
```

Why it's built this way:

- **Row Level Security (RLS)** means each user can only read and change their own rows, even though the key is public.
- **Grants go to `authenticated` only**, so a logged-out visitor gets nothing.
- **Deleting a board deletes its cards** (`on delete cascade`).
- **A card can only point at a board you own**, which the insert and update policies enforce.

### 3. Set up logins

In **Authentication**:

1. **Users → Add user**: create your login, with auto-confirm ticked.
2. **Sign In / Providers → Email**: turn off **Allow new users to sign up**.
3. **URL Configuration**: set the **Site URL** to the live address, and add it (with `/**` on the end) to **Redirect URLs**. Add `http://127.0.0.1:3000` too if you want password-reset emails to work locally.

### 4. Host it

On GitHub, go to **Settings → Pages**, set the source to the `main` branch and `/ (root)`, and save. The free plan needs a public repository for Pages.

## Running it locally

Open the folder in VS Code and start a local server (Live Preview or Live Server). Open `login.html` through the server's address, such as `http://127.0.0.1:3000/login.html`. Opening the files by double-clicking can break sign-in, so use a server.

## Working on it

Do new work on a branch, and merge to `main` only when it works. Pushing to `main` deploys the live site.

```powershell
git checkout main
git pull
git checkout -b my-feature
# make changes, test locally
git add .
git commit -m "Describe the change"
git push -u origin my-feature
# open a pull request on GitHub, review it, merge it
git checkout main
git pull
git branch -d my-feature
```

After a deploy, hard-refresh the live site with `Ctrl+Shift+R` to bypass the browser cache.

Database changes aren't part of Git. A SQL change affects the live site immediately, even from a feature branch, so make changes that don't break the version that's currently live.

## Security checklist

- RLS is enabled on `boards` and `cards`.
- Only the publishable key is in the code.
- Sign-ups are disabled.
- Card and board text is shown with `textContent`, never `innerHTML`, so nobody can inject scripts.
- After any database change, test while logged out (expect a 401) and try attaching a card to a board you don't own (expect a 403).

## Backups

The data lives in Supabase, not in this repo. Export the `boards` and `cards` tables to CSV now and then, and check which backups your Supabase plan includes.

## Ideas for later

- Priority labels on cards
- Due dates, with overdue cards highlighted
- Search or filter within a board