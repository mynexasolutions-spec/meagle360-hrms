"""Employee model — central entity for all HR operations."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Numeric, String, Text, UniqueConstraint, false
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class Employee(Base, TimestampMixin):
    __tablename__ = "employee"
    __table_args__ = (
        # employee_code only needs to be unique within a company, not
        # globally — two different tenants each having their own "EMP001"
        # is expected, not a collision.
        UniqueConstraint("company_id", "employee_code", name="uq_employee_company_code"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    company_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("company.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("department.id", ondelete="SET NULL"),
        nullable=True,
    )
    designation_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("designation.id", ondelete="SET NULL"),
        nullable=True,
    )
    manager_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("employee.id", ondelete="SET NULL"),
        nullable=True,
    )
    site_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("site.id", ondelete="SET NULL"),
        nullable=True,
    )
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    employee_code: Mapped[str] = mapped_column(String(50), nullable=False)
    date_of_hire: Mapped[date] = mapped_column(Date, nullable=False)
    employment_status: Mapped[str] = mapped_column(
        String(50), nullable=False, default="active"
    )
    # Per-person grant from an org admin to create group chats, on top of
    # the chat:create_group role permission (see chat_service).
    can_create_chat_groups: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )

    # ── Profile ───────────────────────────────────────────
    photo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    personal_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    gender: Mapped[str | None] = mapped_column(String(30), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)

    # ── Employment classification (drives which statutory rules apply) ──
    employment_type: Mapped[str] = mapped_column(
        String(20), nullable=False, default="full_time"
    )  # full_time | fixed_term | contractor | intern
    date_of_exit: Mapped[date | None] = mapped_column(Date, nullable=True)
    exit_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Offboarding. employment_status stays 'active' during the notice period
    # (payroll etc. look for 'active'); this tracks the exit itself:
    # NULL / 'notice' (exit scheduled) / 'exited'.
    offboarding_status: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    exit_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    resignation_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    last_working_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    offboarding_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # ── Statutory / payroll identifiers ──────────────────
    pan_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    uan_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    bank_account_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    bank_ifsc: Mapped[str | None] = mapped_column(String(20), nullable=True)
    bank_name: Mapped[str | None] = mapped_column(String(150), nullable=True)

    # EPF/ESI applicability is recomputed automatically each payroll run
    # (headcount thresholds + ESI wage ceiling), but persisted here so
    # "once ESI-covered, stays covered for the contribution cycle" holds.
    epf_applicable: Mapped[bool | None] = mapped_column(Boolean, nullable=True, default=None)
    esi_applicable: Mapped[bool | None] = mapped_column(Boolean, nullable=True, default=None)
    esi_number: Mapped[str | None] = mapped_column(String(30), nullable=True)
    esi_registered_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    esi_coverage_cycle_end: Mapped[date | None] = mapped_column(Date, nullable=True)

    # ── Tax (TDS) ─────────────────────────────────────────
    tax_regime: Mapped[str | None] = mapped_column(String(10), nullable=True)  # old | new
    declared_investments: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)

    # ── Relationships ────────────────────────────────────
    company = relationship("Company", back_populates="employees")
    department = relationship(
        "Department", back_populates="employees", foreign_keys=[department_id]
    )
    designation = relationship("Designation", back_populates="employees")
    site = relationship("Site", back_populates="employees")
    manager = relationship("Employee", remote_side="Employee.id", back_populates="direct_reports")
    direct_reports = relationship("Employee", back_populates="manager")
    user_account = relationship("UserAccount", back_populates="employee", uselist=False)
    documents = relationship(
        "EmployeeDocument",
        back_populates="employee",
        cascade="all, delete-orphan",
        foreign_keys="EmployeeDocument.employee_id",
    )
    attendance_records = relationship(
        "AttendanceRecord",
        back_populates="employee",
        cascade="all, delete-orphan",
        foreign_keys="AttendanceRecord.employee_id",
    )
    leave_balances = relationship("LeaveBalance", back_populates="employee", cascade="all, delete-orphan")
    leave_requests = relationship("LeaveRequest", back_populates="employee", cascade="all, delete-orphan")
    employee_shifts = relationship("EmployeeShift", back_populates="employee", cascade="all, delete-orphan")
    expense_claims = relationship(
        "ExpenseClaim", back_populates="employee", foreign_keys="ExpenseClaim.employee_id",
        cascade="all, delete-orphan",
    )
