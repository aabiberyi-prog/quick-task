import Foundation

struct Device: Codable, Identifiable, Equatable {
    let id: String
    var name: String
    var platform: String
    var lastSeenAt: String?
}

struct CopyImage: Codable, Identifiable, Equatable {
    let id: String
    let copyItemId: String
    var fileName: String
    var mimeType: String
    var sizeBytes: Int
    var thumbnailPath: String?
}

struct CopyItem: Codable, Identifiable, Equatable {
    let id: String
    var title: String
    var text: String
    var order: Int
    var images: [CopyImage]
    var updatedAt: String
    var deletedAt: String?
    var lastUsedAt: String?
}

struct LatestClipboard: Codable, Equatable {
    var kind: String
    var text: String?
    var imageId: String?
    var updatedAt: String
}
