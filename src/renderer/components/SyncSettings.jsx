import { useEffect, useRef, useState } from 'react';
import { Button, Flex, Input, Space, Switch, Typography } from 'antd';
import DeviceList from './DeviceList';
import SyncStatus from './SyncStatus';

const { Text } = Typography;

function SyncSettings({
  settings,
  status,
  devices,
  onPatchSettings,
  onPair,
  onCreatePairingCode,
  onSyncNow,
  onSyncClipboard,
  onUnbindDevice,
}) {
  const [serverUrl, setServerUrl] = useState(settings?.serverUrl || '');
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [pairLoading, setPairLoading] = useState(false);
  const [syncNowLoading, setSyncNowLoading] = useState(false);
  const [syncClipboardLoading, setSyncClipboardLoading] = useState(false);
  const [pairingCodeLoading, setPairingCodeLoading] = useState(false);
  const [generatedPairingCode, setGeneratedPairingCode] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const savingServerUrl = useRef('');
  const submittedServerUrl = useRef(settings?.serverUrl || '');
  const autoClipboardSync = settings?.autoClipboardSync ?? true;
  const isPaired = Boolean(settings?.deviceToken?.trim());

  useEffect(() => {
    setServerUrl(settings?.serverUrl || '');
    submittedServerUrl.current = settings?.serverUrl || '';
  }, [settings?.serverUrl]);

  const patchServerUrl = async () => {
    const savedServerUrl = settings?.serverUrl || '';
    if (
      serverUrl === savedServerUrl ||
      serverUrl === savingServerUrl.current ||
      serverUrl === submittedServerUrl.current
    ) {
      return;
    }

    savingServerUrl.current = serverUrl;
    try {
      await onPatchSettings({ serverUrl });
      submittedServerUrl.current = serverUrl;
    } finally {
      savingServerUrl.current = '';
    }
  };

  const handleAutoClipboardSync = async (checked) => {
    if (savingSettings) return;

    setSavingSettings(true);
    try {
      await onPatchSettings({ autoClipboardSync: checked });
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePair = async () => {
    if (pairLoading) return;

    setPairLoading(true);
    try {
      await onPair({ serverUrl, code, deviceName });
    } finally {
      setPairLoading(false);
    }
  };

  const handleCreatePairingCode = async () => {
    if (pairingCodeLoading || !onCreatePairingCode) return;

    setPairingCodeLoading(true);
    try {
      const response = await onCreatePairingCode();
      setGeneratedPairingCode(response);
    } finally {
      setPairingCodeLoading(false);
    }
  };

  const handleSyncNow = async () => {
    if (syncNowLoading) return;

    setSyncNowLoading(true);
    try {
      await onSyncNow();
    } finally {
      setSyncNowLoading(false);
    }
  };

  const handleSyncClipboard = async () => {
    if (syncClipboardLoading) return;

    setSyncClipboardLoading(true);
    try {
      await onSyncClipboard();
    } finally {
      setSyncClipboardLoading(false);
    }
  };

  return (
    <Flex vertical gap={10} className="sync-settings">
      <SyncStatus status={status} />
      <Flex vertical gap={6} className="sync-field">
        <Text type="secondary">Server URL</Text>
        <Input
          size="small"
          value={serverUrl}
          placeholder="http://localhost:8787"
          onChange={(event) => setServerUrl(event.target.value)}
          onBlur={patchServerUrl}
          onPressEnter={patchServerUrl}
        />
      </Flex>
      <Flex justify="space-between" align="center" className="sync-switch-row">
        <Text>自动同步剪贴板文本</Text>
        <Switch
          size="small"
          checked={autoClipboardSync}
          loading={savingSettings}
          disabled={savingSettings}
          onChange={handleAutoClipboardSync}
        />
      </Flex>
      <Flex vertical gap={6} className="sync-pairing">
        <Input
          size="small"
          value={code}
          placeholder="配对码"
          onChange={(event) => setCode(event.target.value)}
        />
        <Input
          size="small"
          value={deviceName}
          placeholder="设备名称"
          onChange={(event) => setDeviceName(event.target.value)}
        />
        <Button size="small" type="primary" loading={pairLoading} onClick={handlePair}>
          配对
        </Button>
      </Flex>
      {isPaired && (
        <Flex vertical gap={6} className="sync-generated-code">
          <Button size="small" loading={pairingCodeLoading} onClick={handleCreatePairingCode}>
            生成配对码
          </Button>
          {generatedPairingCode && (
            <div className="sync-code-box">
              <Text strong copyable>{generatedPairingCode.code}</Text>
              <Text type="secondary">Expires: {generatedPairingCode.expiresAt}</Text>
            </div>
          )}
        </Flex>
      )}
      <Space.Compact block className="sync-actions">
        <Button size="small" loading={syncNowLoading} onClick={handleSyncNow}>
          立即同步
        </Button>
        <Button size="small" loading={syncClipboardLoading} onClick={handleSyncClipboard}>
          同步当前剪贴板
        </Button>
      </Space.Compact>
      <Flex vertical gap={6} className="sync-devices">
        <Text type="secondary">已绑定设备</Text>
        <DeviceList devices={devices} onUnbind={onUnbindDevice} />
      </Flex>
    </Flex>
  );
}

export default SyncSettings;
