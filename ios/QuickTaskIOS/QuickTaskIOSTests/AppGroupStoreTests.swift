import XCTest
@testable import QuickTaskApp

final class AppGroupStoreTests: XCTestCase {
    private var suiteNames: [String] = []

    override func tearDown() {
        for suiteName in suiteNames {
            UserDefaults(suiteName: suiteName)?.removePersistentDomain(forName: suiteName)
        }
        suiteNames.removeAll()
        super.tearDown()
    }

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

    func testCacheSizeAndClearCache() throws {
        let store = AppGroupStore(suiteName: uniqueSuiteName())
        try store.saveCopyItems([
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
        ])

        XCTAssertGreaterThan(try store.cacheSizeBytes(), 0)

        try store.clearCache()

        XCTAssertEqual(try store.cacheSizeBytes(), 0)
        XCTAssertEqual(try store.loadCopyItems(), [])
    }

    private func uniqueSuiteName() -> String {
        let suiteName = "group.com.local.quicktask.tests.\(UUID().uuidString)"
        suiteNames.append(suiteName)
        return suiteName
    }
}

final class ImageCacheTests: XCTestCase {
    func testCacheFileNameEscapesUnsafeImageID() {
        let fileName = ImageCache.cacheFileName(prefix: "image", imageID: "../evil\\nested", fileExtension: "png")
        let cacheDirectory = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
            .appendingPathComponent("ImageCache", isDirectory: true)
        let imageURL = cacheDirectory.appendingPathComponent(fileName, isDirectory: false).standardizedFileURL
        let cachePath = cacheDirectory.standardizedFileURL.path

        XCTAssertFalse(fileName.contains("/"))
        XCTAssertFalse(fileName.contains("\\"))
        XCTAssertFalse(fileName.contains(".."))
        XCTAssertTrue(imageURL.path.hasPrefix(cachePath + "/"))
    }

    func testWebPImagesUseWebPExtension() {
        let image = CopyImage(
            id: "image-1",
            copyItemId: "copy-1",
            fileName: "upload",
            mimeType: "image/webp",
            sizeBytes: 100,
            thumbnailPath: nil
        )

        XCTAssertEqual(ImageCache.fileExtension(for: image), "webp")
    }
}
