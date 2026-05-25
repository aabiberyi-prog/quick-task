import SwiftUI

struct CopyItemsView: View {
    @EnvironmentObject private var settings: AppSettings

    @State private var items: [CopyItem] = []
    @State private var searchText = ""
    @State private var isLoading = false
    @State private var errorText: String?
    @State private var editorItem: CopyItem?
    @State private var isAdding = false

    private let store = AppGroupStore()
    private let imageCache = ImageCache()

    var body: some View {
        NavigationStack {
            List {
                if let errorText {
                    Section {
                        Text(errorText)
                            .foregroundStyle(.secondary)
                    }
                }

                Section {
                    ForEach(sortedItems) { item in
                        Button {
                            editorItem = item
                        } label: {
                            CopyItemRow(item: item)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .overlay {
                if isLoading && items.isEmpty {
                    ProgressView("加载中")
                }
            }
            .navigationTitle("内容")
            .searchable(text: $searchText, prompt: "搜索标题或正文")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        Task { await loadItems() }
                    } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        isAdding = true
                    } label: {
                        Label("新增", systemImage: "plus")
                    }
                }
            }
            .sheet(isPresented: $isAdding) {
                NavigationStack {
                    CopyItemEditorView(item: nil) {
                        Task { await loadItems() }
                    }
                }
            }
            .sheet(item: $editorItem) { item in
                NavigationStack {
                    CopyItemEditorView(item: item) {
                        Task { await loadItems() }
                    }
                }
            }
            .task {
                await loadItems()
            }
            .onChange(of: searchText) {
                Task { await loadItems() }
            }
        }
    }

    private var sortedItems: [CopyItem] {
        items.sorted {
            if $0.order == $1.order {
                return $0.title.localizedCompare($1.title) == .orderedAscending
            }
            return $0.order < $1.order
        }
    }

    private func loadItems() async {
        isLoading = true
        defer { isLoading = false }

        do {
            let loadedItems: [CopyItem]
            if settings.isPaired {
                let client = try settings.apiClient()
                let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
                loadedItems = query.isEmpty
                    ? try await client.listCopyItems()
                    : try await client.searchCopyItems(query: query)
                var imageWarning: String?
                if CopyItemsCachePolicy.shouldWriteSharedCache(searchQuery: query) {
                    try store.saveCopyItems(loadedItems)
                    imageWarning = await cacheImages(for: loadedItems, using: client)
                }
                if CopyItemsCachePolicy.shouldFetchLatestClipboard(searchQuery: query),
                   let latestClipboard = try? await client.latestClipboard() {
                    try? store.saveLatestClipboard(latestClipboard)
                }
                settings.markSyncSuccess()
                errorText = imageWarning
            } else {
                loadedItems = try store.loadCopyItems()
                errorText = loadedItems.isEmpty ? "未配对。完成配对后可从服务器同步内容。" : "当前显示离线缓存。"
            }
            items = loadedItems
        } catch {
            settings.markSyncFailure(error)
            do {
                items = try store.loadCopyItems()
                errorText = "同步失败，当前显示缓存：\(error.localizedDescription)"
            } catch {
                errorText = "无法加载内容：\(error.localizedDescription)"
            }
        }
    }

    private func cacheImages(for items: [CopyItem], using client: APIClient) async -> String? {
        var imageFailures = 0
        let images = items.flatMap(\.images)

        for image in images {
            do {
                let data = try await client.downloadImage(id: image.id)
                try imageCache.saveImageData(data, for: image)
            } catch {
                imageFailures += 1
                continue
            }

            do {
                let thumbnailData = try await client.downloadThumbnail(id: image.id)
                try imageCache.saveThumbnailData(thumbnailData, for: image)
            } catch {
                // Thumbnail cache is best effort; the keyboard only requires the original image.
            }
        }

        do {
            try imageCache.evictImages(keeping: Set(images.map(\.id)))
        } catch {
            imageFailures += 1
        }

        return imageFailures > 0 ? "部分图片缓存失败，键盘可能提示缓存不存在。" : nil
    }
}

enum CopyItemsCachePolicy {
    static func shouldWriteSharedCache(searchQuery: String) -> Bool {
        searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    static func shouldFetchLatestClipboard(searchQuery: String) -> Bool {
        searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

private struct CopyItemRow: View {
    let item: CopyItem

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(item.title)
                    .font(.headline)
                    .foregroundStyle(.primary)
                Spacer()
                Label("\(item.images.count)", systemImage: "photo.on.rectangle")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Text(previewText)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .lineLimit(2)
        }
        .padding(.vertical, 4)
    }

    private var previewText: String {
        let trimmed = item.text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "无正文" : trimmed
    }
}
