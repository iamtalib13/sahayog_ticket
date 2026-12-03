import frappe


SUB_TYPE = "Agent Closing Request"
FIELD_KEY = "cif"

# CIF sits just before Outstanding / Dues Confirmation (which stays last).
ORDER = [
    "closure_reason",
    "operative_account",
    "savings_account",
    "security_account",
    "cif",
    "dues_confirmation",
]


def execute():
    name = f"{SUB_TYPE}-{FIELD_KEY}"
    if not frappe.db.exists("Request Field", name):
        frappe.get_doc(
            {
                "doctype": "Request Field",
                "field_key": FIELD_KEY,
                "label": "CIF",
                "field_type": "Data",
                "options": None,
                "service_request_sub_type": SUB_TYPE,
                "reqd": 0,
                "is_active": 1,
            }
        ).insert(ignore_permissions=True)

    for idx, key in enumerate(ORDER, start=1):
        field_name = f"{SUB_TYPE}-{key}"
        if frappe.db.exists("Request Field", field_name):
            frappe.db.set_value(
                "Request Field", field_name, "idx", idx, update_modified=False
            )

    frappe.db.commit()
