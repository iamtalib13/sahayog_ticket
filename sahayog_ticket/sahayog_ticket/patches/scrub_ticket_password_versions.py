"""Remove already-stored password changes from Sahayog Ticket Version history.

Saving the Sahayog Ticket Password field used to write the value into the
Version diff (track_changes), which the Desk timeline displays like a comment.
New versions drop the password entry in ``mask_password_in_version``; this
patch does the same for rows created before that fix, so old records also stop
showing password values.

Production has a very large Version table, so rows are read in small batches
instead of loading every version into memory. Only the password change entry
is removed; the rest of the audit entry is kept and nothing is deleted.
"""

import frappe

BATCH_SIZE = 500


def execute():
    start = 0

    while True:
        rows = frappe.db.sql(
            """
            SELECT name, data
            FROM `tabVersion`
            WHERE ref_doctype = 'Sahayog Ticket'
              AND data LIKE %s
            ORDER BY creation ASC
            LIMIT %s OFFSET %s
            """,
            ("%password%", BATCH_SIZE, start),
            as_dict=True,
        )
        if not rows:
            break

        for row in rows:
            data = _scrub(row.data)
            if data is not None:
                frappe.db.set_value(
                    "Version",
                    row.name,
                    "data",
                    data,
                    update_modified=False,
                )

        start += BATCH_SIZE
        frappe.db.commit()


def _scrub(raw_data):
    try:
        data = frappe.parse_json(raw_data or "{}")
    except Exception:
        return None

    changed = data.get("changed") or []
    kept = [
        entry for entry in changed if not (entry and entry[0] == "password")
    ]
    if len(kept) == len(changed):
        return None

    data["changed"] = kept
    return frappe.as_json(data, indent=None, separators=(",", ":"))
