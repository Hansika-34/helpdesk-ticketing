frappe.pages['ticket-closed-report'].on_page_load = function(wrapper) {
    let page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Ticket Closed Report",
        single_column: true
    });

    // Filter form
    let filter_form = `
        <div class="form-group">
            <label for="resolution_after">Resolution After:</label>
            <input type="datetime-local" id="resolution_after" class="form-control">
        </div>
        <div class="form-group">
            <label for="resolution_before">Resolution Before:</label>
            <input type="datetime-local" id="resolution_before" class="form-control">
        </div>
        <button class="btn btn-primary" id="generate-report">Generate Report</button>
    `;
    $(wrapper).find('.page-content').append(filter_form);

    // Load SheetJS if not already loaded
    if (typeof XLSX === "undefined") {
        var script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
        document.head.appendChild(script);
    }

    // Convert datetime-local (user input) ? UTC string for server
    function localToUTC(value, endOfDay=false) {
        if (!value) return null;
        let dt = new Date(value); // local input ? local Date
        if (endOfDay) dt.setHours(23, 59, 59, 999);
        return dt.toISOString().slice(0, 19).replace("T", " "); // "YYYY-MM-DD HH:mm:ss" in UTC
    }

    $('#generate-report').on('click', function() {
        let resolution_after = localToUTC($('#resolution_after').val());
        let resolution_before = localToUTC($('#resolution_before').val(), true);

        frappe.call({
            method: "helpdesk.api.closed_report.get_closed_tickets_report",
            args: {
                resolution_after: resolution_after,
                resolution_before: resolution_before
            },
            callback: function(response) {
                if (response.message && response.message.length > 0) {
                    let tickets = response.message;

                    // Prepare Excel data (display Closed Time converted back to local)
                    let ws_data = [
                        ["Ticket ID", "Subject", "Assign To", "Organization", "Account Manager", "Ticket Type", "Status", "Opening Date", "Closed Time (Local)"],
                        ...tickets.map(t => {
                            // Convert UTC from DB ? Local string for display
                            let closedLocal = t.resolution_by ? new Date(t.resolution_by).toLocaleString() : "";
                            return [
                                t.name,
                                t.subject,
                                t.custom_assigned_to,
                                t.custom_organization,
                                t.custom_account_manager,
                                t.ticket_type,
                                t.status,
                                t.opening_date,
                                closedLocal
                            ];
                        })
                    ];

                    let wb = XLSX.utils.book_new();
                    let ws = XLSX.utils.aoa_to_sheet(ws_data);
                    XLSX.utils.book_append_sheet(wb, ws, "Closed Tickets");

                    XLSX.writeFile(wb, "closed_tickets_report.xlsx");
                } else {
                    frappe.msgprint("No closed tickets found in the specified date range.");
                }
            }
        });
    });
};
