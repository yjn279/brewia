import Foundation
import Network

/// 招待のサーバーの代わり。e2e/run.sh がビルドしたアプリは、公開中のサーバーではなく、ここへつなぐ。
/// 発行と取り消しにはいつも成功を返し、回答はまだないと答える。
final class InviteServer {
    private let queue = DispatchQueue(label: "InviteServer")
    private var listener: NWListener?
    private var up = true
    private var count = 0

    /// false のあいだは、どの求めにも失敗を返す。
    var isUp: Bool {
        get { queue.sync { up } }
        set { queue.sync { up = newValue } }
    }

    /// これまでに発行した招待の数。
    var issued: Int { queue.sync { count } }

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
        listener.newConnectionHandler = { [weak self] connection in self?.serve(connection) }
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

    private func serve(_ connection: NWConnection) {
        connection.start(queue: queue)
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, _, _ in
            let method = String(decoding: data ?? Data(), as: UTF8.self).prefix { $0 != " " }
            let (status, body) = self?.respond(to: String(method)) ?? ("503 Service Unavailable", "")
            let response = "HTTP/1.1 \(status)\r\nContent-Type: application/json\r\nContent-Length: \(body.utf8.count)\r\nConnection: close\r\n\r\n\(body)"
            connection.send(content: Data(response.utf8), completion: .contentProcessed { _ in connection.cancel() })
        }
    }

    private func respond(to method: String) -> (status: String, body: String) {
        guard up else { return ("503 Service Unavailable", "") }
        switch method {
        case "POST":
            count += 1
            let id = String(format: "%064x", 0xf000 + count)
            let expiresAt = Int(Date().addingTimeInterval(86400).timeIntervalSince1970 * 1000)
            let url = "http://localhost:18787/i#" + String(format: "%043d", count)
            return ("201 Created", #"{"id":"\#(id)","url":"\#(url)","key":"sample","expiresAt":\#(expiresAt)}"#)
        case "GET": return ("200 OK", #"{"answer":null}"#)
        case "DELETE": return ("204 No Content", "")
        default: return ("404 Not Found", "")
        }
    }
}
