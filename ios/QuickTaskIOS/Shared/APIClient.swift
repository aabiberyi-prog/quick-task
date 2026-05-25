import Foundation

enum APIClientError: Error, Equatable, LocalizedError {
    case invalidResponse
    case httpStatus(Int, String?)
    case missingToken

    var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return "Invalid server response"
        case let .httpStatus(statusCode, body):
            if let body, !body.isEmpty {
                return "HTTP \(statusCode): \(body)"
            }
            return "HTTP \(statusCode)"
        case .missingToken:
            return "Pairing response did not include a token"
        }
    }
}

enum APIEndpoint: Equatable {
    case pair(code: String, deviceName: String, platform: String)
    case listCopyItems
    case searchCopyItems(query: String)
    case createCopyItem(title: String, text: String, order: Int)
    case updateCopyItem(id: String, title: String, text: String)
    case deleteCopyItem(id: String)
    case uploadImage(copyItemId: String, fileName: String, mimeType: String, data: Data)
    case downloadImage(id: String)
    case downloadThumbnail(id: String)
    case latestClipboard
    case listDevices
    case unbindDevice(id: String)
}

final class APIClient {
    private let baseURL: URL
    private let token: String?
    private let session: URLSession
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    init(baseURL: URL, token: String?, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.token = token
        self.session = session
        self.encoder = JSONEncoder()
        self.decoder = JSONDecoder()
        self.decoder.keyDecodingStrategy = .convertFromSnakeCase
    }

    func pair(code: String, deviceName: String, platform: String) async throws -> PairResult {
        let data = try await performDataRequest(.pair(code: code, deviceName: deviceName, platform: platform))
        return try decodePairResult(from: data)
    }

    func pairToken(code: String, deviceName: String, platform: String) async throws -> String {
        try await pair(code: code, deviceName: deviceName, platform: platform).token
    }

    func listCopyItems() async throws -> [CopyItem] {
        let data = try await performDataRequest(.listCopyItems)
        return try decoder.decode(CopyItemsResponse.self, from: data).items
    }

    func searchCopyItems(query: String) async throws -> [CopyItem] {
        let data = try await performDataRequest(.searchCopyItems(query: query))
        return try decoder.decode(CopyItemsResponse.self, from: data).items
    }

    func createCopyItem(title: String, text: String, order: Int) async throws -> CopyItem {
        let data = try await performDataRequest(.createCopyItem(title: title, text: text, order: order))
        return try decoder.decode(CopyItem.self, from: data)
    }

    func updateCopyItem(id: String, title: String, text: String) async throws -> CopyItem {
        let data = try await performDataRequest(.updateCopyItem(id: id, title: title, text: text))
        return try decoder.decode(CopyItem.self, from: data)
    }

    func deleteCopyItem(id: String) async throws {
        _ = try await performDataRequest(.deleteCopyItem(id: id))
    }

    func uploadImage(copyItemId: String, fileName: String, mimeType: String, data: Data) async throws -> CopyImage {
        let responseData = try await performDataRequest(.uploadImage(
            copyItemId: copyItemId,
            fileName: fileName,
            mimeType: mimeType,
            data: data
        ))
        return try decoder.decode(CopyImage.self, from: responseData)
    }

    func downloadImage(id: String) async throws -> Data {
        try await performDataRequest(.downloadImage(id: id))
    }

    func downloadThumbnail(id: String) async throws -> Data {
        try await performDataRequest(.downloadThumbnail(id: id))
    }

    func latestClipboard() async throws -> LatestClipboard {
        let data = try await performDataRequest(.latestClipboard)
        return try decodeLatestClipboard(from: data)
    }

    func listDevices() async throws -> [Device] {
        let data = try await performDataRequest(.listDevices)
        return try decoder.decode(DevicesResponse.self, from: data).devices
    }

    func unbindDevice(id: String) async throws {
        _ = try await performDataRequest(.unbindDevice(id: id))
    }

    func makeRequest(for endpoint: APIEndpoint) throws -> URLRequest {
        var request = URLRequest(url: url(for: endpoint))
        request.httpMethod = method(for: endpoint)

        if let token, !token.isEmpty {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        switch endpoint {
        case let .pair(code, deviceName, platform):
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try encoder.encode(PairRequest(code: code, deviceName: deviceName, platform: platform))
        case let .createCopyItem(title, text, order):
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try encoder.encode(CopyItemCreateRequest(title: title, text: text, order: order))
        case let .updateCopyItem(_, title, text):
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try encoder.encode(CopyItemUpdateRequest(title: title, text: text))
        case let .uploadImage(_, fileName, mimeType, data):
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try encoder.encode(ImageUploadRequest(
                fileName: fileName,
                mimeType: mimeType,
                dataBase64: data.base64EncodedString()
            ))
        case .listCopyItems, .searchCopyItems, .deleteCopyItem, .downloadImage, .downloadThumbnail, .latestClipboard, .listDevices, .unbindDevice:
            break
        }

        return request
    }

    func decodePairToken(from data: Data) throws -> String {
        try decodePairResult(from: data).token
    }

    func decodePairResult(from data: Data) throws -> PairResult {
        let response = try decoder.decode(PairResponse.self, from: data)
        guard !response.token.isEmpty else {
            throw APIClientError.missingToken
        }
        return PairResult(deviceId: response.deviceId, token: response.token)
    }

    func decodeLatestClipboard(from data: Data) throws -> LatestClipboard {
        try decoder.decode(LatestClipboard.self, from: data)
    }

    private func performDataRequest(_ endpoint: APIEndpoint) async throws -> Data {
        let request = try makeRequest(for: endpoint)
        let (data, response) = try await session.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIClientError.invalidResponse
        }
        guard (200..<300).contains(httpResponse.statusCode) else {
            let body = String(data: data, encoding: .utf8)
            throw APIClientError.httpStatus(httpResponse.statusCode, body)
        }
        return data
    }

    private func url(for endpoint: APIEndpoint) -> URL {
        switch endpoint {
        case .pair:
            return baseURL.appendingPathComponent("devices").appendingPathComponent("pair")
        case .listCopyItems:
            return baseURL.appendingPathComponent("copy-items")
        case let .searchCopyItems(query):
            var components = URLComponents(url: baseURL.appendingPathComponent("copy-items").appendingPathComponent("search"), resolvingAgainstBaseURL: false)!
            components.queryItems = [URLQueryItem(name: "q", value: query)]
            return components.url!
        case .createCopyItem:
            return baseURL.appendingPathComponent("copy-items")
        case let .updateCopyItem(id, _, _), let .deleteCopyItem(id):
            return baseURL.appendingPathComponent("copy-items").appendingPathComponent(id)
        case let .uploadImage(copyItemId, _, _, _):
            return baseURL
                .appendingPathComponent("copy-items")
                .appendingPathComponent(copyItemId)
                .appendingPathComponent("images")
        case let .downloadImage(id):
            return baseURL
                .appendingPathComponent("images")
                .appendingPathComponent(id)
        case let .downloadThumbnail(id):
            return baseURL
                .appendingPathComponent("images")
                .appendingPathComponent(id)
                .appendingPathComponent("thumbnail")
        case .latestClipboard:
            return baseURL.appendingPathComponent("clipboard").appendingPathComponent("latest")
        case .listDevices:
            return baseURL.appendingPathComponent("devices")
        case let .unbindDevice(id):
            return baseURL.appendingPathComponent("devices").appendingPathComponent(id)
        }
    }

    private func method(for endpoint: APIEndpoint) -> String {
        switch endpoint {
        case .pair, .createCopyItem, .uploadImage:
            return "POST"
        case .listCopyItems, .searchCopyItems, .downloadImage, .downloadThumbnail, .latestClipboard, .listDevices:
            return "GET"
        case .updateCopyItem:
            return "PATCH"
        case .deleteCopyItem, .unbindDevice:
            return "DELETE"
        }
    }
}

struct PairResult: Equatable {
    let deviceId: String
    let token: String
}

private struct PairRequest: Encodable {
    let code: String
    let deviceName: String
    let platform: String
}

private struct PairResponse: Decodable {
    let deviceId: String
    let token: String
}

private struct CopyItemCreateRequest: Encodable {
    let title: String
    let text: String
    let order: Int
}

private struct CopyItemUpdateRequest: Encodable {
    let title: String
    let text: String
}

private struct ImageUploadRequest: Encodable {
    let fileName: String
    let mimeType: String
    let dataBase64: String
}

private struct CopyItemsResponse: Decodable {
    let items: [CopyItem]
}

private struct DevicesResponse: Decodable {
    let devices: [Device]
}
