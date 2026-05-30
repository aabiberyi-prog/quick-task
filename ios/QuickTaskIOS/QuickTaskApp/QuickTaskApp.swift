import SwiftUI

@main
struct QuickTaskIOSApp: App {
    @StateObject private var settings = AppSettings()

    var body: some Scene {
        WindowGroup {
            TabView {
                CopyItemsView()
                    .tabItem { Label("内容", systemImage: "doc.on.clipboard") }
                DevicesView()
                    .tabItem { Label("设备", systemImage: "iphone.and.arrow.forward") }
                SettingsView()
                    .tabItem { Label("设置", systemImage: "gearshape") }
            }
            .environmentObject(settings)
        }
    }
}

@MainActor
final class AppSettings: ObservableObject {
    private enum Keys {
        static let serverURL = "syncServerURL"
        static let token = "syncToken"
        static let currentDeviceID = "syncCurrentDeviceID"
        static let deviceName = "syncDeviceName"
        static let lastSyncAt = "syncLastSyncAt"
    }

    private let defaults: UserDefaults

    @Published var serverURL: String {
        didSet { defaults.set(serverURL, forKey: Keys.serverURL) }
    }

    @Published var token: String {
        didSet { defaults.set(token, forKey: Keys.token) }
    }

    @Published var currentDeviceID: String {
        didSet { defaults.set(currentDeviceID, forKey: Keys.currentDeviceID) }
    }

    @Published var deviceName: String {
        didSet { defaults.set(deviceName, forKey: Keys.deviceName) }
    }

    @Published var lastSyncAt: String {
        didSet { defaults.set(lastSyncAt, forKey: Keys.lastSyncAt) }
    }

    @Published var lastSyncError: String?

    var isPaired: Bool {
        !serverURL.isEmpty && !token.isEmpty
    }

    init(defaults: UserDefaults = UserDefaults(suiteName: QuickTaskAppGroup.identifier) ?? .standard) {
        self.defaults = defaults
        self.serverURL = defaults.string(forKey: Keys.serverURL) ?? ""
        self.token = defaults.string(forKey: Keys.token) ?? ""
        self.currentDeviceID = defaults.string(forKey: Keys.currentDeviceID) ?? ""
        self.deviceName = defaults.string(forKey: Keys.deviceName) ?? ""
        self.lastSyncAt = defaults.string(forKey: Keys.lastSyncAt) ?? ""
    }

    func savePairing(serverURL: String, pairResult: PairResult, deviceName: String) {
        self.serverURL = serverURL
        self.token = pairResult.token
        self.currentDeviceID = pairResult.deviceId
        self.deviceName = deviceName
        self.lastSyncError = nil
    }

    func clearPairing() {
        serverURL = ""
        token = ""
        currentDeviceID = ""
        deviceName = ""
        lastSyncAt = ""
        lastSyncError = nil
    }

    func markSyncSuccess() {
        lastSyncAt = ISO8601DateFormatter().string(from: Date())
        lastSyncError = nil
    }

    func markSyncFailure(_ error: Error) {
        lastSyncError = error.localizedDescription
    }

    func apiClient() throws -> APIClient {
        guard let url = SyncServerURLValidator.url(from: serverURL) else {
            throw AppSettingsError.invalidServerURL
        }
        return APIClient(baseURL: url, token: token)
    }
}

enum SyncServerURLValidator {
    static func url(from value: String) -> URL? {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let components = URLComponents(string: trimmed),
              ["http", "https"].contains(components.scheme),
              components.host?.isEmpty == false,
              components.user == nil,
              components.password == nil,
              components.query == nil,
              components.fragment == nil,
              let url = components.url else {
            return nil
        }

        return url
    }
}

enum AppSettingsError: LocalizedError {
    case invalidServerURL

    var errorDescription: String? {
        switch self {
        case .invalidServerURL:
            return "服务器 URL 无效"
        }
    }
}
