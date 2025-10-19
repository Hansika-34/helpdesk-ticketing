frappe.pages['weekly-report'].on_page_load = function (wrapper) {
    let page = frappe.ui.make_app_page({
        parent: wrapper,
        title: 'Weekly Report',
        single_column: true
    });

    // ---------- Filter Form ----------
    $(page.body).append(`
        <div class="timeline-dashboard">
            <div class="filter-form" style="margin-bottom:20px;">
                <label>From: <input type="datetime-local" id="from_datetime" class="form-control" /></label>
                <label>To: <input type="datetime-local" id="to_datetime" class="form-control" /></label>
                <button id="filter_btn" class="btn btn-primary" style="margin-left:10px;">Apply Filter</button>
            </div>

            <div id="tickets_table"></div>
            <hr>
            <div id="agentgroup_table"></div>
            <hr>
            <div id="priority_table"></div>
        </div>
    `);

    // ---------- Format Helper ----------
    function formatDateTime(datetimeStr) {
        if (!datetimeStr) return null;
        let d = new Date(datetimeStr);
        let year = d.getFullYear();
        let month = String(d.getMonth() + 1).padStart(2, '0');
        let day = String(d.getDate()).padStart(2, '0');
        let hours = String(d.getHours()).padStart(2, '0');
        let minutes = String(d.getMinutes()).padStart(2, '0');
        let seconds = String(d.getSeconds()).padStart(2, '0');
        return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
    }

    // ---------- Fetch Tickets ----------
    function fetchTickets() {
        let from_datetime = document.getElementById("from_datetime").value;
        let to_datetime = document.getElementById("to_datetime").value;

        let filters = [["status", "=", "Closed"]];

        if (from_datetime && to_datetime) {
            filters.push([
                "resolution_date",
                "between",
                [formatDateTime(from_datetime), formatDateTime(to_datetime)]
            ]);
        } else if (from_datetime) {
            filters.push(["resolution_date", ">", formatDateTime(from_datetime)]);
        } else if (to_datetime) {
            filters.push(["resolution_date", "<", formatDateTime(to_datetime)]);
        }

        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "HD Ticket",
                fields: [
                    "name",
                    "ticket_type",
                    "agent_group",
                    "priority",
                    "status",
                    "agreement_status",
                    "resolution_date"
                ],
                filters: filters,
                order_by: "resolution_date desc",
                limit_page_length: 500000
            },
            callback: function (r) {
                if (r.message) {
                    renderSummary(r.message, "ticket_type", "tickets_table", "Ticket Type");
                    renderSummary(r.message, "agent_group", "agentgroup_table", "Agent Group");
                    renderSummary(r.message, "priority", "priority_table", "Priority");
                }
            }
        });
    }

    // ---------- Filter Button ----------
    document.getElementById("filter_btn").addEventListener("click", function () {
        fetchTickets();
    });

    // Initial fetch
    fetchTickets();

    // ---------- Helper: Add Date Filters ----------
    function addDateFilters(route_filters) {
        let from_datetime = document.getElementById("from_datetime").value;
        let to_datetime = document.getElementById("to_datetime").value;

        if (from_datetime && to_datetime) {
            route_filters.resolution_date = ["between", [
                formatDateTime(from_datetime),
                formatDateTime(to_datetime)
            ]];
        } else if (from_datetime) {
            route_filters.resolution_date = [">", formatDateTime(from_datetime)];
        } else if (to_datetime) {
            route_filters.resolution_date = ["<", formatDateTime(to_datetime)];
        }
    }

    // ---------- Generic Summary (with SLA counts + percentages) ----------
    function renderSummary(tickets, groupField, targetId, headingLabel) {
        let summary = {};
        let total = { all: 0, first_failed: 0, resolution_failed: 0, fulfilled: 0 };

        tickets.forEach(ticket => {
            let group = ticket[groupField] || "Unassigned";
            if (!summary[group]) {
                summary[group] = { all: 0, first_failed: 0, resolution_failed: 0, fulfilled: 0 };
            }

            summary[group].all++;
            total.all++;

            if (ticket.agreement_status === "First Response Failed") {
                summary[group].first_failed++;
                total.first_failed++;
            }

            if (ticket.agreement_status === "Resolution Failed") {
                summary[group].resolution_failed++;
                total.resolution_failed++;
            }

            if (ticket.agreement_status === "Fulfilled") {
                summary[group].fulfilled++;
                total.fulfilled++;
            }
        });

        let table = `
            <h4>${headingLabel} Wise Summary (Closed Tickets Only)</h4>
            <table class="table table-bordered">
                <thead>
                    <tr>
                        <th>${headingLabel}</th>
                        <th>Total Tickets</th>
                        <th>First Response Failed</th>
                        <th>% First Failed</th>
                        <th>Resolution Failed</th>
                        <th>% Resolution Failed</th>
                        <th>Fulfilled</th>
                        <th>% Fulfilled</th>
                    </tr>
                </thead>
                <tbody>
        `;

        Object.keys(summary).forEach(group => {
            let data = summary[group];
            let percentFirst = data.all > 0 ? ((data.first_failed / data.all) * 100).toFixed(1) + "%" : "0%";
            let percentResolution = data.all > 0 ? ((data.resolution_failed / data.all) * 100).toFixed(1) + "%" : "0%";
            let percentFulfilled = data.all > 0 ? ((data.fulfilled / data.all) * 100).toFixed(1) + "%" : "0%";

            table += `
                <tr>
                    <td>${group}</td>
                    <td><a href="#" class="ticket-link" data-field="${groupField}" data-value="${group}">${data.all}</a></td>
                    <td><a href="#" class="first-failed-link" data-field="${groupField}" data-value="${group}">${data.first_failed}</a></td>
                    <td>${percentFirst}</td>
                    <td><a href="#" class="resolution-failed-link" data-field="${groupField}" data-value="${group}">${data.resolution_failed}</a></td>
                    <td>${percentResolution}</td>
                    <td><a href="#" class="fulfilled-link" data-field="${groupField}" data-value="${group}">${data.fulfilled}</a></td>
                    <td>${percentFulfilled}</td>
                </tr>
            `;
        });

        let totalFirstPct = total.all > 0 ? ((total.first_failed / total.all) * 100).toFixed(1) + "%" : "0%";
        let totalResolutionPct = total.all > 0 ? ((total.resolution_failed / total.all) * 100).toFixed(1) + "%" : "0%";
        let totalFulfilledPct = total.all > 0 ? ((total.fulfilled / total.all) * 100).toFixed(1) + "%" : "0%";

        table += `
            <tr style="font-weight:bold; background:#f5f5f5;">
                <td>Grand Total</td>
                <td><a href="#" class="grand-total-link" data-field="${groupField}">${total.all}</a></td>
                <td><a href="#" class="grand-first-failed-link" data-field="${groupField}">${total.first_failed}</a></td>
                <td>${totalFirstPct}</td>
                <td><a href="#" class="grand-resolution-failed-link" data-field="${groupField}">${total.resolution_failed}</a></td>
                <td>${totalResolutionPct}</td>
                <td><a href="#" class="grand-fulfilled-link" data-field="${groupField}">${total.fulfilled}</a></td>
                <td>${totalFulfilledPct}</td>
            </tr>
        `;

        table += "</tbody></table>";
        document.getElementById(targetId).innerHTML = table;

        // --- Add click handlers ---
        setTimeout(() => {
            // Total tickets
            document.querySelectorAll(`#${targetId} .ticket-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { [this.dataset.field]: this.dataset.value, status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });

            document.querySelectorAll(`#${targetId} .grand-total-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });

            // First response failed
            document.querySelectorAll(`#${targetId} .first-failed-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { [this.dataset.field]: this.dataset.value, agreement_status: "First Response Failed", status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });

            document.querySelectorAll(`#${targetId} .grand-first-failed-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { agreement_status: "First Response Failed", status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });

            // Resolution failed
            document.querySelectorAll(`#${targetId} .resolution-failed-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { [this.dataset.field]: this.dataset.value, agreement_status: "Resolution Failed", status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });

            document.querySelectorAll(`#${targetId} .grand-resolution-failed-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { agreement_status: "Resolution Failed", status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });

            // Fulfilled
            document.querySelectorAll(`#${targetId} .fulfilled-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { [this.dataset.field]: this.dataset.value, agreement_status: "Fulfilled", status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });

            document.querySelectorAll(`#${targetId} .grand-fulfilled-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let route_filters = { agreement_status: "Fulfilled", status: "Closed" };
                    addDateFilters(route_filters);
                    frappe.route_options = route_filters;
                    frappe.set_route("List", "HD Ticket");
                });
            });
        }, 50);
    }
};