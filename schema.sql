-- ติดตั้งใหม่ทั้งหมด (ลบข้อมูลเดิม) — ถ้ามีข้อมูลจริงอยู่แล้ว ให้รัน schema_v4.sql แทน
DROP TABLE IF EXISTS responses;
DROP TABLE IF EXISTS codes;
DROP TABLE IF EXISTS round_groups;
DROP TABLE IF EXISTS rgroups;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS rounds;
DROP TABLE IF EXISTS students;
DROP TABLE IF EXISTS plans;
DROP TABLE IF EXISTS settings;

CREATE TABLE plans (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, active INTEGER DEFAULT 1, level TEXT DEFAULT '');
CREATE TABLE rounds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, sort INTEGER DEFAULT 0, parent_id INTEGER);
CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER, category_id INTEGER, role TEXT NOT NULL DEFAULT 'both', text TEXT NOT NULL, sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1, qtype TEXT DEFAULT 'scale', options TEXT, for_groups TEXT DEFAULT '', na_groups TEXT DEFAULT '', grades TEXT DEFAULT '', show_if TEXT, required INTEGER DEFAULT 1, field TEXT DEFAULT '');
CREATE TABLE students (student_id TEXT PRIMARY KEY, name TEXT, class TEXT, plan_id INTEGER, prefix TEXT, first_name TEXT, last_name TEXT, grade TEXT, room TEXT, seq INTEGER);
CREATE TABLE rgroups (gkey TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, kind TEXT NOT NULL DEFAULT 'roster', active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);
CREATE TABLE round_groups (round_id INTEGER NOT NULL, gkey TEXT NOT NULL, open INTEGER DEFAULT 1, PRIMARY KEY (round_id, gkey));
CREATE TABLE codes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, gkey TEXT NOT NULL, label TEXT NOT NULL, target INTEGER DEFAULT 0, max_uses INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE responses (id INTEGER PRIMARY KEY AUTOINCREMENT, round_id INTEGER NOT NULL, student_id TEXT, plan_id INTEGER, role TEXT NOT NULL, class TEXT, grade TEXT, gender TEXT, code_id INTEGER, answers TEXT NOT NULL, comment TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(round_id, student_id, role));
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);

INSERT INTO rounds (name) VALUES ('ภาคเรียนที่ 2/2569');
INSERT INTO settings VALUES ('survey_open','1'),('current_round','1'),('consent_required','1'),
 ('title','แบบสอบถามความพึงพอใจในการเรียน'),
 ('consent_text','ข้อมูลที่ท่านกรอก ได้แก่ รหัสนักเรียน แผนการเรียน และคำตอบแบบสอบถาม จะถูกใช้เพื่อประเมินและปรับปรุงคุณภาพการจัดการเรียนการสอนของโรงเรียนเท่านั้น
ผู้ดูแลระบบที่โรงเรียนมอบหมายเท่านั้นที่เข้าถึงข้อมูลรายบุคคลได้ รายงานผลจะนำเสนอเป็นภาพรวม ไม่ระบุตัวบุคคล
ข้อมูลจะถูกเก็บตามระยะเวลาที่โรงเรียนกำหนด ท่านสามารถติดต่อโรงเรียนเพื่อขอใช้สิทธิตามกฎหมายคุ้มครองข้อมูลส่วนบุคคลได้');
INSERT INTO rgroups (gkey,name,icon,kind,active,sort) VALUES ('student','นักเรียน','🎒','roster',1,1),('parent','ผู้ปกครอง','👨‍👩‍👧','roster',1,2),('staff','ครู ผู้บริหาร และกรรมการสถานศึกษา','🧑‍🏫','code',1,3),('other','บุคคลอื่น ๆ','🌐','open',0,4);
INSERT INTO plans (name) VALUES ('CLIP'),('EP'),('EIS');
