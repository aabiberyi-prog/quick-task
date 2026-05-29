import Foundation

final class KeyboardDataSource {
    static let defaultVisibleRowLimit = 6

    private let items: [CopyItem]
    let loadError: Error?

    init(store: AppGroupStore = AppGroupStore()) {
        do {
            self.items = Self.prepare(try store.loadCopyItems())
            self.loadError = nil
        } catch {
            self.items = []
            self.loadError = error
        }
    }

    init(items: [CopyItem]) {
        self.items = Self.prepare(items)
        self.loadError = nil
    }

    func visibleItems(limit: Int = KeyboardDataSource.defaultVisibleRowLimit) -> [CopyItem] {
        Array(items.prefix(max(0, limit)))
    }

    func search(_ query: String, limit: Int = KeyboardDataSource.defaultVisibleRowLimit) -> [CopyItem] {
        let trimmedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedQuery.isEmpty else {
            return visibleItems(limit: limit)
        }

        return Array(items.filter { item in
            item.title.localizedCaseInsensitiveContains(trimmedQuery)
                || item.text.localizedCaseInsensitiveContains(trimmedQuery)
        }.prefix(max(0, limit)))
    }

    private static func prepare(_ items: [CopyItem]) -> [CopyItem] {
        items
            .filter { $0.deletedAt == nil }
            .sorted { lhs, rhs in
                if lhs.order == rhs.order {
                    return lhs.title < rhs.title
                }
                return lhs.order < rhs.order
            }
    }
}
