import frappe
from frappe.utils import get_datetime

@frappe.whitelist()
def get_closed_tickets_report(resolution_after=None, resolution_before=None):
    filters = [["status", "=", "Closed"]]

    if resolution_after:
        filters.append(["resolution_by", ">=", get_datetime(resolution_after)])

    if resolution_before:
        filters.append(["resolution_by", "<=", get_datetime(resolution_before)])

    filters.append(["ticket_type", "in", ["Incident Management", "Service Request"]])

    tickets = frappe.get_all(
        "HD Ticket",
        filters=filters,
        fields=[
            "name",
            "subject",
            "custom_assigned_to",
            "custom_organization",
            "ticket_type",
            "status",
            "opening_date",
            "resolution_by",
        ]
    )

    # Enrich with HD Organization fields
    for t in tickets:
        if t.custom_organization:
            org = frappe.db.get_value(
                "HD Organization",
                t.custom_organization,
                ["custom_account_manager"],
                as_dict=True
            )
            if org:
                t.update(org)

    return tickets
