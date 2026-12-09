import re
import frappe
from frappe import _
from frappe.utils import strip_html_tags


def block_password_comments(doc, method=None):
    """Reject comments that contain the ticket's actual Password field value.

    Only the real stored password is blocked. Normal comments such as
    "Password reset done" are allowed. Running this in before_insert means the
    comment is never stored and the after_insert notification hook never runs.
    """
    if doc.reference_doctype != "Sahayog Ticket":
        return
    if doc.comment_type not in ("Comment", "Info"):
        return

    stored_password = frappe.db.get_value(
        "Sahayog Ticket", doc.reference_name, "password"
    )
    stored_password = (stored_password or "").strip().lower()
    if not stored_password:
        return

    text = strip_html_tags(doc.content or "").strip().lower()
    if not text:
        return

    # Avoid false positives when the password is very short: require an exact
    # match for values below 4 characters.
    contains_password = (
        stored_password in text if len(stored_password) >= 4 else text == stored_password
    )

    if contains_password:
        frappe.throw(
            _(
                "The password from the ticket Password field cannot be posted "
                "in comments."
            ),
            title=_("Password comment blocked"),
        )


def mask_password_in_version(doc, method=None):
    """Never store password changes in Version history.

    Saving the Password field creates a Version entry (track_changes), and the
    Desk timeline shows its old/new values. That is the "password goes to
    comments" behaviour users see. Drop the password entry before the Version
    is saved so the change can never leak from the timeline, API or database.
    Other field changes in the same save are kept.
    """
    if doc.ref_doctype != "Sahayog Ticket" or not doc.data:
        return

    try:
        data = frappe.parse_json(doc.data)
    except Exception:
        return
    if not data or not data.get("changed"):
        return

    changed = data["changed"]
    kept = [
        entry for entry in changed if not (entry and entry[0] == "password")
    ]
    if len(kept) == len(changed):
        return

    data["changed"] = kept
    doc.data = frappe.as_json(data, indent=None, separators=(",", ":"))


def send_chat_notification(doc, method=None):
    """Send web push notification when new comment is added to Sahayog Ticket"""
    
    # Only for comments on Sahayog Ticket
    if doc.reference_doctype != "Sahayog Ticket":
        return

    # Only for Comment and Attachment types
    if doc.comment_type not in ["Comment", "Attachment"]:
        return
    
    # Get ticket details
    ticket = frappe.db.get_value("Sahayog Ticket", doc.reference_name, ["owner", "assigned_to"], as_dict=True)
    
    # Find who to notify (all users who can see this ticket except the sender)
    notify_users = []
    
    # Add ticket owner
    if ticket.owner != doc.owner:
        notify_users.append(ticket.owner)
    
    # Add assigned user
    if ticket.assigned_to and ticket.assigned_to != doc.owner:
        notify_users.append(ticket.assigned_to)
    
    # Add all executives who commented (from comment history)
    comments = frappe.get_all(
        "Comment",
        filters={
            "reference_doctype": "Sahayog Ticket",
            "reference_name": doc.reference_name,
            "comment_type": ["in", ["Comment", "Attachment"]]
        },
        fields=["owner"],
        distinct=True
    )
    
    for c in comments:
        if c.owner != doc.owner and c.owner not in notify_users:
            notify_users.append(c.owner)
    
    # Get sender name once (outside loop)
    sender = frappe.get_value("User", doc.owner, "full_name") or doc.owner
    
    # Send notification to each user
    for user in notify_users:
        try:
            # Prepare notification content
            subject = f"{sender}: {get_message_preview(doc)}"
            
            # Create Notification Log (frappe_web_push will handle browser notification)
            frappe.get_doc({
                "doctype": "Notification Log",
                "subject": subject,
                "for_user": user,
                "type": "Alert",
                "document_type": "Sahayog Ticket",
                "document_name": doc.reference_name,
                "from_user": doc.owner
            }).insert(ignore_permissions=True)
            
        except Exception as e:
            frappe.log_error(f"Failed to send chat notification: {str(e)}")


def get_message_preview(comment_doc):
    """Get short preview of message content"""
    content = comment_doc.content or ""
    
    if comment_doc.comment_type == "Attachment":
        # Extract filename from attachment
        if "<a" in content:
            match = re.search(r'>([^<]+)</a>', content)
            if match:
                return f"📎 {match.group(1)}"
        return "📎 Sent an attachment"
    
    # Strip HTML tags for text preview
    text = strip_html_tags(content).strip()
    
    # Truncate to 50 chars
    if len(text) > 50:
        return text[:47] + "..."
    
    return text or "Sent a message"
