import XCTest
import UIKit

final class KeyboardClipboardTests: XCTestCase {
    func testCopyImageRequiresFullAccess() {
        let clipboard = KeyboardClipboard(
            imageURLResolver: { _ in URL(fileURLWithPath: "/tmp/missing.png") },
            imageLoader: { _ in UIImage() },
            pasteboardWriter: FakePasteboardWriter(writeSucceeds: true)
        )

        let result = clipboard.copyFirstImage(from: itemWithImage(), hasFullAccess: false)

        XCTAssertFalse(result.didCopy)
        XCTAssertEqual(result.message, "请先允许完全访问后再复制图片")
    }

    func testCopyImageReportsMissingImage() {
        let clipboard = KeyboardClipboard(
            imageURLResolver: { _ in throw ImageCacheError.fileMissing("missing") },
            imageLoader: { _ in UIImage() },
            pasteboardWriter: FakePasteboardWriter(writeSucceeds: true)
        )

        let result = clipboard.copyFirstImage(from: itemWithImage(), hasFullAccess: true)

        XCTAssertFalse(result.didCopy)
        XCTAssertEqual(result.message, "图片缓存不存在，请先在主 App 同步")
    }

    func testCopyImageReportsDecodeFailure() {
        let clipboard = KeyboardClipboard(
            imageURLResolver: { _ in URL(fileURLWithPath: "/tmp/bad.png") },
            imageLoader: { _ in nil },
            pasteboardWriter: FakePasteboardWriter(writeSucceeds: true)
        )

        let result = clipboard.copyFirstImage(from: itemWithImage(), hasFullAccess: true)

        XCTAssertFalse(result.didCopy)
        XCTAssertEqual(result.message, "图片缓存不可读取")
    }

    func testCopyImageReportsPasteboardWriteFailure() {
        let clipboard = KeyboardClipboard(
            imageURLResolver: { _ in URL(fileURLWithPath: "/tmp/image.png") },
            imageLoader: { _ in UIImage() },
            pasteboardWriter: FakePasteboardWriter(writeSucceeds: false)
        )

        let result = clipboard.copyFirstImage(from: itemWithImage(), hasFullAccess: true)

        XCTAssertFalse(result.didCopy)
        XCTAssertEqual(result.message, "图片复制失败，请确认完全访问已开启")
    }

    func testCopyImageSucceedsWhenFullAccessAndWriterSucceeds() {
        let clipboard = KeyboardClipboard(
            imageURLResolver: { _ in URL(fileURLWithPath: "/tmp/image.png") },
            imageLoader: { _ in UIImage() },
            pasteboardWriter: FakePasteboardWriter(writeSucceeds: true)
        )

        let result = clipboard.copyFirstImage(from: itemWithImage(), hasFullAccess: true)

        XCTAssertTrue(result.didCopy)
        XCTAssertEqual(result.message, "已复制首张图片，请手动粘贴发送")
    }

    private func itemWithImage() -> CopyItem {
        CopyItem(
            id: "copy-1",
            title: "图片",
            text: "请查看图片",
            order: 0,
            images: [
                CopyImage(
                    id: "image-1",
                    copyItemId: "copy-1",
                    fileName: "image.png",
                    mimeType: "image/png",
                    sizeBytes: 10,
                    thumbnailPath: nil
                )
            ],
            updatedAt: "2026-05-22T00:00:00Z",
            deletedAt: nil,
            lastUsedAt: nil
        )
    }
}

private final class FakePasteboardWriter: KeyboardPasteboardWriting {
    private let writeSucceeds: Bool

    init(writeSucceeds: Bool) {
        self.writeSucceeds = writeSucceeds
    }

    func writeImage(_ image: UIImage) -> Bool {
        writeSucceeds
    }
}
