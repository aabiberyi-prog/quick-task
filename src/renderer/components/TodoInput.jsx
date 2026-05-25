import { useState } from 'react';
import { Button, Input, Space } from 'antd';
import { PlusOutlined } from '@ant-design/icons';

function TodoInput({ onAddTodo }) {
  const [inputValue, setInputValue] = useState('');

  const handleAdd = () => {
    const title = inputValue.trim();
    if (!title) return;

    onAddTodo(title);
    setInputValue('');
  };

  return (
    <Space.Compact className="quick-add">
      <Input
        value={inputValue}
        onChange={(event) => setInputValue(event.target.value)}
        onPressEnter={handleAdd}
        placeholder="+ 添加新任务..."
        maxLength={200}
      />
      <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd} title="添加任务" />
    </Space.Compact>
  );
}

export default TodoInput;
