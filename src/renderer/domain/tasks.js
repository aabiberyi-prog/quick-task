const MAX_TITLE_LENGTH = 200;

const defaultClock = () => new Date().toISOString();
const defaultId = () => crypto.randomUUID();

export function createTask(title, existingTasks = [], options = {}) {
  const trimmedTitle = validateTitle(title);
  const now = (options.now || defaultClock)();
  const id = (options.id || defaultId)();
  const maxOrder = existingTasks.reduce((max, task) => Math.max(max, task.order ?? -1), -1);

  return {
    id,
    title: trimmedTitle,
    done: false,
    order: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
  };
}

export function updateTask(tasks, patch, options = {}) {
  const now = (options.now || defaultClock)();
  let found = false;

  const updatedTasks = tasks.map((task) => {
    if (task.id !== patch.id) {
      return task;
    }

    found = true;
    const nextTask = { ...task };

    if (Object.hasOwn(patch, 'title')) {
      nextTask.title = validateTitle(patch.title);
    }

    if (Object.hasOwn(patch, 'done')) {
      nextTask.done = Boolean(patch.done);
      if (nextTask.done && !nextTask.completedAt) {
        nextTask.completedAt = now;
      }
      if (!nextTask.done) {
        delete nextTask.completedAt;
      }
    }

    nextTask.updatedAt = now;
    return nextTask;
  });

  if (!found) {
    throw new Error(`Task not found: ${patch.id}`);
  }

  return sortTasks(updatedTasks);
}

export function reorderTasks(tasks, ids) {
  if (ids.length !== tasks.length) {
    throw new Error('reorder ids must contain the exact current task set');
  }

  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const seen = new Set();

  const reordered = ids.map((id, index) => {
    if (seen.has(id)) {
      throw new Error(`duplicate task id: ${id}`);
    }
    seen.add(id);

    const task = tasksById.get(id);
    if (!task) {
      throw new Error(`unknown task id: ${id}`);
    }

    return { ...task, order: index };
  });

  return reordered;
}

export function archiveCompletedTasks(tasks, options = {}) {
  const now = (options.now || defaultClock)();

  return tasks.map((task) => {
    if (!task.done || task.archivedAt || task.deletedAt) {
      return task;
    }

    return {
      ...task,
      archivedAt: now,
      updatedAt: now,
    };
  });
}

export function activeTasks(tasks) {
  return sortTasks(tasks.filter((task) => !task.archivedAt && !task.deletedAt));
}

export function historyTasks(tasks) {
  return sortTasks(tasks.filter((task) => task.done || task.archivedAt || task.deletedAt));
}

export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function validateTitle(title) {
  const trimmedTitle = String(title ?? '').trim();

  if (!trimmedTitle || trimmedTitle.length > MAX_TITLE_LENGTH) {
    throw new Error(`title length must be 1-${MAX_TITLE_LENGTH}`);
  }

  return trimmedTitle;
}
