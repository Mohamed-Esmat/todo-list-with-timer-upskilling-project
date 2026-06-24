class Task {
  constructor({
    id,
    title,
    durationMinutes = 25,
    due = null,
    createdAt = Date.now(),
  }) {
    this.id = id || "t-" + Math.random().toString(36).slice(2, 9);
    this.title = title;
    this.duration = Math.max(1, Number(durationMinutes)); // minutes
    this.remaining = Math.round(this.duration * 60); // seconds
    this.due = due ? new Date(due) : null;
    this.createdAt = new Date(createdAt);
    this.started = false;
    this.completed = false;
    this._intervalId = null;
    this._timeoutId = null;
  }

  start(onTick, onComplete) {
    if (this.completed || this.started) return;
    this.started = true;
    const startTime = Date.now();
    // tick every 1s
    this._intervalId = setInterval(() => {
      this.remaining = Math.max(0, this.remaining - 1);
      if (typeof onTick === "function") onTick(this);
      if (this.remaining <= 0) this._finish(onComplete);
    }, 1000);

    // safety: schedule completion after remaining seconds
    this._timeoutId = setTimeout(
      () => this._finish(onComplete),
      this.remaining * 1000 + 50,
    );
  }

  pause() {
    if (!this.started || this.completed) return;
    this.started = false;
    clearInterval(this._intervalId);
    clearTimeout(this._timeoutId);
    this._intervalId = null;
    this._timeoutId = null;
  }

  _finish(onComplete) {
    this.pause();
    this.completed = true;
    this.remaining = 0;
    if (typeof onComplete === "function") onComplete(this);
  }

  toJSON() {
    return {
      id: this.id,
      title: this.title,
      duration: this.duration,
      remaining: this.remaining,
      due: this.due ? this.due.toISOString() : null,
      createdAt: this.createdAt.toISOString(),
      started: this.started,
      completed: this.completed,
    };
  }
}

class TaskManager {
  constructor() {
    this.tasks = [];
    this.activeTimers = new Map();
    this.load();
  }

  addTask(task) {
    this.tasks.push(task);
    this.save();
  }

  removeTask(id) {
    this.tasks = this.tasks.filter((t) => t.id !== id);
    this.save();
  }

  getTask(id) {
    return this.tasks.find((t) => t.id === id);
  }

  startTask(id, onTick, onComplete) {
    const t = this.getTask(id);
    if (!t) return;
    t.start(
      (task) => {
        this.save();
        if (onTick) onTick(task);
      },
      (task) => {
        this.save();
        if (onComplete) onComplete(task);
      },
    );
    this.save();
  }

  pauseTask(id) {
    const t = this.getTask(id);
    if (!t) return;
    t.pause();
    this.save();
  }

  completeTask(id) {
    const t = this.getTask(id);
    if (!t) return;
    t._finish();
    this.save();
  }

  stats() {
    const total = this.tasks.length;
    const completed = this.tasks.filter((t) => t.completed).length;
    const active = total - completed;
    const avgDuration = total
      ? this.tasks.reduce((s, t) => s + t.duration, 0) / total
      : 0;
    return { total, completed, active, avgDuration };
  }

  save() {
    try {
      const data = this.tasks.map((t) => t.toJSON());
      localStorage.setItem("todo_tasks", JSON.stringify(data));
    } catch (e) {
      console.error("Save failed", e);
    }
  }

  load() {
    try {
      const raw = localStorage.getItem("todo_tasks");
      if (!raw) return;
      const arr = JSON.parse(raw);
      this.tasks = arr.map(
        (obj) =>
          new Task({
            id: obj.id,
            title: obj.title,
            durationMinutes: obj.duration,
            due: obj.due,
            createdAt: obj.createdAt,
          }),
      );
    } catch (e) {
      console.error("Load failed", e);
    }
  }
}

const manager = new TaskManager();
function formatTime(seconds) {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function renderTask(task) {
  const $li = $(`<li class="task-item" data-id="${task.id}">
    <div class="left">
      <strong class="title"></strong>
      <div class="meta"></div>
    </div>
    <div class="right">
      <span class="remaining badge bg-light text-dark me-2"></span>
      <button class="btn btn-sm btn-success start-btn">Start</button>
      <button class="btn btn-sm btn-secondary pause-btn">Pause</button>
      <button class="btn btn-sm btn-danger complete-btn">Complete</button>
    </div>
  </li>`);

  $li.find(".title").text(task.title);
  const dueText = task.due ? `Due: ${task.due.toLocaleDateString()}` : "";
  $li.find(".meta").text(`Dur: ${task.duration}m ${dueText}`);
  $li.find(".remaining").text(formatTime(task.remaining));

  if (task.completed) {
    $li.addClass("completed");
    $li.find(".start-btn, .pause-btn").prop("disabled", true);
    $li.find(".complete-btn").text("Completed");
  }

  // attach handlers
  $li.on("click", ".start-btn", function (e) {
    e.stopPropagation();
    manager.startTask(
      task.id,
      (t) => {
        // tick
        $li.find(".remaining").text(formatTime(t.remaining));
      },
      (t) => {
        // complete callback
        $li.addClass("completed");
        $li.find(".start-btn, .pause-btn").prop("disabled", true);
        $li.find(".complete-btn").text("Completed");
        $li.find(".title").fadeOut(200).fadeIn(200);
      },
    );
    $li.find(".start-btn").prop("disabled", true);
  });

  $li.on("click", ".pause-btn", function (e) {
    e.stopPropagation();
    manager.pauseTask(task.id);
    $li.find(".start-btn").prop("disabled", false);
  });

  $li.on("click", ".complete-btn", function (e) {
    e.stopPropagation();
    manager.completeTask(task.id);
    $li.addClass("completed");
    $li.find(".start-btn, .pause-btn").prop("disabled", true);
    $li.find(".complete-btn").text("Completed");
    $li.animate({ opacity: 0.5 }, 400);
  });

  return $li;
}

function rebuildTaskList() {
  const $list = $("#task-list");
  $list.empty();
  if (!manager.tasks || manager.tasks.length === 0) {
    // show a friendly placeholder when there are no tasks
    $list.append(
      '<li class="text-muted">No tasks yet — add a task to get started.</li>',
    );
    return;
  }
  manager.tasks.forEach((t) => {
    const $li = renderTask(t);
    $li.hide().appendTo($list).fadeIn(350);
  });
}

// ------------------ DOM ready ------------------
$(function () {
  // initial render
  rebuildTaskList();

  // add task
  $("#task-form").on("submit", function (e) {
    e.preventDefault();
    $("#loading-screen").fadeIn(150);
    const title = $("#task-title").val().trim();
    const duration = Number($("#task-duration").val()) || 25;
    const dueVal = $("#task-due").val() || null;
    if (!title) {
      alert("Please provide a title");
      $("#loading-screen").fadeOut(100);
      return;
    }
    const t = new Task({ title, durationMinutes: duration, due: dueVal });
    manager.addTask(t);
    // remove placeholder if present, then add the new task element
    $("#task-list").find(".text-muted").remove();
    const $li = renderTask(t);
    $("#task-list").prepend($li.hide().slideDown(300));
    // small success animation
    $li
      .find(".title")
      .animate({ fontSize: "1.05em" }, 150)
      .animate({ fontSize: "1em" }, 150);
    $("#task-title").val("");
    $("#task-duration").val(25);
    $("#task-due").val("");
    setTimeout(() => $("#loading-screen").fadeOut(200), 250);
  });

  // back to top
  $("#to-top").on("click", () => {
    $("html, body").animate({ scrollTop: 0 }, 400);
  });

  // scroll event: show/hide to-top and shrink header
  $(window).on("scroll", () => {
    if ($(window).scrollTop() > 200) {
      $("#to-top").fadeIn(200);
      $("#page-header").addClass("small");
    } else {
      $("#to-top").fadeOut(200);
      $("#page-header").removeClass("small");
    }
  });
});
