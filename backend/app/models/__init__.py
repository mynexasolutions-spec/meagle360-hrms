"""
Models package — re-exports all ORM models for convenient imports.

Usage:
    from app.models import Company, Employee, UserAccount, ...
"""

from app.models.base import Base
from app.models.company import Company
from app.models.department import Department
from app.models.designation import Designation
from app.models.employee import Employee
from app.models.role import Role
from app.models.user_account import UserAccount
from app.models.platform_admin import PlatformAdmin
from app.models.shift import Shift
from app.models.employee_shift import EmployeeShift
from app.models.employee_document import EmployeeDocument
from app.models.bank_detail_request import BankDetailRequest
from app.models.employee_job_change import EmployeeJobChange
from app.models.org_planning import ScheduledJobChange, VacantPosition
from app.models.attendance_record import AttendanceRecord
from app.models.holiday_calendar import HolidayCalendar
from app.models.leave_type import LeaveType
from app.models.leave_balance import LeaveBalance
from app.models.leave_request import LeaveRequest
from app.models.announcement import Announcement
from app.models.attendance_regularization import AttendanceRegularization
from app.models.overtime_request import OvertimeRequest
from app.models.audit_log import AuditLog
from app.models.user_account_role import UserAccountRole
from app.models.expense_category import ExpenseCategory
from app.models.expense_claim import ExpenseClaim
from app.models.site import Site
from app.models.salary_component import SalaryComponent
from app.models.salary_structure import SalaryStructure
from app.models.salary_structure_component import SalaryStructureComponent
from app.models.employee_salary_assignment import EmployeeSalaryAssignment
from app.models.payroll_run import PayrollRun
from app.models.payslip import Payslip
from app.models.offer_letter_record import OfferLetterRecord
from app.models.relieving_letter_record import RelievingLetterRecord
from app.models.payslip_line import PayslipLine
from app.models.tax_slab import TaxSlab
from app.models.professional_tax_slab import ProfessionalTaxSlab
from app.models.employee_loan import EmployeeLoan
from app.models.fnf_settlement import FnfSettlement
from app.models.action_item import ActionItem
from app.models.notification import Notification
from app.models.ai_chat_usage import AIChatUsage
from app.models.geofence import OfficeLocation, EmployeeLocationRequest
from app.models.face_profile import EmployeeFaceProfile
from app.models.required_document import RequiredDocument, RequiredDocumentFile
from app.models.policy import CompanyPolicy, CompanyPolicyAck, CompanyPolicyFile, CompanyPolicyVersion
from app.models.chat import ChatConversation, ChatMember, ChatMention, ChatMessage

__all__ = [
    "Base",
    "Company",
    "Department",
    "Designation",
    "EmployeeJobChange",
    "ScheduledJobChange",
    "VacantPosition",
    "Employee",
    "Role",
    "UserAccount",
    "PlatformAdmin",
    "Shift",
    "EmployeeShift",
    "EmployeeDocument",
    "BankDetailRequest",
    "RequiredDocument",
    "RequiredDocumentFile",
    "AttendanceRecord",
    "HolidayCalendar",
    "LeaveType",
    "LeaveBalance",
    "LeaveRequest",
    "Announcement",
    "AttendanceRegularization",
    "OvertimeRequest",
    "AuditLog",
    "UserAccountRole",
    "ExpenseCategory",
    "AIChatUsage",
    "ExpenseClaim",
    "Site",
    "SalaryComponent",
    "SalaryStructure",
    "SalaryStructureComponent",
    "EmployeeSalaryAssignment",
    "PayrollRun",
    "Payslip",
    "OfferLetterRecord",
    "RelievingLetterRecord",
    "PayslipLine",
    "TaxSlab",
    "ProfessionalTaxSlab",
    "EmployeeLoan",
    "FnfSettlement",
    "ActionItem",
    "Notification",
    "Stage",
    "JobOpening",
    "Candidate",
    "Application",
    "ApplicationActivity",
    "InterviewRoundTemplate",
    "RejectionReason",
    "Interview",
    "InterviewPanel",
    "InterviewFeedback",
    "Offer",
    "CareersPageSettings",
]

from app.models.ats import (
    Stage, JobOpening, Candidate, Application, ApplicationActivity,
    InterviewRoundTemplate, RejectionReason, Interview, InterviewPanel, InterviewFeedback,
    Offer, CareersPageSettings,
)

from app.models.pms import (
    PmsConfig, CompetencyParameter, RatingSlab, KpiTemplate, ReviewCycle,
    ReviewParticipant, ReviewAssignment, Rating, Goal, GoalProgress,
    PayrollRevision, PmsAuditLog,
)
