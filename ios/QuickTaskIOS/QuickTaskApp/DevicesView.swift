import SwiftUI

struct DevicesView: View {
    @EnvironmentObject private var settings: AppSettings

    @State private var devices: [Device] = []
    @State private var isLoading = false
    @State private var errorText: String?

    var body: some View {
        NavigationStack {
            List {
                if !settings.isPaired {
                    Section {
                        NavigationLink("配对设备") {
                            PairingView()
                        }
                    } footer: {
                        Text("完成配对后可查看已绑定设备。")
                    }
                }

                if let errorText {
                    Section {
                        Text(errorText)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("已绑定设备") {
                    if devices.isEmpty && !isLoading {
                        Text("暂无设备")
                            .foregroundStyle(.secondary)
                    }

                    ForEach(devices) { device in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(device.name)
                                .font(.headline)
                            Text(device.platform)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                            if let lastSeenAt = device.lastSeenAt {
                                Text("最近同步：\(lastSeenAt)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .swipeActions {
                            Button(role: .destructive) {
                                Task { await unbind(device) }
                            } label: {
                                Label("解绑", systemImage: "trash")
                            }
                        }
                    }
                }
            }
            .overlay {
                if isLoading && devices.isEmpty {
                    ProgressView("加载中")
                }
            }
            .navigationTitle("设备")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task { await loadDevices() }
                    } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                }
            }
            .task {
                await loadDevices()
            }
        }
    }

    private func loadDevices() async {
        guard settings.isPaired else {
            devices = []
            return
        }

        isLoading = true
        defer { isLoading = false }

        do {
            devices = try await settings.apiClient().listDevices()
            errorText = nil
        } catch {
            settings.markSyncFailure(error)
            errorText = "设备加载失败：\(error.localizedDescription)"
        }
    }

    private func unbind(_ device: Device) async {
        do {
            try await settings.apiClient().unbindDevice(id: device.id)
            devices.removeAll { $0.id == device.id }
            if device.id == settings.currentDeviceID {
                settings.clearPairing()
                errorText = "当前设备已解绑，请重新配对。"
            }
        } catch {
            settings.markSyncFailure(error)
            errorText = "解绑失败：\(error.localizedDescription)"
        }
    }
}
