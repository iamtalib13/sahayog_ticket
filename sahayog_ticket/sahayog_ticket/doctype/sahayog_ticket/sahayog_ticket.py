
# Copyright (c) 2022, Talib Sheikh and contributors
# For license information, please see license.txt

import re
import frappe
from frappe.model.document import Document
from datetime import datetime

from frappe.utils import now_datetime, add_to_date
from frappe.utils.password import update_password
from frappe import _


class SahayogTicket(Document):
    PASSWORD_VISIBILITY_MINUTES = 15

    def onload(self):
        if getattr(self, "request_detail", None) is None:
            self.set("request_detail", [])
        if getattr(self, "status_log", None) is None:
            self.set("status_log", [])
        self.start_password_view_window()

    # Password values are visible only to the employee selected in
    # show_password_to_employee (for one 15-minute window) and to admins.
    def get_password_viewers(self):
        viewers = set()
        if self.show_password_to_employee:
            emp_user = frappe.db.get_value(
                "Employee", self.show_password_to_employee, "user_id"
            )
            if emp_user:
                viewers.add(emp_user)
        return viewers

    def is_password_admin(self):
        return (
            frappe.session.user == "Administrator"
            or "System Manager" in frappe.get_roles()
        )

    def is_password_employee(self):
        return frappe.session.user in self.get_password_viewers()

    def password_window_expires_at(self):
        if not self.password_view_started_at:
            return None
        return add_to_date(
            self.password_view_started_at,
            minutes=self.PASSWORD_VISIBILITY_MINUTES,
        )

    def is_password_window_active(self):
        expires_at = self.password_window_expires_at()
        return bool(expires_at) and now_datetime() <= expires_at

    def password_view_seconds_left(self):
        expires_at = self.password_window_expires_at()
        if not expires_at:
            return 0
        return max(0, int((expires_at - now_datetime()).total_seconds()))

    def start_password_view_window(self):
        """Start the single 15-minute window when the selected employee opens
        the ticket. Closing and reopening inside the window does not reset it,
        and it never restarts after expiry."""
        if not self.name or not self.password or self.password_view_started_at:
            return
        if self.dept_name != "CBS":
            return
        if not self.is_password_employee():
            return
        self.password_view_started_at = now_datetime()
        frappe.db.set_value(
            "Sahayog Ticket",
            self.name,
            "password_view_started_at",
            self.password_view_started_at,
            update_modified=False,
        )

    def reset_password_view_window(self):
        """A new password or a new selected employee gets a fresh window."""
        if not self.name:
            return
        old = frappe.db.get_value(
            "Sahayog Ticket",
            self.name,
            ["password", "show_password_to_employee"],
            as_dict=True,
        ) or {}
        password_changed = (self.password or "") != (old.get("password") or "")
        employee_changed = (self.show_password_to_employee or "") != (
            old.get("show_password_to_employee") or ""
        )
        if password_changed or employee_changed:
            self.password_view_started_at = None

    def can_view_password(self):
        if self.is_password_admin():
            return True
        return self.is_password_employee() and self.is_password_window_active()

    def as_dict(self, *args, **kwargs):
        doc = super().as_dict(*args, **kwargs)
        if not self.can_view_password():
            doc["password"] = None
        return doc

    # a user who cannot view the password must not wipe it on save
    # (any user may still seed it while it is empty)
    def protect_password(self):
        if not self.name:
            return
        stored_password = frappe.db.get_value("Sahayog Ticket", self.name, "password")
        if not stored_password:
            return
        # None means the field was not part of this save (partial/background
        # update), so keep the stored value instead of clearing it.
        if self.password is None:
            self.password = stored_password
            return
        if self.password != stored_password and not self.can_view_password():
            self.password = stored_password

    # The ticket's `modified` timestamp is also written outside of a document
    # save (chat notifications bump it, other users/tabs work on the same
    # ticket), so Frappe's stock version check throws
    # "Document has been modified after you have opened it" even when nothing
    # conflicting happened. Only that timestamp comparison is skipped here;
    # docstatus transition checks and the rest of the save flow stay intact.
    def check_if_latest(self):
        try:
            super().check_if_latest()
        except frappe.TimestampMismatchError:
            frappe.clear_last_message()
            if not self.meta.issingle and self._doc_before_save:
                self.check_docstatus_transition(self._doc_before_save.docstatus)

    def before_save(self):
        #self.set_creation_time()
        self.track_status_change()
        self.set_employee_id()
        self.set_state_from_branch()
        self.notify_branch_on_resolution()
        self.protect_password()
        self.reset_password_view_window()

# sends email notification to branch when ticket is marked as Resolved or Closed
# with fallback logic to find branch email by sol_id or branch name.
    def notify_branch_on_resolution(self):
        emp_id = self.employee_id
        if not emp_id and self.owner:
            emp_id = frappe.db.get_value("Employee", {"user_id": self.owner}, "employee_number")

        if not emp_id:
            return

        if self.status in ["Resolved", "Closed"] and self.ticket_type == "Account Service Request":
            is_status_changed = False
            if not self._doc_before_save:
                is_status_changed = True
            elif self._doc_before_save.status != self.status:
                is_status_changed = True

            if is_status_changed:
                # Single query to fetch all employee data
                emp_data = frappe.db.get_value(
                    "Employee",
                    {"employee_number": emp_id},
                    ["sol_id", "sahayog_branch", "employee_name", "designation", "branch", "department"],
                    as_dict=True
                ) or {}

                branch_email = None
                if emp_data.get("sol_id"):
                    branch_email = frappe.db.get_value("Sahayog Branch", {"sol_id": emp_data.sol_id}, "email")
                if not branch_email and emp_data.get("sahayog_branch"):
                    branch_email = frappe.db.get_value("Sahayog Branch", {"branch": emp_data.sahayog_branch}, "email")

                if branch_email:
                    subject = _("Ticket {0} has been {1}").format(self.name, self.status)
                    emp_info = emp_data

                    message = f"""
                        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #444; max-width: 800px; margin: auto; border: 1px solid #e0e0e0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 10px rgba(0,0,0,0.05);">
                            <div style="background-color: {'#28a745' if self.status == 'Resolved' else '#006767'}; color: #ffffff; padding: 20px; text-align: center;">
                                <h2 style="margin: 0; font-size: 24px;">Ticket {self.status}</h2>
                                <p style="margin: 5px 0 0; opacity: 0.9;">Ticket ID: {self.name}</p>
                            </div>
                            
                            <div style="padding: 25px; background-color: #ffffff;">
                                <div style="margin-bottom: 20px; padding: 15px; background: #f8f9fa; border-radius: 8px; border-left: 5px solid #087b74;">
                                    <p style="margin: 0; font-size: 16px;">The ticket submitted by <b>{emp_info.get('employee_name', 'Employee')}</b> has been marked as <b>{self.status}</b>.</p>
                                    {f'<p style="margin: 10px 0 0;"><b>Resolution Remark:</b> {self.resolved_remark}</p>' if self.status == "Resolved" and self.resolved_remark else ''}
                                    {f'<p style="margin: 10px 0 0;"><b>Closing Remark:</b> {self.close_remark}</p>' if self.status == "Closed" and self.close_remark else ''}
                                </div>

                                <div style="display: flex; flex-wrap: wrap; gap: 20px; justify-content: space-between;">
                                    <div style="flex: 1; min-width: 300px; background: #f8fbfb; padding: 20px; border-radius: 10px; border: 1px solid #d1e8e8;">
                                        <h4 style="color: #006767; margin-top: 0; border-bottom: 2px solid #006767; padding-bottom: 8px; display: inline-block;">Ticket Summary</h4>
                                        <table style="width: 100%; font-size: 14px; border-collapse: collapse; margin-top: 10px;">
                                            <tr><td style="padding: 5px 0; color: #666;"><b>Issue Type:</b></td><td style="padding: 5px 0;">{self.ticket_type}</td></tr>
                                            <tr><td style="padding: 5px 0; color: #666;"><b>Department:</b></td><td style="padding: 5px 0;">{self.dept_name}</td></tr>
                                            <tr><td style="padding: 5px 0; color: #666;"><b>Branch:</b></td><td style="padding: 5px 0;">{emp_info.get('branch', 'Not specified')}</td></tr>
                                        </table>
                                    </div>
                                </div>

                                <div style="margin-top: 25px; padding-top: 15px; border-top: 1px dashed #ddd; text-align: center; font-size: 12px; color: #888;">
                                    <p>This is an automated status update from Sahayog Ticket System.</p>
                                </div>
                            </div>
                        </div>
                    """

                    frappe.sendmail(
                        recipients=[branch_email],
                        subject=subject,
                        message=message,
                    )

    def after_insert(self):
        if self.ticket_type == "Account Service Request" and self.status == "Open":
            self.send_account_service_request_email()
# This method sends a detailed email notification when a new Account Service Request ticket is created, 
# including employee details and ticket summary in a visually appealing format.
    def send_account_service_request_email(self):
        # Fetch employee details for the intro section
        emp_info = frappe.get_value(
            "Employee",
            {"employee_number": self.employee_id},
            ["employee_name", "designation", "branch", "department", "custom_division", "cell_number", "company_email"],
            as_dict=True
        )

        if not emp_info and self.owner:
            # Fallback to fetching by user_id if employee_number didn't match
            emp_info = frappe.get_value(
                "Employee",
                {"user_id": self.owner},
                ["employee_name", "designation", "branch", "department", "custom_division", "cell_number", "company_email"],
                as_dict=True
            ) or {}

        subject = _("New Account Service Request: {0}").format(self.name)
        
        # Get Assigned To User Name
        assigned_to_name = self.assigned_to_name or "NO Executive assigned."
        
        # Construct HTML message with a two-column card layout
        intro_details = f"""
            <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #444; max-width: 800px; margin: auto; border: 1px solid #e0e0e0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 10px rgba(0,0,0,0.05);">
                <div style="background-color: #006767; color: #ffffff; padding: 20px; text-align: center;">
                    <h2 style="margin: 0; font-size: 24px;">Account Service Request</h2>
                    <p style="margin: 5px 0 0; opacity: 0.9;">Ticket ID: {self.name}</p>
                </div>
                
                <div style="padding: 25px; background-color: #ffffff;">
                    <div style="display: flex; flex-wrap: wrap; gap: 20px; justify-content: space-between;">
                        
                        <!-- Employee Info Card -->
                        <div style="flex: 1; min-width: 300px; background: #f8fbfb; padding: 20px; border-radius: 10px; border: 1px solid #d1e8e8;">
                            <h4 style="color: #006767; margin-top: 0; border-bottom: 2px solid #006767; padding-bottom: 8px; display: inline-block;">Employee Details</h4>
                            <table style="width: 100%; font-size: 14px; border-collapse: collapse; margin-top: 10px;">
                                <tr><td style="padding: 5px 0; color: #666;"><b>Name:</b></td><td style="padding: 5px 0;">{emp_info.get('employee_name', 'Not specified')}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>ID:</b></td><td style="padding: 5px 0;">{self.employee_id or 'N/A'}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>Designation:</b></td><td style="padding: 5px 0;">{emp_info.get('designation', 'Not specified')}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>Branch:</b></td><td style="padding: 5px 0;">{emp_info.get('branch', 'Not specified')}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>Division:</b></td><td style="padding: 5px 0;">{emp_info.get('custom_division', 'Not specified')}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>Phone:</b></td><td style="padding: 5px 0;">{emp_info.get('cell_number', 'Not available')}</td></tr>
                            </table>
                        </div>

                        <!-- Ticket Info Card -->
                        <div style="flex: 1; min-width: 300px; background: #fff9f2; padding: 20px; border-radius: 10px; border: 1px solid #ffe8cc;">
                            <h4 style="color: #d97706; margin-top: 0; border-bottom: 2px solid #d97706; padding-bottom: 8px; display: inline-block;">Ticket Summary</h4>
                            <table style="width: 100%; font-size: 14px; border-collapse: collapse; margin-top: 10px;">
                                <tr><td style="padding: 5px 0; color: #666;"><b>Department:</b></td><td style="padding: 5px 0;">{self.dept_name}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>Issue Type:</b></td><td style="padding: 5px 0;">{self.ticket_type}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>TAT:</b></td><td style="padding: 5px 0;">{self.tat or 'N/A'}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>Status:</b></td><td style="padding: 5px 0;"><span style="background: #006767; color: white; padding: 2px 8px; border-radius: 12px; font-size: 12px;">{self.status}</span></td></tr>
                                <tr><td style="padding: 5px 0; vertical-align: top; color: #666;"><b>Description:</b></td><td style="padding: 5px 0; font-size: 13px;">{self.description}</td></tr>
                                <tr><td style="padding: 5px 0; color: #666;"><b>Assigned To:</b></td><td style="padding: 5px 0;">{assigned_to_name}</td></tr>
                            </table>
                        </div>
                    </div>

                    <div style="margin-top: 25px; padding-top: 15px; border-top: 1px dashed #ddd; text-align: center; font-size: 12px; color: #888;">
                        <p>This is an automated request notification from Sahayog Multi-state. Please do not reply to this email.</p>
                    </div>
                </div>
            </div>
        """

        frappe.sendmail(
            recipients=["Accountservicing@sahayogmultistate.com"],
            subject=subject,
            message=intro_details,
        )

    def set_employee_id(self):
        if self.owner and not self.employee_id:
            emp_info = frappe.db.get_value("Employee", {"user_id": self.owner}, ["employee_number"], as_dict=True)
            if emp_info and emp_info.employee_number:
                self.employee_id = emp_info.employee_number

    def set_state_from_branch(self):
        """Fetch state from Sahayog Branch using employee's sol_id.
        fetch_from only supports one level deep, so we do this in Python."""
        if self.sol_id:
            state = frappe.db.get_value("Sahayog Branch", {"sol_id": self.sol_id}, "state")
            if state:
                self.state = state

    def validate(self):
        self.validate_workflow_requirements()
        self.validate_cbs_status_permission()
        self.fill_missing_fields()
        self.ensure_agent_item_keys()
        self.sync_agent_request_status()
        self.cleanup_agent_request_values()
        self.validate_request_detail()
        self.check_account_validation()
        self.validate_contact_number_update()
        self.validate_request_item_status_for_operations()
        self.validate_close_remark()

    def validate_cbs_status_permission(self):
        """Only the IT/CBS support teams may change status on CBS tickets.

        New tickets and saves that do not touch status are untouched, so
        branch users can still create/update CBS tickets and every other
        department keeps its existing workflow.
        """
        if self.is_new() or self.dept_name != "CBS":
            return

        previous = self.get_doc_before_save()
        if not previous or previous.status == self.status:
            return

        # Scheduler/system auto-close runs as Administrator.
        if frappe.session.user == "Administrator":
            return

        roles = set(frappe.get_roles())
        allowed_roles = {
            "IT Support Executive",
            "IT Support Manager",
            "CBS Support Executive",
            "CBS Support Manager",
        }
        if not allowed_roles & roles:
            frappe.throw(
                _("Only IT/CBS Support Executive or Manager can change CBS ticket status."),
                frappe.PermissionError,
            )

    def ensure_agent_item_keys(self):
        """Link agent rows to their typed values even when created from Desk."""
        if self.ticket_type != "Agent Service Request":
            return
        for row in self.request_detail or []:
            if not row.item_key:
                row.item_key = frappe.generate_hash(length=12)

    def sync_agent_request_status(self):
        """Mirror ticket status onto the single Agent request row.

        Request Status is hidden on Agent rows, so the workflow owns it:
        resolving (or closing) completes the request, reopening resets it.
        """
        if self.ticket_type != "Agent Service Request":
            return
        old = self._doc_before_save
        if self.status in ("Resolved", "Closed") and (
                not old or old.status not in ("Resolved", "Closed")):
            target = "Completed"
        elif old and old.status in ("Resolved", "Closed") and self.status == "Open":
            target = "Pending"
        else:
            return
        for row in self.request_detail or []:
            row.request_status = target

    def cleanup_agent_request_values(self):
        """Drop orphaned/stale dynamic values before validating.

        Values are keyed by item_key. When a Desk row is deleted or its
        Request Type changes, old Ticket Item Value rows must not be saved.
        """
        if self.ticket_type != "Agent Service Request":
            return

        allowed = {}
        for row in self.request_detail or []:
            if row.item_key and row.sub_type:
                allowed[row.item_key] = set(
                    frappe.get_all(
                        "Request Field",
                        filters={"service_request_sub_type": row.sub_type},
                        pluck="field_key",
                    )
                )
                # Desk adds one optional attachment for every request type.
                allowed[row.item_key].add("attachment")

        row_keys = {row.item_key for row in (self.request_detail or []) if row.item_key}
        for value in list(self.request_values or []):
            # Drop rows that can never be valid (blank keys) or that no
            # longer belong to a current row / configured field.
            if not (value.item_key or "").strip() or not (value.field_key or "").strip():
                self.remove(value)
                continue
            if value.item_key not in row_keys:
                self.remove(value)
                continue
            if (
                value.item_key in allowed
                and value.field_key not in allowed[value.item_key]
            ):
                self.remove(value)

    def validate_agent_row_values(self, row):
        """Enforce mandatory dynamic fields defined in the Request Field master."""
        if not row.sub_type:
            return

        fields = frappe.get_all(
            "Request Field",
            filters={"service_request_sub_type": row.sub_type, "is_active": 1},
            fields=["field_key", "label", "reqd"],
        )
        values = {
            value.field_key: value
            for value in (self.request_values or [])
            if value.item_key == row.item_key
        }
        for field in fields:
            if not field.reqd:
                continue
            value = values.get(field.field_key)
            present = bool(
                value
                and (
                    value.value_data
                    or value.value_text
                    or value.value_date
                    or value.value_display
                )
            )
            if not present:
                frappe.throw(
                    _("Row #{0}: {1} is required.").format(
                        row.idx, field.label or field.field_key
                    )
                )

        # Agent Customer Mapping: a new agent is needed only when modifying
        # the mapping, not when removing it.
        if row.sub_type == "Agent Customer Mapping":
            def raw(key):
                value = values.get(key)
                if not value:
                    return ""
                return str(
                    value.value_display or value.value_data
                    or value.value_text or value.value_date or ""
                ).strip()

            if raw("action_type").lower() == "modify" and not raw("new_agent_code"):
                frappe.throw(
                    _("Row #{0}: New Agent Code is required.").format(row.idx)
                )

        if row.sub_type == "Agent Account Mapping":
            value = values.get("new_account_number")
            account_number = ""
            if value:
                account_number = str(
                    value.value_display or value.value_data
                    or value.value_text or value.value_date or ""
                ).strip()
            if len(account_number) > 15:
                frappe.throw(
                    _("Row #{0}: New Account Number cannot be more than 15 digits.").format(row.idx)
                )

        if row.sub_type == "Agent Mobile Number Update":
            value = values.get("new_mobile")
            mobile = ""
            if value:
                mobile = str(
                    value.value_display or value.value_data
                    or value.value_text or value.value_date or ""
                ).strip()
            if len(mobile) > 10:
                frappe.throw(
                    _("Row #{0}: New Mobile Number cannot be more than 10 digits.").format(row.idx)
                )

    def validate_close_remark(self):
        # Closing Remark is mandatory whenever a ticket transitions to Closed
        if self.status != "Closed" or (self.close_remark or "").strip():
            return

        prev_status = self._doc_before_save.status if self._doc_before_save else None
        if self.is_new() or prev_status != "Closed":
            frappe.throw("Closing Remark is required to close the Ticket.")

    def validate_workflow_requirements(self):
        # Operations workflow guards (mirrors Loan Application pattern).
        # Status path: Open -> In-Progress -> Resolved -> Closed -> Open.
        # The CPC<->Branch ping-pong keeps status In-Progress; only
        # response_pending flips (holder), set by the UI/API before save.
        # Fresh ticket: Operations starts life pending with CPC.
        if self.is_new() and self.dept_name == "Operations" and not self.response_pending:
            self.response_pending = "Pending Operations"
        if self.is_new() or self.dept_name != "Operations":
            return
        old = self._doc_before_save
        if not old:
            return
        # First push: Branch sends fresh ticket to CPC. Only default when
        # holder is empty (CPC may act directly on Open with its own holder).
        if old.status == "Open" and self.status == "In-Progress" and not self.response_pending:
            self.response_pending = "Pending Operations"
        # Fresh cycle after reopen.
        if old.status == "Closed" and self.status == "Open":
            self.response_pending = ""
            self.ticket_resolved_by = None
            self.ticket_resolved_user = None
            self.ticket_resolved_on = None
            if not (self.reopen_remark or "").strip():
                frappe.throw(_("Re-open remark is mandatory when reopening."))
        # Stamp resolved fields server-side: apply_workflow reloads
        # from DB, so client-set values may not survive.
        if self.status == "Resolved" and old.status != "Resolved":
            if not self.ticket_resolved_by:
                self.ticket_resolved_by = frappe.session.user
            if not self.ticket_resolved_on:
                self.ticket_resolved_on = now_datetime()
        if self.status == "Resolved" and not (self.resolved_remark or "").strip():
            frappe.throw(_("Resolution remark is mandatory before resolving."))

    def fill_missing_fields(self):
        # Set employee_id first if not already set (runs before before_save)
        if not self.employee_id:
            self.set_employee_id()

        if not self.employee_id:
            frappe.throw("Employee ID is required")

        emp = frappe.db.get_value(
            "Employee", self.employee_id,
            ["employee_name", "designation", "department", "custom_division",
             "branch", "sol_id", "custom_zone", "custom_region", "custom_district"],
            as_dict=True,
        )
        if not emp:
            frappe.throw(f"Employee {self.employee_id} not found")

        field_map = {
            "employee_name": emp.employee_name,
            "designation": emp.designation,
            "emp_department": emp.department,
            "division": emp.custom_division,
            "branch": emp.branch,
            "sol_id": emp.sol_id,
            "zone": emp.custom_zone,
            "region": emp.custom_region,
            "district": emp.custom_district,
        }
        for field, value in field_map.items():
            if not self.get(field) and value:
                self.set(field, value)

        # branch & state fallback from Sahayog Branch via sol_id
        if self.sol_id:
            branch_data = frappe.db.get_value("Sahayog Branch", {"sol_id": self.sol_id}, ["branch", "state"], as_dict=True)
            if branch_data:
                if not self.branch and branch_data.branch:
                    self.branch = branch_data.branch
                if not self.state and branch_data.state:
                    self.state = branch_data.state

        # assigned_to_name
        if self.assigned_to and not self.assigned_to_name:
            full_name = frappe.db.get_value("User", self.assigned_to, "full_name")
            if full_name:
                self.assigned_to_name = full_name

        # Validate all 9 mandatory fields only on new record creation
        if self.is_new():
            mandatory_fields = [
                "employee_name", "designation", "emp_department", "division",
                "branch", "sol_id", "zone", "region", "district",
            ]
            if self.employee_id and re.match(r'^[A-Za-z]+\d+$', self.employee_id):
                mandatory_fields = [f for f in mandatory_fields if f != "sol_id"]
            missing = [f for f in mandatory_fields if not self.get(f)]
            if missing:
                frappe.throw(f"Please fill required fields: {', '.join(missing)}")

    
    def check_account_validation(self):
        # Regex patterns
        mobile_pattern = r"^[6-9]\d{9}$"                 # 10-digit Indian mobile
        pan_pattern = r"^[A-Z]{5}[0-9]{4}[A-Z]$"         # PAN Format ABCDE1234F
        email_pattern = r"^[\w\.-]+@[\w\.-]+\.\w+$"      # Basic email structure

        for row in self.request_detail:

            # -------------------------------------------
            # 1️⃣ REQUIRED FIELD VALIDATIONS BASED ON REQUEST TYPE
            # -------------------------------------------
            if row.request_type == "Change of Address" and not row.new_address:
                frappe.throw(_("Row #{0}: New Address is required").format(row.idx))

            if row.request_type == "Update Contact Number" and not row.new_contact_number:
                frappe.throw(_("Row #{0}: New Contact Number is required").format(row.idx))

            if row.request_type == "Update Email Address" and not row.new_email:
                frappe.throw(_("Row #{0}: New Email Address is required").format(row.idx))

            if row.request_type == "Update KYC (Adhaar/Voter/Passport/etc)" and not row.new_kyc_no:
                frappe.throw(_("Row #{0}: New KYC No is required").format(row.idx))

            if row.request_type == "Update PAN NO" and not row.new_pan_no:
                frappe.throw(_("Row #{0}: New PAN No is required").format(row.idx))


            # -------------------------------------------
            # 2️⃣ FORMAT VALIDATION (IF FIELD HAS VALUE)
            # -------------------------------------------

            # Validate new_contact_number (if present)
            if row.new_contact_number:
                new_contact = row.new_contact_number
                if new_contact.startswith("+91"):
                    new_contact = new_contact[3:]
                if not re.match(mobile_pattern, new_contact):
                    frappe.throw(
                        _("Row #{0}: Enter valid 10-digit Indian Mobile Number").format(row.idx)
                    )

            # Validate new_pan_no (if present)
            if row.new_pan_no:
                if not re.match(pan_pattern, row.new_pan_no.upper()):
                    frappe.throw(
                        _("Row #{0}: Enter valid PAN Number (Format: ABCDE1234F)").format(row.idx)
                    )

            # Validate new_email (if present)
            if row.new_email:
                if not re.match(email_pattern, row.new_email):
                    frappe.throw(
                        _("Row #{0}: Enter valid Email Address").format(row.idx)
                    )

            # Validate account_number (if present)
            if row.account_number:
                if not re.match(r"^\d{15}$", str(row.account_number)):
                    frappe.throw(
                        _("Row #{0}: Account Number must be a valid 15-digit number").format(row.idx)
                    )

            # Validate contact_number (if present)
            if row.contact_number:
                contact = row.contact_number
                if contact.startswith("+91"):
                    contact = contact[3:]
                if not re.match(mobile_pattern, contact):
                    frappe.throw(
                        _("Row #{0}: Contact Number must be a valid 10-digit Indian Mobile Number").format(row.idx)
                    )
    
    def validate_request_detail(self):
        if self.ticket_type == "Account Service Request":
            rows = self.request_detail or []

            # No rows added
            if not rows:
                frappe.throw(
                    "Please add one Request Detail for Account Service Request.",
                    title="Account Detail Required"
                )

            # request_type/account_number used to be reqd=1 on the child
            # doctype. They are now conditional in the UI so agent rows can
            # omit them, so enforce them here for account rows.
            for row in rows:
                if not row.request_type:
                    frappe.throw(
                        _("Row #{0}: Request Type is required.").format(row.idx)
                    )
                if not row.account_number:
                    frappe.throw(
                        _("Row #{0}: Account Number is required.").format(row.idx)
                    )

            # Multiple request types are allowed, but every row must belong
            # to the same account (same account number) in a single ticket.
            account_numbers = {
                str(row.account_number).strip()
                for row in rows
                if row.account_number
            }
            if len(account_numbers) > 1:
                frappe.throw(
                    _("All Request Details must have the same Account Number."),
                    title="Different Account Numbers Not Allowed"
                )

        elif self.ticket_type == "Agent Service Request":
            rows = self.request_detail or []
            if not rows:
                frappe.throw(
                    "Please add one Request Detail for Agent Service Request.",
                    title="Agent Detail Required"
                )

            for row in rows:
                if row.sub_type != "Agent Authorizer Mapping" and not row.agent_code:
                    frappe.throw(
                        _("Row #{0}: Agent Code is required.").format(row.idx)
                    )
                if not row.sub_type:
                    frappe.throw(
                        _("Row #{0}: Request Type is required.").format(row.idx)
                    )
                sub_type_ticket_type = frappe.db.get_value(
                    "Service Request Sub Type", row.sub_type, "ticket_type"
                )
                if sub_type_ticket_type != "Agent Service Request":
                    frappe.throw(
                        _("Row #{0}: Invalid Request Type for Agent Service Request.").format(
                            row.idx
                        )
                    )
                self.validate_agent_row_values(row)

    def validate_contact_number_update(self):
                # Loop through child table rows
        for row in self.request_detail or []:
            if row.request_type == "Update Contact Number":
                if row.contact_number and row.new_contact_number:
                    if row.contact_number == row.new_contact_number:
                        frappe.throw(
                            f"Row {row.idx}: New Contact Number must be different from the existing Contact Number."
                        )

    def validate_request_item_status_for_operations(self):
        """For Operations Account Service Requests, block Resolve/Close
        while any Request Detail item is still Pending."""
        if self.dept_name != "Operations" or self.ticket_type != "Account Service Request":
            return
        if self.status not in ("Resolved", "Closed"):
            return

        old = self._doc_before_save
        transitioning = self.is_new() or not old or old.status != self.status
        if not transitioning:
            return

        pending_rows = [
            row.idx for row in (self.request_detail or [])
            if (row.get("request_status") or "").strip() == "Pending"
        ]
        if pending_rows:
            frappe.throw(
                _("Cannot {0} ticket while Request Detail row(s) {1} are Pending. "
                  "Please complete or update their Request Status first.").format(
                    self.status,
                    ", ".join(f"#{idx}" for idx in pending_rows),
                )
            )

    def track_status_change(self):
        if not self._doc_before_save:
            return
    
        previous_status = self._doc_before_save.status
        current_status = self.status
    
        if previous_status != current_status:
            self.append("status_log", {
                "from_status": previous_status,
                "to_status": current_status,
                "status_change_by": frappe.session.user,
                "status_change_on": frappe.utils.now_datetime(),
                "status_remark": f"Status changed from {previous_status} to {current_status}"
            })
        


@frappe.whitelist()
def can_assign_by_designation():
    """Assign To visibility: designation containing Support Executive/Manager."""
    emp = frappe.db.get_value(
        "Employee", {"user_id": frappe.session.user}, "designation")
    if not emp:
        return False
    d = emp.strip().lower()
    return "support executive" in d or "support manager" in d


@frappe.whitelist()
def send_assignment_email(ticket_name, assigned_to):
    emp = frappe.db.get_value("Employee", {"user_id": assigned_to}, "company_email")
    if not emp:
        return

    ticket = frappe.db.get_value("Sahayog Ticket", ticket_name, 
        ["dept_name", "ticket_type", "priority", "status", "description"], as_dict=True)
    ticket_url = frappe.utils.get_url(f"/app/sahayog-ticket/{ticket_name}")

    frappe.sendmail(
        recipients=[emp],
        subject=f"Ticket Assigned to You: {ticket_name}",
        message=f"""
            <p>Hello,</p>
            <p>A ticket has been assigned to you.</p>
            <p><b>Ticket ID:</b> {ticket_name}</p>
            <p><b>Department:</b> {ticket.dept_name or "N/A"}</p>
            <p><b>Ticket Type:</b> {ticket.ticket_type or "N/A"}</p>
            <p><b>Priority:</b> {ticket.priority or "N/A"}</p>
            <p><b>Status:</b> {ticket.status or "N/A"}</p>
            <p><b>Description:</b> {ticket.description or "N/A"}</p>
            <p><a href="{ticket_url}">View Ticket</a></p>
        """,
    )


@frappe.whitelist()
def get_users_by_departsection_roles(departsection):
    if not departsection:
        return []

    # Fetch roles from the child table in Departsection
    roles = frappe.get_all("Departsection Role",  # child table
        filters={"parent": departsection},
        fields=["role"]
    )

    role_names = [r.role for r in roles]

    if not role_names:
        return []

    current_user = frappe.session.user

    # Fetch users having those roles, excluding current user
    users = frappe.db.sql("""
        SELECT DISTINCT `tabUser`.name
        FROM `tabUser`
        INNER JOIN `tabHas Role` ON `tabHas Role`.parent = `tabUser`.name
        WHERE `tabHas Role`.role IN %(roles)s
        AND `tabUser`.enabled = 1
        AND `tabUser`.name NOT IN ("Guest", "Administrator")
        AND `tabUser`.name != %(current_user)s
    """, {
        "roles": tuple(role_names),
        "current_user": current_user
    })

    return [u[0] for u in users]


# This function automatically closes tickets that have been resolved for more than 48 hours.

def auto_close_resolved_tickets():
    frappe.log_error("Auto-close job triggered", "DEBUG")

    threshold_time = add_to_date(now_datetime(), minutes=-48)

    tickets = frappe.get_all("Sahayog Ticket", 
        filters={
            "status": "Resolved",
            "ticket_resolved_on": ["<", threshold_time]
        },
        fields=["name", "employee_id", "ticket_type", "owner"]
    )

    frappe.log_error(f"Found {len(tickets)} tickets to close", "DEBUG")

    ticket_names = [t.name for t in tickets]
    if ticket_names:
        frappe.db.sql(
            """UPDATE `tabSahayog Ticket`
               SET status = 'Closed', close_remark = 'Auto-closed after 48 hours'
               WHERE name IN %s AND status = 'Resolved'""",
            (tuple(ticket_names),)
        )

        # Log status changes in status_log child table
        for ticket in tickets:
            try:
                frappe.get_doc({
                    "doctype": "Sahayog Ticket Status Log",
                    "parent": ticket.name,
                    "parenttype": "Sahayog Ticket",
                    "parentfield": "status_log",
                    "from_status": "Resolved",
                    "to_status": "Closed",
                    "status_change_by": "Administrator",
                    "status_change_on": frappe.utils.now_datetime(),
                    "status_remark": "Auto-closed after 48 hours"
                }).insert(ignore_permissions=True)
            except Exception:
                pass

        frappe.db.commit()

        # Send branch notification emails for Account Service Request tickets
        for ticket in tickets:
            if ticket.ticket_type != "Account Service Request":
                continue
            try:
                _send_auto_close_notification(ticket)
            except Exception as e:
                frappe.log_error(f"Failed to notify for ticket {ticket.name}: {str(e)}", "ERROR")

        frappe.log_error(f"Auto-closed {len(ticket_names)} tickets successfully", "DEBUG")


def _send_auto_close_notification(ticket):
    """Send email to branch when ticket is auto-closed."""
    emp_id = ticket.employee_id
    if not emp_id and ticket.owner:
        emp_id = frappe.db.get_value("Employee", {"user_id": ticket.owner}, "employee_number")
    if not emp_id:
        return

    emp_data = frappe.db.get_value(
        "Employee",
        {"employee_number": emp_id},
        ["sol_id", "sahayog_branch", "employee_name", "branch"],
        as_dict=True
    ) or {}

    branch_email = None
    if emp_data.get("sol_id"):
        branch_email = frappe.db.get_value("Sahayog Branch", {"sol_id": emp_data.sol_id}, "email")
    if not branch_email and emp_data.get("sahayog_branch"):
        branch_email = frappe.db.get_value("Sahayog Branch", {"branch": emp_data.sahayog_branch}, "email")

    if branch_email:
        subject = f"Ticket {ticket.name} has been auto-closed"
        message = f"""
            <p>The ticket <b>{ticket.name}</b> has been automatically closed after 48 hours of being in Resolved status.</p>
            <p><b>Employee:</b> {emp_data.get('employee_name', 'N/A')}</p>
            <p><b>Branch:</b> {emp_data.get('branch', 'N/A')}</p>
        """
        frappe.sendmail(recipients=[branch_email], subject=subject, message=message)


@frappe.whitelist()
def get_counts(employee_id=None):
    if employee_id:
        rows = frappe.db.sql(
            """SELECT status, COUNT(*) as cnt
               FROM `tabSahayog Ticket`
               WHERE employee_id = %s OR show_password_to_employee = %s
               GROUP BY status""",
            (employee_id, employee_id),
            as_dict=True,
        )
    else:
        rows = frappe.db.sql(
            """SELECT status, COUNT(*) as cnt
               FROM `tabSahayog Ticket`
               GROUP BY status""",
            as_dict=True,
        )
    counts = {s.lower().replace("-", "_"): 0 for s in [
        "Open", "Read", "In-Progress", "On-Hold", "Re-Opened",
        "Resolved", "Closed", "Cancelled",
    ]}
    for row in rows:
        key = row.status.lower().replace("-", "_")
        counts[key] = row.cnt
    return counts


@frappe.whitelist()
def get_dashboard_tickets(
    view_mode=None,
    status=None,
    summary_filter=None,
    search=None,
    limit_start=0,
    limit_page_length=10,
    count_only=0,
):
    """My Tickets dashboard list/count with the existing owner filter plus
    tickets where the current user's Employee is selected to view the password."""
    from sahayog_ticket.permission import sahayog_ticket_permission_query

    user = frappe.session.user
    is_admin = user == "Administrator"
    roles = frappe.get_roles(user)
    is_cpc = "CPC Loan User" in roles or "Operations Support Executive" in roles

    conditions = []
    values = []

    permission_condition = sahayog_ticket_permission_query(user)
    if permission_condition:
        conditions.append(f"({permission_condition})")

    if view_mode == "created":
        conditions.append("`tabSahayog Ticket`.owner = %s")
        values.append(user)
    elif view_mode == "assigned":
        conditions.append("`tabSahayog Ticket`.assigned_to = %s")
        values.append(user)
    elif not is_admin and not is_cpc:
        employee = frappe.db.get_value("Employee", {"user_id": user}, "name")
        if employee:
            conditions.append(
                "(`tabSahayog Ticket`.owner = %s"
                " OR `tabSahayog Ticket`.show_password_to_employee = %s)"
            )
            values.extend([user, employee])
        else:
            conditions.append("`tabSahayog Ticket`.owner = %s")
            values.append(user)

    if status:
        conditions.append("`tabSahayog Ticket`.status = %s")
        values.append(status)
    elif summary_filter == "pending":
        conditions.append("`tabSahayog Ticket`.status IN ('Open', 'In-Progress')")
    elif summary_filter == "completed":
        conditions.append("`tabSahayog Ticket`.status IN ('Resolved', 'Closed')")

    if search:
        conditions.append(
            "(`tabSahayog Ticket`.name LIKE %s OR `tabSahayog Ticket`.ticket_type LIKE %s)"
        )
        like = f"%{search}%"
        values.extend([like, like])

    where = " AND ".join(conditions) if conditions else "1=1"

    if int(count_only or 0):
        return frappe.db.sql(
            f"SELECT COUNT(*) FROM `tabSahayog Ticket` WHERE {where}", values
        )[0][0]

    limit_page_length = int(limit_page_length or 10)
    limit_start = int(limit_start or 0)
    return frappe.db.sql(
        f"""SELECT name, ticket_type, status, response_pending, creation, modified
            FROM `tabSahayog Ticket`
            WHERE {where}
            ORDER BY modified DESC
            LIMIT %s OFFSET %s""",
        values + [limit_page_length, limit_start],
        as_dict=True,
    )


@frappe.whitelist()
def create_asset_request(ticket_id, employee_id, request_to, emp_name=None, designation=None, department=None, region=None, district=None, branch=None, phone=None, division=None, **kwargs):
    try:
        # Get employee info - ONLY EXISTING COLUMNS
        emp_info = frappe.db.get_value(
            "Employee",
            {"employee_number": employee_id},
            [
                "employee_name",
                "designation",
                "department",
                "custom_region",
                "custom_district",
                "branch",
                "cell_number",
                "custom_division"
            ],
            as_dict=True,
        )

        if not emp_info:
            frappe.throw(f"Employee {employee_id} not found")

        # Create new Asset Request
        doc = frappe.new_doc("Asset Request")
        
        # Basic fields
        doc.ticket_id = ticket_id
        doc.employee_id = employee_id
        doc.select_department = request_to
        
        # User email
        user_email = f"{employee_id}@sahayog.com"
        doc.employee_user = user_email
        doc.owner = user_email

        # 🔥 SAFE DEFAULTS - NO LINK VALIDATION ERRORS
        doc.emp_name = emp_info.employee_name or "Not specified"
        doc.designation = emp_info.designation or "Employee"
        doc.employee_department = emp_info.department or "Operations"
        doc.region = emp_info.custom_region or "Head Office"
        doc.district = emp_info.custom_district or ""
        doc.branch = emp_info.branch or "GONDIA HO"
        doc.phone = emp_info.cell_number or ""
        doc.division = emp_info.custom_division or "Multistate"  # ✅ TEXT VALUE ONLY

        # 🔥 ULTIMATE VALIDATION BYPASS
        doc.flags.ignore_validate = True
        doc.flags.ignore_validate_update_after_submit = True
        doc.flags.ignore_mandatory = True
        doc.flags.ignore_links = True  # ✅ KILLS division link error
        doc.flags.ignore_validate_optional = True
        doc.flags.ignore_permissions = True

        # Insert
        doc.insert()

        # Close the ticket & link the asset request server-side, so the
        # ticket is resolved even if the client fails to update it.
        prev_status = frappe.db.get_value("Sahayog Ticket", ticket_id, "status")
        frappe.db.set_value("Sahayog Ticket", ticket_id, {
            "asset_request_id": doc.name,
            "status": "Closed",
            "close_remark": f"Created Asset Request - {doc.name}",
            "ticket_resolved_by": frappe.session.user,
        })
        if prev_status and prev_status != "Closed":
            frappe.get_doc({
                "doctype": "Ticket Status Log",
                "parent": ticket_id,
                "parenttype": "Sahayog Ticket",
                "parentfield": "status_log",
                "from_status": prev_status,
                "to_status": "Closed",
                "status_change_by": frappe.session.user,
                "status_change_on": frappe.utils.now_datetime(),
                "status_remark": f"Status changed from {prev_status} to Closed",
            }).insert(ignore_permissions=True)

        frappe.db.commit()

        frappe.msgprint(f"✅ Asset Request Created: {doc.name}", "Success")

        return {
            "asset_request_id": doc.name,
            "message": "Record created successfully with all validations bypassed"
        }

    except Exception as e:
        frappe.log_error(frappe.get_traceback(), "Asset Request Error")
        frappe.throw(f"Error: {str(e)}")


DEPT_MAP = {
    "IT": "it",
    "Stationery": "Stationery",
    "Admin": "Asset",
}


@frappe.whitelist()
def create_emmr_from_ticket(ticket_id, items=None):
    try:
        ticket = frappe.get_doc("Sahayog Ticket", ticket_id)

        emp_info = frappe.db.get_value(
            "Employee",
            {"employee_number": ticket.employee_id},
            [
                "name",
                "employee_name",
                "sol_id",
                "branch",
                "reports_to",
            ],
            as_dict=True,
        )

        if not emp_info:
            frappe.throw(f"Employee {ticket.employee_id} not found")

        reporting_person = frappe.session.user
        if emp_info.reports_to:
            reporting_user = frappe.db.get_value(
                "Employee", emp_info.reports_to, "user_id"
            )
            if reporting_user:
                reporting_person = reporting_user

        emmr_department = DEPT_MAP.get(ticket.dept_name, "Purchase")

        doc = frappe.new_doc("Employee Material Request")
        doc.naming_series = "EMR-.YYYY.-.#####"
        doc.employee = emp_info.name
        doc.request_date = frappe.utils.today()
        doc.required_by_date = frappe.utils.today()
        doc.request_type = "New"
        doc.request_from = "Employee"
        doc.department = emmr_department
        doc.status = "Draft"
        doc.requested_by = frappe.session.user
        doc.reporting_person = reporting_person
        doc.head_office_officer = "2800@sahayog.com"
        doc.target_location = emp_info.sol_id or ""
        doc.target_warehouse = emp_info.sol_id or ""

        remark = ticket.description or ""
        remark_text = f"[Remark: {remark}]" if remark else ""

        if items:
            item_list = frappe.parse_json(items)
            for item in item_list:
                doc.append("items", {
                    "item_code": item.get("item_code"),
                    "quantity": item.get("quantity", 1),
                    "purpose": ticket.ticket_type or "",
                    "remarks": remark_text,
                })
        else:
            doc.append("items", {
                "item_code": ticket.ticket_type,
                "quantity": 1,
                "purpose": ticket.ticket_type or "",
                "remarks": remark_text,
            })

        doc.flags.ignore_validate = True
        doc.flags.ignore_validate_update_after_submit = True
        doc.flags.ignore_mandatory = True
        doc.flags.ignore_links = True
        doc.flags.ignore_validate_optional = True
        doc.flags.ignore_permissions = True

        doc.insert()

        try:
            from frappe.model.workflow import apply_workflow
            workflow_name = frappe.db.get_value("Workflow", {"document_type": "Employee Material Request", "is_active": 1}, "name")
            action = frappe.db.get_value("Workflow Transition", {"parent": workflow_name, "state": "Draft", "next_state": "Pending Reporting Person"}, "action") if workflow_name else None
            if action:
                apply_workflow(doc, action)
            else:
                raise Exception("Action not found")
        except Exception:
            doc.db_set("status", "Pending Reporting Person")
            doc.db_set("reporting_person_status", "Pending")
            doc.db_set("request_datetime", frappe.utils.now())
            if hasattr(doc, "send_reporting_person_email"):
                try:
                    doc.send_reporting_person_email()
                except Exception:
                    pass
        
        if ticket.description:
            plain_desc = re.sub(r'<[^>]+>', '', ticket.description).strip()
            frappe.get_doc({
                "doctype": "Comment",
                "comment_type": "Comment",
                "reference_doctype": "Employee Material Request",
                "reference_name": doc.name,
                "content": f"Remark: {plain_desc}",
            }).insert(ignore_permissions=True)

        # Close the ticket & link the EMMR server-side
        prev_status = ticket.status
        ticket.db_set({
            "asset_request_id": doc.name,
            "status": "Closed",
            "close_remark": f"Created Material Request - {doc.name}",
            "ticket_resolved_by": frappe.session.user,
        })
        if prev_status and prev_status != "Closed":
            frappe.get_doc({
                "doctype": "Ticket Status Log",
                "parent": ticket.name,
                "parenttype": "Sahayog Ticket",
                "parentfield": "status_log",
                "from_status": prev_status,
                "to_status": "Closed",
                "status_change_by": frappe.session.user,
                "status_change_on": frappe.utils.now_datetime(),
                "status_remark": f"Status changed from {prev_status} to Closed",
            }).insert(ignore_permissions=True)
        frappe.db.commit()

        return {"emmr_id": doc.name}

    except Exception as e:
        frappe.log_error(frappe.get_traceback(), "EMMR Creation Error")
        frappe.throw(f"Error: {str(e)}")


@frappe.whitelist()
def get_employee_info(employee_number):
    employee = frappe.get_value(
        "Employee",
        {"employee_number": employee_number},
        [
            "employee_name",
            "designation",
            "branch",
            "cell_number",
            "department",
            "custom_district",
            "custom_division",
            
        ],
        as_dict=True,
    )
    if not employee:
        return {}

    return employee

@frappe.whitelist()
def get_it_tickets():
    data = frappe.db.sql("""
        SELECT district, branch, COUNT(*) AS pending
        FROM `tabSahayog Ticket`
        WHERE status IN ('Open', 'In-Progress') AND dept_name = 'IT'
        GROUP BY district, branch
        ORDER BY district, branch
    """, as_dict=True)

    result = {}
    for row in data:
        district = row["district"]
        result.setdefault(district, {"district": district, "pending": 0, "branches": []})
        result[district]["branches"].append({"name": row["branch"], "pending": row["pending"]})
        result[district]["pending"] += row["pending"]

    return list(result.values())

# This function retrieves the zone-wise ticket counts for specific CBS-related ticket types.

@frappe.whitelist()
def get_zone():
    # Single query to fetch all CBS ticket data
    raw_data = frappe.db.sql("""
        SELECT
            ticket_type AS type,
            zone,
            status,
            assigned_to,
            COUNT(*) AS count
        FROM `tabSahayog Ticket`
        WHERE dept_name = 'CBS'
        GROUP BY ticket_type, zone, region, status, assigned_to
    """, as_dict=True)

    zone_result = {}
    executive_result = {}
    total_open = total_inprogress = total_closed = 0

    for row in raw_data:
        # ----- ZONE WISE STRUCTURE -----
        zone = row.zone or "Unknown"
        region = row.region or "Unknown Region"
        ticket_type = row.type or "Unknown Type"
        status = row.status or "Open"
        count = row.count or 0

        zone_data = zone_result.setdefault(zone, {
            "zone": zone,
            "regions": {}
        })

        region_data = zone_data["regions"].setdefault(region, {
            "region": region,
            "ticket_type": ticket_type,
            "Open": 0,
            "In-Progress": 0,
            "Closed": 0
        })

        region_data[status] += count

        if status == "Open":
            total_open += count
        elif status == "In-Progress":
            total_inprogress += count
        elif status == "Closed":
            total_closed += count

        # ----- EXECUTIVE WISE STRUCTURE -----
        executive = row.assigned_to
        if executive:
            exec_data = executive_result.setdefault(executive, {
                "executive": executive,
                "Pending": 0
            })

            if status in ("Open", "In-Progress"):
                exec_data["Pending"] += count

    # Final formatting
    zone_final = [{
        "zone": z["zone"],
        "regions": list(z["regions"].values())
    } for z in zone_result.values()]

    executive_final = list(executive_result.values())

    return {
        "zones": zone_final,
        "ticket_types": raw_data,  # Optional: could be filtered to just types if needed
        "counts": {
            "open": total_open,
            "in_progress": total_inprogress,
            "closed": total_closed
        },
        "executives": executive_final
    }
# sahayog ticket assigned_to logic
# API Path: /api/method/sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.get_it_support_executives

@frappe.whitelist()
def get_it_support_executives(doctype=None, txt=None, searchfield=None, filters=None):
    filters = frappe.parse_json(filters) if filters else {}
    dept_name = filters.get("dept_name")


    roles = []
    try:
        departsection = frappe.get_doc("Departsection", dept_name)
        roles = [d.role for d in getattr(departsection, "department_roles", [])]
    except frappe.DoesNotExistError:
        roles = []
    except Exception as e:
        frappe.log_error(message=str(e), title="Error fetching roles in get_it_support_executives")
        roles = []

    user_list = []
    if roles:
        user_ids = [ur.parent for ur in frappe.get_all("Has Role", filters={"role": ["in", roles]}, fields=["parent"])]
        if user_ids:
            user_records = frappe.get_all(
                "User",
                filters={"email": ["in", user_ids], "name": ["!=", "Administrator"],"enabled": 1},
                fields=["name", "full_name",],
                limit_page_length=200,
            )
            txt = (txt or "").lower()

            assigned_counts = frappe.get_all(
                "Sahayog Ticket",
                filters={
                    "assigned_to": ["in", user_ids],
                    "status": ["not in", ["Resolved", "Closed"]]
                },
                fields=["assigned_to", "count(name) as count"],
                group_by="assigned_to"
            )

            counts_map = {a.assigned_to: a.count for a in assigned_counts}

            for user in user_records:
                if txt in user.name.lower() or (user.full_name and txt in user.full_name.lower()):
                    count = counts_map.get(user.name, 0)
                    label = f"{user.full_name or user.name} ({count} tickets assigned)"
                    user_list.append((user.name, label))

    return user_list

@frappe.whitelist()
def get_user_details(username):
    """
    Takes 'username' as input, checks if it exists in the User doctype,
    and returns the user's full_name and email.
    """
    user = frappe.db.get_value(
        "User",
        {"username": username},
        ["full_name", "email"],
        as_dict=True
    )

    if not user:
        frappe.throw(f"No user found with username: {username}")

    return user

@frappe.whitelist(allow_guest=False)
def get_password_field_visibility(ticket_name):
    doc = frappe.get_doc("Sahayog Ticket", ticket_name)
    doc.check_permission("read")
    doc.start_password_view_window()

    has_password = bool(doc.password)
    can_view = doc.can_view_password()
    expired = bool(
        has_password
        and doc.is_password_employee()
        and not can_view
        and doc.password_view_started_at
    )
    seconds_remaining = 0
    if can_view and not doc.is_password_admin():
        seconds_remaining = doc.password_view_seconds_left()

    return {
        "visible": bool(can_view or not has_password),
        "expired": expired,
        "has_password": has_password,
        "seconds_remaining": seconds_remaining,
        "password": doc.password if can_view else None,
    }


@frappe.whitelist(allow_guest=False)
def get_password_comment_visibility(ticket_name):
    """Password/OTP comments on CBS tickets are visible only to the selected
    employee (inside the 15-minute window) and admins."""
    doc = frappe.get_doc("Sahayog Ticket", ticket_name)
    doc.check_permission("read")
    if doc.dept_name != "CBS":
        return {"visible": True}
    if doc.is_password_admin():
        return {"visible": True}
    return {"visible": bool(doc.can_view_password())}


@frappe.whitelist(allow_guest=False)
def reset_user_password(email, new_password):
    try:
        user_name = frappe.db.get_value("User", {"email": email}, "name")
        if not user_name:
            return {"message": "error: User not found"}

        update_password(user_name, new_password)
        frappe.db.commit()
        return {"message": "success"}

    except Exception as e:
        frappe.log_error(f"Password reset failed for {email}: {str(e)}", "Password Reset Error")
        return {"message": f"error: {str(e)}"}

@frappe.whitelist()
def get_recent_ticket_comments(limit=20, only_unseen=1):
    limit = int(limit)
    only_unseen = int(only_unseen)
    user = frappe.session.user
    seen_filter = "AND COALESCE(c.seen, 0) = 0" if only_unseen else ""

    if user == "Administrator":
        return frappe.db.sql(f"""
            SELECT
                c.name            AS comment_id,
                c.reference_name  AS ticket_name,
                c.content         AS comment_content,
                c.owner           AS commented_by,
                COALESCE(u.full_name, c.comment_by, c.owner) AS commenter_name,
                u.user_image      AS commenter_image,
                c.creation        AS comment_time,
                COALESCE(c.seen, 0) AS seen,
                t.ticket_type     AS ticket_type,
                t.status          AS ticket_status
            FROM `tabComment` c
            INNER JOIN `tabSahayog Ticket` t
                ON t.name = c.reference_name
            LEFT JOIN `tabUser` u
                ON u.name = c.owner
            WHERE
                c.reference_doctype = 'Sahayog Ticket'
                AND c.comment_type = 'Comment'
                {seen_filter}
            ORDER BY c.creation DESC
            LIMIT %s
        """, (limit,), as_dict=True)
    else:
        emp_match = user.split("@")[0]
        return frappe.db.sql(f"""
            SELECT
                c.name            AS comment_id,
                c.reference_name  AS ticket_name,
                c.content         AS comment_content,
                c.owner           AS commented_by,
                COALESCE(u.full_name, c.comment_by, c.owner) AS commenter_name,
                u.user_image      AS commenter_image,
                c.creation        AS comment_time,
                COALESCE(c.seen, 0) AS seen,
                t.ticket_type     AS ticket_type,
                t.status          AS ticket_status
            FROM `tabComment` c
            INNER JOIN `tabSahayog Ticket` t
                ON t.name = c.reference_name
            LEFT JOIN `tabUser` u
                ON u.name = c.owner
            WHERE
                c.reference_doctype = 'Sahayog Ticket'
                AND c.comment_type = 'Comment'
                AND (t.owner = %s OR t.employee_id = %s)
                {seen_filter}
            ORDER BY c.creation DESC
            LIMIT %s
        """, (user, emp_match, limit), as_dict=True)


@frappe.whitelist()
def mark_comment_as_seen(comment_id):
    if not comment_id:
        return {"status": "error", "message": "comment_id required"}
    frappe.db.set_value("Comment", comment_id, "seen", 1, update_modified=False)
    frappe.db.commit()
    return {"status": "ok"}


@frappe.whitelist()
def mark_all_comments_seen():
    user = frappe.session.user
    if user == "Administrator":
        frappe.db.sql("""
            UPDATE `tabComment` c
            INNER JOIN `tabSahayog Ticket` t ON t.name = c.reference_name
            SET c.seen = 1
            WHERE c.reference_doctype = 'Sahayog Ticket'
              AND c.comment_type = 'Comment'
              AND c.seen = 0
        """)
    else:
        emp_match = user.split("@")[0]
        frappe.db.sql("""
            UPDATE `tabComment` c
            INNER JOIN `tabSahayog Ticket` t ON t.name = c.reference_name
            SET c.seen = 1
            WHERE c.reference_doctype = 'Sahayog Ticket'
              AND c.comment_type = 'Comment'
              AND (t.owner = %s OR t.employee_id = %s)
              AND c.seen = 0
        """, (user, emp_match))
    frappe.db.commit()
    return {"status": "ok"}


@frappe.whitelist()
def get_filtered_departments(doctype, txt, searchfield, start, page_len, filters):
    """
    Custom query function to filter out 'Stationery' department
    when restrict_stationery_record_creation_on_the_sahayog_ticket is checked
    in Sahayog Settings.
    """
    # Get the restriction setting from Sahayog Settings
    restrict_stationery = frappe.db.get_single_value(
        "Sahayog Settings", 
        "restrict_stationery_record_creation_on_the_sahayog_ticket"
    )
    
    # Build the base query
    conditions = []
    values = []
    
    if txt:
        conditions.append("dept_name LIKE %s")
        values.append(f"%{txt}%")
    
    # If restriction is enabled, exclude Stationery
    if restrict_stationery:
        conditions.append("dept_name != %s")
        values.append("Stationery")
    
    where_clause = " AND ".join(conditions) if conditions else "1=1"
    
    return frappe.db.sql(f"""
        SELECT dept_name
        FROM `tabDepartsection`
        WHERE {where_clause}
        ORDER BY dept_name
        LIMIT {start}, {page_len}
    """, tuple(values))

