import { Empty, Flex, List, Tag, Typography } from 'antd';

const { Text } = Typography;

function statusForTask(task) {
  if (task.deletedAt) return { color: 'error', text: '已删除', time: task.deletedAt };
  if (task.archivedAt) return { color: 'default', text: '已清除', time: task.archivedAt };
  if (task.done) return { color: 'success', text: '已完成', time: task.completedAt || task.updatedAt };
  return { color: 'processing', text: '记录', time: task.updatedAt };
}

function formatTime(value) {
  if (!value) return '';

  const date = /^\d+$/.test(String(value)) ? new Date(Number(value)) : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function HistoryList({ tasks }) {
  if (tasks.length === 0) {
    return (
      <Flex className="todo-list empty-list" justify="center" align="center">
        <Empty description="暂无历史记录" />
      </Flex>
    );
  }

  return (
    <List
      className="todo-list history-list"
      dataSource={tasks}
      renderItem={(task) => {
        const status = statusForTask(task);

        return (
          <List.Item className="history-list-item">
            <Flex vertical gap={4} className="history-row">
              <Flex justify="space-between" align="center" gap={8}>
                <Text className="history-title" delete={Boolean(task.deletedAt)}>
                  {task.title}
                </Text>
                <Tag color={status.color}>{status.text}</Tag>
              </Flex>
              <Text className="history-time" type="secondary">
                {formatTime(status.time)}
              </Text>
            </Flex>
          </List.Item>
        );
      }}
    />
  );
}

export default HistoryList;
