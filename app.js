(function () {
  "use strict";

  const STORAGE_KEY = "taskCalendar.tasks";
  const SETTINGS_KEY = "taskCalendar.settings";
  const MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  // Every time slot the app knows about: [value, label, short label for the month grid]
  const ALL_SLOTS = [
    ["morning", "Morning", "AM"],
    ["afternoon", "Afternoon", "PM"],
    ["evening", "Evening", "EVE"],
  ];
  const slotInfo = (s) => ALL_SLOTS.find(([v]) => v === s) || ALL_SLOTS[0];
  const slotLabel = (s) => slotInfo(s)[1];
  const slotOrder = (s) => ALL_SLOTS.findIndex(([v]) => v === s);
  const isSlot = (s) => ALL_SLOTS.some(([v]) => v === s);

  // ---------- settings ----------
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      return { weekStartsOn: s.weekStartsOn === 1 ? 1 : 0, evening: s.evening === true };
    } catch (e) { return { weekStartsOn: 0, evening: false }; }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
    catch (e) { showMsg("Could not save settings. Browser storage is blocked."); }
  }
  const settings = loadSettings();

  // ---------- date helpers (local time, no UTC shifts) ----------
  const pad = (n) => String(n).padStart(2, "0");
  const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  // First day of the week holding d (Sunday or Monday, from settings)
  const startOfWeek = (d) => addDays(startOfDay(d), -((d.getDay() - settings.weekStartsOn + 7) % 7));
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // "Today" moves forward on its own at midnight (see the clock section)
  let today = startOfDay(new Date());
  let todayKey = toKey(today);

  // ---------- storage ----------
  function loadTasks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      // Make sure every task has an id so it can be edited or deleted
      arr.forEach((t, i) => {
        if (!t.id) t.id = "t" + Date.now().toString(36) + i;
        if (!isSlot(t.slot)) t.slot = "morning";
      });
      return arr;
    } catch (e) { return []; }
  }
  function saveTasks() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); }
    catch (e) { showMsg("Could not save. Browser storage is blocked."); }
  }

  // ---------- state ----------
  let tasks = loadTasks();
  const state = {
    viewYear: today.getFullYear(),
    viewMonth: today.getMonth(),
    selectedKey: todayKey,
    weekStart: startOfWeek(today),
  };

  const tasksFor = (key, slot) => tasks.filter((t) => t.date === key && (!slot || t.slot === slot));
  const isOverdue = (t) => !t.done && t.date < todayKey;

  // Slots to show: Evening appears when turned on in Settings,
  // or when any task already uses it (so no task is ever hidden)
  function slots() {
    return ALL_SLOTS.filter(([v]) => v !== "evening" || settings.evening || tasks.some((t) => t.slot === "evening"));
  }

  // ---------- element helpers ----------
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  function showDialog(d) {
    if (d.open) return;
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  }
  function hideDialog(d) {
    if (typeof d.close === "function") d.close();
    else d.removeAttribute("open");
  }

  // ---------- live clock ----------
  function updateClock() {
    const now = new Date();
    $("nowWeekday").textContent = now.toLocaleDateString(undefined, { weekday: "long" });
    $("nowDate").textContent = now.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
    $("nowTime").textContent = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

    // Past midnight: roll the calendar over to the new day
    const key = toKey(now);
    if (key !== todayKey) {
      const oldKey = todayKey;
      today = startOfDay(now);
      todayKey = key;
      if (state.selectedKey === oldKey) selectDay(todayKey); // was looking at today: follow it
      else render();
      if ($("taskDate").value === oldKey) $("taskDate").value = todayKey;
    }
  }
  // Tick right after each new minute starts
  function scheduleTick() {
    setTimeout(() => { updateClock(); scheduleTick(); }, 60000 - (Date.now() % 60000) + 50);
  }
  // Timers pause while a laptop sleeps, so catch up when the tab is seen again
  document.addEventListener("visibilitychange", () => { if (!document.hidden) updateClock(); });

  // ---------- month / year selectors ----------
  MONTHS.forEach((m, i) => $("monthSelect").add(new Option(m, i)));
  function fillYears() {
    const sel = $("yearSelect");
    sel.innerHTML = "";
    const base = today.getFullYear();
    const lo = Math.min(base - 5, state.viewYear);
    const hi = Math.max(base + 10, state.viewYear);
    for (let y = lo; y <= hi; y++) sel.add(new Option(y, y));
  }

  // ---------- "time of day" radio buttons in the add form ----------
  let radioSig = "";
  function renderSlotRadios() {
    const list = slots();
    const sig = list.map(([v]) => v).join(",");
    if (sig === radioSig) return; // only rebuild when the slot list changes
    radioSig = sig;
    const box = $("slotRadios");
    const cur = document.querySelector('input[name="slot"]:checked');
    const keep = cur ? cur.value : "morning";
    box.innerHTML = "";
    list.forEach(([v, label]) => {
      const lab = el("label", "radio");
      const r = document.createElement("input");
      r.type = "radio";
      r.name = "slot";
      r.value = v;
      r.checked = v === keep;
      lab.append(r, document.createTextNode(" " + label));
      box.append(lab);
    });
    if (!box.querySelector("input:checked")) box.querySelector("input").checked = true;
  }

  // ---------- task list rendering ----------
  // The task being edited, and which list it is being edited in ("day", "week", "popup" or "overdue")
  let editing = null;

  function startEdit(t, ctx) {
    editing = { id: t.id, ctx };
    render();
    const input = document.querySelector(".task-edit input[type='text']");
    if (input) { input.focus(); input.select(); }
  }

  function stopEdit() {
    editing = null;
    render();
  }

  function deleteTask(t) {
    if (!confirm(`Delete "${t.title}"?`)) return;
    tasks = tasks.filter((x) => x.id !== t.id);
    if (editing && editing.id === t.id) editing = null;
    saveTasks();
    showMsg(`Deleted "${t.title}".`);
    render();
  }

  function taskItem(t, ctx) {
    if (editing && editing.id === t.id && editing.ctx === ctx) return editForm(t);

    const overdue = isOverdue(t);
    const row = el("div", "task" + (t.done ? " done" : "") + (overdue ? " overdue" : ""));
    const main = el("label", "task-main");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !!t.done;
    cb.title = "Mark complete";
    cb.addEventListener("change", () => {
      t.done = cb.checked;
      saveTasks();
      render();
    });
    main.append(cb, el("span", "task-title", t.title));
    if (overdue && ctx !== "overdue") main.append(el("span", "overdue-tag", "Overdue"));

    const actions = el("div", "task-actions");
    const editBtn = el("button", "icon-btn", "✎");
    editBtn.type = "button";
    editBtn.title = "Edit task";
    editBtn.setAttribute("aria-label", `Edit "${t.title}"`);
    editBtn.addEventListener("click", () => startEdit(t, ctx));

    const delBtn = el("button", "icon-btn delete", "✕");
    delBtn.type = "button";
    delBtn.title = "Delete task";
    delBtn.setAttribute("aria-label", `Delete "${t.title}"`);
    delBtn.addEventListener("click", () => deleteTask(t));

    actions.append(editBtn, delBtn);
    row.append(main, actions);
    return row;
  }

  function editForm(t) {
    const form = el("form", "task task-edit");

    const title = document.createElement("input");
    title.type = "text";
    title.value = t.title;
    title.maxLength = 120;
    title.required = true;
    title.setAttribute("aria-label", "Task name");

    const date = document.createElement("input");
    date.type = "date";
    date.value = t.date;
    date.required = true;
    date.setAttribute("aria-label", "Day");

    const slot = document.createElement("select");
    slots().forEach(([s, label]) => slot.add(new Option(label, s)));
    slot.value = t.slot;
    slot.setAttribute("aria-label", "Time of day");

    const btns = el("div", "edit-buttons");
    const save = el("button", "save", "Save");
    save.type = "submit";
    const cancel = el("button", null, "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", stopEdit);
    btns.append(save, cancel);

    form.append(title, date, slot, btns);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const newTitle = title.value.trim();
      if (!newTitle || !date.value) return;
      t.title = newTitle;
      t.date = date.value;
      t.slot = slot.value;
      editing = null;
      saveTasks();
      showMsg(`Updated "${newTitle}".`);
      render();
    });
    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stopEdit(); }
    });
    return form;
  }

  function slotBlock(key, slot, label, ctx) {
    const box = el("div", "slot");
    box.append(el("div", "slot-label", label));
    const list = tasksFor(key, slot);
    if (list.length === 0) box.append(el("div", "empty", "No tasks"));
    else list.forEach((t) => box.append(taskItem(t, ctx)));
    return box;
  }

  // ---------- overdue tasks ----------
  function overdueTasks() {
    return tasks.filter(isOverdue).sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : slotOrder(a.slot) - slotOrder(b.slot));
  }

  function moveToToday(list) {
    list.forEach((t) => { t.date = todayKey; });
    saveTasks();
    showMsg(list.length === 1 ? `Moved "${list[0].title}" to today.` : `Moved ${list.length} tasks to today.`);
    render();
  }

  function renderOverdue() {
    const box = $("overdueBox");
    box.innerHTML = "";
    const list = overdueTasks();
    box.hidden = list.length === 0;
    if (!list.length) return;

    const head = el("div", "overdue-head");
    head.append(el("h3", null, `Overdue (${list.length})`));
    if (list.length > 1) {
      const all = el("button", "small", "Move all to today");
      all.type = "button";
      all.addEventListener("click", () => {
        if (confirm(`Move all ${list.length} overdue tasks to today?`)) moveToToday(list);
      });
      head.append(all);
    }
    box.append(head);

    list.forEach((t) => {
      const row = taskItem(t, "overdue");
      const actions = row.querySelector(".task-actions");
      if (actions) { // not in edit mode
        const when = fromKey(t.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
        row.querySelector(".task-main").append(el("span", "task-when", `${when} · ${slotLabel(t.slot)}`));
        const mv = el("button", "icon-btn move", "Move to today");
        mv.type = "button";
        mv.setAttribute("aria-label", `Move "${t.title}" to today`);
        mv.addEventListener("click", () => moveToToday([t]));
        actions.prepend(mv);
      }
      box.append(row);
    });
  }

  // ---------- month calendar ----------
  function renderMonth() {
    fillYears();
    $("monthSelect").value = state.viewMonth;
    $("yearSelect").value = state.viewYear;

    const grid = $("monthGrid");
    grid.innerHTML = "";
    for (let i = 0; i < 7; i++) grid.append(el("div", "dow", DOW[(i + settings.weekStartsOn) % 7]));

    const first = new Date(state.viewYear, state.viewMonth, 1);
    const start = startOfWeek(first);
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i);
      const key = toKey(d);
      const cell = el("button", "day-cell");
      cell.type = "button";
      cell.append(el("span", "day-num", String(d.getDate())));
      if (d.getMonth() !== state.viewMonth) cell.classList.add("other");
      if (d < today) cell.classList.add("past");
      if (key === todayKey) cell.classList.add("today");
      if (key === state.selectedKey) cell.classList.add("selected");

      // Show the task names right in the day box (in time-of-day order)
      const dayTasks = tasksFor(key).sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
      const count = dayTasks.length;
      dayTasks.slice(0, 3).forEach((t) => {
        const p = el("span", "preview" + (t.done ? " done" : "") + (isOverdue(t) ? " overdue" : ""));
        p.append(el("b", null, slotInfo(t.slot)[2] + " "), document.createTextNode(t.title));
        cell.append(p);
      });
      if (count > 3) cell.append(el("span", "preview more", `+${count - 3} more`));
      if (count) cell.append(el("span", "badge", String(count)));

      const late = dayTasks.filter(isOverdue).length;
      cell.setAttribute("aria-label", d.toDateString() +
        (count ? `, ${count} task${count > 1 ? "s" : ""}` : "") + (late ? `, ${late} overdue` : ""));
      cell.title = "Click to see this day's tasks";
      cell.addEventListener("click", () => openDay(key));
      grid.append(cell);
    }
  }

  // ---------- selected day ----------
  function renderDay() {
    const d = fromKey(state.selectedKey);
    let title = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    if (state.selectedKey === todayKey) title += " (Today)";
    $("dayTitle").textContent = title;
    renderOverdue();
    const wrap = $("daySlots");
    wrap.innerHTML = "";
    slots().forEach(([s, label]) => wrap.append(slotBlock(state.selectedKey, s, label, "day")));
  }

  // ---------- week ----------
  function renderWeek() {
    const ws = state.weekStart;
    const we = addDays(ws, 6);
    const fmt = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    $("weekTitle").textContent = `Week of ${fmt(ws)} - ${fmt(we)}, ${we.getFullYear()}`;

    const grid = $("weekGrid");
    grid.innerHTML = "";
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i);
      const key = toKey(d);
      const col = el("div", "week-day" + (key === todayKey ? " today" : ""));
      col.tabIndex = 0;
      col.title = "Click to see this day's tasks";
      col.append(el("h3", null, `${DOW[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}`));
      slots().forEach(([s, label]) => col.append(slotBlock(key, s, label, "week")));
      // Clicking the day (but not a task, its buttons, or the edit form) opens its details
      col.addEventListener("click", (e) => {
        if (e.target.closest(".task")) return;
        openDay(key);
      });
      col.addEventListener("keydown", (e) => {
        if (e.target === col && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDay(key); }
      });
      grid.append(col);
    }
  }

  // ---------- day details popup ----------
  const dlg = $("dayDialog");
  let popupKey = null;

  function renderPopup() {
    if (!popupKey) return;
    const d = fromKey(popupKey);
    let title = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    if (popupKey === todayKey) title += " (Today)";
    $("dialogTitle").textContent = title;
    const wrap = $("dialogSlots");
    wrap.innerHTML = "";
    slots().forEach(([s, label]) => wrap.append(slotBlock(popupKey, s, label, "popup")));
  }

  function openDay(key) {
    const keepWeek = state.weekStart;
    selectDay(key);
    // When clicked from the week view, stay on that week
    if (toKey(startOfWeek(fromKey(key))) === toKey(keepWeek)) state.weekStart = keepWeek;
    popupKey = key;
    renderPopup();
    showDialog(dlg);
  }

  function closePopup() {
    hideDialog(dlg);
    popupKey = null;
  }

  $("dialogClose").addEventListener("click", closePopup);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) closePopup(); }); // click outside
  dlg.addEventListener("close", () => {
    popupKey = null;
    if (editing && editing.ctx === "popup") editing = null;
  });
  $("dialogAdd").addEventListener("click", () => {
    const key = popupKey;
    closePopup();
    $("taskDate").value = key;
    $("taskTitle").scrollIntoView({ behavior: "smooth", block: "center" });
    $("taskTitle").focus();
  });

  function render() {
    renderSlotRadios();
    renderMonth();
    renderDay();
    renderWeek();
    renderPopup();
  }

  // ---------- settings popup ----------
  const settingsDlg = $("settingsDialog");

  function renderSettings() {
    $("weekStartSelect").value = String(settings.weekStartsOn);
    $("eveningCheck").checked = settings.evening;
    const eveningTasks = tasks.filter((t) => t.slot === "evening").length;
    $("eveningHint").textContent = !settings.evening && eveningTasks
      ? `Evening stays visible while you have ${eveningTasks} Evening task${eveningTasks > 1 ? "s" : ""}.`
      : "";
  }

  function applySettings() {
    saveSettings();
    // Keep the same days on screen: re-snap the week to the new start day
    state.weekStart = startOfWeek(addDays(state.weekStart, 3));
    render();
    renderSettings();
  }

  $("settingsBtn").addEventListener("click", () => { renderSettings(); showDialog(settingsDlg); });
  $("settingsClose").addEventListener("click", () => hideDialog(settingsDlg));
  $("settingsDone").addEventListener("click", () => hideDialog(settingsDlg));
  settingsDlg.addEventListener("click", (e) => { if (e.target === settingsDlg) hideDialog(settingsDlg); });
  $("weekStartSelect").addEventListener("change", (e) => {
    settings.weekStartsOn = Number(e.target.value) === 1 ? 1 : 0;
    applySettings();
  });
  $("eveningCheck").addEventListener("change", (e) => {
    settings.evening = e.target.checked;
    applySettings();
  });

  // ---------- backup: export / import ----------
  function exportTasks() {
    const data = { app: "taskCalendar", version: 1, exportedAt: new Date().toISOString(), tasks };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tasks-${toKey(new Date())}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMsg(`Exported ${tasks.length} task${tasks.length === 1 ? "" : "s"}.`);
  }

  // Check every task in an imported file; keep the good ones, count the rest
  function cleanImported(data) {
    const arr = Array.isArray(data) ? data : (data && Array.isArray(data.tasks) ? data.tasks : null);
    if (!arr) return null;
    const good = [];
    const seen = new Set();
    let skipped = 0;
    arr.forEach((t) => {
      const title = t && typeof t.title === "string" ? t.title.trim().slice(0, 120) : "";
      const date = t && typeof t.date === "string" ? t.date : "";
      const okDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && toKey(fromKey(date)) === date;
      if (!title || !okDate || !isSlot(t.slot)) { skipped++; return; }
      let id = typeof t.id === "string" && t.id ? t.id : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      good.push({ id, title, date, slot: t.slot, done: !!t.done });
    });
    return { good, skipped };
  }

  const importDlg = $("importDialog");
  let pendingImport = null;

  $("exportBtn").addEventListener("click", exportTasks);
  $("importBtn").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // so the same file can be chosen again
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let result = null;
      try { result = cleanImported(JSON.parse(reader.result)); } catch (err) { result = null; }
      if (!result) { showMsg(`"${file.name}" is not a task backup file.`); return; }
      if (!result.good.length) { showMsg(`No usable tasks found in "${file.name}".`); return; }
      pendingImport = result;
      const n = result.good.length;
      $("importSummary").textContent =
        `"${file.name}" has ${n} task${n === 1 ? "" : "s"}` +
        (result.skipped ? ` (${result.skipped} broken item${result.skipped === 1 ? "" : "s"} will be skipped)` : "") +
        `. You have ${tasks.length} task${tasks.length === 1 ? "" : "s"} now.`;
      showDialog(importDlg);
    };
    reader.onerror = () => showMsg(`Could not read "${file.name}".`);
    reader.readAsText(file);
  });

  function finishImport(mode) {
    if (!pendingImport) return;
    const incoming = pendingImport.good;
    let text;
    if (mode === "replace") {
      tasks = incoming;
      text = `Replaced your tasks with ${incoming.length} imported task${incoming.length === 1 ? "" : "s"}.`;
    } else {
      const have = new Set(tasks.map((t) => t.id));
      const added = incoming.filter((t) => !have.has(t.id));
      tasks.push(...added);
      const dupes = incoming.length - added.length;
      text = `Imported ${added.length} task${added.length === 1 ? "" : "s"}` +
        (dupes ? ` (${dupes} already here, skipped)` : "") + ".";
    }
    editing = null;
    saveTasks();
    hideDialog(importDlg);
    render();
    showMsg(text);
  }

  $("importMerge").addEventListener("click", () => finishImport("merge"));
  $("importReplace").addEventListener("click", () => finishImport("replace"));
  $("importCancel").addEventListener("click", () => hideDialog(importDlg));
  $("importClose").addEventListener("click", () => hideDialog(importDlg));
  importDlg.addEventListener("click", (e) => { if (e.target === importDlg) hideDialog(importDlg); });
  importDlg.addEventListener("close", () => { pendingImport = null; });

  // ---------- actions ----------
  function selectDay(key) {
    state.selectedKey = key;
    const d = fromKey(key);
    state.viewYear = d.getFullYear();
    state.viewMonth = d.getMonth();
    state.weekStart = startOfWeek(d);
    $("taskDate").value = key;
    render();
  }

  function showMsg(text) { $("addMsg").textContent = text; }

  $("addForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("taskTitle").value.trim();
    const date = $("taskDate").value;
    const picked = document.querySelector('input[name="slot"]:checked');
    const slot = picked ? picked.value : "morning";
    if (!title || !date) { showMsg("Please enter a task and a day."); return; }

    tasks.push({ id: newId(), title, date, slot, done: false });
    saveTasks();

    $("taskTitle").value = "";
    const d = fromKey(date);
    showMsg(`Scheduled "${title}" for ${d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })} (${slotLabel(slot)}).`);
    selectDay(date);
    $("taskTitle").focus();
  });

  $("prevMonth").addEventListener("click", () => {
    state.viewMonth--;
    if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
    renderMonth();
  });
  $("nextMonth").addEventListener("click", () => {
    state.viewMonth++;
    if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
    renderMonth();
  });
  $("monthSelect").addEventListener("change", (e) => { state.viewMonth = Number(e.target.value); renderMonth(); });
  $("yearSelect").addEventListener("change", (e) => { state.viewYear = Number(e.target.value); renderMonth(); });
  $("todayBtn").addEventListener("click", () => selectDay(todayKey));

  $("prevWeek").addEventListener("click", () => { state.weekStart = addDays(state.weekStart, -7); renderWeek(); });
  $("nextWeek").addEventListener("click", () => { state.weekStart = addDays(state.weekStart, 7); renderWeek(); });
  $("thisWeekBtn").addEventListener("click", () => { state.weekStart = startOfWeek(today); renderWeek(); });

  // ---------- init ----------
  $("taskDate").value = todayKey;
  updateClock();
  render();
  scheduleTick();
})();
