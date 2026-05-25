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

    func pair(code: String, deviceName: String, platform: String) async throws -> String {
        let data = try await performDataRequest(.pair(code: code, deviceName: deviceName, platform: platform))
        return try decodePairToken(from: data)
    }

    func listCopyItems() async throws -> [CopyItem] {
        let data = try await performDataRequest(.listCopyItems)
        return try decoder.decode(CopyItemsResponse.self, from: data).items
    }

    func searchCopyItems(query: String) async throws -> [CopyItem] {
        let data = try await performDataRequest(.searchCopyItems(query: query))
        return try decoder.decode(CopyItemsResponse.self, from: data).items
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
        case .listCopyItems, .searchCopyItems, .listDevices, .unbindDevice:
            break
        }

        return request
    }

    func decodePairToken(from data: Data) throws -> String {
        let response = try decoder.decode(PairResponse.self, from: data)
        guard !response.token.isEmpty else {
            throw APIClientError.missingToken
        }
        return response.token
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
        case .listDevices:
            return baseURL.appendingPathComponent("devices")
        case let .unbindDevice(id):
            return baseURL.appendingPathComponent("devices").appendingPathComponent(id)
        }
    }

    private func method(for endpoint: APIEndpoint) -> String {
        switch endpoint {
        case .pair:
            return "POST"
        case .listCopyItems, .searchCopyItems, .listDevices:
            return "GET"
        case .unbindDevice:
            return "DELETE"
        }
    }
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

private struct CopyItemsResponse: Decodable {
    let items: [CopyItem]
}

private struct DevicesResponse: Decodable {
    let devices: [Device]
}
