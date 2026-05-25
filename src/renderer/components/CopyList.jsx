import { Button, Dropdown, Empty, Flex, List, Space, Typography } from 'antd';
import { CopyOutlined, DeleteOutlined, EditOutlined, HolderOutlined, MoreOutlined, PlusOutlined } from '@ant-design/icons';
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

function CopyListItem({ item, onCopy, onEdit, onDelete }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <List.Item ref={setNodeRef} style={style} className="copy-list-item">
      <div className="drag-handle" {...attributes} {...listeners} title="拖动排序">
        <HolderOutlined />
      </div>
      <button type="button" className="copy-card-main" onClick={() => onCopy(item.id)} title="点击复制">
        <Flex vertical gap={4} align="stretch">
          <Space size={6}>
            <CopyOutlined />
            <Text className="copy-title" ellipsis>
              {item.title}
            </Text>
          </Space>
          {item.text && (
            <Text className="copy-preview" ellipsis>
              {item.text}
            </Text>
          )}
          {item.images?.length > 0 && (
            <Text className="copy-image-count" type="secondary">
              图片 {item.images.length}
            </Text>
          )}
        </Flex>
      </button>
      <Dropdown
        menu={{
          items: [
            {
              key: 'edit',
              label: '编辑',
              icon: <EditOutlined />,
              onClick: () => onEdit(item.id),
            },
            {
              key: 'delete',
              label: '删除',
              icon: <DeleteOutlined />,
              danger: true,
              onClick: () => onDelete(item.id),
            },
          ],
        }}
        trigger={['click']}
      >
        <Button type="text" size="small" icon={<MoreOutlined />} title="更多操作" />
      </Dropdown>
    </List.Item>
  );
}

function CopyList({ items, onCreate, onCopy, onEdit, onDelete, onReorder }) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = items.findIndex((item) => item.id === active.id);
    const newIndex = items.findIndex((item) => item.id === over.id);
    onReorder(arrayMove(items, oldIndex, newIndex).map((item) => item.id));
  };

  return (
    <Flex vertical gap={8} className="copy-panel">
      <Button type="primary" size="small" icon={<PlusOutlined />} onClick={onCreate}>
        新增复制内容
      </Button>
      {items.length === 0 ? (
        <Flex className="todo-list empty-list" justify="center" align="center">
          <Empty description="暂无复制内容" />
        </Flex>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
            <List
              className="todo-list copy-list"
              dataSource={items}
              renderItem={(item) => (
                <CopyListItem
                  key={item.id}
                  item={item}
                  onCopy={onCopy}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              )}
            />
          </SortableContext>
        </DndContext>
      )}
    </Flex>
  );
}

export default CopyList;
