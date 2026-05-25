import Foundation

enum ImageCacheError: Error, Equatable {
    case appGroupUnavailable(String)
}

final class ImageCache {
    private let suiteName: String
    private let fileManager: FileManager

    init(suiteName: String = "group.com.local.quicktask", fileManager: FileManager = .default) {
        self.suiteName = suiteName
        self.fileManager = fileManager
    }

    func cacheDirectoryURL() throws -> URL {
        guard let containerURL = fileManager.containerURL(forSecurityApplicationGroupIdentifier: suiteName) else {
            throw ImageCacheError.appGroupUnavailable(suiteName)
        }

        let directoryURL = containerURL.appendingPathComponent("ImageCache", isDirectory: true)
        try fileManager.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        return directoryURL
    }

    func imageURL(for image: CopyImage) throws -> URL {
        try cacheDirectoryURL().appendingPathComponent("image-\(image.id).\(fileExtension(for: image))")
    }

    func thumbnailURL(for image: CopyImage) throws -> URL {
        try cacheDirectoryURL().appendingPathComponent("thumb-\(image.id).\(fileExtension(for: image))")
    }

    func recentTextItems(from items: [CopyItem], limit: Int = 200) -> [CopyItem] {
        items
            .filter { $0.deletedAt == nil && !$0.text.isEmpty }
            .sorted { lhs, rhs in
                let leftDate = lhs.lastUsedAt ?? lhs.updatedAt
                let rightDate = rhs.lastUsedAt ?? rhs.updatedAt
                if leftDate == rightDate {
                    return lhs.order < rhs.order
                }
                return leftDate > rightDate
            }
            .prefix(max(0, limit))
            .map { $0 }
    }

    func evictImages(keeping imageIds: Set<String>) throws {
        let directoryURL = try cacheDirectoryURL()
        let files = try fileManager.contentsOfDirectory(at: directoryURL, includingPropertiesForKeys: nil)

        for fileURL in files where shouldEvict(fileURL: fileURL, keeping: imageIds) {
            try fileManager.removeItem(at: fileURL)
        }
    }

    private func shouldEvict(fileURL: URL, keeping imageIds: Set<String>) -> Bool {
        let name = fileURL.deletingPathExtension().lastPathComponent
        let prefixes = ["image-", "thumb-"]
        guard let prefix = prefixes.first(where: { name.hasPrefix($0) }) else {
            return false
        }
        let imageId = String(name.dropFirst(prefix.count))
        return !keeping.contains(imageId)
    }

    private func fileExtension(for image: CopyImage) -> String {
        let fromName = URL(fileURLWithPath: image.fileName).pathExtension
        if isSafeFileExtension(fromName) {
            return fromName.lowercased()
        }

        switch image.mimeType.lowercased() {
        case "image/jpeg":
            return "jpg"
        case "image/png":
            return "png"
        case "image/gif":
            return "gif"
        default:
            return "bin"
        }
    }

    private func isSafeFileExtension(_ value: String) -> Bool {
        !value.isEmpty && value.allSatisfy { character in
            character.isLetter || character.isNumber
        }
    }
}
