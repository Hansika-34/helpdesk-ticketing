frappe.provide("frappe.pages");

frappe.pages["helpdesk-dashboard"].on_page_load = function (wrapper) {
    let page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Helpdesk Dashboard",
        single_column: true,
    });

    // ---- Filters Row ----
    const $filters = $(`
        <div class="filters-row">
            <!-- Date Range -->
            <div class="dropdown">
                <button class="btn btn-sm btn-outline dropdown-toggle" type="button" id="dateRangeDropdown" data-toggle="dropdown" aria-haspopup="true" aria-expanded="false">
                    Last 30 Days
                </button>
                <div class="dropdown-menu" aria-labelledby="dateRangeDropdown">
                    <a class="dropdown-item" data-range="today">Today</a>
                    <a class="dropdown-item" data-range="7">Last 7 Days</a>
                    <a class="dropdown-item" data-range="30">Last 30 Days</a>
                    <a class="dropdown-item" data-range="60">Last 60 Days</a>
                    <a class="dropdown-item" data-range="90">Last 90 Days</a>
                    <a class="dropdown-item" data-range="custom">Custom Range</a>
                </div>
            </div>
            <input type="date" id="from_date" class="form-control form-control-sm hidden">
            <input type="date" id="to_date" class="form-control form-control-sm hidden">

            <!-- Filters -->
            <select id="team_filter" class="form-control form-control-sm"><option value="">All Teams</option></select>
            <select id="agent_filter" class="form-control form-control-sm"><option value="">All Agents</option></select>
            <select id="organization_filter" class="form-control form-control-sm"><option value="">All Organizations</option></select>
            <select id="ticket_type_filter" class="form-control form-control-sm"><option value="">All Ticket Types</option></select>
            <select id="deployment_stage_filter" class="form-control form-control-sm hidden"><option value="">All Deployment Stages</option></select>
            <select id="account_manager_filter" class="form-control form-control-sm hidden"><option value="">All Account Managers</option></select>
            <select id="deployment_agent_filter" class="form-control form-control-sm hidden"><option value="">Deployed Engineer</option></select>
            <select id="status_filter" class="form-control form-control-sm" multiple size="5">
                <option value="">All Status</option>
                <option value="Open">Open</option>
                <option value="Activity">Activity</option>
                <option value="Pending with Customer">Pending with Customer</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
            </select>

            <!-- Buttons -->
            <button id="apply_filters" class="btn btn-sm btn-primary">Apply</button>
            <button id="print_dashboard" class="btn btn-sm btn-secondary">Download PDF</button>
            <button id="download_excel" class="btn btn-sm btn-secondary">Download Excel</button>
        </div>
    `).appendTo(page.body);

    const $dashboard = $('<div class="dashboard-sections"></div>').appendTo(page.body);

    // ---- Load external libraries before initializing Select2, Chart.js, html2pdf, ExcelJS ----
    frappe.require([
        "https://cdn.jsdelivr.net/npm/select2@4.1.0-rc.0/dist/js/select2.min.js",
        "https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js",
        "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js",
        "https://cdn.jsdelivr.net/npm/exceljs@4.3.0/dist/exceljs.min.js"
    ], function () {

        // ---- Initialize Select2 for Status ----
        $("#status_filter").select2({ placeholder: "Select Status", allowClear: true, width: "200px" });

        // ---- Your existing calls, team/agent population, deployment stage/account manager loading ----
        frappe.call({
            method: "frappe.client.get_list",
            args: { doctype: "HD Team", fields: ["name"], order_by: "name asc" },
            callback: function (r) {
                if (r.message) r.message.forEach(team => $("#team_filter").append(`<option value="${team.name}">${team.name}</option>`));
            }
        });

        frappe.call({
            method: "frappe.client.get_list",
            args: { doctype: "HD Organization", fields: ["name"], order_by: "name asc", limit_page_length: 0 },
            callback: function (r) {
                if (r.message) r.message.forEach(org => $("#organization_filter").append(`<option value="${org.name}">${org.name}</option>`));
            }
        });

        // ---- Populate Ticket Type filter ----
frappe.call({
    method: "frappe.client.get_list",
    args: { 
        doctype: "HD Ticket Type", 
        fields: ["name"], 
        order_by: "name asc" 
    },
    callback: function (r) {
        if (r.message) {
            r.message.forEach(type => {
                if (type.name) {
                    $("#ticket_type_filter").append(`<option value="${type.name}">${type.name}</option>`);
                }
            });
        }
    }
});
        
        $("#team_filter").on("change", function () {
            const team = $(this).val();
            $("#agent_filter").empty().append(`<option value="">All Agents</option>`);

            if (!team) {
                frappe.call({
                    method: "frappe.client.get_list",
                    args: { doctype: "User", fields: ["name"], order_by: "name asc", limit_page_length: 0 },
                    callback: function (r) {
                        if (r.message) r.message.forEach(agent => $("#agent_filter").append(`<option value="${agent.name}">${agent.name}</option>`));
                    }
                });
            } else {
                frappe.call({
                    method: "helpdesk.helpdesk.doctype.hd_team.hd_team.get_team_members",
                    args: { team },
                    callback: function (r) {
                        if (r.message) r.message.forEach(agent => $("#agent_filter").append(`<option value="${agent}">${agent}</option>`));
                    }
                });
            }

            if (team === "Project Management") {
                $("#deployment_stage_filter").removeClass("hidden");
                load_deployment_stages();
                $("#account_manager_filter").removeClass("hidden");
                load_account_managers();
                $("#deployment_agent_filter").removeClass("hidden");
                load_deployment_agent();
            } else {
                $("#deployment_stage_filter").addClass("hidden").val("");
                $("#account_manager_filter").addClass("hidden").val("");
                $("#deployment_agent_filter").addClass("hidden").val("");
            }
        });

        // ---- Your load_deployment_stages, load_account_managers, load_deployment_agent functions ----
        // ... (copy exactly your existing functions here, unchanged)

        // ---- Initialize date range dropdown, apply_filters, print_dashboard, download_excel, load_dashboard, render_chart ----
        // ... (copy all existing code here exactly as is, unchanged)
      // ---- Load Deployment Stages ----
    function load_deployment_stages() {
        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "HD Ticket",
                fields: ["custom_deployment_stage"],
                filters: [["custom_deployment_stage", "!=", ""]],
                group_by: "custom_deployment_stage",
                order_by: "custom_deployment_stage asc",
                limit_page_length: 0
            },
            callback: function (r) {
                if (r.message) {
                    $("#deployment_stage_filter").empty().append(`<option value="">All Deployment Stages</option>`);
                    [...new Set(r.message.map(d => d.custom_deployment_stage))].forEach(stage => {
                        $("#deployment_stage_filter").append(`<option value="${stage}">${stage}</option>`);
                    });
                }
            }
        });
    }

    // ---- Load Account Managers ----
    function load_account_managers() {
        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "HD Ticket",
                fields: ["custom_account_manager_name"],
                filters: [["custom_account_manager_name", "!=", ""]],
                group_by: "custom_account_manager_name",
                order_by: "custom_account_manager_name asc",
                limit_page_length: 0
            },
            callback: function (r) {
                if (r.message) {
                    $("#account_manager_filter").empty().append(`<option value="">All Account Managers</option>`);
                    [...new Set(r.message.map(d => d.custom_account_manager_name))].forEach(manager => {
                        if (manager) $("#account_manager_filter").append(`<option value="${manager}">${manager}</option>`);
                    });
                }
            }
        });
    }

 function load_deployment_agent() {
        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "HD Ticket",
                fields: ["custom_deployed_engineer"],
                filters: [["custom_deployed_engineer", "!=", ""]],
                group_by: "custom_deployed_engineer",
                order_by: "custom_deployed_engineer asc",
                limit_page_length: 0
            },
            callback: function (r) {
                if (r.message) {
                    $("#deployment_agent_filter").empty().append(`<option value="">Deployed Engineer</option>`);
                    [...new Set(r.message.map(d => d.custom_deployed_engineer))].forEach(agent => {
                        if (agent) $("#deployment_agent_filter").append(`<option value="${agent}">${agent}</option>`);
                    });
                }
            }
        });
    }

    // ---- Date Range Dropdown ----
    $(".dropdown-item").on("click", function () {
        const range = $(this).data("range");
        const today = frappe.datetime.get_today();
        let from_date, to_date = today;

        if (range === "today") {
            from_date = today;
            $("#dateRangeDropdown").text("Today");
        } else if (range !== "custom") {
            from_date = frappe.datetime.add_days(today, -parseInt(range));
            $("#dateRangeDropdown").text("Last " + range + " Days");
        } else {
            $("#from_date, #to_date").removeClass("hidden");
            return;
        }
        $("#from_date").val(from_date).addClass("hidden");
        $("#to_date").val(to_date).addClass("hidden");
    });

    // ---- Apply Filters ----
    $("#apply_filters").on("click", function () {
        const filters = {
            from_date: $("#from_date").val(),
            to_date: $("#to_date").val(),
            team: $("#team_filter").val(),
            agent: $("#agent_filter").val(),
            organization: $("#organization_filter").val(),
            ticket_type: $("#ticket_type_filter").val(),
            deployment_stage: $("#deployment_stage_filter").val(),
            account_manager: $("#account_manager_filter").val(),
            deployment_agent: $("#deployment_agent_filter").val(),
            status: $("#status_filter").val()
        };
        console.log(filters);
        load_dashboard(filters);
    });
  
    // ---- Print PDF ----
   
// ---- Print PDF ----
$("#print_dashboard").on("click", function () {
    const filters = {
        from_date: $("#from_date").val(),
        to_date: $("#to_date").val(),
        team: $("#team_filter").val(),
        agent: $("#agent_filter").val(),
        organization: $("#organization_filter").val(),
        ticket_type: $("#ticket_type_filter").val(),
        deployment_stage: $("#deployment_stage_filter").val(),
        account_manager: $("#account_manager_filter").val(),
        deployment_agent: $("#deployment_agent_filter").val()
    };

    const cardsData = $(".grid-5 .card").map(function () {
        return {
            title: $(this).find("h4").text(),
            value: $(this).find("h2").text(),
            suffix: ""
        };
    }).get();

    const chartsData = [
        { id: "chart_master_team" },
        { id: "chart_master_type" },
        { id: "chart_master_priority" },
        { id: "chart_master_sla" },
        { id: "chart_trend_0" },
    ];

    // ---- Fetch Deployment Stage Data if Project Management is selected ----
    let stageRows = "";
    if (filters.team === "Project Management") {
        frappe.call({
            method: "helpdesk.api.dashboard.get_project_pdf_data",
            args: { deployment_stage: filters.deployment_stage || "All" },
            callback: function (r_stage) {
                if (r_stage.message && Array.isArray(r_stage.message)) {
                    stageRows = r_stage.message.map(row => `
                        <tr>
                            <td>${row.stage || ""}</td>
                            <td>${row.count || 0}</td>
                            <td>${row.project || ""}</td>
                        </tr>
                    `).join("");
                }

                // ---- Fetch Account Manager Data ----
                let managerRows = "";
                frappe.call({
                    method: "helpdesk.api.dashboard.get_account_manager_pdf_data",
                    args: { account_manager: filters.account_manager || "All" },
                    callback: function (r_manager) {
                        if (r_manager.message && Array.isArray(r_manager.message)) {
                            managerRows = r_manager.message.map(row => `
                                <tr>
                                    <td>${row.account_manager || ""}</td>
                                    <td>${row.stages || ""}</td>
                                    <td>${row.count || 0}</td>
                                    <td>${row.project || ""}</td>
                                </tr>
                            `).join("");
                        }

                        // ---- Fetch Deployment Engineer Data ----
                        let engineerRows = "";
                        frappe.call({
                            method: "helpdesk.api.dashboard.get_deployed_engineer_pdf_data",
                            args: { deployed_engineer: filters.deployment_agent || "All" },
                            callback: function (r_engineer) {
                                if (r_engineer.message && Array.isArray(r_engineer.message)) {
                                    engineerRows = r_engineer.message.map(row => `
                                        <tr>
                                            <td>${row.deployed_engineer || ""}</td>
                                            <td>${row.stages || ""}</td>
                                            <td>${row.count || 0}</td>
                                            <td>${row.project || ""}</td>
                                        </tr>
                                    `).join("");
                                }

                                // ---- Final Report HTML ----
                                const reportHtml = generate_report_html(
                                    filters,
                                    cardsData,
                                    chartsData,
                                    stageRows,  // Only add stageRows if Project Management is selected
                                    managerRows,  // Only add managerRows if Project Management is selected
                                    engineerRows  // Only add engineerRows if Project Management is selected
                                );

                                html2pdf().set({
                                    margin: 0.5,
                                    filename: "Helpdesk_Dashboard.pdf",
                                    html2canvas: { scale: 2 },
                                    jsPDF: { unit: "in", format: "a4", orientation: "portrait" }
                                }).from(reportHtml).save();
                            }
                        });
                    }
                });
            }
        });
    } else {
        // If the team is not Project Management, just generate the basic summary PDF
        const reportHtml = generate_report_html(
            filters,
            cardsData,
            
        );

        html2pdf().set({
            margin: 0.5,
            filename: "Helpdesk_Dashboard.pdf",
            html2canvas: { scale: 2 },
            jsPDF: { unit: "in", format: "a4", orientation: "portrait" }
        }).from(reportHtml).save();
    }
});
    // ---- Excel Download ----  // ---- NEW ----
    $("#download_excel").on("click", async function () {
        const filters = {
            from_date: $("#from_date").val(),
            to_date: $("#to_date").val(),
            team: $("#team_filter").val(),
            agent: $("#agent_filter").val(),
            organization: $("#organization_filter").val(),
            ticket_type: $("#ticket_type_filter").val(),
            deployment_stage: $("#deployment_stage_filter").val(),
            account_manager: $("#account_manager_filter").val(),
            deployment_agent: $("#deployment_agent_filter").val()
        };

        // Collect Summary Cards
        const cardsData = $(".grid-5 .card").map(function () {
            return {
                title: $(this).find("h4").text(),
                value: $(this).find("h2").text()
            };
        }).get();

        // Create workbook
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Helpdesk Dashboard");

        // Title
        sheet.mergeCells("A1:C1");
        sheet.getCell("A1").value = "Helpdesk Dashboard";
        sheet.getCell("A1").font = { size: 16, bold: true };
        sheet.getCell("A1").alignment = { horizontal: "center" };

        // Filters Info
        let row = sheet.addRow([`Date Range: ${filters.from_date} to ${filters.to_date}`]);
        row.font = { bold: true };
        if (filters.team) sheet.addRow([`Team: ${filters.team}`]);
        if (filters.agent) sheet.addRow([`Agent: ${filters.agent}`]);
        if (filters.deployment_stage) sheet.addRow([`Deployment Stage: ${filters.deployment_stage}`]);
        if (filters.account_manager) sheet.addRow([`Account Manager: ${filters.account_manager}`]);
        if (filters.deployment_agent) sheet.addRow([`Deployment Eng: ${filters.deployment_agent}`]);
        sheet.addRow([]);

        // Summary Table
        sheet.addRow(["Metric", "Value"]).font = { bold: true };
        cardsData.forEach(c => {
            sheet.addRow([c.title, c.value]);
        });
        sheet.addRow([]);

        // If Project Management, fetch extra tables
        if (filters.team === "Project Management") {
            // Deployment Stages
            await frappe.call({
                method: "helpdesk.api.dashboard.get_project_pdf_data",
                args: { deployment_stage: filters.deployment_stage || "All" },
                callback: function (r_stage) {
                    if (r_stage.message?.length) {
                        sheet.addRow(["Deployment Stages"]).font = { bold: true };
                        sheet.addRow(["Stage", "Ticket Count", "BU Vertical"]).font = { bold: true };
                        r_stage.message.forEach(row => {
                            sheet.addRow([row.stage || "", row.count || 0, row.project || ""]);
                        });
                        sheet.addRow([]);
                    }
                }
            });

            // Account Managers
            await frappe.call({
                method: "helpdesk.api.dashboard.get_account_manager_pdf_data",
                args: { account_manager: filters.account_manager || "All" },
                callback: function (r_manager) {
                    if (r_manager.message?.length) {
                        sheet.addRow(["Account Managers"]).font = { bold: true };
                        sheet.addRow(["Account Manager", "Stage", "Ticket Count", "BU Vertical"]).font = { bold: true };
                        r_manager.message.forEach(row => {
                            sheet.addRow([row.account_manager || "", row.stages || "", row.count || 0, row.project || ""]);
                        });
                        sheet.addRow([]);
                    }
                }
            });

            // Deployment Engineers
            await frappe.call({
                method: "helpdesk.api.dashboard.get_deployed_engineer_pdf_data",
                args: { deployed_engineer: filters.deployment_agent || "All" },
                callback: function (r_engineer) {
                    if (r_engineer.message?.length) {
                        sheet.addRow(["Deployment Engineers"]).font = { bold: true };
                        sheet.addRow(["Engineer", "Stage", "Ticket Count", "BU Vertical"]).font = { bold: true };
                        r_engineer.message.forEach(row => {
                            sheet.addRow([row.deployed_engineer || "", row.stages || "", row.count || 0, row.project || ""]);
                        });
                        sheet.addRow([]);
                    }
                }
            });
        }

        // Auto-fit columns
        sheet.columns.forEach(col => {
            let maxLength = 0;
            col.eachCell({ includeEmpty: true }, cell => {
                maxLength = Math.max(maxLength, cell.value ? cell.value.toString().length : 0);
            });
            col.width = maxLength < 15 ? 15 : maxLength;
        });

        // Save File
        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "Helpdesk_Dashboard.xlsx";
        link.click();
    });

    // ---- Raw Report Download Integrated in Excel ----
$("#download_excel").on("click", async function () {
    const filters = {
        from_date: $("#from_date").val(),
        to_date: $("#to_date").val(),
        team: $("#team_filter").val(),
        agent: $("#agent_filter").val(),
        organization: $("#organization_filter").val(),
        ticket_type: $("#ticket_type_filter").val(),
        deployment_stage: $("#deployment_stage_filter").val(),
        account_manager: $("#account_manager_filter").val(),
        deployment_agent: $("#deployment_agent_filter").val(),
        status: $("#status_filter").val()
    };

    // Collect Summary Cards
    const cardsData = $(".grid-5 .card").map(function () {
        return {
            title: $(this).find("h4").text(),
            value: $(this).find("h2").text()
        };
    }).get();

    // Collect raw report data
    const rawReportData = await fetch_raw_report_data(filters);

    // Create workbook
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Helpdesk Dashboard");

    // Title
    sheet.mergeCells("A1:H1");
    sheet.getCell("A1").value = "Helpdesk Dashboard";
    sheet.getCell("A1").font = { size: 16, bold: true };
    sheet.getCell("A1").alignment = { horizontal: "center" };

    // Filters Info
    let row = sheet.addRow([`Date Range: ${filters.from_date} to ${filters.to_date}`]);
    row.font = { bold: true };
    if (filters.team) sheet.addRow([`Team: ${filters.team}`]);
    if (filters.agent) sheet.addRow([`Agent: ${filters.agent}`]);
    if (filters.deployment_stage) sheet.addRow([`Deployment Stage: ${filters.deployment_stage}`]);
    if (filters.account_manager) sheet.addRow([`Account Manager: ${filters.account_manager}`]);
    if (filters.deployment_agent) sheet.addRow([`Deployment Engineer: ${filters.deployment_agent}`]);
    sheet.addRow([]);

    // Summary Table
    sheet.addRow(["Metric", "Value"]).font = { bold: true };
    cardsData.forEach(c => {
        sheet.addRow([c.title, c.value]);
    });
    sheet.addRow([]);

    // === Conditional Columns ===
    let headers, includeExtraCols;
    if (filters.team === "Project Management") {
        headers = ["Ticket ID", "Subject", "Ticket Type", "Organization Name", "City", "State", "Region", "Deployed Engineer", "Created Date", "Account Manager", "Deployment Stage", "Notes"];
        includeExtraCols = true;
    } else {
        headers = ["Ticket ID", "Subject", "Ticket Type", "Assign To", "Organization Name", "Created Date", "SLA Status", "status", "Ticket Update"];
        includeExtraCols = false;
    }

    // Raw Report Table Header
    sheet.addRow(headers).font = { bold: true };

    // Raw Report Data
    rawReportData.forEach(row => {
        console.log(row);
    if (includeExtraCols) {
    // Ensure multiline data in notes field by adding newlines
    const rawNotes = row.notes ? row.notes.join(" ") : "";  // Join them if it's an array
    const formattedNotes = rawNotes.replace(/(\d{2}-\d{2}-\d{4})/g, '\n$1').trim(); // Replace date patterns with newline

    console.log("Formatted Notes:", formattedNotes);  // Check formatted output

    const newRow = sheet.addRow([
        row.ticket_id,
        row.ticket_type,
        row.subject,
        row.status,
        row.org_name,
        row.city,
        row.state,
        row.region,
        row.engineer,
        row.created_date,
        row.account_manager,
        row.deployment_stage,
        formattedNotes,  // Use formatted notes
    ]);

    const notesCell = newRow.getCell(13);
    // Apply wrapText + top alignment together
    notesCell.alignment = { wrapText: true, vertical: "top" };

    // Estimate height (15px per line)
    const notesHeight = formattedNotes.split("\n").length * 15;
    newRow.height = Math.max(newRow.height || 15, notesHeight);

} else {
    const newRow = sheet.addRow([
        row.ticket_id,
        row.ticket_type,
        row.subject,
        row.custom_assigned_to,
        row.org_name,
        row.created_date,
        row.agreement_status,
        row.status,
    ]);

    newRow.eachCell(cell => {
        cell.alignment = { wrapText: true, vertical: "top" };
    });

    // Auto-calculate height based on longest cell
    let maxLines = 1;
    newRow.eachCell(cell => {
        if (cell.value) {
            const lines = cell.value.toString().split("\n").length;
            if (lines > maxLines) maxLines = lines;
        }
    });
    newRow.height = maxLines * 15;
}

    });

    // Auto-fit columns after adding data
    sheet.columns.forEach(col => {
        let maxLength = 0;
        col.eachCell({ includeEmpty: true }, cell => {
            maxLength = Math.max(maxLength, cell.value ? cell.value.toString().length : 0);
        });
        col.width = maxLength < 15 ? 15 : maxLength;  // Adjust column width to fit the content
    });

    // Save File
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Helpdesk_Dashboard_And_Raw_Report.xlsx";
    link.click();
});

// ---- Fetch Raw Report Data ----
async function fetch_raw_report_data(filters) {
    const rawReportData = await frappe.call({
        method: "helpdesk.api.dashboard.get_raw_report_data",
        args: { filters }
    });
    return rawReportData.message || [];
}

    // existing code unchanged ?? ...
      const today = frappe.datetime.get_today();
    const last30 = frappe.datetime.add_days(today, -30);
    $("#from_date").val(last30);
    $("#to_date").val(today);
    load_dashboard({ from_date: last30, to_date: today });

    // ---- Load and Render Dashboard ----
    function load_dashboard(filters) {
        $dashboard.empty();

        // Number Cards
        frappe.call({
            method: "helpdesk.api.dashboard.get_dashboard_data",
            args: { dashboard_type: "number_card", filters },
            callback: function (r) {
                if (r.message) {
                    const $cards = $('<div class="grid-5"></div>');
                    r.message.forEach(card => {
                        $cards.append(`
                            <div class="card text-center">
                                <h2 class="text-2xl font-bold text-blue-600">${card.value} ${card.suffix || ""}</h2>
                                <h4 class="text-sm text-gray-500 mt-1">${card.title}</h4>
                                ${card.tooltip ? `<small class="text-gray-400">${card.tooltip}</small>` : ""}
                            </div>
                        `);
                    });
                    $dashboard.append($cards);
                }
            }
        });

        // Master Charts
        frappe.call({
            method: "helpdesk.api.dashboard.get_dashboard_data",
            args: { dashboard_type: "master", filters },
            callback: function (r) {
                if (r.message) {
                    const [team_chart, ticket_type_chart, priority_chart, sla_chart_data] = r.message;
                    const $chartGrid = $('<div class="grid-2"></div>').appendTo($dashboard);

                    const teamChartId = `chart_master_team`;
                    $chartGrid.append(`<div class="chart-card"><canvas id="${teamChartId}"></canvas></div>`);
                    render_chart(teamChartId, team_chart);

                    const typeChartId = `chart_master_type`;
                    $chartGrid.append(`<div class="chart-card"><canvas id="${typeChartId}"></canvas></div>`);
                    render_chart(typeChartId, ticket_type_chart);

                    const priorityChartId = `chart_master_priority`;
                    $chartGrid.append(`<div class="chart-card"><canvas id="${priorityChartId}"></canvas></div>`);
                    render_chart(priorityChartId, priority_chart);

                    if (sla_chart_data && Array.isArray(sla_chart_data.data)) {
                        const slaChartId = `chart_master_sla`;

                        // Append chart container
                        $chartGrid.append(`<div class="chart-card"><canvas id="${slaChartId}"></canvas></div>`);

                        // Prepare data for chart
                        const data = {
                            labels: sla_chart_data.data.map(d => d.status ? d.status.replace("SLA: ", "") : ""),  // Ensure status exists
                            datasets: [{
                                label: "Tickets Count",
                                data: sla_chart_data.data.map(d => d.count || 0), // Default to 0 if count is missing
                                backgroundColor: ["#3B82F6", "#22C55E", "#EF4444", "#F59E0B", "#8B5CF6"]
                            }]
                        };

                        // Create the chart
                        new Chart(document.getElementById(slaChartId).getContext("2d"), {
                            type: "bar",  // Change to "pie" if needed
                            data: data,
                            options: {
                                responsive: true,
                                plugins: {
                                    title: {
                                        display: true,
                                        text: "Tickets by SLA Status"
                                    }
                                }
                            }
                        });
                    } else {
                        console.error("sla_chart_data is not in the expected format or data is missing:", sla_chart_data);
                    }           

                }
            }
        });

        // Trend Charts
        frappe.call({
            method: "helpdesk.api.dashboard.get_dashboard_data",
            args: { dashboard_type: "trend", filters },
            callback: function (r) {
                if (r.message) {
                    const $chartGrid = $('<div class="grid-2"></div>').appendTo($dashboard);
                    r.message.forEach((chart, idx) => {
                        const chartId = `chart_trend_${idx}`;
                        $chartGrid.append(`<div class="chart-card"><canvas id="${chartId}"></canvas></div>`);
                        render_chart(chartId, chart);
                    });
                }
            }
        });
    }

    // ---- Render Chart Helper ----
function render_chart(canvasId, chartConfig) {
    const ctx = document.getElementById(canvasId)?.getContext("2d");
    if (!ctx) return;

    if (chartConfig.type === "pie") {
        new Chart(ctx, {
            type: "pie",
            data: {
                labels: chartConfig.data.map(d => d[chartConfig.categoryColumn]),
                datasets: [{
                    data: chartConfig.data.map(d => d[chartConfig.valueColumn]),
                    backgroundColor: ["#4F46E5", "#22C55E", "#EF4444", "#F59E0B", "#3B82F6"]
                }]
            },
            options: { responsive: true, plugins: { title: { display: true, text: chartConfig.title } } }
        });
    } else if (chartConfig.type === "axis") {
        console.log(chartConfig);
        new Chart(ctx, {
            type: "bar",
            data: {
                labels: chartConfig.data.map(d => d[chartConfig.xAxis.key]),  // Use the categoryColumn for the x-axis
                datasets: chartConfig.series.map(s => ({
                    label: s.name,
                    data: chartConfig.data.map(d => d[s.name]),
                    // Apply color for 'closed' separately from the 'type'
                    backgroundColor: s.name === "closed"
                        ? "#3fff3fff"  // Red for closed
                        : (s.name === "open" ? "#ff2121ff" : "#5454faff"), // Blue for open, Yellow for SLA_fulfilled
                    borderColor: "transparent",  // No border for bars
                    borderWidth: 0,  // No border width for bars
                    fill: true,  // Bar charts should be filled
                    stack: chartConfig.stacked ? true : false // Stack bars if stacked is true
                })),
            },
            options: {
                responsive: true,
                plugins: {
                    title: {
                        display: true,
                        text: chartConfig.title
                    }
                },
                scales: {
                    y: {
                        title: {
                            display: true,
                            text: chartConfig.yAxis.title || 'Tickets'
                        }
                    },
                    y2: {
                        title: {
                            display: true,
                            text: chartConfig.y2Axis.title || '% SLA'
                        },
                        min: chartConfig.y2Axis.yMin || 0,
                        max: chartConfig.y2Axis.yMax || 100
                    },
                    x: {
                        title: {
                            display: true,
                            text: chartConfig.xAxis.title || 'Date'
                        },
                        type: 'category',  // Use category scale for x-axis
                    }
                }
            }
        });
    }
}

    // ---- Report HTML Generator ----
    function generate_report_html(filters, cardsData, stageRows = "", managerRows = "", engineerRows = "") {
        
        const rows = cardsData.map(c => `
            <tr>
                <td>${c.title}</td>
                <td>${c.value}</td>
            </tr>
        `).join("");

        return `
            <div style="font-family: Arial, sans-serif; padding: 20px;">
                <h1 style="font-size:40px;text-align:center; margin-bottom:12px;">Helpdesk Dashboard</h1>
                <p><strong>Date Range:</strong> ${filters.from_date} to ${filters.to_date}</p>
                ${filters.team ? `<p><strong>Team:</strong> ${filters.team}</p>` : ""}
                ${filters.agent ? `<p><strong>Agent:</strong> ${filters.agent}</p>` : ""}
                ${filters.deployment_stage ? `<p><strong>Deployment Stage:</strong> ${filters.deployment_stage}</p>` : ""}
                ${filters.account_manager ? `<p><strong>Account Manager:</strong> ${filters.account_manager}</p>` : ""}
                ${filters.deployment_agent ? `<p><strong>Deployment Engineer:</strong> ${filters.deployment_agent}</p>` : ""}

                <h2>Summary</h2>
                <table border="1" cellspacing="0" cellpadding="6" width="100%" style="border-collapse:collapse; margin-bottom:20px;">
                    <thead><tr><th>Metric</th><th>Value</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>

                ${stageRows ? `
                <h2>Deployment Stages</h2>
                <table border="1" cellspacing="0" cellpadding="6" width="100%" style="border-collapse:collapse; margin-bottom:20px;">
                    <thead><tr><th>Stage</th><th>Ticket Count</th><th>BU Vertical</th></tr></thead>
                    <tbody>${stageRows}</tbody>
                </table>
                ` : ""}

                ${managerRows ? `
                <h2>Account Managers</h2>
                <table border="1" cellspacing="0" cellpadding="6" width="100%" style="border-collapse:collapse; margin-bottom:20px;">
                    <thead><tr><th>Account Manager</th><th>Stage</th><th>Ticket Count</th><th>BU Vertical</th></tr></thead>
                    <tbody>${managerRows}</tbody>
                </table>
                ` : ""}

                ${engineerRows ? `
                <h2>Deployment Engineer</h2>
                <table border="1" cellspacing="0" cellpadding="6" width="100%" style="border-collapse:collapse; margin-bottom:20px;">
                    <thead><tr><th>Deployed Engineer</th><th>Stage</th><th>Ticket Count</th><th>BU Vertical</th></tr></thead>
                    <tbody>${engineerRows}</tbody>
                </table>
                ` : ""}                 

                
            </div>
        `;
    }

    // ---- Custom CSS ----
    const style = document.createElement('style');
    style.innerHTML = `
        .filters-row {
            display: flex;
            flex-direction:row;
            flex-wrap: wrap;
            align-items: center;
            gap: 10px;
            margin-bottom: 20px;
            padding: 12px;
            background: #fff;
            border-radius: 6px;
            box-shadow: 0 2px 6px rgba(0,0,0,0.1);
        }
        .card, .chart-card {
            background: #fff;
            border-radius: 6px;
            padding: 16px;
            box-shadow: 0 2px 6px rgba(0,0,0,0.08);
            transition: all 0.2s;
        }
        .card:hover, .chart-card:hover {
            box-shadow: 0 6px 15px rgba(0,0,0,0.1);
        }
        .grid-2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
            margin-bottom: 20px;
        }
        .grid-5 {
            display: grid;
            grid-template-columns: repeat(5, 1fr);
            gap: 16px;
            margin-bottom: 20px;
        }
        .dashboard-sections canvas {
            max-height: 350px;
            width: 100%;
        }
    `;
    document.head.appendChild(style);
    }); // frappe.require
};