import { Button, Space, Typography } from 'antd';
import {
  CloseOutlined,
  LockOutlined,
  PushpinFilled,
  PushpinOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import { getCurrentWindow } from '@tauri-apps/api/window';

const { Text } = Typography;

function TitleBar({ settings, onPatchSettings, onClose }) {
  const locked = Boolean(settings?.locked);
  const alwaysOnTop = Boolean(settings?.alwaysOnTop);

  const startWindowDrag = async (event) => {
    if (event.button !== 0) return;

    try {
      await getCurrentWindow().startDragging();
    } catch (error) {
      console.error('Failed to start window drag', error);
    }
  };

  return (
    <div className="titlebar">
      <div className="titlebar-drag-zone" data-tauri-drag-region onPointerDown={startWindowDrag}>
        <Text className="titlebar-title" data-tauri-drag-region>
          桌面任务
        </Text>
      </div>
      <Space size={2} className="titlebar-actions">
        <Button
          type="text"
          size="small"
          icon={locked ? <LockOutlined /> : <UnlockOutlined />}
          onClick={() => onPatchSettings({ locked: !locked })}
          title={locked ? '解锁尺寸' : '锁定尺寸'}
          className={locked ? 'titlebar-btn-active' : ''}
        />
        <Button
          type="text"
          size="small"
          icon={alwaysOnTop ? <PushpinFilled /> : <PushpinOutlined />}
          onClick={() => onPatchSettings({ alwaysOnTop: !alwaysOnTop })}
          title={alwaysOnTop ? '取消置顶' : '始终置顶'}
          className={alwaysOnTop ? 'titlebar-btn-active' : ''}
        />
        <Button
          type="text"
          size="small"
          icon={<CloseOutlined />}
          onClick={onClose}
          title="关闭"
          danger
          className="titlebar-btn-close"
        />
      </Space>
    </div>
  );
}

export default TitleBar;
