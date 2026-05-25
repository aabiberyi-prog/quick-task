import { useEffect, useMemo, useRef, useState } from 'react';
import { Flex, Layout, Segmented, Slider, Typography, message } from 'antd';
import { invoke } from '@tauri-apps/api/core';
import { Image as TauriImage } from '@tauri-apps/api/image';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { writeHtml, writeImage, writeText } from '@tauri-apps/plugin-clipboard-manager';
import TitleBar from './components/TitleBar';
import TodoInput from './components/TodoInput';
import TodoStats from './components/TodoStats';
import TodoList from './components/TodoList';
import HistoryList from './components/HistoryList';
import CopyList from './components/CopyList';
import CopyItemEditor from './components/CopyItemEditor';
import SyncSettings from './components/SyncSettings';
import { copyApi, settingsApi, syncApi, taskApi } from './tauri-api';
import { reorderCopyItems, sortCopyItems } from './domain/copy';
import { copyItemSyncFailureMessage, isSyncPaired, shouldRunAutoClipboardSync } from './domain/sync';
import { sortTasks } from './domain/tasks';

const { Content } = Layout;
const { Text } = Typography;
const CLIPBOARD_TIMEOUT_MS = 1800;

const defaultSettings = {
  opacity: 0.25,
  alwaysOnTop: false,
  locked: false,
  hoverBoost: true,
  closeToTray: true,
  window: { x: 0, y: 0, width: 320, height: 480 },
  schemaVersion: 1,
};

const defaultSyncSettings = {
  serverUrl: '',
  deviceToken: null,
  autoClipboardSync: true,
  lastSyncAt: null,
  lastChangeId: null,
};

function sortHistory(tasks) {
  return [...tasks].sort((a, b) => {
    const aTime = a.deletedAt || a.archivedAt || a.completedAt || a.updatedAt || '';
    const bTime = b.deletedAt || b.archivedAt || b.completedAt || b.updatedAt || '';
    return String(bTime).localeCompare(String(aTime));
  });
}

function upsertById(items, item) {
  return [...items.filter((current) => current.id !== item.id), item];
}

function isHistoryTask(task) {
  return Boolean(task.done || task.archivedAt || task.deletedAt);
}

function withTimeout(promise, timeoutMs) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error('clipboard write timeout')), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}

function loadImageElement(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = document.createElement('img');
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image decode failed'));
    image.src = dataUrl;
  });
}

async function dataUrlToTauriImage(dataUrl) {
  const image = await loadImageElement(dataUrl);
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) {
    throw new Error('image dimensions are invalid');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('image canvas is unavailable');
  }

  context.drawImage(image, 0, 0);
  const imageData = context.getImageData(0, 0, width, height);
  return TauriImage.new(new Uint8Array(imageData.data), width, height);
}

async function writeNativeImage(dataUrl) {
  const image = await dataUrlToTauriImage(dataUrl);
  try {
    await withTimeout(writeImage(image), CLIPBOARD_TIMEOUT_MS);
  } finally {
    try {
      await image.close();
    } catch (error) {
      console.warn('Failed to close clipboard image resource', error);
    }
  }
}

async function writeHtmlOrText(payload) {
  try {
    await withTimeout(writeHtml(payload.html, payload.text), CLIPBOARD_TIMEOUT_MS);
  } catch (htmlError) {
    console.warn('HTML clipboard copy failed, falling back to text', htmlError);
    await withTimeout(writeText(payload.text), CLIPBOARD_TIMEOUT_MS);
  }
}

function App() {
  const [todos, setTodos] = useState([]);
  const [history, setHistory] = useState([]);
  const [copyItems, setCopyItems] = useState([]);
  const [settings, setSettings] = useState(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('active');
  const [copyEditorOpen, setCopyEditorOpen] = useState(false);
  const [editingCopyItem, setEditingCopyItem] = useState(null);
  const [copyNotice, setCopyNotice] = useState('');
  const [syncSettings, setSyncSettings] = useState(defaultSyncSettings);
  const [syncStatus, setSyncStatus] = useState({ connected: false, lastSyncAt: '' });
  const [syncDevices, setSyncDevices] = useState([]);
  const copyNoticeTimer = useRef(null);
  const autoClipboardSyncInFlight = useRef(false);

  const showCopyNotice = (text) => {
    if (copyNoticeTimer.current) {
      window.clearTimeout(copyNoticeTimer.current);
    }
    setCopyNotice(text);
    copyNoticeTimer.current = window.setTimeout(() => setCopyNotice(''), 1600);
  };

  useEffect(() => {
    const bootstrap = async () => {
      const [
        loadedSettings,
        loadedTasks,
        loadedHistory,
        loadedCopyItems,
        loadedSyncSettings,
      ] = await Promise.all([
        settingsApi.get().catch((error) => {
          console.error('Failed to load settings', error);
          message.error('加载设置失败，已使用默认设置');
          return defaultSettings;
        }),
        taskApi.list().catch((error) => {
          console.error('Failed to load active tasks', error);
          message.error('加载当前任务失败');
          return [];
        }),
        taskApi.history().catch((error) => {
          console.error('Failed to load history tasks', error);
          message.error('加载历史任务失败');
          return [];
        }),
        copyApi.list().catch((error) => {
          console.error('Failed to load copy items', error);
          message.error('加载复制内容失败');
          return [];
        }),
        syncApi.getSettings().catch((error) => {
          console.error('Failed to load sync settings', error);
          return defaultSyncSettings;
        }),
      ]);

      try {
        const nextSyncSettings = { ...defaultSyncSettings, ...loadedSyncSettings };
        setSettings({ ...defaultSettings, ...loadedSettings });
        setTodos(sortTasks(loadedTasks));
        setHistory(sortHistory(loadedHistory));
        setCopyItems(sortCopyItems(loadedCopyItems));
        setSyncSettings(nextSyncSettings);
        setSyncStatus((current) => ({
          ...current,
          connected: isSyncPaired(nextSyncSettings),
          lastSyncAt: nextSyncSettings.lastSyncAt || '',
        }));
      } finally {
        setLoading(false);
        await getCurrentWindow().show();
      }
    };

    bootstrap();
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty('--panel-opacity', String(settings.opacity));
  }, [settings.opacity]);

  useEffect(() => () => {
    if (copyNoticeTimer.current) {
      window.clearTimeout(copyNoticeTimer.current);
    }
  }, []);

  useEffect(() => {
    const syncClipboard = async () => {
      if (!shouldRunAutoClipboardSync(syncSettings, autoClipboardSyncInFlight.current)) {
        return;
      }

      autoClipboardSyncInFlight.current = true;
      try {
        await syncApi.syncCurrentClipboard();
        setSyncStatus((current) => ({ ...current, connected: true }));
      } catch (error) {
        console.warn('Automatic clipboard sync failed', error);
        setSyncStatus((current) => ({ ...current, error: '剪贴板自动同步失败' }));
      } finally {
        autoClipboardSyncInFlight.current = false;
      }
    };

    void syncClipboard();
    const intervalId = window.setInterval(syncClipboard, 12000);
    return () => window.clearInterval(intervalId);
  }, [syncSettings.serverUrl, syncSettings.deviceToken, syncSettings.autoClipboardSync]);

  const completedTodos = useMemo(() => todos.filter((todo) => todo.done).length, [todos]);

  const patchSettings = async (patch) => {
    try {
      const nextSettings = await settingsApi.set(patch);
      setSettings({ ...defaultSettings, ...nextSettings });
    } catch (error) {
      console.error('Failed to update settings', error);
      message.error('设置保存失败');
    }
  };

  const patchSyncSettings = async (patch) => {
    try {
      const nextSettings = await syncApi.setSettings(patch);
      setSyncSettings((current) => {
        const merged = { ...defaultSyncSettings, ...current, ...patch, ...nextSettings };
        setSyncStatus((status) => ({
          ...status,
          connected: isSyncPaired(merged),
          lastSyncAt: merged.lastSyncAt || status.lastSyncAt,
        }));
        return merged;
      });
    } catch (error) {
      console.error('Failed to update sync settings', error);
      message.error('同步设置保存失败');
      throw error;
    }
  };

  const refreshSyncDevices = async () => {
    try {
      const devices = await syncApi.listDevices();
      setSyncDevices(devices);
    } catch (error) {
      console.error('Failed to refresh sync devices', error);
      message.error('刷新同步设备失败');
    }
  };

  const handlePairDevice = async (input) => {
    try {
      const nextSettings = await syncApi.pairDevice(input);
      const merged = { ...defaultSyncSettings, ...nextSettings };
      setSyncSettings(merged);
      setSyncStatus((current) => ({
        ...current,
        connected: true,
        lastSyncAt: merged.lastSyncAt || '',
      }));
      message.success('配对成功');
      await refreshSyncDevices();
    } catch (error) {
      console.error('Failed to pair device', error);
      message.error('设备配对失败');
    }
  };

  const handleUnbindDevice = async (id) => {
    try {
      await syncApi.unbindDevice(id);
      setSyncDevices((current) => current.filter((device) => device.id !== id));
      message.success('已解绑');
    } catch (error) {
      console.error('Failed to unbind sync device', error);
      message.error('解绑设备失败');
    }
  };

  const handleSyncNow = async () => {
    try {
      const status = await syncApi.syncNow();
      if (status && typeof status === 'object') {
        setSyncStatus((current) => ({ ...current, ...status }));
      }
      const [items, nextSettings] = await Promise.all([
        copyApi.list(),
        syncApi.getSettings(),
      ]);
      setCopyItems(sortCopyItems(items));
      setSyncSettings({ ...defaultSyncSettings, ...nextSettings });
      setSyncStatus((current) => ({
        ...current,
        connected: isSyncPaired(nextSettings),
        lastSyncAt: nextSettings.lastSyncAt || current.lastSyncAt,
      }));
      message.success('同步完成');
    } catch (error) {
      console.error('Failed to sync now', error);
      setSyncStatus((current) => ({ ...current, connected: false, error: '同步失败' }));
      message.error('同步失败');
    }
  };

  const handleSyncClipboard = async () => {
    try {
      const status = await syncApi.syncCurrentClipboard();
      if (status && typeof status === 'object') {
        setSyncStatus((current) => ({ ...current, ...status }));
      }
      message.success('剪贴板已同步');
    } catch (error) {
      console.error('Failed to sync current clipboard', error);
      setSyncStatus((current) => ({ ...current, connected: false, error: '剪贴板同步失败' }));
      message.error('剪贴板同步失败');
    }
  };

  const handleCreatePairingCode = async () => {
    try {
      const response = await syncApi.createPairingCode();
      message.success('配对码已生成');
      return response;
    } catch (error) {
      console.error('Failed to create pairing code', error);
      message.error('生成配对码失败');
      throw error;
    }
  };

  const handleAddTodo = async (title) => {
    try {
      const task = await taskApi.create(title);
      setTodos((current) => sortTasks([...current, task]));
      setView('active');
    } catch (error) {
      console.error('Failed to create task', error);
      message.error('添加任务失败');
    }
  };

  const handleToggleDone = async (id, done) => {
    try {
      const task = await taskApi.update({ id, done });
      setTodos((current) => sortTasks(current.map((item) => (item.id === id ? task : item))));
      setHistory((current) => {
        if (!isHistoryTask(task)) {
          return current.filter((item) => item.id !== task.id);
        }
        return sortHistory(upsertById(current, task));
      });
    } catch (error) {
      console.error('Failed to update task', error);
      message.error('更新任务失败');
    }
  };

  const handleEdit = async (id, title) => {
    try {
      const task = await taskApi.update({ id, title });
      setTodos((current) => sortTasks(current.map((item) => (item.id === id ? task : item))));
      if (isHistoryTask(task)) {
        setHistory((current) => sortHistory(upsertById(current, task)));
      }
    } catch (error) {
      console.error('Failed to edit task', error);
      message.error('编辑任务失败');
    }
  };

  const handleDelete = async (id) => {
    try {
      const task = await taskApi.remove(id);
      setTodos((current) => current.filter((todo) => todo.id !== id));
      setHistory((current) => sortHistory(upsertById(current, task)));
    } catch (error) {
      console.error('Failed to delete task', error);
      message.error('删除任务失败');
    }
  };

  const handleReorder = async (ids) => {
    try {
      const nextTodos = sortTasks(
        ids.map((id, order) => {
          const task = todos.find((item) => item.id === id);
          return { ...task, order };
        }),
      );
      await taskApi.reorder(ids);
      setTodos(nextTodos);
    } catch (error) {
      console.error('Failed to reorder tasks', error);
      message.error('任务排序失败');
    }
  };

  const handleClearCompleted = async () => {
    try {
      const activeTasks = await taskApi.clearCompleted();
      const historyTasks = await taskApi.history();
      setTodos(sortTasks(activeTasks));
      setHistory(sortHistory(historyTasks));
      setView('history');
    } catch (error) {
      console.error('Failed to clear completed tasks', error);
      message.error('清除已完成任务失败');
    }
  };

  const handleCreateCopyItem = () => {
    setEditingCopyItem(null);
    setCopyEditorOpen(true);
  };

  const handleEditCopyItem = async (id) => {
    try {
      const item = await copyApi.get(id);
      setEditingCopyItem(item);
      setCopyEditorOpen(true);
    } catch (error) {
      console.error('Failed to load copy item', error);
      message.error('加载复制内容失败');
    }
  };

  const syncCopyItemsAfterLocalChange = async ({ pushCopyItemOrder = false } = {}) => {
    if (!isSyncPaired(syncSettings)) {
      return;
    }

    try {
      await invoke('sync_now', { pushCopyItemOrder });
      const [items, nextSettings] = await Promise.all([
        copyApi.list(),
        syncApi.getSettings(),
      ]);
      setCopyItems(sortCopyItems(items));
      setSyncSettings({ ...defaultSyncSettings, ...nextSettings });
      setSyncStatus((current) => ({
        ...current,
        connected: true,
        lastSyncAt: nextSettings.lastSyncAt || current.lastSyncAt,
      }));
    } catch (error) {
      console.warn('Copy item sync failed after local change', error);
      const failureMessage = copyItemSyncFailureMessage();
      setSyncStatus((current) => ({ ...current, connected: false, error: failureMessage }));
      message.warning(failureMessage);
    }
  };

  const handleSaveCopyItem = async (input) => {
    try {
      const item = editingCopyItem
        ? await copyApi.update(editingCopyItem.id, input)
        : await copyApi.create(input);
      setCopyItems((current) => sortCopyItems(upsertById(current, item)));
      setCopyEditorOpen(false);
      setEditingCopyItem(null);
      setView('copy');
      void syncCopyItemsAfterLocalChange();
    } catch (error) {
      console.error('Failed to save copy item', error);
      message.error('保存复制内容失败');
      throw error;
    }
  };

  const handleDeleteCopyItem = async (id) => {
    try {
      await copyApi.remove(id);
      setCopyItems((current) => current.filter((item) => item.id !== id));
      void syncCopyItemsAfterLocalChange();
    } catch (error) {
      console.error('Failed to delete copy item', error);
      message.error('删除复制内容失败');
    }
  };

  const handleReorderCopyItems = async (ids) => {
    try {
      const nextItems = reorderCopyItems(copyItems, ids);
      await copyApi.reorder(ids);
      setCopyItems(nextItems);
      void syncCopyItemsAfterLocalChange({ pushCopyItemOrder: true });
    } catch (error) {
      console.error('Failed to reorder copy items', error);
      message.error('复制内容排序失败');
    }
  };

  const handleCopyItem = async (id) => {
    try {
      const payload = await copyApi.payload(id);
      if (payload.imageDataUrls?.length > 0) {
        try {
          await copyApi.copyImageFiles(id);
        } catch (fileError) {
          console.warn('File clipboard copy failed, falling back to native image', fileError);
          try {
            await writeNativeImage(payload.imageDataUrls[0]);
          } catch (imageError) {
            console.warn('Native image clipboard copy failed, falling back to HTML/text', imageError);
            await writeHtmlOrText(payload);
          }
        }
      } else {
        await writeHtmlOrText(payload);
      }
      showCopyNotice('已复制');
      message.success('已复制');
    } catch (error) {
      console.error('Failed to copy item', error);
      showCopyNotice('复制失败');
      message.error('复制失败');
    }
  };
  const handleClose = async () => {
    try {
      await settingsApi.close();
    } catch (error) {
      console.error('Failed to close window', error);
      message.error('关闭窗口失败');
    }
  };

  return (
    <Layout className="app">
      <div className="panel">
        <TitleBar settings={settings} onPatchSettings={patchSettings} onClose={handleClose} />
        {copyNotice && (
          <div className="copy-notice" role="status" aria-live="polite">
            {copyNotice}
          </div>
        )}
        <Content className="container">
          <Flex vertical gap={10} className="content-stack">
            <TodoInput onAddTodo={handleAddTodo} />
            <div className="settings-row">
              <Text type="secondary">透明度</Text>
              <Slider
                min={0.05}
                max={0.85}
                step={0.05}
                value={settings.opacity}
                onChange={(opacity) => setSettings((current) => ({ ...current, opacity }))}
                onChangeComplete={(opacity) => patchSettings({ opacity })}
                tooltip={{ formatter: (value) => `${Math.round(value * 100)}%` }}
              />
            </div>
            <TodoStats
              total={todos.length}
              completed={completedTodos}
              onClearCompleted={handleClearCompleted}
            />
            <Segmented
              block
              size="small"
              className="view-switch"
              value={view}
              onChange={setView}
              options={[
                { label: `当前 ${todos.length}`, value: 'active' },
                { label: `历史 ${history.length}`, value: 'history' },
                { label: `复制 ${copyItems.length}`, value: 'copy' },
                { label: '同步', value: 'sync' },
              ]}
            />
            <div className="list-shell">
              {view === 'active' && (
                <TodoList
                  todos={todos}
                  onToggleDone={handleToggleDone}
                  onDelete={handleDelete}
                  onEdit={handleEdit}
                  onReorder={handleReorder}
                />
              )}
              {view === 'history' && <HistoryList tasks={history} />}
              {view === 'copy' && (
                <CopyList
                  items={copyItems}
                  onCreate={handleCreateCopyItem}
                  onCopy={handleCopyItem}
                  onEdit={handleEditCopyItem}
                  onDelete={handleDeleteCopyItem}
                  onReorder={handleReorderCopyItems}
                />
              )}
              {view === 'sync' && (
                <SyncSettings
                  settings={syncSettings}
                  status={syncStatus}
                  devices={syncDevices}
                  onPatchSettings={patchSyncSettings}
                  onPair={handlePairDevice}
                  onCreatePairingCode={handleCreatePairingCode}
                  onSyncNow={handleSyncNow}
                  onSyncClipboard={handleSyncClipboard}
                  onUnbindDevice={handleUnbindDevice}
                />
              )}
            </div>
          </Flex>
        </Content>
        {loading && <div className="loading-mask">加载中...</div>}
        <CopyItemEditor
          open={copyEditorOpen}
          item={editingCopyItem}
          onCancel={() => {
            setCopyEditorOpen(false);
            setEditingCopyItem(null);
          }}
          onSave={handleSaveCopyItem}
        />
      </div>
    </Layout>
  );
}

export default App;

