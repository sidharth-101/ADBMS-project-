-- #P2 | Students from Kochi, sorted by name (SELECT, WHERE, ORDER BY)
SELECT reg_no, full_name, department, city FROM student WHERE city = 'Kochi' ORDER BY full_name;
-- #P2 | MCA / Data Science students whose name starts with A (IN, LIKE)
SELECT full_name, department, year_of_study FROM student WHERE department IN ('MCA','MSc Data Science') AND full_name LIKE 'A%' ORDER BY year_of_study DESC, full_name;
-- #P2 | Aggregate summary of all students (COUNT, SUM, AVG, MIN)
SELECT COUNT(*) AS total_students, SUM(gender='M') AS boys, SUM(gender='F') AS girls, ROUND(AVG(year_of_study),2) AS avg_year, MIN(joined_on) AS earliest_join FROM student;
-- #P2 | Departments with more than 30 students (GROUP BY, HAVING)
SELECT department, COUNT(*) AS students FROM student GROUP BY department HAVING COUNT(*) > 30 ORDER BY students DESC;
-- #P2 | NULL handling on unpaid fees (COALESCE, IFNULL, IS NULL)
SELECT fee_id, student_id, fee_month, status, COALESCE(DATE_FORMAT(paid_on,'%d-%b-%Y'),'Not paid yet') AS paid_on, IFNULL(pay_mode,'-') AS pay_mode FROM fee WHERE paid_on IS NULL ORDER BY fee_month LIMIT 25;
-- #P3 | Residents with hostel and room (INNER JOIN on 4 tables)
SELECT s.reg_no, s.full_name, h.name AS hostel, r.room_no, rt.type_name, a.check_in FROM allocation a JOIN student s ON s.student_id=a.student_id JOIN room r ON r.room_id=a.room_id JOIN hostel h ON h.hostel_id=r.hostel_id JOIN room_type rt ON rt.type_id=r.type_id WHERE a.status='Active' ORDER BY h.name, r.room_no LIMIT 40;
-- #P3 | Students without a room (LEFT JOIN + IS NULL)
SELECT s.reg_no, s.full_name, s.gender, s.department FROM student s LEFT JOIN allocation a ON a.student_id=s.student_id AND a.status='Active' WHERE a.alloc_id IS NULL ORDER BY s.reg_no;
-- #P3 | Students whose dues exceed the average due (nested subquery)
SELECT s.full_name, d.due FROM student s JOIN (SELECT student_id, SUM(amount) AS due FROM fee WHERE status<>'Paid' GROUP BY student_id) d ON d.student_id=s.student_id WHERE d.due > (SELECT AVG(due) FROM (SELECT SUM(amount) AS due FROM fee WHERE status<>'Paid' GROUP BY student_id) x) ORDER BY d.due DESC;
-- #P3 | Rooms having an open complaint (correlated EXISTS subquery)
SELECT h.name AS hostel, r.room_no FROM room r JOIN hostel h ON h.hostel_id=r.hostel_id WHERE EXISTS (SELECT 1 FROM allocation a JOIN complaint c ON c.student_id=a.student_id WHERE a.room_id=r.room_id AND a.status='Active' AND c.status='Open') ORDER BY h.name, r.room_no;
-- #P3 | View: hostel summary (v_hostel_summary)
SELECT * FROM v_hostel_summary;
-- #P3 | View: fee defaulters (v_fee_defaulters)
SELECT * FROM v_fee_defaulters ORDER BY total_due DESC LIMIT 15;
-- #P3 | Stored functions in action (fn_room_occupancy, fn_pending_dues)
SELECT full_name, fn_pending_dues(student_id) AS pending_dues FROM student ORDER BY pending_dues DESC LIMIT 10;
-- #P3 | Rank hostels by fee revenue (window function RANK)
SELECT h.name AS hostel, SUM(f.amount) AS revenue, RANK() OVER (ORDER BY SUM(f.amount) DESC) AS rnk FROM fee f JOIN allocation a ON a.student_id=f.student_id AND a.status='Active' JOIN room r ON r.room_id=a.room_id JOIN hostel h ON h.hostel_id=r.hostel_id WHERE f.status='Paid' GROUP BY h.hostel_id, h.name;
-- #P3 | Query execution plan uses the index idx_fee_status (EXPLAIN)
EXPLAIN SELECT * FROM fee WHERE status = 'Overdue';
-- #P4 | Validation: rooms over capacity (expect 0 rows)
SELECT r.room_id, rt.beds, COUNT(*) AS occupied FROM allocation a JOIN room r ON r.room_id=a.room_id JOIN room_type rt ON rt.type_id=r.type_id WHERE a.status='Active' GROUP BY r.room_id, rt.beds HAVING COUNT(*) > rt.beds;
-- #P4 | Validation: students with 2 active rooms (expect 0 rows)
SELECT student_id, COUNT(*) AS active_rooms FROM allocation WHERE status='Active' GROUP BY student_id HAVING COUNT(*) > 1;
-- #P4 | Validation: gender vs hostel type mismatches (expect 0 rows)
SELECT s.full_name, s.gender, h.type FROM allocation a JOIN student s ON s.student_id=a.student_id JOIN room r ON r.room_id=a.room_id JOIN hostel h ON h.hostel_id=r.hostel_id WHERE a.status='Active' AND ((h.type='Boys' AND s.gender<>'M') OR (h.type='Girls' AND s.gender<>'F'));
-- #P4 | Validation: orphan fee rows (expect 0)
SELECT COUNT(*) AS orphan_fees FROM fee f LEFT JOIN student s ON s.student_id=f.student_id WHERE s.student_id IS NULL;
-- #P4 | Final dataset row counts for every table
SELECT 'hostel' AS tbl, COUNT(*) AS rows_count FROM hostel UNION ALL SELECT 'room', COUNT(*) FROM room UNION ALL SELECT 'student', COUNT(*) FROM student UNION ALL SELECT 'allocation', COUNT(*) FROM allocation UNION ALL SELECT 'fee', COUNT(*) FROM fee UNION ALL SELECT 'complaint', COUNT(*) FROM complaint UNION ALL SELECT 'visitor', COUNT(*) FROM visitor;
