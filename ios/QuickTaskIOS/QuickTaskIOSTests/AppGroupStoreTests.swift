import XCTest
@testable import QuickTaskApp

final class AppGroupStoreTests: XCTestCase {
    func testCopyItemsRoundTrip() throws {
        let store = AppGroupStore(suiteName: uniqueSuiteName())
        let items = [
            CopyItem(
                id: "copy-1",
                title: "Support",
                text: "Please provide the order number",
                order: 0,
                images: [],
                updatedAt: "2026-05-22T00:00:00Z",
                deletedAt: nil,
                lastUsedAt: nil
            )
        ]

        try store.saveCopyItems(items)

        XCTAssertEqual(try store.loadCopyItems(), items)
    }

    func testLatestClipboardRoundTrip() throws {
        let store = AppGroupStore(suiteName: uniqueSuiteName())
        let clipboard = LatestClipboard(
            kind: "text",
            text: "hello",
            imageId: nil,
            updatedAt: "2026-05-22T00:01:00Z"
        )

        try store.saveLatestClipboard(clipboard)

        XCTAssertEqual(try store.loadLatestClipboard(), clipboard)
    }

    func testEmptyStoreReturnsEmptyValues() throws {
        let store = AppGroupStore(suiteName: uniqueSuiteName())

        XCTAssertEqual(try store.loadCopyItems(), [])
        XCTAssertNil(try store.loadLatestClipboard())
    }

    private func uniqueSuiteName() -> String {
        "group.com.local.quicktask.tests.\(UUID().uuidString)"
    }
}
