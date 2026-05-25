import { useEffect, useState } from 'react';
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
  onSyncNow,
  onSyncClipboard,
  onUnbindDevice,
}) {
  const [serverUrl, setServerUrl] = useState(settings?.serverUrl || '');
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const autoClipboardSync = settings?.autoClipboardSync ?? true;

  useEffect(() => {
    setServerUrl(settings?.serverUrl || '');
  }, [settings?.serverUrl]);

  const patchServerUrl = () => {
    onPatchSettings({ serverUrl });
  };

  const handlePair = () => {
    onPair({ serverUrl, code, deviceName });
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
        <Text>自动同步剪贴板</Text>
        <Switch
          size="small"
          checked={autoClipboardSync}
          onChange={(checked) => onPatchSettings({ autoClipboardSync: checked })}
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
          placeholder="设备名"
          onChange={(event) => setDeviceName(event.target.value)}
        />
        <Button size="small" type="primary" onClick={handlePair}>
          配对
        </Button>
      </Flex>
      <Space.Compact block className="sync-actions">
        <Button size="small" onClick={onSyncNow}>
          立即同步
        </Button>
        <Button size="small" onClick={onSyncClipboard}>
          当前剪贴板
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
