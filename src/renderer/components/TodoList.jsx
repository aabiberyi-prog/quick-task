import { useState } from 'react';
import { Button, Checkbox, Dropdown, Empty, Flex, Input, List, Space, Typography } from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  HolderOutlined,
  MoreOutlined,
} from '@ant-design/icons';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const { Text } = Typography;

function SortableTodoItem({
  todo,
  editingId,
  editValue,
  setEditValue,
  handleStartEdit,
  handleSaveEdit,
  handleCancelEdit,
  onToggleDone,
  onDelete,
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: todo.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <List.Item ref={setNodeRef} style={style} className="todo-list-item">
      <div className="drag-handle" {...attributes} {...listeners} title="拖动排序">
        <HolderOutlined />
      </div>

      <Flex justify="space-between" align="center" className="todo-row">
        <Flex flex={1} align="center" gap={8} className="todo-main">
          <Checkbox checked={todo.done} onChange={() => onToggleDone(todo.id, !todo.done)} />
          {editingId === todo.id ? (
            <Space.Compact className="todo-edit">
              <Input
                value={editValue}
                onChange={(event) => setEditValue(event.target.value)}
                onPressEnter={() => handleSaveEdit(todo.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') handleCancelEdit();
                }}
                maxLength={200}
                autoFocus
              />
              <Button
                type="primary"
                size="small"
                icon={<CheckOutlined />}
                onClick={() => handleSaveEdit(todo.id)}
                title="保存"
              />
              <Button size="small" icon={<CloseOutlined />} onClick={handleCancelEdit} title="取消" />
            </Space.Compact>
          ) : (
            <Text
              className="todo-text"
              delete={todo.done}
              type={todo.done ? 'secondary' : undefined}
              onDoubleClick={() => handleStartEdit(todo)}
            >
              {todo.title}
            </Text>
          )}
        </Flex>
        {editingId !== todo.id && (
          <Dropdown
            menu={{
              items: [
                {
                  key: 'edit',
                  label: '编辑',
                  icon: <EditOutlined />,
                  onClick: () => handleStartEdit(todo),
                },
                {
                  key: 'delete',
                  label: '删除',
                  icon: <DeleteOutlined />,
                  danger: true,
                  onClick: () => onDelete(todo.id),
                },
              ],
            }}
            trigger={['click']}
          >
            <Button type="text" size="small" icon={<MoreOutlined />} title="更多操作" />
          </Dropdown>
        )}
      </Flex>
    </List.Item>
  );
}

function TodoList({ todos, onToggleDone, onDelete, onEdit, onReorder }) {
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleStartEdit = (todo) => {
    setEditingId(todo.id);
    setEditValue(todo.title);
  };

  const handleSaveEdit = (id) => {
    const title = editValue.trim();
    if (title) {
      onEdit(id, title);
    }
    setEditingId(null);
    setEditValue('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditValue('');
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = todos.findIndex((todo) => todo.id === active.id);
    const newIndex = todos.findIndex((todo) => todo.id === over.id);
    onReorder(arrayMove(todos, oldIndex, newIndex).map((todo) => todo.id));
  };

  if (todos.length === 0) {
    return (
      <Flex className="todo-list empty-list" justify="center" align="center">
        <Empty description="还没有任务" />
      </Flex>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={todos.map((todo) => todo.id)} strategy={verticalListSortingStrategy}>
        <List
          className="todo-list"
          dataSource={todos}
          renderItem={(todo) => (
            <SortableTodoItem
              key={todo.id}
              todo={todo}
              editingId={editingId}
              editValue={editValue}
              setEditValue={setEditValue}
              handleStartEdit={handleStartEdit}
              handleSaveEdit={handleSaveEdit}
              handleCancelEdit={handleCancelEdit}
              onToggleDone={onToggleDone}
              onDelete={onDelete}
            />
          )}
        />
      </SortableContext>
    </DndContext>
  );
}

export default TodoList;
