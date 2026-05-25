import { Button, Progress, Space, Typography } from 'antd';

const { Text } = Typography;

function TodoStats({ total, completed, onClearCompleted }) {
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="todo-stats">
      <Space className="todo-stats-row">
        <Text type="secondary">已完成 {completed} / {total}</Text>
        {completed > 0 && (
          <Button type="link" size="small" onClick={onClearCompleted}>
            清除已完成
          </Button>
        )}
      </Space>
      <Progress percent={percentage} size="small" showInfo={false} />
    </div>
  );
}

export default TodoStats;
