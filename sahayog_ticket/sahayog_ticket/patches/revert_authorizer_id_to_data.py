import frappe


AUTHORIZER_ID_KEYS = ("existing_authorizer_id", "new_authorizer_id")


def execute():
    """Authorizer ID fields are plain Data fields again.

    The earlier Employee-link/SAH0 experiment is reverted. Existing sites
    already have these Request Field records as Link, so set them back to
    Data and clear the options.
    """
    for key in AUTHORIZER_ID_KEYS:
        name = f"Agent Authorizer Mapping-{key}"
        if not frappe.db.exists("Request Field", name):
            continue

        doc = frappe.get_doc("Request Field", name)
        changed = False
        if doc.field_type != "Data":
            doc.db_set("field_type", "Data", update_modified=False)
            changed = True
        if doc.options:
            doc.db_set("options", None, update_modified=False)
            changed = True

        if changed:
            print(f"Reverted {name} to Data")
