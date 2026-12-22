import os, re, sqlite3
from functools import wraps
from flask import Flask, render_template, request, redirect, url_for, session, flash, abort, g
from werkzeug.security import generate_password_hash, check_password_hash

BASE = os.path.abspath(os.path.dirname(__file__))
DB_PATH = os.environ.get("DATABASE_PATH", os.path.join(BASE, "second_chance.db"))
app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "change-this-before-deploying-" + os.urandom(16).hex())
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")

def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db

@app.teardown_appcontext
def close_db(error=None):
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()

def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript("""
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','poster','admin')),
      skills TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      skills TEXT DEFAULT '',
      estimated_time TEXT DEFAULT '',
      budget TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','closed','rejected')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      applicant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','reviewing','accepted','declined')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(task_id, applicant_id)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    """)
    conn.commit()
    conn.close()

def login_required(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        if not session.get("user_id"):
            flash("سجّل الدخول أولاً.", "warning")
            return redirect(url_for("login", next=request.path))
        return fn(*args, **kwargs)
    return wrapped

def current_user():
    if session.get("user_id"):
        return db().execute("SELECT id,name,email,role,skills,bio FROM users WHERE id=?", (session["user_id"],)).fetchone()
    return None

@app.context_processor
def inject_user():
    return {"current_user": current_user()}

@app.route("/")
def index():
    category = request.args.get("category", "").strip()
    sql = """SELECT tasks.*, users.name AS owner_name FROM tasks
             JOIN users ON users.id=tasks.owner_id
             WHERE tasks.status='published'"""
    params = []
    if category:
        sql += " AND tasks.category=?"
        params.append(category)
    sql += " ORDER BY tasks.created_at DESC"
    tasks = db().execute(sql, params).fetchall()
    return render_template("index.html", tasks=tasks, category=category)

@app.route("/register", methods=["GET","POST"])
def register():
    if request.method == "POST":
        name = request.form.get("name","").strip()
        email = request.form.get("email","").strip().lower()
        password = request.form.get("password","")
        adult = request.form.get("adult")
        if not name or len(name) > 80 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            flash("أدخل اسماً وبريداً إلكترونياً صحيحاً.", "error")
        elif len(password) < 10:
            flash("كلمة المرور يجب أن تكون 10 أحرف على الأقل.", "error")
        elif adult != "yes":
            flash("التسجيل في هذه النسخة مخصص للبالغين 18 عاماً فأكثر.", "error")
        else:
            try:
                cur = db().execute("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)",
                    (name, email, generate_password_hash(password)))
                db().commit()
                session.clear()
                session["user_id"] = cur.lastrowid
                flash("تم إنشاء الحساب. يمكنك الآن استكمال ملفك الشخصي.", "success")
                return redirect(url_for("profile"))
            except sqlite3.IntegrityError:
                flash("هذا البريد مسجل بالفعل.", "error")
    return render_template("auth.html", mode="register")

@app.route("/login", methods=["GET","POST"])
def login():
    if request.method == "POST":
        email = request.form.get("email","").strip().lower()
        password = request.form.get("password","")
        user = db().execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if user and check_password_hash(user["password_hash"], password):
            session.clear()
            session["user_id"] = user["id"]
            flash("تم تسجيل الدخول.", "success")
            return redirect(url_for("index"))
        flash("بيانات الدخول غير صحيحة.", "error")
    return render_template("auth.html", mode="login")

@app.route("/logout", methods=["POST"])
@login_required
def logout():
    session.clear()
    flash("تم تسجيل الخروج.", "success")
    return redirect(url_for("index"))

@app.route("/profile", methods=["GET","POST"])
@login_required
def profile():
    user = current_user()
    if request.method == "POST":
        skills = request.form.get("skills","").strip()[:1000]
        bio = request.form.get("bio","").strip()[:1500]
        db().execute("UPDATE users SET skills=?,bio=? WHERE id=?", (skills,bio,user["id"]))
        db().commit()
        flash("تم تحديث ملفك الشخصي.", "success")
        return redirect(url_for("profile"))
    user = current_user()
    return render_template("profile.html", user=user)

@app.route("/tasks/new", methods=["GET","POST"])
@login_required
def new_task():
    if request.method == "POST":
        title = request.form.get("title","").strip()
        category = request.form.get("category","").strip()
        description = request.form.get("description","").strip()
        skills = request.form.get("skills","").strip()[:500]
        estimated_time = request.form.get("estimated_time","").strip()[:100]
        budget = request.form.get("budget","").strip()[:100]
        allowed = {"كتابة","ترجمة","تصميم","تنظيم","تقنية","أخرى"}
        if not title or len(title)>120 or category not in allowed or len(description)<30 or len(description)>3000:
            flash("تحقق من العنوان والتصنيف والوصف (30 حرفاً على الأقل).", "error")
        else:
            db().execute("""INSERT INTO tasks(owner_id,title,category,description,skills,estimated_time,budget,status)
                         VALUES(?,?,?,?,?,?,?,'pending')""",
                         (session["user_id"],title,category,description,skills,estimated_time,budget))
            db().commit()
            flash("وصل إعلانك للمراجعة. لن يظهر للناس حتى تتم الموافقة عليه.", "success")
            return redirect(url_for("my_tasks"))
    return render_template("new_task.html")

@app.route("/tasks/<int:task_id>")
def task_detail(task_id):
    task = db().execute("""SELECT tasks.*,users.name AS owner_name FROM tasks
                           JOIN users ON users.id=tasks.owner_id WHERE tasks.id=?""",(task_id,)).fetchone()
    if not task or (task["status"]!="published" and (not session.get("user_id") or (session["user_id"]!=task["owner_id"] and current_user()["role"]!="admin"))):
        abort(404)
    return render_template("task.html", task=task)

@app.route("/tasks/<int:task_id>/apply", methods=["POST"])
@login_required
def apply(task_id):
    task = db().execute("SELECT * FROM tasks WHERE id=? AND status='published'",(task_id,)).fetchone()
    if not task:
        abort(404)
    if task["owner_id"] == session["user_id"]:
        flash("لا يمكنك التقديم على مهمتك الخاصة.", "error")
        return redirect(url_for("task_detail",task_id=task_id))
    message = request.form.get("message","").strip()
    if len(message)<20 or len(message)>1200:
        flash("اكتب رسالة تقديم بين 20 و1200 حرف.", "error")
    else:
        try:
            db().execute("INSERT INTO applications(task_id,applicant_id,message) VALUES(?,?,?)",
                         (task_id,session["user_id"],message))
            db().commit()
            flash("تم إرسال طلبك إلى صاحب المهمة.", "success")
        except sqlite3.IntegrityError:
            flash("سبق أن قدمت على هذه المهمة.", "warning")
    return redirect(url_for("task_detail",task_id=task_id))

@app.route("/my-tasks")
@login_required
def my_tasks():
    tasks = db().execute("SELECT * FROM tasks WHERE owner_id=? ORDER BY created_at DESC",(session["user_id"],)).fetchall()
    return render_template("my_tasks.html", tasks=tasks)

@app.route("/tasks/<int:task_id>/applications")
@login_required
def task_applications(task_id):
    task = db().execute("SELECT * FROM tasks WHERE id=? AND owner_id=?",(task_id,session["user_id"])).fetchone()
    if not task and current_user()["role"]!="admin":
        abort(403)
    apps = db().execute("""SELECT applications.*,users.name,users.email,users.skills FROM applications
                           JOIN users ON users.id=applications.applicant_id
                           WHERE applications.task_id=? ORDER BY applications.created_at DESC""",(task_id,)).fetchall()
    return render_template("applications.html", task=task, applications=apps)

@app.route("/applications/<int:app_id>/status", methods=["POST"])
@login_required
def application_status(app_id):
    item = db().execute("""SELECT applications.*,tasks.owner_id FROM applications JOIN tasks
                           ON tasks.id=applications.task_id WHERE applications.id=?""",(app_id,)).fetchone()
    if not item or (item["owner_id"]!=session["user_id"] and current_user()["role"]!="admin"):
        abort(403)
    status = request.form.get("status")
    if status not in {"reviewing","accepted","declined"}:
        abort(400)
    db().execute("UPDATE applications SET status=? WHERE id=?",(status,app_id))
    db().commit()
    flash("تم تحديث حالة الطلب.", "success")
    return redirect(url_for("task_applications",task_id=item["task_id"]))

@app.route("/tasks/<int:task_id>/report", methods=["POST"])
@login_required
def report_task(task_id):
    task = db().execute("SELECT id FROM tasks WHERE id=? AND status='published'",(task_id,)).fetchone()
    reason = request.form.get("reason","").strip()[:500]
    if not task or len(reason)<8:
        flash("اكتب سبباً واضحاً للإبلاغ.", "error")
    else:
        db().execute("INSERT INTO reports(task_id,reporter_id,reason) VALUES(?,?,?)",
                     (task_id,session["user_id"],reason))
        db().commit()
        flash("تم استلام البلاغ للمراجعة.", "success")
    return redirect(url_for("task_detail",task_id=task_id))

@app.route("/admin")
@login_required
def admin():
    if current_user()["role"]!="admin":
        abort(403)
    pending = db().execute("""SELECT tasks.*,users.name AS owner_name FROM tasks JOIN users
                              ON users.id=tasks.owner_id WHERE status='pending' ORDER BY created_at""").fetchall()
    reports = db().execute("""SELECT reports.*,tasks.title,users.name AS reporter FROM reports
                              JOIN tasks ON tasks.id=reports.task_id JOIN users ON users.id=reports.reporter_id
                              ORDER BY reports.created_at DESC""").fetchall()
    return render_template("admin.html", pending=pending, reports=reports)

@app.route("/admin/tasks/<int:task_id>", methods=["POST"])
@login_required
def moderate_task(task_id):
    if current_user()["role"]!="admin":
        abort(403)
    status = request.form.get("status")
    if status not in {"published","rejected"}:
        abort(400)
    db().execute("UPDATE tasks SET status=? WHERE id=? AND status='pending'",(status,task_id))
    db().commit()
    flash("تم تحديث الإعلان.", "success")
    return redirect(url_for("admin"))

@app.errorhandler(403)
def forbidden(e):
    return render_template("message.html", title="غير مسموح", message="ليس لديك صلاحية للوصول إلى هذه الصفحة."),403
@app.errorhandler(404)
def not_found(e):
    return render_template("message.html", title="الصفحة غير موجودة", message="قد تكون الصفحة حُذفت أو أن الرابط غير صحيح."),404

if __name__ == "__main__":
    init_db()
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT",5000)), debug=False)
