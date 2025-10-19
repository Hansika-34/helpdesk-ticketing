import frappe
from frappe.utils.data import get_datetime

def validate_reply_to_closed_ticket(doc, method):
    if (
        doc.reference_doctype != "HD Ticket"
        or not doc.reference_name
        or doc.sent_or_received != "Received"
    ):
        return

    ticket = frappe.get_doc("HD Ticket", doc.reference_name)

    if ticket.status.lower() == "closed":
        # Send auto-reply to customer
        if doc.sender:
            send_closed_ticket_response(doc.sender, ticket.name)

        # Log comment internally
        ticket.add_comment("Comment", f"Customer replied to closed ticket {ticket.name}. Auto-response sent.")

        # ? Ensure the status stays closed (in case other hooks try to reopen)
        ticket.status = "Closed"
        ticket.save(ignore_permissions=True)

def send_closed_ticket_response(email, ticket_name):
    subject = f"Re: Closed Ticket {ticket_name}"
    message = f"""
    Greetings for the day!!,<br><br>
    I hope this email finds you well.<br>
    Thank you for choosing BharathCloud as a trusted partner for Cloud Services.<br><br>
    With reference to your request with above subject would like to update you that the request has resolved successfully and considering this request as closed.<br><br>
    Please initiate a new request via email <a href="mailto:support@bharathcloud.com">support@bharathcloud.com</a> or telephone <a href="tel:04045209900">040-4520 9900</a> if you have any further queries.<br><br>
    Thank you for your support and cooperation during the support process<br><br>
    With best regards,
    Customer Success Team
    BharathCloud
    """
    frappe.sendmail(
        recipients=email,
        subject=subject,
        message=message,
        delayed=False,
        reference_doctype="HD Ticket",
        reference_name=ticket_name
    )

# File: apps/helpdesk/helpdesk/overrides/communication_handler.py
def set_custom_first_responded_by_from_communication(doc, method):
    """
    Sets custom_first_responded_by on the first real response.
    Ignores the email that created the ticket.
    """
    if doc.reference_doctype != "HD Ticket" or not doc.reference_name:
        return

    ticket = frappe.get_doc("HD Ticket", doc.reference_name)

    # Already set? do nothing
    if ticket.custom_first_responded_by:
        return

    # Ignore the ticket creation email
    if doc.communication_type == "Communication" and doc.sent_or_received == "Received":
        return

    # Otherwise, this is the first real response
    ticket.custom_first_responded_by = doc.sender
    ticket.save(ignore_permissions=True)
    frappe.logger().info(
        f"[HD Ticket] custom_first_responded_by set to {doc.sender} for {ticket.name}"
    )
