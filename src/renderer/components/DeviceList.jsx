import { Button, Empty, List, Typography } from 'antd';

const { Text } = Typography;

function DeviceList({ devices = [], onUnbind }) {
  if (!devices.length) return <Empty description="暂无已绑定设备" />;

  return (
    <List
      size="small"
      dataSource={devices}
      renderItem={(device) => (
        <List.Item
          actions={[
            <Button danger size="small" key="unbind" onClick={() => onUnbind(device.id)}>
              解绑
            </Button>,
          ]}
        >
          <List.Item.Meta
            className="sync-device-meta"
            title={
              <Text className="sync-device-name" ellipsis={{ tooltip: device.name }}>
                {device.name}
              </Text>
            }
            description={
              <Text
                type="secondary"
                className="sync-device-description"
                ellipsis={{ tooltip: `${device.platform} · ${device.lastSeenAt || '未同步'}` }}
              >
                {device.platform} · {device.lastSeenAt || '未同步'}
              </Text>
            }
          />
        </List.Item>
      )}
    />
  );
}

export default DeviceList;
