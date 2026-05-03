"""
app.py - Main Flask application for TaskFlow
A Trello/Asana-style task management system with multi-user support
"""

import os
from flask import Flask, request, jsonify, session, render_template, redirect, url_for
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import datetime, date
from functools import wraps

from models import db, User, Project, Membership, Task

# ─────────────────────────────────────────────
# App Configuration
# ─────────────────────────────────────────────

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'taskflow-secret-key-change-in-production')

# Use DATABASE_URL env var for Railway (PostgreSQL) or fallback to local SQLite
database_url = os.environ.get('DATABASE_URL', 'sqlite:///taskflow.db')
# Railway sometimes provides postgres:// which SQLAlchemy needs as postgresql://
if database_url.startswith('postgres://'):
    database_url = database_url.replace('postgres://', 'postgresql://', 1)

app.config['SQLALCHEMY_DATABASE_URI'] = database_url
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

# Initialize DB with app
db.init_app(app)

# Create all tables on startup
with app.app_context():
    db.create_all()


# ─────────────────────────────────────────────
# Auth Helpers
# ─────────────────────────────────────────────

def login_required(f):
    """Decorator to protect routes — redirects to login if not authenticated"""
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            if request.is_json or request.path.startswith('/api/'):
                return jsonify({'error': 'Authentication required'}), 401
            return redirect(url_for('login_page'))
        return f(*args, **kwargs)
    return decorated


def get_current_user():
    """Return the currently logged-in User object or None"""
    if 'user_id' in session:
        return User.query.get(session['user_id'])
    return None


def get_user_role(user_id, project_id):
    """Return the role ('admin'/'member') of a user in a project, or None"""
    membership = Membership.query.filter_by(user_id=user_id, project_id=project_id).first()
    return membership.role if membership else None


# ─────────────────────────────────────────────
# Page Routes (HTML Templates)
# ─────────────────────────────────────────────

@app.route('/')
def index():
    """Redirect root to dashboard if logged in, else to login"""
    if 'user_id' in session:
        return redirect(url_for('dashboard_page'))
    return redirect(url_for('login_page'))


@app.route('/login')
def login_page():
    if 'user_id' in session:
        return redirect(url_for('dashboard_page'))
    return render_template('login.html')


@app.route('/signup')
def signup_page():
    if 'user_id' in session:
        return redirect(url_for('dashboard_page'))
    return render_template('signup.html')


@app.route('/dashboard')
@login_required
def dashboard_page():
    return render_template('dashboard.html')


@app.route('/project/<int:project_id>')
@login_required
def project_page(project_id):
    """Project detail page — validates user is a member"""
    user = get_current_user()
    role = get_user_role(user.id, project_id)
    if not role:
        return redirect(url_for('dashboard_page'))
    project = Project.query.get_or_404(project_id)
    return render_template('project.html', project=project, role=role)


# ─────────────────────────────────────────────
# API: Authentication
# ─────────────────────────────────────────────

@app.route('/api/auth/signup', methods=['POST'])
def api_signup():
    """Register a new user account"""
    data = request.get_json()

    # Validate required fields
    name = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''

    if not name or not email or not password:
        return jsonify({'error': 'Name, email, and password are required'}), 400
    if len(password) < 6:
        return jsonify({'error': 'Password must be at least 6 characters'}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({'error': 'An account with this email already exists'}), 409

    # Create and save new user with hashed password
    user = User(
        name=name,
        email=email,
        password=generate_password_hash(password)
    )
    db.session.add(user)
    db.session.commit()

    # Auto-login after signup
    session['user_id'] = user.id
    session['user_name'] = user.name
    return jsonify({'message': 'Account created successfully', 'user': user.to_dict()}), 201


@app.route('/api/auth/login', methods=['POST'])
def api_login():
    """Authenticate user and create session"""
    data = request.get_json()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''

    if not email or not password:
        return jsonify({'error': 'Email and password are required'}), 400

    user = User.query.filter_by(email=email).first()
    if not user or not check_password_hash(user.password, password):
        return jsonify({'error': 'Invalid email or password'}), 401

    session['user_id'] = user.id
    session['user_name'] = user.name
    return jsonify({'message': 'Logged in successfully', 'user': user.to_dict()})


@app.route('/api/auth/logout', methods=['POST'])
def api_logout():
    """Clear session and log out"""
    session.clear()
    return jsonify({'message': 'Logged out successfully'})


@app.route('/api/auth/me', methods=['GET'])
@login_required
def api_me():
    """Return current user info"""
    user = get_current_user()
    return jsonify(user.to_dict())


# ─────────────────────────────────────────────
# API: Projects
# ─────────────────────────────────────────────

@app.route('/api/projects', methods=['GET'])
@login_required
def api_get_projects():
    """Get all projects the current user belongs to"""
    user = get_current_user()
    memberships = Membership.query.filter_by(user_id=user.id).all()
    projects = []
    for m in memberships:
        p = m.project.to_dict()
        p['role'] = m.role
        projects.append(p)
    return jsonify(projects)


@app.route('/api/projects', methods=['POST'])
@login_required
def api_create_project():
    """Create a new project; creator becomes Admin automatically"""
    data = request.get_json()
    name = (data.get('name') or '').strip()
    description = (data.get('description') or '').strip()

    if not name:
        return jsonify({'error': 'Project name is required'}), 400

    user = get_current_user()

    # Create project
    project = Project(name=name, description=description, created_by=user.id)
    db.session.add(project)
    db.session.flush()  # get project.id before commit

    # Add creator as admin member
    membership = Membership(user_id=user.id, project_id=project.id, role='admin')
    db.session.add(membership)
    db.session.commit()

    result = project.to_dict()
    result['role'] = 'admin'
    return jsonify(result), 201


@app.route('/api/projects/<int:project_id>', methods=['GET'])
@login_required
def api_get_project(project_id):
    """Get a single project's details"""
    user = get_current_user()
    role = get_user_role(user.id, project_id)
    if not role:
        return jsonify({'error': 'Access denied'}), 403

    project = Project.query.get_or_404(project_id)
    result = project.to_dict()
    result['role'] = role
    return jsonify(result)


@app.route('/api/projects/<int:project_id>', methods=['PUT'])
@login_required
def api_update_project(project_id):
    """Update project name/description (admin only)"""
    user = get_current_user()
    role = get_user_role(user.id, project_id)
    if role != 'admin':
        return jsonify({'error': 'Only admins can update projects'}), 403

    project = Project.query.get_or_404(project_id)
    data = request.get_json()

    if 'name' in data:
        project.name = data['name'].strip() or project.name
    if 'description' in data:
        project.description = data['description'].strip()

    db.session.commit()
    return jsonify(project.to_dict())


@app.route('/api/projects/<int:project_id>', methods=['DELETE'])
@login_required
def api_delete_project(project_id):
    """Delete a project (admin only)"""
    user = get_current_user()
    role = get_user_role(user.id, project_id)
    if role != 'admin':
        return jsonify({'error': 'Only admins can delete projects'}), 403

    project = Project.query.get_or_404(project_id)
    db.session.delete(project)
    db.session.commit()
    return jsonify({'message': 'Project deleted'})


# ─────────────────────────────────────────────
# API: Members
# ─────────────────────────────────────────────

@app.route('/api/projects/<int:project_id>/members', methods=['GET'])
@login_required
def api_get_members(project_id):
    """List all members of a project"""
    user = get_current_user()
    if not get_user_role(user.id, project_id):
        return jsonify({'error': 'Access denied'}), 403

    memberships = Membership.query.filter_by(project_id=project_id).all()
    return jsonify([m.to_dict() for m in memberships])


@app.route('/api/projects/<int:project_id>/members', methods=['POST'])
@login_required
def api_add_member(project_id):
    """Add a user to the project by email (admin only)"""
    user = get_current_user()
    if get_user_role(user.id, project_id) != 'admin':
        return jsonify({'error': 'Only admins can add members'}), 403

    data = request.get_json()
    email = (data.get('email') or '').strip().lower()
    role = data.get('role', 'member')

    if role not in ('admin', 'member'):
        return jsonify({'error': 'Role must be admin or member'}), 400

    target = User.query.filter_by(email=email).first()
    if not target:
        return jsonify({'error': 'No user found with that email'}), 404

    if Membership.query.filter_by(user_id=target.id, project_id=project_id).first():
        return jsonify({'error': 'User is already a member of this project'}), 409

    membership = Membership(user_id=target.id, project_id=project_id, role=role)
    db.session.add(membership)
    db.session.commit()
    return jsonify(membership.to_dict()), 201


@app.route('/api/projects/<int:project_id>/members/<int:member_id>', methods=['DELETE'])
@login_required
def api_remove_member(project_id, member_id):
    """Remove a member from the project (admin only)"""
    user = get_current_user()
    if get_user_role(user.id, project_id) != 'admin':
        return jsonify({'error': 'Only admins can remove members'}), 403

    # Prevent removing the last admin
    membership = Membership.query.filter_by(user_id=member_id, project_id=project_id).first()
    if not membership:
        return jsonify({'error': 'Member not found'}), 404

    if membership.role == 'admin':
        admin_count = Membership.query.filter_by(project_id=project_id, role='admin').count()
        if admin_count <= 1:
            return jsonify({'error': 'Cannot remove the last admin'}), 400

    db.session.delete(membership)
    db.session.commit()
    return jsonify({'message': 'Member removed'})


# ─────────────────────────────────────────────
# API: Tasks
# ─────────────────────────────────────────────

@app.route('/api/projects/<int:project_id>/tasks', methods=['GET'])
@login_required
def api_get_tasks(project_id):
    """Get all tasks for a project"""
    user = get_current_user()
    role = get_user_role(user.id, project_id)
    if not role:
        return jsonify({'error': 'Access denied'}), 403

    tasks = Task.query.filter_by(project_id=project_id).order_by(Task.created_at.desc()).all()
    return jsonify([t.to_dict() for t in tasks])


@app.route('/api/projects/<int:project_id>/tasks', methods=['POST'])
@login_required
def api_create_task(project_id):
    """Create a new task in a project (admin only)"""
    user = get_current_user()
    if get_user_role(user.id, project_id) != 'admin':
        return jsonify({'error': 'Only admins can create tasks'}), 403

    data = request.get_json()
    title = (data.get('title') or '').strip()
    if not title:
        return jsonify({'error': 'Task title is required'}), 400

    # Parse due date
    due_date = None
    if data.get('due_date'):
        try:
            due_date = date.fromisoformat(data['due_date'])
        except ValueError:
            return jsonify({'error': 'Invalid date format. Use YYYY-MM-DD'}), 400

    # Validate assigned user is a project member
    assigned_user_id = data.get('user_id')
    if assigned_user_id:
        if not Membership.query.filter_by(user_id=assigned_user_id, project_id=project_id).first():
            return jsonify({'error': 'Assigned user must be a project member'}), 400

    priority = data.get('priority', 'medium')
    if priority not in ('low', 'medium', 'high'):
        return jsonify({'error': 'Priority must be low, medium, or high'}), 400

    status = data.get('status', 'todo')
    if status not in ('todo', 'inprogress', 'done'):
        return jsonify({'error': 'Status must be todo, inprogress, or done'}), 400

    task = Task(
        title=title,
        description=(data.get('description') or '').strip(),
        due_date=due_date,
        priority=priority,
        status=status,
        user_id=assigned_user_id,
        project_id=project_id,
        created_by=user.id
    )
    db.session.add(task)
    db.session.commit()
    return jsonify(task.to_dict()), 201


@app.route('/api/tasks/<int:task_id>', methods=['GET'])
@login_required
def api_get_task(task_id):
    """Get a single task"""
    user = get_current_user()
    task = Task.query.get_or_404(task_id)
    if not get_user_role(user.id, task.project_id):
        return jsonify({'error': 'Access denied'}), 403
    return jsonify(task.to_dict())


@app.route('/api/tasks/<int:task_id>', methods=['PUT'])
@login_required
def api_update_task(task_id):
    """
    Update a task:
    - Admins can update all fields
    - Members can only update status of their assigned tasks
    """
    user = get_current_user()
    task = Task.query.get_or_404(task_id)
    role = get_user_role(user.id, task.project_id)

    if not role:
        return jsonify({'error': 'Access denied'}), 403

    data = request.get_json()

    if role == 'admin':
        # Admin can update all fields
        if 'title' in data:
            task.title = data['title'].strip() or task.title
        if 'description' in data:
            task.description = data['description'].strip()
        if 'due_date' in data:
            if data['due_date']:
                try:
                    task.due_date = date.fromisoformat(data['due_date'])
                except ValueError:
                    return jsonify({'error': 'Invalid date format'}), 400
            else:
                task.due_date = None
        if 'priority' in data:
            if data['priority'] not in ('low', 'medium', 'high'):
                return jsonify({'error': 'Invalid priority'}), 400
            task.priority = data['priority']
        if 'user_id' in data:
            uid = data['user_id']
            if uid and not Membership.query.filter_by(user_id=uid, project_id=task.project_id).first():
                return jsonify({'error': 'Assigned user must be a project member'}), 400
            task.user_id = uid
        if 'status' in data:
            if data['status'] not in ('todo', 'inprogress', 'done'):
                return jsonify({'error': 'Invalid status'}), 400
            task.status = data['status']
    else:
        # Members can only update status of their own tasks
        if task.user_id != user.id:
            return jsonify({'error': 'Members can only update their own tasks'}), 403
        if 'status' in data:
            if data['status'] not in ('todo', 'inprogress', 'done'):
                return jsonify({'error': 'Invalid status'}), 400
            task.status = data['status']
        else:
            return jsonify({'error': 'Members can only update task status'}), 403

    task.updated_at = datetime.utcnow()
    db.session.commit()
    return jsonify(task.to_dict())


@app.route('/api/tasks/<int:task_id>', methods=['DELETE'])
@login_required
def api_delete_task(task_id):
    """Delete a task (admin only)"""
    user = get_current_user()
    task = Task.query.get_or_404(task_id)

    if get_user_role(user.id, task.project_id) != 'admin':
        return jsonify({'error': 'Only admins can delete tasks'}), 403

    db.session.delete(task)
    db.session.commit()
    return jsonify({'message': 'Task deleted'})


# ─────────────────────────────────────────────
# API: Dashboard Stats
# ─────────────────────────────────────────────

@app.route('/api/dashboard/stats', methods=['GET'])
@login_required
def api_dashboard_stats():
    """
    Aggregate stats for the dashboard:
    - Total tasks across all user's projects
    - Tasks by status
    - Tasks per user
    - Overdue tasks
    """
    user = get_current_user()

    # Get all projects the user belongs to
    memberships = Membership.query.filter_by(user_id=user.id).all()
    project_ids = [m.project_id for m in memberships]

    if not project_ids:
        return jsonify({
            'total_tasks': 0,
            'by_status': {'todo': 0, 'inprogress': 0, 'done': 0},
            'overdue': 0,
            'tasks_per_user': [],
            'recent_tasks': [],
            'projects_count': 0
        })

    all_tasks = Task.query.filter(Task.project_id.in_(project_ids)).all()
    today = date.today()

    # Status breakdown
    by_status = {'todo': 0, 'inprogress': 0, 'done': 0}
    overdue_count = 0
    user_task_map = {}
    recent_tasks = []

    for task in all_tasks:
        by_status[task.status] = by_status.get(task.status, 0) + 1

        if task.due_date and task.status != 'done' and task.due_date < today:
            overdue_count += 1

        if task.user_id:
            name = task.assigned_user.name if task.assigned_user else 'Unknown'
            user_task_map[name] = user_task_map.get(name, 0) + 1

    # Sort tasks by created_at descending for recent
    all_tasks_sorted = sorted(all_tasks, key=lambda t: t.created_at, reverse=True)
    recent_tasks = [t.to_dict() for t in all_tasks_sorted[:5]]

    tasks_per_user = [{'name': k, 'count': v} for k, v in user_task_map.items()]
    tasks_per_user.sort(key=lambda x: x['count'], reverse=True)

    return jsonify({
        'total_tasks': len(all_tasks),
        'by_status': by_status,
        'overdue': overdue_count,
        'tasks_per_user': tasks_per_user,
        'recent_tasks': recent_tasks,
        'projects_count': len(project_ids)
    })


# ─────────────────────────────────────────────
# Error Handlers
# ─────────────────────────────────────────────

@app.errorhandler(404)
def not_found(e):
    if request.path.startswith('/api/'):
        return jsonify({'error': 'Resource not found'}), 404
    return redirect(url_for('dashboard_page'))


@app.errorhandler(500)
def server_error(e):
    return jsonify({'error': 'Internal server error'}), 500


# ─────────────────────────────────────────────
# Run Application
# ─────────────────────────────────────────────

if __name__ == '__main__':
    PORT = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=PORT, debug=os.environ.get('FLASK_DEBUG', 'false').lower() == 'true')
