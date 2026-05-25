import { invoke } from '@tauri-apps/api/core';

export const taskApi = {
  list: () => invoke('list_tasks'),
  history: () => invoke('list_history_tasks'),
  create: (title) => invoke('create_task', { title }),
  update: (patch) => invoke('update_task', { patch }),
  remove: (id) => invoke('delete_task', { id }),
  clearCompleted: () => invoke('clear_completed_tasks'),
  reorder: (ids) => invoke('reorder_tasks', { ids }),
};

export const copyApi = {
  list: () => invoke('list_copy_items'),
  get: (id) => invoke('get_copy_item', { id }),
  create: (input) => invoke('create_copy_item', { input }),
  update: (id, input) => invoke('update_copy_item', { id, input }),
  remove: (id) => invoke('delete_copy_item', { id }),
  reorder: (ids) => invoke('reorder_copy_items', { ids }),
  payload: (id) => invoke('get_copy_payload', { id }),
  copyImageFiles: (id) => invoke('copy_image_files_to_clipboard', { id }),
};

export const settingsApi = {
  get: () => invoke('get_settings'),
  set: (patch) => invoke('set_settings', { patch }),
  close: () => invoke('request_close'),
  quit: () => invoke('quit_app'),
};

export const syncApi = {
  getSettings: () => invoke('get_sync_settings'),
  setSettings: (patch) => invoke('set_sync_settings', { patch }),
  createPairingCode: () => invoke('create_pairing_code'),
  pairDevice: (input) => invoke('pair_device', { input }),
  listDevices: () => invoke('list_sync_devices'),
  unbindDevice: (id) => invoke('unbind_sync_device', { id }),
  syncNow: () => invoke('sync_now'),
  syncCurrentClipboard: () => invoke('sync_current_clipboard'),
};
