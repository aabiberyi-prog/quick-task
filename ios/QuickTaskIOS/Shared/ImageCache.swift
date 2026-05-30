import Foundation

enum ImageCacheError: Error, Equatable {
    case appGroupUnavailable(String)
    case fileMissing(String)
}

final class ImageCache {
    private let suiteName: String
    private let fileManager: FileManager
    private let directoryURLProvider: (() throws -> URL)?

    init(
        suiteName: String = QuickTaskAppGroup.identifier,
        fileManager: FileManager = .default,
        directoryURLProvider: (() throws -> URL)? = nil
    ) {
        self.suiteName = suiteName
        self.fileManager = fileManager
        self.directoryURLProvider = directoryURLProvider
    }

    func cacheDirectoryURL() throws -> URL {
        if let directoryURLProvider {
            let directoryURL = try directoryURLProvider()
            try fileManager.createDirectory(at: directoryURL, withIntermediateDirectories: true)
            return directoryURL
        }

        guard let containerURL = fileManager.containerURL(forSecurityApplicationGroupIdentifier: suiteName) else {
            throw ImageCacheError.appGroupUnavailable(suiteName)
        }

        let directoryURL = containerURL.appendingPathComponent("ImageCache", isDirectory: true)
        try fileManager.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        return directoryURL
    }

    func imageURL(for image: CopyImage) throws -> URL {
        try cacheDirectoryURL().appendingPathComponent(Self.cacheFileName(prefix: "image", imageID: image.id, fileExtension: Self.fileExtension(for: image)))
    }

    func thumbnailURL(for image: CopyImage) throws -> URL {
        try cacheDirectoryURL().appendingPathComponent(Self.cacheFileName(prefix: "thumb", imageID: image.id, fileExtension: "webp"))
    }

    func existingImageURL(for image: CopyImage) throws -> URL {
        try existingCachedFileURL(prefix: "image", imageID: image.id, fileExtension: Self.fileExtension(for: image))
    }

    func existingThumbnailURL(for image: CopyImage) throws -> URL {
        try existingCachedFileURL(prefix: "thumb", imageID: image.id, fileExtension: "webp")
    }

    @discardableResult
    func saveImageData(_ data: Data, for image: CopyImage) throws -> URL {
        let fileURL = try imageURL(for: image)
        try data.write(to: fileURL, options: .atomic)
        return fileURL
    }

    @discardableResult
    func saveThumbnailData(_ data: Data, for image: CopyImage) throws -> URL {
        let fileURL = try thumbnailURL(for: image)
        try data.write(to: fileURL, options: .atomic)
        return fileURL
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
        let cacheKeys = Set(imageIds.map(Self.safeCacheKey(for:)))

        for fileURL in files where shouldEvict(fileURL: fileURL, keepingCacheKeys: cacheKeys) {
            try fileManager.removeItem(at: fileURL)
        }
    }

    func cacheSizeBytes() throws -> Int64 {
        let directoryURL = try cacheDirectoryURL()
        let files = try fileManager.contentsOfDirectory(at: directoryURL, includingPropertiesForKeys: [.fileSizeKey])
        return try files.reduce(Int64(0)) { total, fileURL in
            let values = try fileURL.resourceValues(forKeys: [.fileSizeKey])
            return total + Int64(values.fileSize ?? 0)
        }
    }

    func clearCache() throws {
        let directoryURL = try cacheDirectoryURL()
        let files = try fileManager.contentsOfDirectory(at: directoryURL, includingPropertiesForKeys: nil)
        for fileURL in files {
            try fileManager.removeItem(at: fileURL)
        }
    }

    static func cacheFileName(prefix: String, imageID: String, fileExtension: String) -> String {
        "\(prefix)-\(safeCacheKey(for: imageID)).\(safeFileExtension(fileExtension))"
    }

    static func fileExtension(for image: CopyImage) -> String {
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
        case "image/webp":
            return "webp"
        default:
            return "bin"
        }
    }

    private func shouldEvict(fileURL: URL, keepingCacheKeys: Set<String>) -> Bool {
        let name = fileURL.deletingPathExtension().lastPathComponent
        let prefixes = ["image-", "thumb-"]
        guard let prefix = prefixes.first(where: { name.hasPrefix($0) }) else {
            return false
        }
        let cacheKey = String(name.dropFirst(prefix.count))
        return !keepingCacheKeys.contains(cacheKey)
    }

    private func existingCachedFileURL(prefix: String, imageID: String, fileExtension: String) throws -> URL {
        guard let containerURL = fileManager.containerURL(forSecurityApplicationGroupIdentifier: suiteName) else {
            throw ImageCacheError.appGroupUnavailable(suiteName)
        }

        let fileURL = containerURL
            .appendingPathComponent("ImageCache", isDirectory: true)
            .appendingPathComponent(Self.cacheFileName(prefix: prefix, imageID: imageID, fileExtension: fileExtension))
        guard fileManager.fileExists(atPath: fileURL.path) else {
            throw ImageCacheError.fileMissing(fileURL.path)
        }
        return fileURL
    }

    private static func safeCacheKey(for value: String) -> String {
        let encoded = value.utf8.map { String(format: "%02x", $0) }.joined()
        return encoded.isEmpty ? "empty" : encoded
    }

    private static func safeFileExtension(_ value: String) -> String {
        isSafeFileExtension(value) ? value.lowercased() : "bin"
    }

    private static func isSafeFileExtension(_ value: String) -> Bool {
        !value.isEmpty && value.allSatisfy { character in
            character.isLetter || character.isNumber
        }
    }
}
