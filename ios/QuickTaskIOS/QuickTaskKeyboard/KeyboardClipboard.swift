import UIKit

struct KeyboardClipboardResult: Equatable {
    let didCopy: Bool
    let message: String
}

protocol KeyboardPasteboardWriting {
    func writeImage(_ image: UIImage) -> Bool
}

extension UIPasteboard: KeyboardPasteboardWriting {
    func writeImage(_ image: UIImage) -> Bool {
        let previousChangeCount = changeCount
        self.image = image
        return hasImages && changeCount != previousChangeCount
    }
}

final class KeyboardClipboard {
    private let imageURLResolver: (CopyImage) throws -> URL
    private let imageLoader: (URL) -> UIImage?
    private let pasteboardWriter: KeyboardPasteboardWriting

    init(
        imageCache: ImageCache = ImageCache(),
        pasteboardWriter: KeyboardPasteboardWriting = UIPasteboard.general
    ) {
        self.imageURLResolver = { try imageCache.existingImageURL(for: $0) }
        self.imageLoader = { UIImage(contentsOfFile: $0.path) }
        self.pasteboardWriter = pasteboardWriter
    }

    init(
        imageURLResolver: @escaping (CopyImage) throws -> URL,
        imageLoader: @escaping (URL) -> UIImage?,
        pasteboardWriter: KeyboardPasteboardWriting
    ) {
        self.imageURLResolver = imageURLResolver
        self.imageLoader = imageLoader
        self.pasteboardWriter = pasteboardWriter
    }

    func copyFirstImage(from item: CopyItem, hasFullAccess: Bool) -> KeyboardClipboardResult {
        guard hasFullAccess else {
            return KeyboardClipboardResult(didCopy: false, message: "请先允许完全访问后再复制图片")
        }

        guard let image = item.images.first else {
            return KeyboardClipboardResult(didCopy: false, message: "没有可复制的图片")
        }

        do {
            let imageURL = try imageURLResolver(image)
            guard let uiImage = imageLoader(imageURL) else {
                return KeyboardClipboardResult(didCopy: false, message: "图片缓存不可读取")
            }

            guard pasteboardWriter.writeImage(uiImage) else {
                return KeyboardClipboardResult(didCopy: false, message: "图片复制失败，请确认完全访问已开启")
            }
            return KeyboardClipboardResult(didCopy: true, message: "已复制首张图片，请手动粘贴发送")
        } catch ImageCacheError.fileMissing(_) {
            return KeyboardClipboardResult(didCopy: false, message: "图片缓存不存在，请先在主 App 同步")
        } catch {
            return KeyboardClipboardResult(didCopy: false, message: "图片缓存不可用")
        }
    }
}
