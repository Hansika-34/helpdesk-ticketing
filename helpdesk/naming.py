import frappe
from frappe.model.naming import make_autoname

# Mapping of ticket types to prefixes
type_series_map = {
    "Task Ticket": "BCSTT",
    "Service Request": "BCSSR",
    "Change Management": "BCSCM",
    "Incident Management": "BCSINC",
    "Problem Management": "BCSPRM",
    "Monitoring & Event Mgmt": "BCSME",
    "Project Management": "BCSPRJ",
    "Sub Task": "BCSSUB"
}

def custom_ticket_naming(doc, method=None):
    # 🧠 Handle automatic ticket_type assignment based on sender (raised_by)
    if not doc.ticket_type:
        sender = (doc.raised_by or "").strip().lower()
        if sender == "monitoring@bharathcloud.com" or sender == "alerts-monitoring@bharathcloud.com":
            doc.ticket_type = "Monitoring & Event Mgmt"
        else:
            # Fallback to default from settings or hardcoded fallback
            settings = frappe.get_single("HD Settings")
            doc.ticket_type = settings.default_ticket_type or "Task Ticket"

    # 🎯 Ensure ticket_type is now present
    if not doc.ticket_type:
        frappe.throw("Ticket type is required to set the naming series.")

    prefix = type_series_map.get(doc.ticket_type)
    if not prefix:
        frappe.throw(f"No ticket series defined for ticket type: {doc.ticket_type}")

    doc.name = make_autoname(f"{prefix}-.#####")

def before_save(doc, method=None):
    if not doc.is_new():
        old_ticket_type = frappe.db.get_value(doc.doctype, doc.name, "ticket_type")
        if old_ticket_type != doc.ticket_type:
            new_prefix = type_series_map.get(doc.ticket_type)
            if not new_prefix:
                frappe.throw(f"No ticket series defined for new ticket type: {doc.ticket_type}")

            if not doc.name.startswith(new_prefix):
                new_name = make_autoname(f"{new_prefix}-.#####")
                frappe.rename_doc(doc.doctype, doc.name, new_name, force=True)
                doc.name = new_name
