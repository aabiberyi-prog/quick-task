import SwiftUI
import UIKit

struct PairingView: View {
    @EnvironmentObject private var settings: AppSettings
    @Environment(\.dismiss) private var dismiss

    @State private var serverURL: String
    @State private var pairingCode = ""
    @State private var deviceName: String
    @State private var errorText: String?
    @State private var isPairing = false

    init() {
        _serverURL = State(initialValue: "")
        _deviceName = State(initialValue: UIDevice.current.name)
    }

    var body: some View {
        Form {
            Section("配对信息") {
                TextField("服务器 URL", text: $serverURL)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                TextField("配对码", text: $pairingCode)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                TextField("设备名称", text: $deviceName)
            }

            if let errorText {
                Section {
                    Text(errorText)
                        .foregroundStyle(.red)
                }
            }

            Section {
                Button {
                    Task { await pair() }
                } label: {
                    if isPairing {
                        ProgressView()
                    } else {
                        Text("配对")
                    }
                }
                .disabled(isPairing)
            }
        }
        .navigationTitle("设备配对")
        .onAppear {
            if serverURL.isEmpty {
                serverURL = settings.serverURL
            }
            if deviceName.isEmpty {
                deviceName = settings.deviceName.isEmpty ? UIDevice.current.name : settings.deviceName
            }
        }
    }

    private func pair() async {
        let trimmedURL = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedCode = pairingCode.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedName = deviceName.trimmingCharacters(in: .whitespacesAndNewlines)

        guard let url = SyncServerURLValidator.url(from: trimmedURL) else {
            errorText = "请输入有效的服务器 URL"
            return
        }
        guard !trimmedCode.isEmpty else {
            errorText = "请输入配对码"
            return
        }
        guard !trimmedName.isEmpty else {
            errorText = "请输入设备名称"
            return
        }

        isPairing = true
        errorText = nil

        do {
            let client = APIClient(baseURL: url, token: nil)
            let result = try await client.pair(code: trimmedCode, deviceName: trimmedName, platform: "ios_app")
            settings.savePairing(serverURL: url.absoluteString, pairResult: result, deviceName: trimmedName)
            dismiss()
        } catch {
            errorText = "配对失败：\(error.localizedDescription)"
        }

        isPairing = false
    }
}
