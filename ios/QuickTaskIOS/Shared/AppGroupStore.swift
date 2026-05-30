import Foundation

enum AppGroupStoreError: Error, Equatable {
    case unavailable(String)
}

enum QuickTaskAppGroup {
    static let fallbackIdentifier = "group.com.local.quicktask"

    static var identifier: String {
        Bundle.main.object(forInfoDictionaryKey: "QuickTaskAppGroupIdentifier") as? String ?? fallbackIdentifier
    }
}

final class AppGroupStore {
    private enum Keys {
        static let copyItems = "copyItems"
        static let latestClipboard = "latestClipboard"
    }

    private let suiteName: String
    private let defaults: UserDefaults?
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    init(suiteName: String = QuickTaskAppGroup.identifier) {
        self.suiteName = suiteName
        self.defaults = UserDefaults(suiteName: suiteName)
    }

    func saveCopyItems(_ items: [CopyItem]) throws {
        let defaults = try requireDefaults()
        defaults.set(try encoder.encode(items), forKey: Keys.copyItems)
        defaults.synchronize()
    }

    func loadCopyItems() throws -> [CopyItem] {
        let defaults = try requireDefaults()
        guard let data = defaults.data(forKey: Keys.copyItems) else {
            return []
        }
        return try decoder.decode([CopyItem].self, from: data)
    }

    func saveLatestClipboard(_ clipboard: LatestClipboard) throws {
        let defaults = try requireDefaults()
        defaults.set(try encoder.encode(clipboard), forKey: Keys.latestClipboard)
        defaults.synchronize()
    }

    func loadLatestClipboard() throws -> LatestClipboard? {
        let defaults = try requireDefaults()
        guard let data = defaults.data(forKey: Keys.latestClipboard) else {
            return nil
        }
        return try decoder.decode(LatestClipboard.self, from: data)
    }

    func cacheSizeBytes() throws -> Int {
        let defaults = try requireDefaults()
        return [Keys.copyItems, Keys.latestClipboard].reduce(0) { total, key in
            total + (defaults.data(forKey: key)?.count ?? 0)
        }
    }

    func clearCache() throws {
        let defaults = try requireDefaults()
        defaults.removeObject(forKey: Keys.copyItems)
        defaults.removeObject(forKey: Keys.latestClipboard)
        defaults.synchronize()
    }

    private func requireDefaults() throws -> UserDefaults {
        guard let defaults else {
            throw AppGroupStoreError.unavailable(suiteName)
        }
        return defaults
    }
}
