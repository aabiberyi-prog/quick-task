import { useEffect, useRef, useState } from 'react';
import { Button, Flex, Input, Modal, Space, Tag, Typography, message } from 'antd';
import { DeleteOutlined, FileImageOutlined, InboxOutlined } from '@ant-design/icons';
import { MAX_COPY_IMAGES, validateImageFile } from '../domain/copy';

const { Text } = Typography;

function fileToImageInput(file) {
  validateImageFile(file);

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        fileName: file.name || 'image',
        mimeType: file.type,
        sizeBytes: file.size,
        dataUrl: reader.result,
      });
    };
    reader.onerror = () => reject(reader.error || new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

function CopyItemEditor({ open, item, onCancel, onSave }) {
  const fileInputRef = useRef(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [images, setImages] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(item?.title ?? '');
    setText(item?.text ?? '');
    setImages(item?.images ?? []);
    setSaving(false);
  }, [item, open]);

  const appendFiles = async (files) => {
    const incomingFiles = Array.from(files ?? []).filter((file) => file.type?.startsWith('image/'));
    if (incomingFiles.length === 0) return;

    if (images.length + incomingFiles.length > MAX_COPY_IMAGES) {
      message.error(`每条最多 ${MAX_COPY_IMAGES} 张图片`);
      return;
    }

    try {
      const nextImages = await Promise.all(incomingFiles.map(fileToImageInput));
      setImages((current) => [...current, ...nextImages]);
    } catch (error) {
      console.error('Failed to append images', error);
      message.error(error.message || '图片添加失败');
    }
  };

  const handlePaste = (event) => {
    const files = Array.from(event.clipboardData?.items ?? [])
      .filter((itemData) => itemData.kind === 'file' && itemData.type.startsWith('image/'))
      .map((itemData) => itemData.getAsFile())
      .filter(Boolean);

    if (files.length > 0) {
      event.preventDefault();
      appendFiles(files);
    }
  };

  const handleSave = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      message.error('请输入标题');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        title: trimmedTitle,
        text,
        images: images.map((image) => ({
          id: image.id,
          fileName: image.fileName,
          mimeType: image.mimeType,
          dataUrl: image.dataUrl,
        })),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={item ? '编辑复制内容' : '新增复制内容'}
      open={open}
      onCancel={onCancel}
      onOk={handleSave}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      width={360}
      destroyOnHidden
    >
      <Flex vertical gap={10} className="copy-editor" onPaste={handlePaste}>
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={120}
          placeholder="标题"
        />
        <Input.TextArea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          maxLength={10000}
          placeholder="正文，可直接 Ctrl+V 粘贴图片"
        />
        <div className="copy-drop-zone" onClick={() => fileInputRef.current?.click()}>
          <InboxOutlined />
          <Text>选择图片，或在正文区域 Ctrl+V 粘贴图片</Text>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
          multiple
          hidden
          onChange={(event) => {
            appendFiles(event.target.files);
            event.target.value = '';
          }}
        />
        {images.length > 0 && (
          <Flex vertical gap={6}>
            {images.map((image, index) => (
              <Space key={`${image.id || image.fileName}-${index}`} className="copy-image-row">
                <FileImageOutlined />
                <Text ellipsis className="copy-image-name">
                  {image.fileName}
                </Text>
                {image.dataUrl ? <Tag color="processing">新</Tag> : <Tag>已存</Tag>}
                <Button
                  type="text"
                  size="small"
                  icon={<DeleteOutlined />}
                  title="移除图片"
                  onClick={() => setImages((current) => current.filter((_, imageIndex) => imageIndex !== index))}
                />
              </Space>
            ))}
          </Flex>
        )}
      </Flex>
    </Modal>
  );
}

export default CopyItemEditor;
