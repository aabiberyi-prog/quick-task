import XCTest
@testable import QuickTaskKeyboard

final class KeyboardDataSourceTests: XCTestCase {
    private var suiteNames: [String] = []

    override func tearDown() {
        for suiteName in suiteNames {
            UserDefaults(suiteName: suiteName)?.removePersistentDomain(forName: suiteName)
        }
        suiteNames.removeAll()
        super.tearDown()
    }

    func testSearchMatchesTitleAndTextOnly() {
        let items = [
            copyItem(id: "1", title: "售后", text: "请提供订单号", order: 0, images: [
                copyImage(id: "image-1", fileName: "price-order-photo.png")
            ]),
            copyItem(id: "2", title: "价格", text: "当前价格以页面为准", order: 1, images: [])
        ]
        let dataSource = KeyboardDataSource(items: items)

        XCTAssertEqual(dataSource.search("订单").map(\.id), ["1"])
        XCTAssertEqual(dataSource.search("price-order-photo").map(\.id), [])
    }

    func testDeletedItemsAreFiltered() {
        let items = [
            copyItem(id: "1", title: "可用", text: "保留", order: 0),
            copyItem(id: "2", title: "删除", text: "不显示", order: 1, deletedAt: "2026-05-22T00:01:00Z")
        ]
        let dataSource = KeyboardDataSource(items: items)

        XCTAssertEqual(dataSource.visibleItems().map(\.id), ["1"])
    }

    func testItemsAreSortedByOrder() {
        let items = [
            copyItem(id: "2", title: "第二", text: "B", order: 20),
            copyItem(id: "1", title: "第一", text: "A", order: 10)
        ]
        let dataSource = KeyboardDataSource(items: items)

        XCTAssertEqual(dataSource.visibleItems().map(\.id), ["1", "2"])
    }

    func testDefaultVisibleRowsAreLimited() {
        let items = (0..<KeyboardDataSource.defaultVisibleRowLimit + 2).map {
            copyItem(id: "\($0)", title: "标题\($0)", text: "内容\($0)", order: $0)
        }
        let dataSource = KeyboardDataSource(items: items)

        XCTAssertEqual(dataSource.visibleItems().count, KeyboardDataSource.defaultVisibleRowLimit)
    }

    func testLoadsItemsFromAppGroupStoreCache() throws {
        let suiteName = uniqueSuiteName()
        let store = AppGroupStore(suiteName: suiteName)
        try store.saveCopyItems([
            copyItem(id: "2", title: "第二", text: "B", order: 20),
            copyItem(id: "1", title: "第一", text: "A", order: 10)
        ])

        let dataSource = KeyboardDataSource(store: store)

        XCTAssertEqual(dataSource.visibleItems().map(\.id), ["1", "2"])
        XCTAssertNil(dataSource.loadError)
    }

    private func uniqueSuiteName() -> String {
        let suiteName = "group.com.local.quicktask.keyboard.tests.\(UUID().uuidString)"
        suiteNames.append(suiteName)
        return suiteName
    }

    private func copyItem(
        id: String,
        title: String,
        text: String,
        order: Int,
        images: [CopyImage] = [],
        deletedAt: String? = nil
    ) -> CopyItem {
        CopyItem(
            id: id,
            title: title,
            text: text,
            order: order,
            images: images,
            updatedAt: "2026-05-22T00:00:00Z",
            deletedAt: deletedAt,
            lastUsedAt: nil
        )
    }

    private func copyImage(id: String, fileName: String) -> CopyImage {
        CopyImage(
            id: id,
            copyItemId: "1",
            fileName: fileName,
            mimeType: "image/png",
            sizeBytes: 100,
            thumbnailPath: nil
        )
    }
}
