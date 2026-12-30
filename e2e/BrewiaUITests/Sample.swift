import SQLite3
import XCTest

/// テストのはじめに入れておくデータ。
/// 見本は版 1（ビルド 2 が端末に残した形）で書き、いまの版へはアプリが起動時に移す。表の形が変わっても、ここは書き換えない。
enum Sample {
    /// アプリを入れた直後（データベースなし）。
    static let empty = ""

    /// 豆 5 件、記録 8 件（未記録 2 件、飲んだ人あり 3 件、豆なし 1 件）。
    static let full = """
    CREATE TABLE beans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(name) > 0),
      roaster TEXT NOT NULL CHECK (length(roaster) > 0),
      country TEXT,
      region TEXT NOT NULL DEFAULT '',
      farm TEXT NOT NULL DEFAULT '',
      variety TEXT NOT NULL DEFAULT '',
      process TEXT,
      roast TEXT,
      price_jpy INTEGER CHECK (price_jpy IS NULL OR price_jpy >= 0),
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE brews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bean_id INTEGER REFERENCES beans(id) ON DELETE SET NULL,
      started_at INTEGER NOT NULL,
      duration_sec INTEGER NOT NULL CHECK (duration_sec >= 0),
      bean_weight REAL CHECK (bean_weight IS NULL OR bean_weight > 0),
      water_weight REAL CHECK (water_weight IS NULL OR water_weight > 0),
      grind REAL,
      water_temp REAL,
      pours TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      taste_strength INTEGER CHECK (taste_strength BETWEEN -1 AND 1),
      taste_bias INTEGER CHECK (taste_bias BETWEEN -1 AND 1),
      guests TEXT NOT NULL DEFAULT '[]',
      CHECK ((taste_strength IS NULL) = (taste_bias IS NULL))
    );
    CREATE INDEX brews_bean_id ON brews(bean_id);
    CREATE INDEX brews_started_at ON brews(started_at);
    CREATE TABLE timer_session (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL
    );

    INSERT INTO beans (name, roaster, country, region, farm, variety, process, roast, price_jpy, notes, created_at, updated_at)
    SELECT column1, column2, column3, column4, column5, column6, column7, column8, column9, column10, at, at
    FROM (SELECT *, (unixepoch() - column11 * 86400) * 1000 AS at FROM (VALUES
      ('イルガチェフェ G1', '架空珈琲店', 'ethiopia', 'ゲデオ', '', 'ヘイルルーム', 'washed', 'light', 1800, '花のような香り', 30),
      ('サンプルブレンド', '架空珈琲店', 'blended', '', '', '', NULL, 'medium', 1200, '', 25),
      ('サンタ・ロサ', 'サンプル焙煎所', 'colombia', 'ウイラ', 'ラ・ロサ農園', 'カトゥーラ', 'natural', 'full_city', 2100, '', 20),
      ('ニエリ AA', 'サンプル焙煎所', 'kenya', 'ニエリ', '', 'SL28', 'washed', 'city', 2400, '', 10),
      ('ブラジル ショコラ', '架空珈琲店', 'brazil', 'セラード', '', 'ブルボン', 'honey', 'french', 1500, '', 5)));

    INSERT INTO brews (bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, notes, taste_strength, taste_bias, guests)
    SELECT column1, (unixepoch() - column2 * 3600) * 1000, column3, column4, column5, column6, column7,
      CASE column8
        WHEN 0 THEN '[]'
        WHEN 2 THEN '[{"start":0,"end":15,"water":60},{"start":45,"end":60,"water":150}]'
        WHEN 3 THEN '[{"start":0,"end":20,"water":50},{"start":40,"end":55,"water":120},{"start":85,"end":100,"water":200}]'
      END, column9, column10, column11, column12
    FROM (VALUES
      (1, 1, 185, 15, 250, 18, 92, 2, '', 0, -1, '[{"name":"はるか","taste":{"strength":1,"bias":0}}]'),
      (3, 24, 210, 20, 320, 20, 90, 3, 'ゆっくり注いだ', 1, 1, '[]'),
      (2, 48, 170, 15, 240, 16, 93, 2, '', -1, 0, '[{"name":"そうた","taste":{"strength":0,"bias":1}},{"name":"みなみ","taste":{"strength":-1,"bias":-1}}]'),
      (4, 72, 200, 16, 260, 18, 91, 3, '', NULL, NULL, '[]'),
      (NULL, 96, 150, NULL, NULL, NULL, NULL, 0, '', 0, 0, '[]'),
      (1, 120, 190, 15, 250, 17, 92, 2, '', NULL, NULL, '[{"name":"はるか","taste":{"strength":1,"bias":0}}]'),
      (5, 144, 220, 18, 300, 22, 88, 3, '', -1, 1, '[]'),
      (3, 192, 205, 20, 320, 20, 90, 3, '', 1, -1, '[]'));

    PRAGMA user_version = 1;
    """

    /// 見本の「イルガチェフェ G1」で、1 投目を注いでいる計測中の状態。
    static let running = """
    INSERT INTO timer_session (id, data) VALUES (1, json_object(
      'beanId', 1, 'startedAt', unixepoch() * 1000, 'beanWeight', 15, 'waterWeight', 250, 'grind', 18, 'waterTemp', 92,
      'pours', json('[{"start":0,"end":null,"water":null}]')));
    """

    /// 計測中の状態（running）の開始を、12 分 5 秒前にする。
    static let longAgo = "UPDATE timer_session SET data = json_set(data, '$.startedAt', (unixepoch() - 725) * 1000);"

    /// 見本のいちばん新しい記録（イルガチェフェ G1）の飲んだ人を、メモのある人と、版 3 で味わいの入力を頼んだまま届いていない人にする。
    static let asked = """
    UPDATE brews SET guests = json_array(
      json_object('name', 'はるか', 'taste', json_object('strength', 1, 'bias', 0), 'notes', 'もう少し甘いと好き'),
      json_object('name', 'りく', 'taste', NULL, 'share', json_object(
        'id', '1111111111111111111111111111111111111111111111111111111111111111', 'key', 'sample', 'expiresAt', (unixepoch() + 86400) * 1000)))
    WHERE id = 1;
    """

    /// 見本のいちばん新しい記録に、書き終えた「はるか」と、まだ待っている「そうた」への招待を足す。いまの版に移したあとのデータに使う。
    static let invited = """
    INSERT INTO invites (id, brew_id, person_id, url, key, expires_at, received_at)
    SELECT printf('%064d', id), 1, id, 'https://brewia.catenaria.dev/i#0123456789abcdefghijklmnopqrstuvwxyzABCDEFG',
      'sample', (unixepoch() + 86400) * 1000, name = 'はるか'
    FROM people WHERE name IN ('はるか', 'そうた') ORDER BY id;
    UPDATE people SET name = 'けんと' WHERE id = 1;
    """

    /// 10 投のプリセットを選んでいるデータ。いまの版に移したあとのデータに使う。
    static let manyPlanned = """
    INSERT INTO presets (name, bean_weight, water_weight, pours, selected, created_at) VALUES ('多い', 15, 250, '[' || (
      WITH RECURSIVE pour(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM pour WHERE n < 9)
      SELECT group_concat(json_object('start', n * 20, 'end', n * 20 + 10, 'water', n * 25 + 25)) FROM pour) || ']', 1, unixepoch() * 1000);
    """

    /// 5 投のプリセットを選んでいるデータ。いまの版に移したあとのデータに使う。
    static let fivePours = """
    INSERT INTO presets (name, bean_weight, water_weight, grind, water_temp, pours, selected, created_at) VALUES ('5 投', 15, 250, 20, 92,
      '[{"start":0,"end":20,"water":50},{"start":45,"end":65,"water":100},{"start":90,"end":110,"water":150},{"start":135,"end":155,"water":200},{"start":180,"end":200,"water":250}]',
      1, unixepoch() * 1000);
    """

    /// 1 行に入らない豆の名前とプリセットの名前。いまの版に移したあとのデータに使う。
    static let longNames = """
    UPDATE beans SET name = 'エチオピア イルガチェフェ コンガ農協 ナチュラル G1 スペシャルロット' WHERE id = 1;
    UPDATE presets SET name = '朝にゆっくり淹れる 4:6 メソッドの 5 投、やや粗挽きで甘め';
    """

    /// 見本のいちばん新しい記録（イルガチェフェ G1）の、自分の味わいを変える。いまの版に移したあとのデータに使う。
    static func rated(strength: Int, bias: Int) -> String {
        "UPDATE tastes SET strength = \(strength), bias = \(bias) WHERE brew_id = 1 AND person_id = 1;"
    }

    /// 自分と「はるか」が、味わいごとに違う回数だけ選んだ、豆なしの古い記録を足す。これまでの味わいが、どの濃さの段も持つ。いまの版に移したあとのデータに使う。
    static let tasted = """
    WITH RECURSIVE cup(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM cup WHERE n < 27)
    INSERT INTO brews (id, started_at, duration_sec, pours) SELECT 100 + n, (unixepoch() - (300 + n) * 3600) * 1000, 150, '[]' FROM cup;
    INSERT INTO tastes (brew_id, person_id, strength, bias)
    SELECT brews.id, people.id, column4, column5
    FROM (VALUES (1, 100, 114, 0, 0), (1, 114, 123, 0, -1), (1, 123, 128, 1, -1), ('はるか', 100, 103, 0, 0), ('はるか', 103, 104, 0, 1))
      JOIN people ON column1 IN (people.id, people.name) JOIN brews ON brews.id >= column2 AND brews.id < column3;
    """

    private static let file = URL(fileURLWithPath: ProcessInfo.processInfo.environment["APP_DATA"]!)
        .appendingPathComponent("Documents/SQLite/brewia.db")

    /// 持っている道具の答え。
    struct Gear {
        var grinder = true
        var thermometer = true
    }

    /// データベースの外の置き場所（kv-store）の表。
    private static let storage = """
    CREATE TABLE storage (key TEXT PRIMARY KEY NOT NULL, value TEXT);
    PRAGMA user_version = 1;
    """

    /// 吹き出しをすべて済んだことにする、kv-store の中身。
    private static let noTips = """
    INSERT INTO storage VALUES ('doneTips', json_array(
      'photo', 'invite', 'dial', 'follow', 'ownWay', 'apply', 'number', 'start', 'pourEnd', 'pourStart', 'finish', 'review', 'taste', 'people', 'savePreset', 'bean', 'preset', 'addBean', 'record', 'addRecord', 'filter'));
    """

    /// データベースを sql の内容に作り直す。tips は、吹き出しを出すか、gear は、持っている道具の答えで、nil なら答えていない。アプリは止めておく。
    static func install(_ sql: String, tips: Bool, gear: Gear?) throws {
        let folder = file.deletingLastPathComponent()
        if FileManager.default.fileExists(atPath: folder.path) { try FileManager.default.removeItem(at: folder) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        if !sql.isEmpty { try update(sql) }
        var settings = storage
        if !tips { settings += noTips }
        if let gear { settings += #"INSERT INTO storage VALUES ('gear', '{"grinder":\#(gear.grinder),"thermometer":\#(gear.thermometer)}');"# }
        try update(settings, in: folder.appendingPathComponent("ExpoSQLiteStorage"))
    }

    /// いまのデータベースに sql を流す。アプリは止めておく。
    static func update(_ sql: String) throws { try update(sql, in: file) }

    private static func update(_ sql: String, in file: URL) throws {
        try open(file) { db in
            XCTAssertEqual(sqlite3_exec(db, sql, nil, nil, nil), SQLITE_OK, String(cString: sqlite3_errmsg(db)))
        }
    }

    /// 端末にあるデータベースの版。
    static func version() throws -> Int32 {
        var version: Int32 = 0
        try open(file) { db in
            var statement: OpaquePointer?
            XCTAssertEqual(sqlite3_prepare_v2(db, "PRAGMA user_version", -1, &statement, nil), SQLITE_OK)
            XCTAssertEqual(sqlite3_step(statement), SQLITE_ROW)
            version = sqlite3_column_int(statement, 0)
            sqlite3_finalize(statement)
        }
        return version
    }

    /// work の間、アプリがデータを書き込めないようにする。
    static func locked(_ work: () throws -> Void) throws {
        try open(file) { db in
            XCTAssertEqual(sqlite3_exec(db, "BEGIN IMMEDIATE", nil, nil, nil), SQLITE_OK, String(cString: sqlite3_errmsg(db)))
            defer { sqlite3_exec(db, "ROLLBACK", nil, nil, nil) }
            try work()
        }
    }

    private static func open(_ file: URL, _ work: (OpaquePointer?) throws -> Void) throws {
        var db: OpaquePointer?
        XCTAssertEqual(sqlite3_open(file.path, &db), SQLITE_OK, file.path)
        defer { sqlite3_close(db) }
        try work(db)
    }
}
