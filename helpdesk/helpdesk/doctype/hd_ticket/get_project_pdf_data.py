import frappe

def get_project_pdf_data(ticket_name):
    """
    Fetches deployment stages and related notes for a given ticket to generate a PDF.
    """
    # Fetch deployment stages related to the ticket
    deployment_stages = frappe.get_all(
        "Custom Deployment Stage", 
        filters={"ticket": ticket_name}, 
        fields=["stage_name", "status", "completion_date"]
    )
    
    # Fetch custom notes related to the ticket
    custom_notes = frappe.get_all(
        "Custom Note", 
        filters={"ticket": ticket_name}, 
        fields=["note_content", "created_by", "created_on"]
    )

    # Return the data in a structured way
    return {
        "deployment_stages": deployment_stages,
        "custom_notes": custom_notes,
        "ticket_number": ticket_name,
    }