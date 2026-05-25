import UIKit

struct KeyboardClipboardResult: Equatable {
    let didCopy: Bool
    let message: String
}

final class KeyboardClipboard {
    private let imageCache: ImageCache
    private let pasteboard: UIPasteboard

    init(imageCache: ImageCache = ImageCache(), pasteboard: UIPasteboard = .general) {
        self.imageCache = imageCache
        self.pasteboard = pasteboard
    }

    func copyFirstImage(from item: CopyItem) -> KeyboardClipboardResult {
        guard let image = item.images.first else {
            return KeyboardClipboardResult(didCopy: false, message: "没有可复制的图片")
        }

        do {
            let imageURL = try imageCache.imageURL(for: image)
            guard let uiImage = UIImage(contentsOfFile: imageURL.path) else {
                return KeyboardClipboardResult(didCopy: false, message: "图片缓存不可读取")
            }

            pasteboard.image = uiImage
            return KeyboardClipboardResult(didCopy: true, message: "已复制首张图片，请手动粘贴发送")
        } catch {
            return KeyboardClipboardResult(didCopy: false, message: "图片缓存不可用")
        }
    }
}
