"""
models.py - Database models for TaskFlow application
Defines User, Project, Membership, and Task models using SQLAlchemy ORM
"""

from flask_sqlalchemy import SQLAlchemy
from datetime import datetime

# Initialize SQLAlchemy instance (bound to app in app.py)
db = SQLAlchemy()


class User(db.Model):
    """User model - stores authentication and profile data"""
    __tablename__ = 'users'

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(150), unique=True, nullable=False)
    password = db.Column(db.String(200), nullable=False)  # hashed password
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    # Relationships
    memberships = db.relationship('Membership', back_populates='user', cascade='all, delete-orphan')
    tasks = db.relationship('Task', back_populates='assigned_user', foreign_keys='Task.user_id')
    created_projects = db.relationship('Project', back_populates='creator', foreign_keys='Project.created_by')

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'email': self.email,
            'created_at': self.created_at.isoformat()
        }


class Project(db.Model):
    """Project model - top-level container for tasks"""
    __tablename__ = 'projects'

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), nullable=False)
    description = db.Column(db.Text, default='')
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    # Relationships
    creator = db.relationship('User', back_populates='created_projects', foreign_keys=[created_by])
    memberships = db.relationship('Membership', back_populates='project', cascade='all, delete-orphan')
    tasks = db.relationship('Task', back_populates='project', cascade='all, delete-orphan')

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'description': self.description,
            'created_by': self.created_by,
            'creator_name': self.creator.name if self.creator else 'Unknown',
            'created_at': self.created_at.isoformat(),
            'member_count': len(self.memberships),
            'task_count': len(self.tasks)
        }


class Membership(db.Model):
    """Membership model - links Users to Projects with a role (admin/member)"""
    __tablename__ = 'memberships'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    project_id = db.Column(db.Integer, db.ForeignKey('projects.id'), nullable=False)
    role = db.Column(db.String(20), nullable=False, default='member')  # 'admin' or 'member'
    joined_at = db.Column(db.DateTime, default=datetime.utcnow)

    # Relationships
    user = db.relationship('User', back_populates='memberships')
    project = db.relationship('Project', back_populates='memberships')

    # Unique constraint: a user can only have one membership per project
    __table_args__ = (db.UniqueConstraint('user_id', 'project_id', name='unique_membership'),)

    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'project_id': self.project_id,
            'role': self.role,
            'user_name': self.user.name if self.user else 'Unknown',
            'user_email': self.user.email if self.user else '',
            'joined_at': self.joined_at.isoformat()
        }


class Task(db.Model):
    """Task model - individual work items within a project"""
    __tablename__ = 'tasks'

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, default='')
    due_date = db.Column(db.Date, nullable=True)
    priority = db.Column(db.String(20), nullable=False, default='medium')  # low, medium, high
    status = db.Column(db.String(30), nullable=False, default='todo')      # todo, inprogress, done
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)   # assigned user
    project_id = db.Column(db.Integer, db.ForeignKey('projects.id'), nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    assigned_user = db.relationship('User', back_populates='tasks', foreign_keys=[user_id])
    project = db.relationship('Project', back_populates='tasks')
    creator = db.relationship('User', foreign_keys=[created_by])

    def is_overdue(self):
        """Check if task is past its due date and not done"""
        if self.due_date and self.status != 'done':
            return self.due_date < datetime.utcnow().date()
        return False

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'description': self.description,
            'due_date': self.due_date.isoformat() if self.due_date else None,
            'priority': self.priority,
            'status': self.status,
            'user_id': self.user_id,
            'assigned_user_name': self.assigned_user.name if self.assigned_user else 'Unassigned',
            'project_id': self.project_id,
            'project_name': self.project.name if self.project else '',
            'created_by': self.created_by,
            'is_overdue': self.is_overdue(),
            'created_at': self.created_at.isoformat(),
            'updated_at': self.updated_at.isoformat()
        }
