import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var settings: AppSettings

    @State private var cacheSizeText = "计算中"
    @State private var cacheErrorText: String?

    private let store = AppGroupStore()
    private let imageCache = ImageCache()

    var body: some View {
        NavigationStack {
            Form {
                Section("同步") {
                    LabeledContent("状态", value: syncStatusText)
                    LabeledContent("最近同步", value: settings.lastSyncAt.isEmpty ? "暂无" : settings.lastSyncAt)
                    if let lastSyncError = settings.lastSyncError {
                        Text(lastSyncError)
                            .foregroundStyle(.red)
                    }
                }

                Section("配对") {
                    if settings.isPaired {
                        LabeledContent("服务器", value: settings.serverURL)
                        LabeledContent("设备名称", value: settings.deviceName)
                        NavigationLink("重新配对") {
                            PairingView()
                        }
                        Button(role: .destructive) {
                            settings.clearPairing()
                        } label: {
                            Text("清除配对")
                        }
                    } else {
                        NavigationLink("配对设备") {
                            PairingView()
                        }
                    }
                }

                Section("键盘设置") {
                    Text("在 iOS 设置中打开“通用” > “键盘” > “键盘” > “添加新键盘”，选择 QuickTask。")
                    Text("如需读取共享缓存，请在键盘设置中允许完全访问。")
                    Text("完全访问仅用于读取本机共享缓存；不要在未信任设备上启用。")
                        .foregroundStyle(.secondary)
                }

                Section("缓存") {
                    LabeledContent("占用空间", value: cacheSizeText)
                    if let cacheErrorText {
                        Text(cacheErrorText)
                            .foregroundStyle(.secondary)
                    }
                    Button(role: .destructive) {
                        clearCache()
                    } label: {
                        Text("清除缓存")
                    }
                }
            }
            .navigationTitle("设置")
            .task {
                refreshCacheSize()
                await refreshLatestClipboard()
            }
        }
    }

    private var syncStatusText: String {
        if !settings.isPaired {
            return "未配对"
        }
        return settings.lastSyncError == nil ? "已配对" : "同步异常"
    }

    private func refreshCacheSize() {
        do {
            let storeBytes = try Int64(store.cacheSizeBytes())
            let imageBytes = try imageCache.cacheSizeBytes()
            cacheSizeText = ByteCountFormatter.string(fromByteCount: storeBytes + imageBytes, countStyle: .file)
            cacheErrorText = nil
        } catch {
            cacheSizeText = "未知"
            cacheErrorText = error.localizedDescription
        }
    }

    private func refreshLatestClipboard() async {
        guard settings.isPaired else {
            return
        }

        do {
            let client = try settings.apiClient()
            let latestClipboard = try await client.latestClipboard()
            try store.saveLatestClipboard(latestClipboard)
            refreshCacheSize()
        } catch {
            return
        }
    }

    private func clearCache() {
        do {
            try store.clearCache()
            try imageCache.clearCache()
            refreshCacheSize()
        } catch {
            cacheErrorText = "清除失败：\(error.localizedDescription)"
        }
    }
}
