
TaskFlow
Project README & API Reference
Flask · SQLAlchemy · PostgreSQL · Gunicorn · Railway

Overview
TaskFlow is a Trello/Asana-style task management web application built with Flask. It supports multiple users, project-based organisation, role-based access control (admin vs member), and a full REST JSON API. The app uses SQLite locally and PostgreSQL in production, and is pre-configured for one-command deployment to Railway.

Quick facts: Python 3.13  ·  Flask  ·  SQLAlchemy ORM  ·  Gunicorn WSGI  ·  Vanilla JS frontend

Tech Stack
Package	Purpose	Version
Flask	Web framework + Jinja2 templates	2.x
SQLAlchemy / Flask-SQLAlchemy	ORM — SQLite locally, PostgreSQL on Railway	3.x
Gunicorn	WSGI production server	25.x
Werkzeug	Password hashing & request utilities	3.x
psycopg2-binary	PostgreSQL driver (required for Railway)	2.x
Vanilla JS	No framework — plain fetch() API calls	—

Features
•	Multi-user authentication — signup, login, session management with bcrypt-hashed passwords
•	Projects with admin/member roles — admins manage everything, members update only their own task status
•	Kanban tasks with priority (low / medium / high), status (todo / inprogress / done), due dates, and assignee
•	Dashboard stats — total tasks, status breakdown, overdue count, tasks per member
•	Full REST API under /api/ — JSON in, JSON out, session-cookie auth
•	Railway-ready — Procfile, DATABASE_URL auto-detection, postgres:// → postgresql:// fix built in


Local Development Setup
Requirements
•	Python 3.10+
•	pip
•	Git

Steps
1.	Clone the repository

git clone https://github.com/YOUR_USERNAME/taskflow.git
cd taskflow

2.	Create and activate a virtual environment

python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate

3.	Install dependencies

pip install -r requirements.txt

4.	Run the development server

python app.py

App will be available at 

http://localhost:5000

The SQLite database is auto-created at instance/taskflow.db on first run. No migrations needed.


Environment Variables
Variable	Description	Status
SECRET_KEY	Flask session signing key. Generate: python -c "import secrets; print(secrets.token_hex(32))"	Required
DATABASE_URL	PostgreSQL connection string. Auto-injected by Railway when a Postgres service is linked.	Prod
FLASK_DEBUG	Set to false in production, true locally for auto-reload.	Optional
PORT	Port to listen on. Railway sets this automatically. Defaults to 5000.	Auto

Generate a secure SECRET_KEY:

python -c "import secrets; print(secrets.token_hex(32))"


Project Structure
taskflow/
├── app.py              # routes, API endpoints, app config
├── models.py           # SQLAlchemy models
├── Procfile            # web: gunicorn app:app
├── requirements.txt    # dependencies
├── .gitignore          # excludes .env, instance/, *.db
├── templates/
│   ├── base.html
│   ├── login.html
│   ├── signup.html
│   ├── dashboard.html
│   └── project.html
└── static/
    ├── css/  style.css
    └── js/   app.js · dashboard.js · project.js


Data Models
User
•	id, name, email (unique), password (hashed), created_at

Project
•	id, name, description, created_by (FK → User), created_at

Membership
•	user_id + project_id (unique pair), role ('admin' | 'member'), joined_at

Task
•	id, title, description, due_date, priority, status,
•	user_id (assignee FK), project_id, created_by, created_at, updated_at


Role Permissions
Admin
•	Create, edit, and delete tasks in the project
•	Add members by email and remove existing members
•	Update project name and description
•	Delete the project entirely
•	Update any field of any task

Member
•	View all tasks and members in the project
•	Update the status of tasks assigned to them only
•	Cannot create, delete, or reassign tasks

Rule: Project creator is automatically set as admin. The last admin of a project cannot be removed.


 
API Reference
All API endpoints are under /api/ and return JSON. Authentication uses Flask sessions (cookie-based). Send Content-Type: application/json for POST/PUT requests.

Method	Endpoint	Description	Auth
POST	/api/auth/signup	Register new user	—
POST	/api/auth/login	Login & start session	—
POST	/api/auth/logout	Clear session	session
GET	/api/auth/me	Current user info	session
GET	/api/projects	List user's projects	session
POST	/api/projects	Create project	session
GET	/api/projects/:id	Project details	session
PUT	/api/projects/:id	Update project name/desc	admin
DELETE	/api/projects/:id	Delete project	admin
GET	/api/projects/:id/members	List members	member
POST	/api/projects/:id/members	Add member by email	admin
DELETE	/api/projects/:id/members/:uid	Remove member	admin
GET	/api/projects/:id/tasks	List all tasks	member
POST	/api/projects/:id/tasks	Create task	admin
GET	/api/tasks/:id	Single task details	member
PUT	/api/tasks/:id	Update task (full: admin / status: assignee)	mixed
DELETE	/api/tasks/:id	Delete task	admin
GET	/api/dashboard/stats	Aggregated dashboard stats	session


Deployment — Railway
Pre-deployment checklist
•	Add psycopg2-binary to requirements.txt (PostgreSQL driver)
•	Confirm instance/ is in .gitignore (it is by default)
•	Confirm Procfile contains: web: gunicorn app:app

Deployment steps
5.	Push code to a GitHub repository
6.	Create a new Railway project and connect the GitHub repo
7.	Add a PostgreSQL service inside the same Railway project
8.	Set environment variables: SECRET_KEY and FLASK_DEBUG=false — DATABASE_URL is injected automatically
9.	Generate a public domain under Settings → Networking → Generate Domain
10.	Visit the URL — database tables are created automatically on first boot

Common crash: DATABASE_URL not parsed
sqlalchemy.exc.ArgumentError: Could not parse SQLAlchemy URL

This means DATABASE_URL is missing or empty. Fix: go to Railway dashboard → Flask service → Variables tab → confirm DATABASE_URL is present. If not, open the PostgreSQL service → Connect tab → copy the URL and paste it manually as a variable in the Flask service.


TaskFlow · README & API Reference · Generated from project source
