frappe.pages['timeline_tickets'].on_page_load = function (wrapper) {
    const EXCLUDE_CLOSED = true; // set false if you want counts to include Closed tickets

    let page = frappe.ui.make_app_page({
        parent: wrapper,
        title: 'Tickets Count',
        single_column: true
    });

    // Container (five tables now)
    $(page.body).append(`
        <div class="timeline-dashboard">
            <div id="tickets_table"></div>
            <hr>
            <div id="agentgroup_table"></div>
            <hr>
            <div id="priority_table"></div>
            <hr>
            <div id="response_failed_table"></div>
            <hr>
            <div id="resolution_failed_table"></div>
        </div>
    `);

    // Fetch tickets
    frappe.call({
        method: "frappe.client.get_list",
        args: {
            doctype: "HD Ticket",
            fields: [
                "name", "ticket_type", "agent_group", "priority",
                "creation", "status", "agreement_status", "resolution_by"
            ],
            order_by: "creation desc",
            limit_page_length: 500000
        },
        callback: function (r) {
            if (r.message) {
                renderSummary(r.message, "ticket_type", "tickets_table", "Ticket Type");
                renderSummary(r.message, "agent_group", "agentgroup_table", "Agent Group");
                renderSummary(r.message, "priority", "priority_table", "Priority");
                renderResponseFailedSummary(r.message, "response_failed_table", "First Response Failed Tickets");
                renderResolutionFailedSummary(r.message, "resolution_failed_table", "Resolution Failed Tickets");
            }
        }
    });

    // ---------- Helpers ----------
    function pad(n) { return String(n).padStart(2, "0"); }

    function formatLocalDateTime(dt) {
        return (
            dt.getFullYear() + "-" +
            pad(dt.getMonth() + 1) + "-" +
            pad(dt.getDate()) + " " +
            pad(dt.getHours()) + ":" +
            pad(dt.getMinutes()) + ":" +
            pad(dt.getSeconds())
        );
    }

    function parseLocalDateTime(s) {
        if (!s) return new Date(NaN);
        return new Date(s);
    }

    // ---------- Summary (ticket_type / agent_group / priority) ----------
    function renderSummary(tickets, groupField, targetId, headingLabel) {
        let now = new Date();
        const MS_HR = 1000 * 60 * 60;

        let summary = {};
        let totals = { "4": 0, "8": 0, "12": 0, "24": 0, "48": 0, "total": 0 };

        tickets.forEach(ticket => {
            if (EXCLUDE_CLOSED && ticket.status === "Closed") return;

            let created = parseLocalDateTime(ticket.creation);
            if (isNaN(created)) return;
            if (created > now) return;

            let diffHrs = Math.floor((now - created) / MS_HR);
            let group = ticket[groupField] || "Unassigned";

            if (!summary[group]) {
                summary[group] = { "4": 0, "8": 0, "12": 0, "24": 0, "48": 0, "total": 0 };
            }

            if (diffHrs >= 4) { summary[group]["4"]++; totals["4"]++; }
            if (diffHrs >= 8) { summary[group]["8"]++; totals["8"]++; }
            if (diffHrs >= 12) { summary[group]["12"]++; totals["12"]++; }
            if (diffHrs >= 24) { summary[group]["24"]++; totals["24"]++; }
            if (diffHrs >= 48) { summary[group]["48"]++; totals["48"]++; }

            summary[group]["total"]++;
            totals["total"]++;
        });

        // build table
        let table = `
            <h4>${headingLabel} Wise Summary</h4>
            <table class="table table-bordered">
                <thead>
                    <tr>
                        <th>${headingLabel}</th>
                        <th>> 4 Hours</th>
                        <th>> 8 Hours</th>
                        <th>> 12 Hours</th>
                        <th>> 24 Hours</th>
                        <th>> 48 Hours</th>
                        <th>Total Tickets</th>
                    </tr>
                </thead>
                <tbody>
        `;

        Object.keys(summary).forEach(group => {
            let row = { ...summary[group] };

            ["4", "8", "12", "24", "48"].forEach(bucket => {
                if (row[bucket] > 0) {
                    let cutoffDate = new Date(now.getTime() - (parseInt(bucket, 10) * MS_HR));
                    let cutoffStrLocal = formatLocalDateTime(cutoffDate);
                    row[bucket] = `
                        <a href="#" class="ticket-link"
                            data-field="${groupField}"
                            data-value="${group}"
                            data-cutoff="${cutoffStrLocal}"
                            data-bucket="${bucket}">
                            ${summary[group][bucket]}
                        </a>
                    `;
                }
            });

            if (row.total > 0) {
                row.total = `
                    <a href="#" class="ticket-link-total"
                        data-field="${groupField}"
                        data-value="${group}">
                        ${summary[group]["total"]}
                    </a>
                `;
            }

            table += `
                <tr>
                    <td>${group}</td>
                    <td>${row["4"]}</td>
                    <td>${row["8"]}</td>
                    <td>${row["12"]}</td>
                    <td>${row["24"]}</td>
                    <td>${row["48"]}</td>
                    <td><b>${row["total"]}</b></td>
                </tr>
            `;
        });

        // grand totals
        function grandCell(value, bucket) {
            if (!value) return value;
            if (bucket === "total") {
                return `<a href="#" class="grand-total-link" data-target="${groupField}">${value}</a>`;
            } else {
                let cutoffDate = new Date(now.getTime() - (parseInt(bucket, 10) * MS_HR));
                let cutoffStrLocal = formatLocalDateTime(cutoffDate);
                return `
                    <a href="#" class="grand-bucket-link"
                        data-bucket="${bucket}"
                        data-cutoff="${cutoffStrLocal}">
                        ${value}
                    </a>
                `;
            }
        }

        table += `
            <tr style="font-weight:bold; background:#f5f5f5;">
                <td>Grand Total</td>
                <td>${grandCell(totals["4"], "4")}</td>
                <td>${grandCell(totals["8"], "8")}</td>
                <td>${grandCell(totals["12"], "12")}</td>
                <td>${grandCell(totals["24"], "24")}</td>
                <td>${grandCell(totals["48"], "48")}</td>
                <td>${grandCell(totals["total"], "total")}</td>
            </tr>
        `;

        table += "</tbody></table>";
        document.getElementById(targetId).innerHTML = table;

        // click handlers
        setTimeout(() => {
            document.querySelectorAll(`#${targetId} .ticket-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let field = this.dataset.field;
                    let value = this.dataset.value;
                    let cutoff = this.dataset.cutoff;
                    let filters = {};
                    if (EXCLUDE_CLOSED) filters.status = ["!=", "Closed"];
                    filters[field] = value;
                    filters.creation = ["<=", cutoff];
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });

            document.querySelectorAll(`#${targetId} .ticket-link-total`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let field = this.dataset.field;
                    let value = this.dataset.value;
                    let filters = {};
                    if (EXCLUDE_CLOSED) filters.status = ["!=", "Closed"];
                    filters[field] = value;
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });

            document.querySelectorAll(`#${targetId} .grand-bucket-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let cutoff = this.dataset.cutoff;
                    let filters = {};
                    if (EXCLUDE_CLOSED) filters.status = ["!=", "Closed"];
                    filters.creation = ["<=", cutoff];
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });

            document.querySelectorAll(`#${targetId} .grand-total-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let filters = {};
                    if (EXCLUDE_CLOSED) filters.status = ["!=", "Closed"];
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });
        }, 50);
    }

    // ---------- First Response Failed ----------
    function renderResponseFailedSummary(tickets, targetId, headingLabel) {
        let summary = {};
        let total = 0;

        tickets.forEach(ticket => {
            if (["Closed", "Paused"].includes(ticket.status)) return;
            if (ticket.agreement_status !== "First Response Failed") return;

            let group = ticket.agent_group || "Unassigned";
            if (!summary[group]) summary[group] = 0;
            summary[group]++;
            total++;
        });

        let table = `
            <h4>${headingLabel}</h4>
            <table class="table table-bordered">
                <thead>
                    <tr>
                        <th>Agent Group</th>
                        <th>Failed Responses</th>
                    </tr>
                </thead>
                <tbody>
        `;

        Object.keys(summary).forEach(group => {
            table += `
                <tr>
                    <td>${group}</td>
                    <td><a href="#" class="failed-link" data-group="${group}">${summary[group]}</a></td>
                </tr>
            `;
        });

        table += `
            <tr style="font-weight:bold; background:#f5f5f5;">
                <td>Total</td>
                <td><a href="#" class="failed-total-link">${total}</a></td>
            </tr>
        `;

        table += "</tbody></table>";
        document.getElementById(targetId).innerHTML = table;

        setTimeout(() => {
            document.querySelectorAll(`#${targetId} .failed-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let group = this.dataset.group;
                    let filters = { agreement_status: "First Response Failed" };
                    filters.status = ["not in", ["Closed", "Paused"]];
                    filters.agent_group = group;
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });

            document.querySelectorAll(`#${targetId} .failed-total-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let filters = { agreement_status: "First Response Failed" };
                    filters.status = ["not in", ["Closed", "Paused"]];
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });
        }, 50);
    }

    // ---------- Resolution Failed ----------
    function renderResolutionFailedSummary(tickets, targetId, headingLabel) {
        let summary = {};
        let total = 0;
        let now = new Date();

        tickets.forEach(ticket => {
            // Only consider Open
            if (ticket.status !== "Open") return;

            // Exclude specific SLA statuses
            if (["Paused", "Failed", "First Response Failed", "Fulfilled"].includes(ticket.agreement_status)) return;

            let resolutionBy = parseLocalDateTime(ticket.resolution_by);
            if (!resolutionBy || isNaN(resolutionBy)) return;

            if (now > resolutionBy) { // SLA missed
                let group = ticket.agent_group || "Unassigned";
                if (!summary[group]) summary[group] = 0;
                summary[group]++;
                total++;
            }
        });

        let table = `
            <h4>${headingLabel} (Open Tickets Only)</h4>
            <table class="table table-bordered">
                <thead>
                    <tr>
                        <th>Agent Group</th>
                        <th>Failed Resolutions</th>
                    </tr>
                </thead>
                <tbody>
        `;

        Object.keys(summary).forEach(group => {
            table += `
                <tr>
                    <td>${group}</td>
                    <td><a href="#" class="resolution-failed-link" data-group="${group}">${summary[group]}</a></td>
                </tr>
            `;
        });

        table += `
            <tr style="font-weight:bold; background:#f5f5f5;">
                <td>Total</td>
                <td><a href="#" class="resolution-failed-total-link">${total}</a></td>
            </tr>
        `;

        table += "</tbody></table>";
        document.getElementById(targetId).innerHTML = table;

        setTimeout(() => {
            document.querySelectorAll(`#${targetId} .resolution-failed-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let group = this.dataset.group;
                    let filters = {
                        status: "Open",
                        agent_group: group,
                        agreement_status: ["not in", ["Paused", "Failed", "First Response Failed", "Fulfilled"]],
                        resolution_by: ["<", frappe.datetime.now_datetime()]
                    };
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });

            document.querySelectorAll(`#${targetId} .resolution-failed-total-link`).forEach(el => {
                el.addEventListener("click", function (e) {
                    e.preventDefault();
                    let filters = {
                        status: "Open",
                        agreement_status: ["not in", ["Paused", "Failed", "First Response Failed", "Fulfilled"]],
                        resolution_by: ["<", frappe.datetime.now_datetime()]
                    };
                    frappe.set_route("List", "HD Ticket", filters);
                });
            });
        }, 50);
    }
};
