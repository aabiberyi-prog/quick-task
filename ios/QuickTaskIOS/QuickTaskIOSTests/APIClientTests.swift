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
}
