-- ============================================================
-- HOSTEL MANAGEMENT SYSTEM  |  ADBMS Practical (26MCD1L211)
-- Phase 1: 3NF schema | Phase 2: DDL | Phase 3: views, functions, procedures | Phase 4: triggers, integrity
-- ============================================================
DROP DATABASE IF EXISTS hostel_db;
CREATE DATABASE hostel_db CHARACTER SET utf8mb4;
USE hostel_db;

CREATE TABLE hostel (
  hostel_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE,
  type ENUM('Boys','Girls') NOT NULL,
  address VARCHAR(150) NOT NULL
);
CREATE TABLE warden (
  warden_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  phone CHAR(10) NOT NULL UNIQUE,
  email VARCHAR(80) NOT NULL UNIQUE,
  hostel_id INT NOT NULL UNIQUE,
  FOREIGN KEY (hostel_id) REFERENCES hostel(hostel_id)
);
CREATE TABLE room_type (
  type_id INT AUTO_INCREMENT PRIMARY KEY,
  type_name VARCHAR(30) NOT NULL UNIQUE,
  beds TINYINT NOT NULL CHECK (beds BETWEEN 1 AND 6),
  monthly_rent DECIMAL(8,2) NOT NULL CHECK (monthly_rent > 0)
);
CREATE TABLE room (
  room_id INT AUTO_INCREMENT PRIMARY KEY,
  hostel_id INT NOT NULL,
  room_no VARCHAR(8) NOT NULL,
  floor_no TINYINT NOT NULL,
  type_id INT NOT NULL,
  UNIQUE (hostel_id, room_no),
  FOREIGN KEY (hostel_id) REFERENCES hostel(hostel_id),
  FOREIGN KEY (type_id) REFERENCES room_type(type_id)
);
CREATE TABLE student (
  student_id INT AUTO_INCREMENT PRIMARY KEY,
  reg_no VARCHAR(12) NOT NULL UNIQUE,
  full_name VARCHAR(80) NOT NULL,
  gender ENUM('M','F') NOT NULL,
  email VARCHAR(80) NOT NULL UNIQUE,
  phone CHAR(10) NOT NULL,
  department VARCHAR(40) NOT NULL,
  year_of_study TINYINT NOT NULL CHECK (year_of_study BETWEEN 1 AND 5),
  guardian_name VARCHAR(80) NOT NULL,
  guardian_phone CHAR(10) NOT NULL,
  city VARCHAR(40),
  joined_on DATE NOT NULL
);
CREATE TABLE allocation (
  alloc_id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  room_id INT NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NULL,
  status ENUM('Active','Vacated') NOT NULL DEFAULT 'Active',
  CHECK (check_out IS NULL OR check_out >= check_in),
  FOREIGN KEY (student_id) REFERENCES student(student_id) ON DELETE CASCADE,
  FOREIGN KEY (room_id) REFERENCES room(room_id)
);
CREATE TABLE fee (
  fee_id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  fee_month CHAR(7) NOT NULL,
  amount DECIMAL(8,2) NOT NULL CHECK (amount > 0),
  status ENUM('Paid','Pending','Overdue') NOT NULL DEFAULT 'Pending',
  paid_on DATE NULL,
  pay_mode ENUM('UPI','Cash','Card','NetBanking') NULL,
  UNIQUE (student_id, fee_month),
  FOREIGN KEY (student_id) REFERENCES student(student_id) ON DELETE CASCADE
);
CREATE TABLE complaint (
  complaint_id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  category ENUM('Plumbing','Electrical','Internet','Cleanliness','Furniture','Mess','Other') NOT NULL,
  description VARCHAR(200) NOT NULL,
  priority ENUM('Low','Medium','High') NOT NULL DEFAULT 'Medium',
  status ENUM('Open','In Progress','Resolved') NOT NULL DEFAULT 'Open',
  raised_on DATE NOT NULL,
  resolved_on DATE NULL,
  FOREIGN KEY (student_id) REFERENCES student(student_id) ON DELETE CASCADE
);
CREATE TABLE visitor (
  visitor_id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  visitor_name VARCHAR(80) NOT NULL,
  relation VARCHAR(30) NOT NULL,
  visit_date DATE NOT NULL,
  in_time TIME NOT NULL,
  out_time TIME NULL,
  FOREIGN KEY (student_id) REFERENCES student(student_id) ON DELETE CASCADE
);
CREATE TABLE audit_log (
  log_id INT AUTO_INCREMENT PRIMARY KEY,
  action VARCHAR(30) NOT NULL,
  details VARCHAR(200) NOT NULL,
  logged_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for query optimisation (Phase 3)
CREATE INDEX idx_fee_status ON fee(status);
CREATE INDEX idx_alloc_status ON allocation(status, room_id);
CREATE INDEX idx_complaint_status ON complaint(status);
CREATE INDEX idx_student_dept ON student(department);

-- ---------------- VIEWS ----------------
CREATE VIEW v_room_status AS
SELECT r.room_id, h.hostel_id, h.name AS hostel, h.type AS hostel_type, r.room_no, r.floor_no,
       rt.type_name, rt.beds, rt.monthly_rent,
       COUNT(a.alloc_id) AS occupied, rt.beds - COUNT(a.alloc_id) AS vacant
FROM room r
JOIN hostel h ON h.hostel_id = r.hostel_id
JOIN room_type rt ON rt.type_id = r.type_id
LEFT JOIN allocation a ON a.room_id = r.room_id AND a.status = 'Active'
GROUP BY r.room_id, h.hostel_id, h.name, h.type, r.room_no, r.floor_no, rt.type_name, rt.beds, rt.monthly_rent;

CREATE VIEW v_student_room AS
SELECT s.student_id, s.reg_no, s.full_name, s.gender, s.department, h.name AS hostel, r.room_no, a.check_in
FROM allocation a
JOIN student s ON s.student_id = a.student_id
JOIN room r ON r.room_id = a.room_id
JOIN hostel h ON h.hostel_id = r.hostel_id
WHERE a.status = 'Active';

CREATE VIEW v_hostel_summary AS
SELECT hostel_id, hostel, hostel_type AS type, COUNT(*) AS rooms, SUM(beds) AS beds,
       SUM(occupied) AS occupied, SUM(vacant) AS vacant,
       ROUND(100 * SUM(occupied) / SUM(beds), 1) AS occupancy_pct
FROM v_room_status GROUP BY hostel_id, hostel, hostel_type;

CREATE VIEW v_fee_defaulters AS
SELECT s.student_id, s.reg_no, s.full_name, COUNT(*) AS months_due, SUM(f.amount) AS total_due, MIN(f.fee_month) AS since
FROM fee f JOIN student s ON s.student_id = f.student_id
WHERE f.status = 'Overdue'
GROUP BY s.student_id, s.reg_no, s.full_name;

-- ---------------- FUNCTIONS, PROCEDURES, TRIGGERS ----------------
DELIMITER $$
CREATE FUNCTION fn_room_occupancy(p_room INT) RETURNS INT READS SQL DATA
BEGIN
  RETURN (SELECT COUNT(*) FROM allocation WHERE room_id = p_room AND status = 'Active');
END$$

CREATE FUNCTION fn_pending_dues(p_student INT) RETURNS DECIMAL(10,2) READS SQL DATA
BEGIN
  RETURN (SELECT COALESCE(SUM(amount), 0) FROM fee WHERE student_id = p_student AND status <> 'Paid');
END$$

CREATE TRIGGER trg_alloc_before_ins BEFORE INSERT ON allocation FOR EACH ROW
BEGIN
  DECLARE cap INT; DECLARE occ INT; DECLARE g CHAR(1); DECLARE ht VARCHAR(10);
  IF NEW.status = 'Active' THEN
    SELECT rt.beds INTO cap FROM room r JOIN room_type rt ON rt.type_id = r.type_id WHERE r.room_id = NEW.room_id;
    SELECT COUNT(*) INTO occ FROM allocation WHERE room_id = NEW.room_id AND status = 'Active';
    IF occ >= cap THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Room is already full'; END IF;
    IF EXISTS (SELECT 1 FROM allocation WHERE student_id = NEW.student_id AND status = 'Active') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Student already has an active room';
    END IF;
    SELECT h.type INTO ht FROM room r JOIN hostel h ON h.hostel_id = r.hostel_id WHERE r.room_id = NEW.room_id;
    SELECT gender INTO g FROM student WHERE student_id = NEW.student_id;
    IF (ht = 'Boys' AND g <> 'M') OR (ht = 'Girls' AND g <> 'F') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Hostel type does not match student gender';
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_alloc_after_ins AFTER INSERT ON allocation FOR EACH ROW
BEGIN
  INSERT INTO audit_log(action, details) VALUES ('ALLOCATE', CONCAT('Student #', NEW.student_id, ' -> room #', NEW.room_id));
END$$

CREATE TRIGGER trg_fee_after_upd AFTER UPDATE ON fee FOR EACH ROW
BEGIN
  IF OLD.status <> 'Paid' AND NEW.status = 'Paid' THEN
    INSERT INTO audit_log(action, details) VALUES ('FEE_PAID', CONCAT('Fee #', NEW.fee_id, ' of student #', NEW.student_id, ' paid via ', NEW.pay_mode));
  END IF;
END$$

CREATE PROCEDURE sp_allocate_room(IN p_student INT, IN p_room INT, OUT p_msg VARCHAR(120))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    GET DIAGNOSTICS CONDITION 1 p_msg = MESSAGE_TEXT;
    ROLLBACK;
  END;
  START TRANSACTION;
  INSERT INTO allocation(student_id, room_id, check_in) VALUES (p_student, p_room, CURDATE());
  COMMIT;
  SET p_msg = 'Room allocated successfully';
END$$

CREATE PROCEDURE sp_vacate_room(IN p_student INT)
BEGIN
  START TRANSACTION;
  UPDATE allocation SET status = 'Vacated', check_out = CURDATE() WHERE student_id = p_student AND status = 'Active';
  INSERT INTO audit_log(action, details) VALUES ('VACATE', CONCAT('Student #', p_student, ' vacated'));
  COMMIT;
END$$

CREATE PROCEDURE sp_pay_fee(IN p_fee INT, IN p_mode VARCHAR(20))
BEGIN
  UPDATE fee SET status = 'Paid', paid_on = CURDATE(), pay_mode = p_mode WHERE fee_id = p_fee AND status <> 'Paid';
  IF ROW_COUNT() = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fee already paid or not found'; END IF;
END$$

CREATE PROCEDURE sp_generate_fees(IN p_month CHAR(7), OUT p_count INT)
BEGIN
  INSERT IGNORE INTO fee(student_id, fee_month, amount, status)
  SELECT a.student_id, p_month, rt.monthly_rent, 'Pending'
  FROM allocation a JOIN room r ON r.room_id = a.room_id JOIN room_type rt ON rt.type_id = r.type_id
  WHERE a.status = 'Active';
  SET p_count = ROW_COUNT();
END$$

CREATE PROCEDURE sp_mark_overdue(OUT p_count INT)
BEGIN
  UPDATE fee SET status = 'Overdue' WHERE status = 'Pending' AND fee_month < DATE_FORMAT(CURDATE(), '%Y-%m');
  SET p_count = ROW_COUNT();
END$$
DELIMITER ;
