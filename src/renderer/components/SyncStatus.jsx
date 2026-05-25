import { Flex, Tag, Typography } from 'antd';

const { Text } = Typography;

function SyncStatus({ status }) {
  const color = status?.connected ? 'success' : 'warning';
  const label = status?.connected ? '已连接' : '未连接';

  return (
    <Flex justify="space-between" align="center" className="sync-status">
      <Flex vertical gap={0}>
        <Text>同步状态</Text>
        {status?.lastSyncAt && (
          <Text type="secondary" className="sync-status-meta">
            {status.lastSyncAt}
          </Text>
        )}
        {status?.error && (
          <Text type="danger" className="sync-status-meta">
            {status.error}
          </Text>
        )}
      </Flex>
      <Tag color={color}>{label}</Tag>
    </Flex>
  );
}

export default SyncStatus;
