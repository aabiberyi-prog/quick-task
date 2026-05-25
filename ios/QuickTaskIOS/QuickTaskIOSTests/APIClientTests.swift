import XCTest
@testable import QuickTaskApp

final class APIClientTests: XCTestCase {
    func testPairRequestUsesDevicesPairEndpointAndJSONBody() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com/api")!, token: nil)

        let request = try client.makeRequest(for: .pair(code: "ABCD1234", deviceName: "iPhone", platform: "ios_app"))
        let body = try XCTUnwrap(request.httpBody)
        let json = try JSONSerialization.jsonObject(with: body) as? [String: String]

        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.url?.path, "/api/devices/pair")
        XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
        XCTAssertEqual(request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertEqual(json?["code"], "ABCD1234")
        XCTAssertEqual(json?["deviceName"], "iPhone")
        XCTAssertEqual(json?["platform"], "ios_app")
    }

    func testListCopyItemsRequestAddsBearerToken() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        let request = try client.makeRequest(for: .listCopyItems)

        XCTAssertEqual(request.httpMethod, "GET")
        XCTAssertEqual(request.url?.path, "/copy-items")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer qt_test")
    }

    func testLatestClipboardRequestUsesEndpointAndBearerToken() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        let request = try client.makeRequest(for: .latestClipboard)

        XCTAssertEqual(request.httpMethod, "GET")
        XCTAssertEqual(request.url?.path, "/clipboard/latest")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer qt_test")
    }

    func testSearchCopyItemsRequestUsesSearchEndpointAndEncodesQuery() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        let request = try client.makeRequest(for: .searchCopyItems(query: "order #1"))
        let components = try XCTUnwrap(URLComponents(url: try XCTUnwrap(request.url), resolvingAgainstBaseURL: false))

        XCTAssertEqual(request.httpMethod, "GET")
        XCTAssertEqual(request.url?.path, "/copy-items/search")
        XCTAssertEqual(components.queryItems?.count, 1)
        XCTAssertEqual(components.queryItems?.first?.name, "q")
        XCTAssertEqual(components.queryItems?.first?.value, "order #1")
    }

    func testCreateCopyItemRequestUsesJSONBody() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        let request = try client.makeRequest(for: .createCopyItem(title: "Greeting", text: "Hello", order: 7))
        let body = try XCTUnwrap(request.httpBody)
        let json = try JSONSerialization.jsonObject(with: body) as? [String: Any]

        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.url?.path, "/copy-items")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertEqual(json?["title"] as? String, "Greeting")
        XCTAssertEqual(json?["text"] as? String, "Hello")
        XCTAssertEqual(json?["order"] as? Int, 7)
    }

    func testUpdateAndDeleteCopyItemRequestsUseItemEndpoint() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        let update = try client.makeRequest(for: .updateCopyItem(id: "copy-1", title: "Updated", text: "Body"))
        let delete = try client.makeRequest(for: .deleteCopyItem(id: "copy-1"))

        XCTAssertEqual(update.httpMethod, "PATCH")
        XCTAssertEqual(update.url?.path, "/copy-items/copy-1")
        XCTAssertEqual(delete.httpMethod, "DELETE")
        XCTAssertEqual(delete.url?.path, "/copy-items/copy-1")
    }

    func testUploadImageRequestUsesBase64JSONBody() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")
        let data = Data([0, 1, 2])

        let request = try client.makeRequest(for: .uploadImage(
            copyItemId: "copy-1",
            fileName: "image.png",
            mimeType: "image/png",
            data: data
        ))
        let body = try XCTUnwrap(request.httpBody)
        let json = try JSONSerialization.jsonObject(with: body) as? [String: String]

        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.url?.path, "/copy-items/copy-1/images")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertEqual(json?["fileName"], "image.png")
        XCTAssertEqual(json?["mimeType"], "image/png")
        XCTAssertEqual(json?["dataBase64"], data.base64EncodedString())
    }

    func testDownloadImageRequestsUseImageEndpointsAndBearerToken() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        let image = try client.makeRequest(for: .downloadImage(id: "image-1"))
        let thumbnail = try client.makeRequest(for: .downloadThumbnail(id: "image-1"))

        XCTAssertEqual(image.httpMethod, "GET")
        XCTAssertEqual(image.url?.path, "/images/image-1")
        XCTAssertEqual(image.value(forHTTPHeaderField: "Authorization"), "Bearer qt_test")
        XCTAssertEqual(thumbnail.httpMethod, "GET")
        XCTAssertEqual(thumbnail.url?.path, "/images/image-1/thumbnail")
        XCTAssertEqual(thumbnail.value(forHTTPHeaderField: "Authorization"), "Bearer qt_test")
    }

    func testUnbindDeviceRequestUsesDeleteDeviceEndpoint() throws {
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        let request = try client.makeRequest(for: .unbindDevice(id: "device-1"))

        XCTAssertEqual(request.httpMethod, "DELETE")
        XCTAssertEqual(request.url?.path, "/devices/device-1")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer qt_test")
    }

    func testPairResponseParsesToken() throws {
        let data = #"{"deviceId":"device-1","token":"qt_token"}"#.data(using: .utf8)!
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: nil)

        XCTAssertEqual(try client.decodePairToken(from: data), "qt_token")
    }

    func testPairResponseParsesDeviceIDAndToken() throws {
        let data = #"{"deviceId":"device-1","token":"qt_token"}"#.data(using: .utf8)!
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: nil)

        XCTAssertEqual(try client.decodePairResult(from: data), PairResult(deviceId: "device-1", token: "qt_token"))
    }

    func testLatestClipboardResponseParsesText() throws {
        let data = #"{"id":"shared","sourceDeviceId":"device-1","kind":"text","text":"hello","imageId":null,"updatedAt":"2026-05-25T08:00:00Z"}"#.data(using: .utf8)!
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test")

        XCTAssertEqual(
            try client.decodeLatestClipboard(from: data),
            LatestClipboard(kind: "text", text: "hello", imageId: nil, updatedAt: "2026-05-25T08:00:00Z")
        )
    }

    func testHTTPErrorThrowsStatusAndBody() async throws {
        let session = makeMockSession { request in
            let response = HTTPURLResponse(
                url: try XCTUnwrap(request.url),
                statusCode: 503,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data("service unavailable".utf8))
        }
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test", session: session)

        do {
            _ = try await client.listCopyItems()
            XCTFail("Expected HTTP status error")
        } catch let error as APIClientError {
            XCTAssertEqual(error, .httpStatus(503, "service unavailable"))
        }
    }

    func testInvalidURLResponseThrowsInvalidResponse() async throws {
        let session = makeMockSession { request in
            (URLResponse(url: try XCTUnwrap(request.url), mimeType: nil, expectedContentLength: 0, textEncodingName: nil), Data())
        }
        let client = APIClient(baseURL: URL(string: "https://quicktask.example.com")!, token: "qt_test", session: session)

        do {
            _ = try await client.listCopyItems()
            XCTFail("Expected invalid response error")
        } catch let error as APIClientError {
            XCTAssertEqual(error, .invalidResponse)
        }
    }

    private func makeMockSession(handler: @escaping (URLRequest) throws -> (URLResponse, Data)) -> URLSession {
        MockURLProtocol.requestHandler = handler
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [MockURLProtocol.self]
        return URLSession(configuration: configuration)
    }
}

private final class MockURLProtocol: URLProtocol {
    static var requestHandler: ((URLRequest) throws -> (URLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool {
        true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        guard let requestHandler = Self.requestHandler else {
            client?.urlProtocol(self, didFailWithError: APIClientTestError.missingRequestHandler)
            return
        }

        do {
            let (response, data) = try requestHandler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {
    }
}

private enum APIClientTestError: Error {
    case missingRequestHandler
}
