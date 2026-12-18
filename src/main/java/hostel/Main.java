package hostel;

import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.util.*;

/** Hostel Management System - Java (JDBC) backend + static web server. */
public class Main {
    static String HOST_URL, USER, PASS;
    static final String DB = "hostel_db", OPTS = "?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC";

    static Connection conn() throws SQLException { return DriverManager.getConnection(HOST_URL + DB + OPTS, USER, PASS); }

    public static void main(String[] args) throws Exception {
        Properties p = new Properties();
        try (InputStream in = new FileInputStream("config.properties")) { p.load(in); } catch (IOException ignored) { }
        HOST_URL = "jdbc:mysql://" + p.getProperty("db.host", "localhost") + ":" + p.getProperty("db.port", "3306") + "/";
        USER = p.getProperty("db.user", "root");
        PASS = p.getProperty("db.password", "");
        initDb();
        int port = Integer.parseInt(p.getProperty("server.port", "8080"));
        HttpServer s = HttpServer.create(new InetSocketAddress(port), 0);
        s.createContext("/api", Main::api);
        s.createContext("/", Main::staticFile);
        s.start();
        System.out.println("\n  Hostel Management System running  ->  http://localhost:" + port + "\n");
    }

    // ---------- database bootstrap: runs schema.sql + seed.sql on first launch ----------
    static void initDb() throws Exception {
        try (Connection c = DriverManager.getConnection(HOST_URL + OPTS, USER, PASS); Statement st = c.createStatement()) {
            ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='" + DB + "' AND table_name='student'");
            rs.next();
            if (rs.getInt(1) > 0 && !"true".equals(System.getProperty("reset"))) { System.out.println("Database '" + DB + "' found - skipping setup."); return; }
            System.out.println("Creating database, tables, views, procedures and sample data (first run only)...");
            runScript(c, "sql/schema.sql");
            runScript(c, "sql/seed.sql");
            System.out.println("Database ready.");
        }
    }

    static void runScript(Connection c, String file) throws Exception {
        String delim = ";";
        StringBuilder sb = new StringBuilder();
        try (Statement st = c.createStatement()) {
            for (String line : Files.readAllLines(Path.of(file), StandardCharsets.UTF_8)) {
                String t = line.trim();
                if (t.isEmpty() || t.startsWith("--")) continue;
                if (t.toUpperCase().startsWith("DELIMITER ")) { delim = t.substring(10).trim(); continue; }
                sb.append(line).append('\n');
                if (t.endsWith(delim)) {
                    String sql = sb.toString().trim();
                    st.execute(sql.substring(0, sql.length() - delim.length()));
                    sb.setLength(0);
                }
            }
        }
    }

    // ---------- HTTP plumbing ----------
    static void api(HttpExchange ex) throws IOException {
        Object res; int code = 200;
        try (Connection c = conn()) {
            String path = ex.getRequestURI().getPath().substring(4);
            Map<String, String> p = params(ex.getRequestURI().getRawQuery());
            String method = ex.getRequestMethod();
            if (method.equals("POST")) p.putAll(params(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
            res = route(c, method, path, p);
        } catch (Exception e) { code = 400; res = Map.of("error", String.valueOf(e.getMessage())); }
        send(ex, code, "application/json", json(res).getBytes(StandardCharsets.UTF_8));
    }

    static void staticFile(HttpExchange ex) throws IOException {
        String path = ex.getRequestURI().getPath();
        if (path.equals("/")) path = "/index.html";
        Path f = Path.of("web", path).normalize();
        if (!f.startsWith("web") || !Files.isRegularFile(f)) { send(ex, 404, "text/plain", "Not found".getBytes()); return; }
        String n = f.toString();
        String type = n.endsWith(".html") ? "text/html" : n.endsWith(".css") ? "text/css" : n.endsWith(".js") ? "application/javascript" : "application/octet-stream";
        send(ex, 200, type + "; charset=utf-8", Files.readAllBytes(f));
    }

    static void send(HttpExchange ex, int code, String type, byte[] body) throws IOException {
        ex.getResponseHeaders().set("Content-Type", type);
        ex.sendResponseHeaders(code, body.length);
        try (OutputStream o = ex.getResponseBody()) { o.write(body); }
    }

    static Map<String, String> params(String s) throws UnsupportedEncodingException {
        Map<String, String> m = new HashMap<>();
        if (s == null || s.isEmpty()) return m;
        for (String kv : s.split("&")) {
            int i = kv.indexOf('=');
            if (i > 0) m.put(URLDecoder.decode(kv.substring(0, i), "UTF-8"), URLDecoder.decode(kv.substring(i + 1), "UTF-8"));
        }
        return m;
    }

    // ---------- routes ----------
    static Object route(Connection c, String m, String path, Map<String, String> p) throws Exception {
        switch (m + " " + path) {
            case "GET /dashboard": return dashboard(c);
            case "GET /students": {
                String s = "%" + p.getOrDefault("q", "") + "%";
                return q(c, "SELECT s.*, v.hostel, v.room_no FROM student s LEFT JOIN v_student_room v ON v.student_id=s.student_id WHERE s.full_name LIKE ? OR s.reg_no LIKE ? OR s.department LIKE ? OR s.city LIKE ? ORDER BY s.student_id", s, s, s, s);
            }
            case "POST /students":
                exec(c, "INSERT INTO student(reg_no,full_name,gender,email,phone,department,year_of_study,guardian_name,guardian_phone,city,joined_on) VALUES(?,?,?,?,?,?,?,?,?,?,CURDATE())",
                        p.get("reg_no"), p.get("full_name"), p.get("gender"), p.get("email"), p.get("phone"), p.get("department"), p.get("year_of_study"), p.get("guardian_name"), p.get("guardian_phone"), p.get("city"));
                return ok("Student added");
            case "POST /students/delete": exec(c, "DELETE FROM student WHERE student_id=?", p.get("id")); return ok("Student deleted");
            case "GET /unallocated": return q(c, "SELECT s.student_id,s.reg_no,s.full_name,s.gender FROM student s WHERE NOT EXISTS (SELECT 1 FROM allocation a WHERE a.student_id=s.student_id AND a.status='Active') ORDER BY s.full_name");
            case "GET /rooms": return q(c, "SELECT * FROM v_room_status ORDER BY hostel_id, room_no");
            case "GET /residents": return q(c, "SELECT * FROM v_student_room ORDER BY hostel, room_no, full_name");
            case "POST /allocate": {
                String msg = callOut(c, "{call sp_allocate_room(?,?,?)}", Types.VARCHAR, p.get("student_id"), p.get("room_id"));
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("ok", msg.startsWith("Room allocated")); r.put("message", msg);
                return r;
            }
            case "POST /vacate": exec(c, "CALL sp_vacate_room(?)", p.get("student_id")); return ok("Room vacated");
            case "GET /fees": {
                String st = p.getOrDefault("status", "");
                return q(c, "SELECT f.fee_id, s.reg_no, s.full_name, f.fee_month, f.amount, f.status, f.paid_on, f.pay_mode FROM fee f JOIN student s ON s.student_id=f.student_id WHERE (?='' OR f.status=?) ORDER BY f.fee_month DESC, f.fee_id LIMIT 300", st, st);
            }
            case "POST /pay": exec(c, "CALL sp_pay_fee(?,?)", p.get("fee_id"), p.getOrDefault("mode", "UPI")); return ok("Payment recorded");
            case "POST /generate-fees": return ok("Generated " + callOut(c, "{call sp_generate_fees(?,?)}", Types.INTEGER, p.get("month")) + " new fee records");
            case "POST /mark-overdue": return ok(callOut(c, "{call sp_mark_overdue(?)}", Types.INTEGER) + " fees marked overdue");
            case "GET /complaints": return q(c, "SELECT c.*, s.full_name, s.reg_no, v.hostel, v.room_no FROM complaint c JOIN student s ON s.student_id=c.student_id LEFT JOIN v_student_room v ON v.student_id=c.student_id ORDER BY FIELD(c.status,'Open','In Progress','Resolved'), FIELD(c.priority,'High','Medium','Low'), c.raised_on DESC LIMIT 200");
            case "POST /complaints":
                exec(c, "INSERT INTO complaint(student_id,category,description,priority,raised_on) VALUES(?,?,?,?,CURDATE())", p.get("student_id"), p.get("category"), p.get("description"), p.getOrDefault("priority", "Medium"));
                return ok("Complaint registered");
            case "POST /complaint-status":
                exec(c, "UPDATE complaint SET status=?, resolved_on=IF(?='Resolved',CURDATE(),NULL) WHERE complaint_id=?", p.get("status"), p.get("status"), p.get("id"));
                return ok("Complaint updated");
            case "GET /visitors": return q(c, "SELECT v.*, s.full_name AS student, s.reg_no FROM visitor v JOIN student s ON s.student_id=v.student_id ORDER BY v.visit_date DESC, v.in_time DESC LIMIT 150");
            case "POST /visitors":
                exec(c, "INSERT INTO visitor(student_id,visitor_name,relation,visit_date,in_time) VALUES(?,?,?,CURDATE(),CURTIME())", p.get("student_id"), p.get("visitor_name"), p.get("relation"));
                return ok("Visitor checked in");
            case "GET /wardens": return q(c, "SELECT w.name, w.phone, w.email, h.name AS hostel, h.type FROM warden w JOIN hostel h ON h.hostel_id=w.hostel_id");
            case "GET /audit": return q(c, "SELECT * FROM audit_log ORDER BY log_id DESC LIMIT 40");
            case "GET /schema": {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("columns", q(c, "SELECT table_name AS t, column_name AS col, column_type AS ty, column_key AS k, is_nullable AS n FROM information_schema.columns WHERE table_schema=? ORDER BY table_name, ordinal_position", DB));
                r.put("tables", q(c, "SELECT table_name AS t, table_type AS ty, table_rows AS n FROM information_schema.tables WHERE table_schema=? ORDER BY table_type, table_name", DB));
                r.put("routines", q(c, "SELECT routine_name AS name, routine_type AS ty FROM information_schema.routines WHERE routine_schema=? ORDER BY routine_type, routine_name", DB));
                r.put("triggers", q(c, "SELECT trigger_name AS name, event_manipulation AS ev, event_object_table AS tbl, action_timing AS tm FROM information_schema.triggers WHERE trigger_schema=?", DB));
                return r;
            }
            case "GET /lab": return labQueries();
            case "POST /lab/run": {
                String sql = p.get("sql").trim().replaceAll(";\\s*$", "");
                String low = sql.toLowerCase();
                if (sql.contains(";") || !(low.startsWith("select") || low.startsWith("explain") || low.startsWith("show") || low.startsWith("describe") || low.startsWith("with")))
                    throw new SQLException("Only a single read-only SELECT / EXPLAIN / SHOW / DESCRIBE statement is allowed here");
                long t0 = System.nanoTime();
                List<Map<String, Object>> rows = q(c, sql);
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("rows", rows); r.put("ms", (System.nanoTime() - t0) / 1_000_000.0);
                return r;
            }
            case "POST /transaction-demo": return txnDemo(c);
            default: throw new SQLException("Unknown endpoint: " + m + " " + path);
        }
    }

    static Object dashboard(Connection c) throws SQLException {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("kpi", q(c, "SELECT (SELECT COUNT(*) FROM student) AS students, (SELECT COUNT(*) FROM allocation WHERE status='Active') AS residents, "
                + "(SELECT SUM(rt.beds) FROM room r JOIN room_type rt ON rt.type_id=r.type_id) AS beds, "
                + "(SELECT COALESCE(SUM(amount),0) FROM fee WHERE status='Paid') AS collected, (SELECT COALESCE(SUM(amount),0) FROM fee WHERE status<>'Paid') AS pending, "
                + "(SELECT COUNT(*) FROM complaint WHERE status<>'Resolved') AS open_complaints").get(0));
        d.put("hostels", q(c, "SELECT * FROM v_hostel_summary"));
        d.put("feesByMonth", q(c, "SELECT fee_month, SUM(CASE WHEN status='Paid' THEN amount ELSE 0 END) AS paid, SUM(CASE WHEN status<>'Paid' THEN amount ELSE 0 END) AS pending FROM fee GROUP BY fee_month ORDER BY fee_month"));
        d.put("complaints", q(c, "SELECT category, COUNT(*) AS n FROM complaint GROUP BY category ORDER BY n DESC"));
        d.put("departments", q(c, "SELECT department, COUNT(*) AS n FROM student GROUP BY department ORDER BY n DESC"));
        d.put("recent", q(c, "SELECT * FROM audit_log ORDER BY log_id DESC LIMIT 8"));
        return d;
    }

    /** Phase 4: demonstrates COMMIT, SAVEPOINT, ROLLBACK and atomicity using JDBC transactions. */
    static Object txnDemo(Connection c) throws SQLException {
        List<String> log = new ArrayList<>();
        c.setAutoCommit(false);
        try (Statement st = c.createStatement()) {
            log.add("BEGIN  (autocommit = OFF)");
            st.executeUpdate("INSERT INTO audit_log(action,details) VALUES('TXN_DEMO','Step 1 - before savepoint')");
            log.add("INSERT  step 1 (not yet committed)");
            Savepoint sp = c.setSavepoint("after_step1");
            log.add("SAVEPOINT after_step1");
            st.executeUpdate("INSERT INTO audit_log(action,details) VALUES('TXN_DEMO','Step 2 - will be undone')");
            log.add("INSERT  step 2");
            c.rollback(sp);
            log.add("ROLLBACK TO SAVEPOINT after_step1  ->  step 2 undone, step 1 kept");
            st.executeUpdate("INSERT INTO audit_log(action,details) VALUES('TXN_DEMO','Step 3 - after rollback to savepoint')");
            log.add("INSERT  step 3");
            c.commit();
            log.add("COMMIT  ->  steps 1 and 3 are permanent");
            log.add("---- Atomicity scenario: a failing multi-step transaction ----");
            st.executeUpdate("INSERT INTO audit_log(action,details) VALUES('TXN_ATOMIC','This row must vanish after rollback')");
            log.add("INSERT  audit row (uncommitted)");
            try {
                ResultSet who = st.executeQuery("SELECT student_id FROM allocation WHERE status='Active' LIMIT 1");
                who.next();
                st.executeUpdate("INSERT INTO allocation(student_id,room_id,check_in) VALUES(" + who.getInt(1) + ", 1, CURDATE())");
                log.add("INSERT  allocation (unexpectedly succeeded)");
            } catch (SQLException e) {
                log.add("ERROR   trigger blocked 2nd allocation: " + e.getMessage());
                c.rollback();
                log.add("ROLLBACK  ->  whole transaction undone (all-or-nothing)");
            }
            ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM audit_log WHERE action='TXN_ATOMIC'");
            rs.next();
            log.add("VERIFY  rows left from failed transaction = " + rs.getInt(1) + "  (atomicity holds)");
            log.add("---- Concurrency (conceptual): InnoDB uses row-level locks + MVCC (REPEATABLE READ), so two clerks allocating the last bed cannot both succeed - the BEFORE INSERT trigger re-checks capacity inside the locked transaction. ----");
        } finally { c.setAutoCommit(true); }
        return Map.of("log", log);
    }

    static List<Map<String, String>> labQueries() throws IOException {
        List<Map<String, String>> out = new ArrayList<>();
        Map<String, String> cur = null;
        for (String line : Files.readAllLines(Path.of("sql/queries.sql"), StandardCharsets.UTF_8)) {
            if (line.startsWith("-- #")) {
                String[] h = line.substring(4).split("\\|", 2);
                cur = new LinkedHashMap<>();
                cur.put("phase", h[0].trim()); cur.put("title", h[1].trim()); cur.put("sql", "");
                out.add(cur);
            } else if (cur != null && !line.isBlank()) cur.put("sql", (cur.get("sql") + line).trim().replaceAll(";$", ""));
        }
        return out;
    }

    // ---------- JDBC helpers ----------
    static List<Map<String, Object>> q(Connection c, String sql, Object... args) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
            try (ResultSet rs = ps.executeQuery()) {
                ResultSetMetaData md = rs.getMetaData();
                List<Map<String, Object>> out = new ArrayList<>();
                while (rs.next()) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (int i = 1; i <= md.getColumnCount(); i++) {
                        Object v = rs.getObject(i);
                        if (v instanceof java.util.Date || v instanceof java.time.temporal.TemporalAccessor) v = v.toString();
                        row.put(md.getColumnLabel(i), v);
                    }
                    out.add(row);
                }
                return out;
            }
        }
    }

    static void exec(Connection c, String sql, Object... args) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
            ps.executeUpdate();
        }
    }

    static String callOut(Connection c, String sql, int outType, Object... in) throws SQLException {
        try (CallableStatement cs = c.prepareCall(sql)) {
            for (int i = 0; i < in.length; i++) cs.setObject(i + 1, in[i]);
            cs.registerOutParameter(in.length + 1, outType);
            cs.execute();
            return cs.getString(in.length + 1);
        }
    }

    static Map<String, Object> ok(String msg) { return Map.of("ok", true, "message", msg); }

    static String json(Object o) {
        if (o == null) return "null";
        if (o instanceof Number || o instanceof Boolean) return o.toString();
        if (o instanceof Map<?, ?> m) { StringJoiner j = new StringJoiner(",", "{", "}"); m.forEach((k, v) -> j.add(json(k.toString()) + ":" + json(v))); return j.toString(); }
        if (o instanceof Collection<?> col) { StringJoiner j = new StringJoiner(",", "[", "]"); for (Object x : col) j.add(json(x)); return j.toString(); }
        StringBuilder b = new StringBuilder("\"");
        for (char ch : o.toString().toCharArray()) {
            switch (ch) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': break;
                case '\t': b.append("\\t"); break;
                default: if (ch < 32) b.append(String.format("\\u%04x", (int) ch)); else b.append(ch);
            }
        }
        return b.append('"').toString();
    }
}
