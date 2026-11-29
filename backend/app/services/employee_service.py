"""Employee service — business logic for employee operations."""

import secrets
from uuid import UUID
from sqlalchemy.orm import Session

from app.models.department import Department
from app.models.employee import Employee
from app.models.site import Site
from app.models.org_planning import VacantPosition
from app.models.role import Role
from app.models.user_account import UserAccount
from app.repositories.employee_repo import EmployeeRepository
from app.services import document_storage
from app.services.audit_service import log_action
from app.services.auth_service import hash_password, create_invite_token
from app.services.email_service import try_send_invite_email


def _account_status(user_account: UserAccount | None) -> str:
    if not user_account:
        return "no_login"
    return "active" if user_account.invite_accepted_at else "invited"


class EmployeeService:
    def __init__(self, db: Session, company_id: UUID):
        self.repo = EmployeeRepository(db, company_id)
        self.db = db
        self.company_id = company_id

    def list_employees(self, skip: int = 0, limit: int = 100):
        return self.repo.get_all(skip, limit)

    def get_directory(self, skip: int = 0, limit: int = 100, status: str = "all"):
        return self.repo.get_directory(skip, limit, status)

    def to_directory_dict(self, e: Employee) -> dict:
        account = e.user_account
        return {
            "id": e.id,
            "full_name": e.full_name,
            "employee_code": e.employee_code,
            "department_name": e.department.name if e.department else None,
            "site_name": e.site.name if e.site else None,
            "photo_url": e.photo_url,
            "employment_status": e.employment_status,
            "offboarding_status": e.offboarding_status,
            "last_working_date": e.last_working_date,
            "exit_type": e.exit_type,
            "date_of_exit": e.date_of_exit,
            "date_of_hire": e.date_of_hire,
            "account_status": _account_status(account),
            "role_names": [r.name for r in account.all_roles] if account else [],
            "email": account.email if account else None,
            "can_create_chat_groups": e.can_create_chat_groups,
        }

    def get_employee(self, employee_id: UUID):
        return self.repo.get_with_relations(employee_id)

    def to_profile_dict(self, e: Employee) -> dict:
        account = e.user_account
        return {
            "id": e.id,
            "company_id": e.company_id,
            "department_id": e.department_id,
            "department_name": e.department.name if e.department else None,
            "designation_id": e.designation_id,
            "designation_name": e.designation.title if e.designation else None,
            "manager_id": e.manager_id,
            "manager_name": e.manager.full_name if e.manager else None,
            "site_id": e.site_id,
            "site_name": e.site.name if e.site else None,
            "full_name": e.full_name,
            "employee_code": e.employee_code,
            "date_of_hire": e.date_of_hire,
            "employment_status": e.employment_status,
            "photo_url": e.photo_url,
            "personal_email": e.personal_email,
            "phone": e.phone,
            "date_of_birth": e.date_of_birth,
            "gender": e.gender,
            "address": e.address,
            "emergency_contact_name": e.emergency_contact_name,
            "emergency_contact_phone": e.emergency_contact_phone,
            "employment_type": e.employment_type,
            "date_of_exit": e.date_of_exit,
            "exit_reason": e.exit_reason,
            "offboarding_status": e.offboarding_status,
            "exit_type": e.exit_type,
            "resignation_date": e.resignation_date,
            "last_working_date": e.last_working_date,
            "pan_number": e.pan_number,
            "uan_number": e.uan_number,
            "bank_account_number": e.bank_account_number,
            "bank_ifsc": e.bank_ifsc,
            "esi_number": e.esi_number,
            "esi_registered_date": e.esi_registered_date,
            "epf_applicable": e.epf_applicable,
            "esi_applicable": e.esi_applicable,
            "tax_regime": e.tax_regime,
            "declared_investments": e.declared_investments,
            "created_at": e.created_at,
            "updated_at": e.updated_at,
            "account_status": _account_status(account),
            "role_names": [r.name for r in account.all_roles] if account else [],
            "email": account.email if account else None,
            "primary_role_id": account.role_id if account else None,
            "additional_role_ids": [link.role_id for link in account.role_links] if account else [],
            "can_create_chat_groups": e.can_create_chat_groups,
        }

    def set_additional_roles(self, employee_id: UUID, additional_role_ids: list, actor_employee_id: UUID | None = None):
        """Replace an account's additional (non-primary) roles — how an
        Admin grants extra access (e.g. Payroll Manager) without changing
        someone's primary role."""
        from app.models.user_account_role import UserAccountRole

        employee = self.repo.get_with_relations(employee_id)
        if not employee or not employee.user_account:
            raise ValueError("Employee has no user account")

        account = employee.user_account
        self.db.query(UserAccountRole).filter(UserAccountRole.user_account_id == account.id).delete()
        for role_id in additional_role_ids:
            if role_id == account.role_id:
                continue  # already the primary role, no need for a duplicate link
            self.db.add(UserAccountRole(user_account_id=account.id, role_id=role_id))

        log_action(self.db, self.company_id, actor_employee_id, "employee.roles_updated", "employee", employee_id)
        self.db.commit()
        self.db.refresh(account)
        return account

    def create_employee(self, data: dict, actor_employee_id: UUID | None = None) -> Employee:
        employee = self.repo.create(data)
        log_action(self.db, self.company_id, actor_employee_id, "employee.created", "employee", employee.id)
        self.db.commit()
        return employee

    def update_employee(self, employee_id: UUID, data: dict, actor_employee_id: UUID | None = None):
        # Department and manager only change through job changes, so history stays complete.
        current = self.repo.get_by_id(employee_id)
        for field in ("department_id", "manager_id"):
            value = data.pop(field, None)
            if current and value is not None and value != getattr(current, field):
                raise ValueError("Use Change Job on the employee's profile to change department or manager")

        # Re-activating an exited employee from the profile toggle undoes the exit,
        # so the offboarding fields don't keep saying "exited".
        # (Set directly: repo.update skips None values.)
        if current and data.get("employment_status") == "active" and current.offboarding_status:
            for field in ("offboarding_status", "exit_type", "resignation_date",
                          "last_working_date", "date_of_exit", "offboarding_started_at"):
                setattr(current, field, None)

        employee = self.repo.update(employee_id, data)
        if employee:
            safe_details = {k: str(v) for k, v in data.items()}
            log_action(self.db, self.company_id, actor_employee_id, "employee.updated", "employee", employee.id, safe_details)
            self.db.commit()
        return employee

    def delete_employee(self, employee_id: UUID, actor_employee_id: UUID | None = None) -> bool:
        deleted = self.repo.delete(employee_id)
        if deleted:
            log_action(self.db, self.company_id, actor_employee_id, "employee.deleted", "employee", employee_id)
            self.db.commit()
            document_storage.remove_folder(self.company_id, employee_id)
        return deleted

    def get_org_chart(self) -> list[dict]:
        """Build org chart tree from top-level employees, without a query per person."""
        vacancies: dict = {}
        for manager_id, title in self.db.query(VacantPosition.manager_id, VacantPosition.title).filter(
                VacantPosition.company_id == self.company_id):
            vacancies.setdefault(manager_id, []).append(title)
        reports: dict = {}
        for e in self.repo.get_for_org_chart():
            reports.setdefault(e.manager_id, []).append(e)
        return [self._build_tree(e, reports, vacancies) for e in reports.get(None, [])]

    def _build_tree(self, e: Employee, reports: dict, vacancies: dict) -> dict:
        return {
            "id": str(e.id),
            "full_name": e.full_name,
            "employee_code": e.employee_code,
            "department_name": e.department.name if e.department else None,
            "designation_name": e.designation.title if e.designation else None,
            "open_positions": vacancies.get(e.id, []),
            "direct_reports": [self._build_tree(r, reports, vacancies) for r in reports.get(e.id, [])],
        }

    def count(self) -> int:
        return self.repo.count()

    def invite_employee(self, data: dict, actor_employee_id: UUID | None = None) -> tuple[Employee, UserAccount, str, bool]:
        """Create an employee + user account with an assigned role and return
        an invite token for them to set their own password. Mirrors
        platform_service.invite_company_admin()'s pattern at the tenant level."""
        role = (
            self.db.query(Role)
            .filter(Role.id == data["role_id"], Role.company_id == self.company_id)
            .first()
        )
        if not role:
            raise ValueError("Role not found for this company")

        # UserAccount.email is unique platform-wide, not just within this company —
        # scoping this check to company_id would miss a collision with another
        # tenant's user and let the insert below crash on the DB constraint instead.
        existing_email = self.db.query(UserAccount).filter(UserAccount.email == data["email"]).first()
        if existing_email:
            raise ValueError("A user with this email already exists")

        employee_code = (data.get("employee_code") or "").strip()
        if employee_code:
            existing_code = (
                self.db.query(Employee)
                .filter(Employee.company_id == self.company_id, Employee.employee_code == employee_code)
                .first()
            )
            if existing_code:
                raise ValueError("An employee with this employee code already exists in your organization")
        else:
            employee_code = self._next_employee_code()

        department_id = data.get("department_id")
        manager_id = data.get("manager_id")
        if manager_id is None and department_id:
            # Reports to the department head unless a manager was given explicitly.
            dept = (
                self.db.query(Department)
                .filter(Department.id == department_id, Department.company_id == self.company_id)
                .first()
            )
            if dept and dept.head_id:
                head = self.db.query(Employee).filter(Employee.id == dept.head_id).first()
                if head and head.employment_status == "active":
                    manager_id = head.id

        site_id = data.get("site_id")
        if site_id is None:
            # A company with exactly one site doesn't make the admin pick it.
            sites = self.db.query(Site.id).filter(Site.company_id == self.company_id).limit(2).all()
            if len(sites) == 1:
                site_id = sites[0][0]

        employee = self.repo.create({
            "full_name": data["full_name"],
            "employee_code": employee_code,
            "department_id": department_id,
            "manager_id": manager_id,
            "site_id": site_id,
            "date_of_hire": data["date_of_hire"],
            "employment_status": "active",
        })

        # Unusable placeholder password — only the invite token can set the real one.
        placeholder_password_hash = hash_password(secrets.token_urlsafe(32))
        user = UserAccount(
            company_id=self.company_id,
            employee_id=employee.id,
            role_id=role.id,
            email=data["email"],
            password_hash=placeholder_password_hash,
            mfa_enabled=False,
        )
        self.db.add(user)
        log_action(self.db, self.company_id, actor_employee_id, "employee.invited", "employee", employee.id)
        self.db.commit()
        self.db.refresh(user)

        invite_token = create_invite_token(user.id)
        email_sent = try_send_invite_email(user.email, employee.full_name, invite_token)
        return employee, user, invite_token, email_sent

    def _next_employee_code(self) -> str:
        """Next EMP-0001 style code: highest existing numeric EMP- code + 1."""
        codes = (
            self.db.query(Employee.employee_code)
            .filter(Employee.company_id == self.company_id, Employee.employee_code.like("EMP-%"))
            .all()
        )
        highest = 0
        for (code,) in codes:
            suffix = code[4:]
            if suffix.isdigit():
                highest = max(highest, int(suffix))
        return f"EMP-{highest + 1:04d}"

    def resend_invite(self, employee_id: UUID, actor_employee_id: UUID | None = None) -> tuple[str, bool]:
        """Regenerate an invite token for an employee whose account hasn't
        redeemed its original invite yet."""
        employee = self.repo.get_with_relations(employee_id)
        if not employee or not employee.user_account:
            raise ValueError("Employee has no user account to invite")
        if employee.user_account.invite_accepted_at:
            raise ValueError("This employee's account is already active")

        log_action(self.db, self.company_id, actor_employee_id, "employee.invite_resent", "employee", employee_id)
        self.db.commit()

        invite_token = create_invite_token(employee.user_account.id)
        email_sent = try_send_invite_email(employee.user_account.email, employee.full_name, invite_token)
        return invite_token, email_sent
