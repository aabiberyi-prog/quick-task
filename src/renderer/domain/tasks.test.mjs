import test from 'node:test';
import assert from 'node:assert/strict';

import * as taskDomain from './tasks.js';

const {
  createTask,
  updateTask,
  reorderTasks,
} = taskDomain;

const fixedClock = () => '2026-05-08T10:00:00.000Z';
const fixedId = () => 'task-1';

test('createTask trims title and appends with default fields', () => {
  const task = createTask('  Write plan  ', [
    { id: 'old', title: 'Old', done: false, order: 2, createdAt: 'a', updatedAt: 'a' },
  ], { now: fixedClock, id: fixedId });

  assert.deepEqual(task, {
    id: 'task-1',
    title: 'Write plan',
    done: false,
    order: 3,
    createdAt: '2026-05-08T10:00:00.000Z',
    updatedAt: '2026-05-08T10:00:00.000Z',
  });
});

test('updateTask only changes title and done, never order', () => {
  const tasks = [
    { id: 'a', title: 'A', done: false, order: 5, createdAt: 'old', updatedAt: 'old' },
  ];

  const updated = updateTask(tasks, { id: 'a', title: '  B  ', done: true, order: 0 }, { now: fixedClock });

  assert.equal(updated[0].title, 'B');
  assert.equal(updated[0].done, true);
  assert.equal(updated[0].order, 5);
  assert.equal(updated[0].updatedAt, '2026-05-08T10:00:00.000Z');
});

test('reorderTasks requires the exact current id set', () => {
  const tasks = [
    { id: 'a', title: 'A', done: false, order: 0, createdAt: 'old', updatedAt: 'old' },
    { id: 'b', title: 'B', done: false, order: 1, createdAt: 'old', updatedAt: 'old' },
    { id: 'c', title: 'C', done: false, order: 2, createdAt: 'old', updatedAt: 'old' },
  ];

  assert.throws(() => reorderTasks(tasks, ['a', 'b', 'b']), /duplicate/i);
  assert.throws(() => reorderTasks(tasks, ['a', 'b']), /exact/i);
  assert.throws(() => reorderTasks(tasks, ['a', 'b', 'x']), /unknown/i);

  assert.deepEqual(
    reorderTasks(tasks, ['c', 'a', 'b']).map((task) => [task.id, task.order]),
    [['c', 0], ['a', 1], ['b', 2]],
  );
});

test('archiveCompletedTasks hides completed tasks without deleting history', () => {
  assert.equal(typeof taskDomain.archiveCompletedTasks, 'function');
  assert.equal(typeof taskDomain.activeTasks, 'function');
  assert.equal(typeof taskDomain.historyTasks, 'function');

  const tasks = [
    { id: 'a', title: 'Open', done: false, order: 0, createdAt: 'old', updatedAt: 'old' },
    { id: 'b', title: 'Done', done: true, order: 1, createdAt: 'old', updatedAt: 'old' },
  ];

  const archived = taskDomain.archiveCompletedTasks(tasks, { now: fixedClock });

  assert.deepEqual(taskDomain.activeTasks(archived).map((task) => task.id), ['a']);
  assert.deepEqual(taskDomain.historyTasks(archived).map((task) => task.id), ['b']);
  assert.equal(archived.find((task) => task.id === 'b').archivedAt, '2026-05-08T10:00:00.000Z');
  assert.equal(archived.find((task) => task.id === 'a').archivedAt, undefined);
});
