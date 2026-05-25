import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct CopyItemEditorView: View {
    private enum Limits {
        static let maxImageBytes = 10 * 1024 * 1024
        static let maxImageCount = 20
    }

    @EnvironmentObject private var settings: AppSettings
    @Environment(\.dismiss) private var dismiss

    let item: CopyItem?
    let onSaved: () -> Void

    @State private var title: String
    @State private var text: String
    @State private var selectedPhotos: [PhotosPickerItem] = []
    @State private var pendingImages: [PendingImage] = []
    @State private var errorText: String?
    @State private var successText: String?
    @State private var isSaving = false

    init(item: CopyItem?, onSaved: @escaping () -> Void) {
        self.item = item
        self.onSaved = onSaved
        _title = State(initialValue: item?.title ?? "")
        _text = State(initialValue: item?.text ?? "")
    }

    var body: some View {
        Form {
            Section("内容") {
                TextField("标题（必填）", text: $title)
                TextEditor(text: $text)
                    .frame(minHeight: 140)
            }

            Section("图片") {
                PhotosPicker(
                    selection: $selectedPhotos,
                    maxSelectionCount: Limits.maxImageCount,
                    matching: .images
                ) {
                    Label("选择图片", systemImage: "photo")
                }

                if imageCount > 0 {
                    Text("当前图片 \(imageCount)/\(Limits.maxImageCount) 张")
                        .foregroundStyle(.secondary)
                }

                ForEach(pendingImages) { image in
                    HStack {
                        Text(image.fileName)
                        Spacer()
                        Text(ByteCountFormatter.string(fromByteCount: Int64(image.data.count), countStyle: .file))
                            .foregroundStyle(.secondary)
                    }
                }
            }

            if let errorText {
                Section {
                    Text(errorText)
                        .foregroundStyle(.red)
                }
            }

            if let successText {
                Section {
                    Text(successText)
                        .foregroundStyle(.secondary)
                }
            }

            Section {
                Button {
                    Task { await save() }
                } label: {
                    if isSaving {
                        ProgressView()
                    } else {
                        Text("保存")
                    }
                }
                .disabled(isSaving)

                if item != nil {
                    Button(role: .destructive) {
                        Task { await delete() }
                    } label: {
                        Text("删除")
                    }
                    .disabled(isSaving)
                }
            }
        }
        .navigationTitle(item == nil ? "新增内容" : "编辑内容")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("取消") { dismiss() }
            }
        }
        .onChange(of: selectedPhotos) { _, newItems in
            Task { await loadImages(from: newItems) }
        }
    }

    private var imageCount: Int {
        (item?.images.count ?? 0) + pendingImages.count
    }

    private func loadImages(from photos: [PhotosPickerItem]) async {
        pendingImages.removeAll()
        errorText = nil
        successText = nil

        for (index, photo) in photos.enumerated() {
            guard imageCount < Limits.maxImageCount else {
                errorText = "图片最多 \(Limits.maxImageCount) 张"
                return
            }

            do {
                guard let data = try await photo.loadTransferable(type: Data.self) else {
                    continue
                }
                guard data.count <= Limits.maxImageBytes else {
                    errorText = "单张图片不能超过 10 MB"
                    return
                }

                let type = imageType(for: photo)
                pendingImages.append(PendingImage(
                    data: data,
                    mimeType: type.mimeType,
                    fileName: "image-\(index + 1).\(type.fileExtension)"
                ))
            } catch {
                errorText = "读取图片失败：\(error.localizedDescription)"
                return
            }
        }
    }

    private func save() async {
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedTitle.isEmpty else {
            errorText = "标题不能为空"
            return
        }
        guard imageCount <= Limits.maxImageCount else {
            errorText = "图片最多 \(Limits.maxImageCount) 张"
            return
        }
        guard settings.isPaired else {
            errorText = "请先完成配对"
            return
        }

        isSaving = true
        errorText = nil
        successText = nil

        do {
            let client = try settings.apiClient()
            let savedItem: CopyItem
            if let item {
                savedItem = try await client.updateCopyItem(id: item.id, title: trimmedTitle, text: text)
            } else {
                savedItem = try await client.createCopyItem(title: trimmedTitle, text: text, order: 0)
            }

            var failedImageCount = 0
            for image in pendingImages {
                do {
                    _ = try await client.uploadImage(
                        copyItemId: savedItem.id,
                        fileName: image.fileName,
                        mimeType: image.mimeType,
                        data: image.data
                    )
                } catch {
                    failedImageCount += 1
                }
            }

            onSaved()
            if failedImageCount == 0 {
                dismiss()
            } else {
                pendingImages.removeAll()
                successText = "内容已保存，\(failedImageCount) 张图片上传失败。"
            }
        } catch {
            errorText = "保存失败：\(error.localizedDescription)"
        }

        isSaving = false
    }

    private func delete() async {
        guard let item else { return }
        guard settings.isPaired else {
            errorText = "请先完成配对"
            return
        }

        isSaving = true
        errorText = nil

        do {
            let client = try settings.apiClient()
            try await client.deleteCopyItem(id: item.id)
            onSaved()
            dismiss()
        } catch {
            errorText = "删除失败：\(error.localizedDescription)"
        }

        isSaving = false
    }

    private func imageType(for item: PhotosPickerItem) -> (mimeType: String, fileExtension: String) {
        let supportedTypes = item.supportedContentTypes
        if supportedTypes.contains(where: { $0.conforms(to: .png) }) {
            return ("image/png", "png")
        }
        if supportedTypes.contains(where: { $0.conforms(to: .gif) }) {
            return ("image/gif", "gif")
        }
        if supportedTypes.contains(where: { $0.conforms(to: .webP) }) {
            return ("image/webp", "webp")
        }
        return ("image/jpeg", "jpg")
    }
}

private struct PendingImage: Identifiable {
    let id = UUID()
    let data: Data
    let mimeType: String
    let fileName: String
}
