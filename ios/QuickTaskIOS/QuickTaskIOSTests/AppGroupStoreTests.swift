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

    func testSaveImageDataWritesToSafeImageCachePath() throws {
        let directory = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        let image = CopyImage(
            id: "../image-1",
            copyItemId: "copy-1",
            fileName: "photo.png",
            mimeType: "image/png",
            sizeBytes: 3,
            thumbnailPath: nil
        )
        let cache = ImageCache(directoryURLProvider: { directory })

        let imageURL = try cache.saveImageData(Data([0, 1, 2]), for: image)
        let thumbnailURL = try cache.saveThumbnailData(Data([3, 4]), for: image)

        XCTAssertEqual(try Data(contentsOf: imageURL), Data([0, 1, 2]))
        XCTAssertEqual(try Data(contentsOf: thumbnailURL), Data([3, 4]))
        XCTAssertTrue(imageURL.path.hasPrefix(directory.path + "/"))
        XCTAssertTrue(thumbnailURL.path.hasPrefix(directory.path + "/"))
    }
}

final class HostAppSyncFlowTests: XCTestCase {
    private var suiteNames: [String] = []

    override func tearDown() {
        for suiteName in suiteNames {
            UserDefaults(suiteName: suiteName)?.removePersistentDomain(forName: suiteName)
        }
        suiteNames.removeAll()
        super.tearDown()
    }

    func testSearchResultsDoNotWriteSharedCache() {
        XCTAssertTrue(CopyItemsCachePolicy.shouldWriteSharedCache(searchQuery: ""))
        XCTAssertTrue(CopyItemsCachePolicy.shouldWriteSharedCache(searchQuery: "   "))
        XCTAssertFalse(CopyItemsCachePolicy.shouldWriteSharedCache(searchQuery: "refund"))
    }

    func testLatestClipboardFetchOnlyRunsForFullRefresh() {
        XCTAssertTrue(CopyItemsCachePolicy.shouldFetchLatestClipboard(searchQuery: ""))
        XCTAssertTrue(CopyItemsCachePolicy.shouldFetchLatestClipboard(searchQuery: "   "))
        XCTAssertFalse(CopyItemsCachePolicy.shouldFetchLatestClipboard(searchQuery: "refund"))
    }

    func testSyncServerURLRejectsNonBaseURLs() {
        XCTAssertNotNil(SyncServerURLValidator.url(from: "https://quicktask.example.com/api"))
        XCTAssertNil(SyncServerURLValidator.url(from: "ftp://quicktask.example.com"))
        XCTAssertNil(SyncServerURLValidator.url(from: "https://user:pass@quicktask.example.com"))
        XCTAssertNil(SyncServerURLValidator.url(from: "https://quicktask.example.com?token=1"))
        XCTAssertNil(SyncServerURLValidator.url(from: "https://quicktask.example.com#pair"))
    }

    @MainActor
    func testAppSettingsStoresAndClearsCurrentDeviceID() {
        let settings = AppSettings(defaults: UserDefaults(suiteName: uniqueSuiteName())!)

        settings.savePairing(
            serverURL: "https://quicktask.example.com",
            pairResult: PairResult(deviceId: "device-1", token: "qt_token"),
            deviceName: "iPhone"
        )

        XCTAssertEqual(settings.currentDeviceID, "device-1")
        XCTAssertEqual(settings.token, "qt_token")

        settings.clearPairing()

        XCTAssertEqual(settings.currentDeviceID, "")
        XCTAssertEqual(settings.token, "")
        XCTAssertFalse(settings.isPaired)
    }

    private func uniqueSuiteName() -> String {
        let suiteName = "group.com.local.quicktask.host.tests.\(UUID().uuidString)"
        suiteNames.append(suiteName)
        return suiteName
    }
}
