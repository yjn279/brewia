import CryptoKit
import Foundation
import Network

/// サーバーと、Google のログインの画面の代わり。e2e/run.sh がビルドしたアプリは、公開中のサーバーと Google ではなく、ここへつなぐ。
/// 招待は、発行と取り消しにいつも成功を返し、回答はまだないと答える。ログインと同期は、利用者 1 人ぶんを、docs/app.md の「ログインと同期の受け口」のとおりに答える。
final class FakeServer {
    private let queue = DispatchQueue(label: "FakeServer")
    private var listener: NWListener?
    private var up = true
    private var count = 0
    private var paths: [String] = []
    // ログインした鍵と、記録の写し。写しは続き番号の順に並ぶ。
    private var keys: [String] = []
    private var issuedKeys = 0
    private var records: [(seq: Int, change: [String: Any])] = []
    private var lastSeq = 0
    private var syncs = 0
    // アカウントに紐付いている相手。テストで画面を開けるのは Google だけなので、はじめは Google だけ。
    private var linked = ["google"]

    /// false のあいだは、どの求めにも失敗を返す。
    var isUp: Bool {
        get { queue.sync { up } }
        set { queue.sync { up = newValue } }
    }

    /// これまでにアプリが受け渡し口へ送った求めの道筋。公開ページは、共有の画面を出す iOS も読むので数えない。
    var calls: [String] { queue.sync { paths.filter { $0.hasPrefix("/api/") } } }

    /// これまでに発行した招待の数。
    var issued: Int { queue.sync { count } }

    /// ログイン中の iPhone の数。
    var logins: Int { queue.sync { keys.count } }

    /// アカウントに紐付いている相手。ほかの iPhone で紐付けたり外したりしたことにするときは、ここを替える。
    var links: [String] {
        get { queue.sync { linked } }
        set { queue.sync { linked = newValue } }
    }

    /// これまでに受けた同期の数。
    var synced: Int { queue.sync { syncs } }

    /// いまある記録の、種類ごとの件数。
    var stored: [String: Int] {
        queue.sync { Dictionary(records.filter { !($0.change["data"] is NSNull) }.map { ($0.change["kind"] as! String, 1) }, uniquingKeysWith: +) }
    }

    /// ほかの iPhone が書いた記録を置く。
    func add(_ kind: String, _ uid: String, _ data: [String: Any]) {
        queue.sync { put(["uid": uid, "kind": kind, "editedAt": Int(Date().timeIntervalSince1970 * 1000), "data": data]) }
    }

    /// ほかの iPhone でアカウントを削除したことにする。
    func removeAccount() { queue.sync { eraseAll() } }

    /// 待ち受けが始まるまで待つ。ポートは e2e/run.sh がアプリに渡すものと同じで、Mac 全体で 1 つなので、別のシミュレータで同時にテストを流していると始まらず、例外になる。
    func start() throws {
        let listener = try NWListener(using: .tcp, on: 18787)
        let settled = DispatchSemaphore(value: 0)
        listener.stateUpdateHandler = { state in
            switch state {
            case .ready, .failed: settled.signal()
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            guard let self else { return }
            connection.start(queue: self.queue)
            self.receive(connection, Data())
        }
        listener.start(queue: queue)
        self.listener = listener
        _ = settled.wait(timeout: .now() + 5)
        guard listener.state == .ready else { throw NotListening(state: "\(listener.state)") }
    }

    struct NotListening: Error { let state: String }

    /// 口が閉じるまで待つ。待たないと、次のテストの待ち受けが始まらないことがある。
    func stop() {
        guard let listener else { return }
        let closed = DispatchSemaphore(value: 0)
        listener.stateUpdateHandler = { if $0 == .cancelled { closed.signal() } }
        listener.cancel()
        _ = closed.wait(timeout: .now() + 5)
        self.listener = nil
    }

    private struct Request {
        let method: String
        let url: URLComponents
        let headers: [String: String]
        let body: Data

        /// 本文まで届いていなければ nil。
        init?(_ data: Data) {
            guard let end = data.range(of: Data("\r\n\r\n".utf8)) else { return nil }
            let lines = String(decoding: data[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
            let first = lines[0].split(separator: " ")
            method = String(first[0])
            url = URLComponents(string: String(first[1]))!
            headers = Dictionary(lines.dropFirst().map { line in
                let parts = line.split(separator: ":", maxSplits: 1)
                return (parts[0].lowercased(), parts[1].trimmingCharacters(in: .whitespaces))
            }, uniquingKeysWith: { $1 })
            body = Data(data[end.upperBound...])
            if body.count < Int(headers["content-length"] ?? "0")! { return nil }
        }

        func query(_ name: String) -> String { url.queryItems?.first { $0.name == name }?.value ?? "" }
        var json: [String: Any] { (try? JSONSerialization.jsonObject(with: body)) as? [String: Any] ?? [:] }
    }

    private struct Response {
        var status = "204 No Content"
        var type = "application/json"
        var body = ""

        static func json(_ value: Any, status: String = "200 OK") -> Response {
            Response(status: status, body: String(decoding: try! JSONSerialization.data(withJSONObject: value), as: UTF8.self))
        }
    }

    private func receive(_ connection: NWConnection, _ received: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { [weak self] data, _, isComplete, error in
            guard let self, error == nil else { return connection.cancel() }
            let all = received + (data ?? Data())
            guard let request = Request(all) else { return isComplete ? connection.cancel() : self.receive(connection, all) }
            self.paths.append(request.url.path)
            let response = self.up ? self.respond(to: request) : Response(status: "503 Service Unavailable")
            let head = "HTTP/1.1 \(response.status)\r\nContent-Type: \(response.type)\r\nContent-Length: \(response.body.utf8.count)\r\nConnection: close\r\n\r\n"
            connection.send(content: Data((head + response.body).utf8), completion: .contentProcessed { _ in connection.cancel() })
        }
    }

    private func respond(to request: Request) -> Response {
        switch (request.method, request.url.path) {
        case ("GET", "/google"): return googlePage(request)
        case ("POST", "/api/session"): return logIn(request)
        case ("POST", "/api/invitations"): return issueInvite()
        case ("GET", _) where request.url.path.hasPrefix("/api/invitations/"): return .json(["answer": NSNull()])
        case ("DELETE", _) where request.url.path.hasPrefix("/api/invitations/"): return Response()
        default: break
        }
        guard let key = request.headers["authorization"]?.dropFirst("Bearer ".count), keys.contains(String(key)) else { return Response(status: "401 Unauthorized") }
        switch (request.method, request.url.path) {
        case ("DELETE", "/api/session"): keys.removeAll { $0 == key }
        case ("DELETE", "/api/account"): eraseAll()
        case ("POST", "/api/sync"): return sync(request, by: String(key))
        case ("POST", "/api/links"): return link(request)
        case ("DELETE", _) where request.url.path.hasPrefix("/api/links/"): return unlink(String(request.url.path.dropFirst("/api/links/".count)), by: String(key))
        default: return Response(status: "404 Not Found")
        }
        return Response()
    }

    private func issueInvite() -> Response {
        count += 1
        return .json([
            "id": String(format: "%064x", 0xf000 + count), "url": "http://localhost:18787/i#" + String(format: "%043d", count), "key": "sample",
            "expiresAt": Int(Date().addingTimeInterval(86400).timeIntervalSince1970 * 1000),
        ] as [String: Any], status: "201 Created")
    }

    /// 引換コードは、アプリが送った challenge をそのまま使う。
    private func googlePage(_ request: Request) -> Response {
        func link(_ text: String, _ answer: String) -> String {
            #"<p><a href="\#(request.query("redirect_uri"))?state=\#(request.query("state"))&amp;\#(answer)">\#(text)</a></p>"#
        }
        return Response(status: "200 OK", type: "text/html; charset=utf-8", body: """
        <!doctype html><html lang="ja"><meta name="viewport" content="width=device-width"><title>Google</title>
        <body style="font:24px sans-serif;padding:40px">\(link("許可する", "code=\(request.query("code_challenge"))"))\(link("許可しない", "error=access_denied"))
        """)
    }

    /// 引換コードと一緒に届いた verifier が、画面を開いたときの challenge のもとでなければ断る。Google が紐付いていなければ、記録のない別のアカウント（鍵が b で始まる）に入る。
    private func logIn(_ request: Request) -> Response {
        let verifier = request.json["codeVerifier"] as? String ?? ""
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        guard request.json["code"] as? String == challenge else { return Response(status: "401 Unauthorized") }
        issuedKeys += 1
        let key = String(repeating: linked.contains("google") ? "a" : "b", count: 64) + "." + String(format: "%043d", issuedKeys)
        keys.append(key)
        return .json(["key": key])
    }

    private func sync(_ request: Request, by key: String) -> Response {
        if key.hasPrefix("b") { return .json(["accepted": true, "cursor": 0, "news": [], "links": ["google"]] as [String: Any]) }
        syncs += 1
        let cursor = request.json["cursor"] as! Int
        guard cursor <= lastSeq else { return Response(status: "400 Bad Request") }
        let news = records.filter { $0.seq > cursor }.map(\.change)
        if news.isEmpty { (request.json["changes"] as! [[String: Any]]).forEach(put) }
        return .json(["accepted": news.isEmpty, "cursor": lastSeq, "news": news, "links": linked] as [String: Any])
    }

    /// 記録のない別のアカウントの Google を紐付け、そのアカウントの鍵を無効にする。
    private func link(_ request: Request) -> Response {
        let other = request.json["key"] as! String
        guard other.hasPrefix("b"), keys.contains(other), request.json["cursor"] as! Int == 0 else { return Response(status: "400 Bad Request") }
        keys.removeAll { $0 == other }
        linked.append("google")
        return Response()
    }

    /// 外すと、key のほかの鍵は無効になる。
    private func unlink(_ provider: String, by key: String) -> Response {
        guard linked.contains(provider) else { return Response() }
        guard linked.count > 1 else { return Response(status: "409 Conflict") }
        linked.removeAll { $0 == provider }
        keys = [key]
        return Response()
    }

    private func put(_ change: [String: Any]) {
        records.removeAll { $0.change["uid"] as! String == change["uid"] as! String }
        lastSeq += 1
        records.append((lastSeq, change))
    }

    private func eraseAll() {
        keys = []
        records = []
        lastSeq = 0
        linked = ["google"]
    }
}
