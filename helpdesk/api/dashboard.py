import frappe
from frappe import _
import json
import re
from helpdesk.utils import agent_only
from frappe.utils import now_datetime

def time_diff_in_minutes(later, earlier):
    """Return difference in minutes between two datetime values"""
    if not later or not earlier:
        return 0
    return (later - earlier).total_seconds() / 60

@frappe.whitelist()
@agent_only
def get_dashboard_data(dashboard_type, filters=None):
    """
    Get dashboard data based on the type and date range.
    """
    if isinstance(filters, str):
        try:
            filters = json.loads(filters)
        except Exception:
            filters = {}
    elif filters is None:
        filters = {}

    user = frappe.session.user
    is_manager = "Agent Manager" in frappe.get_roles(user)

    if not is_manager and (filters.get("agent") and filters.get("agent") != user):
        frappe.throw(
            _("You are not allowed to view this dashboard data."),
            frappe.PermissionError,
        )
        return

    from_date = filters.get("from_date") if filters else None
    to_date = filters.get("to_date") if filters else None
    team = filters.get("team") if filters else None
    agent = filters.get("agent") if filters else None

    if agent == "@me":
        agent = frappe.session.user

    if not from_date:
        from_date = frappe.utils.add_days(frappe.utils.nowdate(), -30)
    if not to_date:
        to_date = frappe.utils.nowdate()

    _filters = frappe._dict(
        from_date=from_date,
        to_date=to_date,
        team=team,
        agent=agent,
    )
    conds = ""
    if _filters.team:
        conds += f" AND agent_group='{_filters.team}'"

    if _filters.agent:
        conds += f" AND JSON_SEARCH(_assign, 'one', '{_filters.agent}') IS NOT NULL"
    
    if _filters.deployment_stage:
        conds += f" AND custom_deployment_stage='{_filters.deployment_stage}'"  # ✅ NEW
    
    if dashboard_type == "number_card":
        return get_number_card_data(from_date, to_date, conds)
    elif dashboard_type == "master":
        return get_master_dashboard_data(
            from_date, to_date, _filters.team, _filters.agent
        )
    elif dashboard_type == "trend":
        return get_trend_data(from_date, to_date, conds)


def get_number_card_data(from_date, to_date, conds=""):
    """
    Get number card data for the dashboard.
    """
    ticket_chart_data = get_ticket_count(from_date, to_date, conds)
    closed_ticket_data = get_closed_ticket_count(from_date, to_date, conds)  # ✅ NEW
    requested_tickets = get_requested_by_count(from_date, to_date, conds + " AND status='Closed'")
    sla_fulfilled_count = get_sla_fulfilled_count(from_date, to_date, conds)
    avg_first_response_time = get_avg_first_response_time(from_date, to_date, conds)
    avg_resolution_time = get_avg_resolution_time(from_date, to_date, conds)
    sla_status_cards = get_sla_count_by_status(from_date, to_date, conds)
    response_rating = get_response_rating(from_date, to_date, conds)
    resolution_rating = get_resolution_rating(from_date, to_date, conds + " AND status='Closed'")

    return [
        ticket_chart_data,
        closed_ticket_data,   # ✅ include new card
        sla_fulfilled_count,
        avg_first_response_time,
        avg_resolution_time,
        response_rating,
        resolution_rating,
        requested_tickets,
    ] + sla_status_cards

# ✅ NEW CARD: Closed Tickets
def get_closed_ticket_count(from_date, to_date, conds=""):
    diff = frappe.utils.date_diff(to_date, from_date)
    if diff == 0:
        diff = 1

    result = frappe.db.sql(
        f"""
        SELECT
            COUNT(CASE
                WHEN status='Closed' AND creation >= %(from_date)s 
                     AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
                     {conds}
                THEN name END) as current_closed,
            COUNT(CASE
                WHEN status='Closed' AND creation >= %(prev_from_date)s 
                     AND creation < %(from_date)s
                     {conds}
                THEN name END) as prev_closed
        FROM `tabHD Ticket`
        """,
        {
            "from_date": from_date,
            "to_date": to_date,
            "prev_from_date": frappe.utils.add_days(from_date, -diff),
        },
        as_dict=True,
    )

    current = result[0].current_closed or 0
    prev = result[0].prev_closed or 0
    delta = ((current - prev) / prev * 100) if prev else 0

    return {
        "title": "Closed Tickets",
        "value": current,
        "delta": delta,
        "deltaSuffix": "%",
        "tooltip": "Total number of Closed tickets",
    }

def get_sla_count_by_status(from_date, to_date, conds=""):
    """
    Get SLA ticket counts grouped by agreement_status
    """
    result = frappe.db.sql(
        f"""
        SELECT 
            agreement_status, COUNT(name) as count
        FROM `tabHD Ticket`
        WHERE creation >= %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
        {conds}
        GROUP BY agreement_status
    """,
        {"from_date": from_date, "to_date": to_date},
        as_dict=1,
    )

    cards = []
    for row in result:
        cards.append({
            "title": f"SLA: {row.agreement_status}",
            "value": row.count,
            "tooltip": f"Tickets with SLA status '{row.agreement_status}'"
        })

    return cards

def get_requested_by_count(from_date, to_date, conds=""):
    """
    Get ticket count where custom_requested_by is filled (dashboard friendly).
    """
    diff = frappe.utils.date_diff(to_date, from_date)
    if diff == 0:
        diff = 1

    result = frappe.db.sql(
        f"""
        SELECT
            COUNT(CASE
                WHEN creation >= %(from_date)s 
                     AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
                     AND TRIM(IFNULL(custom_requested_by, '')) <> ''
                     {conds}
                THEN name ELSE NULL END
            ) as current_month_tickets,

            COUNT(CASE
                WHEN creation >= %(prev_from_date)s 
                     AND creation < %(from_date)s
                     AND TRIM(IFNULL(custom_requested_by, '')) <> ''
                     {conds}
                THEN name ELSE NULL END
            ) as prev_month_tickets
        FROM `tabHD Ticket`
        """,
        {
            "from_date": from_date,
            "to_date": to_date,
            "prev_from_date": frappe.utils.add_days(from_date, -diff),
        },
        as_dict=True,
    )

    if not result:
        return {
            "title": "External Tickets",
            "value": 0,
            "delta": 0,
            "deltaSuffix": "%",
            "negativeIsBetter": False,
            "tooltip": "Tickets where Requested By is filled",
        }

    current = result[0].current_month_tickets or 0
    prev = result[0].prev_month_tickets or 0
    delta = ( (current - prev) / prev * 100 ) if prev else 0

    return {
        "title": "External Tickets",
        "value": current,
        "delta": delta,
        "deltaSuffix": "%",
        "negativeIsBetter": False,
        "tooltip": "Tickets where Requested By is filled",
    }

# ------------------- New KRA functions -------------------

def get_response_rating(from_date, to_date, conds=""):
    """
    Response Rating: % of tickets where SLA (first response) was met,
    restricted to tickets where the given agent is the first responder.
    """
    diff = frappe.utils.date_diff(to_date, from_date) or 1

    # Fix replacement: turn JSON_SEARCH into simple equality
    if "JSON_SEARCH(_assign" in conds:
        # Extract the agent email from the condition
        agent = conds.split("'")[-2]  # e.g. 'agent@example.com'
        conds = f" AND custom_first_responded_by = '{agent}'"

    # Current period
    result = frappe.db.sql(f"""
        SELECT
            COUNT(*) as total_tickets,
            COUNT(CASE WHEN custom_first_responded_by IS NOT NULL
                       AND agreement_status NOT IN ('First Response Failed', 'Failed')
                       THEN name END) as sla_met
        FROM `tabHD Ticket`
        WHERE creation >= %(from_date)s 
          AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
          {conds}
    """, {"from_date": from_date, "to_date": to_date}, as_dict=1)

    total = result[0].total_tickets or 0
    sla_met = result[0].sla_met or 0
    percent = round((sla_met / total) * 100, 2) if total else 0
    score = calculate_score(percent)

    # Previous period (for delta)
    prev_result = frappe.db.sql(f"""
        SELECT
            COUNT(*) as total_tickets,
            COUNT(CASE WHEN custom_first_responded_by IS NOT NULL
                       AND agreement_status NOT IN ('First Response Failed', 'Failed')
                       THEN name END) as sla_met
        FROM `tabHD Ticket`
        WHERE creation >= %(prev_from_date)s
          AND creation < %(from_date)s
          {conds}
    """, {
        "prev_from_date": frappe.utils.add_days(from_date, -diff),
        "from_date": from_date
    }, as_dict=1)

    prev_total = prev_result[0].total_tickets or 0
    prev_sla_met = prev_result[0].sla_met or 0
    prev_percent = round((prev_sla_met / prev_total) * 100, 2) if prev_total else 0

    return {
        "title": "Response Rating",
        "value": score,
        "delta": percent - prev_percent,
        "deltaSuffix": "%",
        "tooltip": f"{sla_met} of {total} tickets met SLA Response ({round(percent, 2)}%)",
    }

def get_resolution_rating(from_date, to_date, conds=""):
    """
    Resolution Rating: % of tickets where SLA (resolution) was met,
    restricted to the agent who actually closed the ticket.
    """
    diff = frappe.utils.date_diff(to_date, from_date) or 1

    # Replace only JSON_SEARCH part, keep other filters intact
    if "JSON_SEARCH(_assign" in conds:
        conds = re.sub(
            r"JSON_SEARCH\(_assign, 'one', '([^']+)'\) IS NOT NULL",
            r"custom_closed_by = '\1'",
            conds
        )

    # Current period
    result = frappe.db.sql(f"""
        SELECT
            COUNT(*) as total_tickets,
            COUNT(CASE WHEN agreement_status NOT IN ('Resolution Failed', 'Failed')
                       THEN name END) as sla_met
        FROM `tabHD Ticket`
        WHERE custom_closed_by IS NOT NULL
          AND creation >= %(from_date)s 
          AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
          {conds}
    """, {"from_date": from_date, "to_date": to_date}, as_dict=1)

    total = result[0].total_tickets or 0
    sla_met = result[0].sla_met or 0
    percent = round((sla_met / total) * 100, 2) if total else 0
    score = calculate_score(percent)

    # Previous period
    prev_result = frappe.db.sql(f"""
        SELECT
            COUNT(*) as total_tickets,
            COUNT(CASE WHEN agreement_status NOT IN ('Resolution Failed', 'Failed')
                       THEN name END) as sla_met
        FROM `tabHD Ticket`
        WHERE custom_closed_by IS NOT NULL
          AND creation >= %(prev_from_date)s
          AND creation < %(from_date)s
          {conds}
    """, {"prev_from_date": frappe.utils.add_days(from_date, -diff),
          "from_date": from_date}, as_dict=1)

    prev_total = prev_result[0].total_tickets or 0
    prev_sla_met = prev_result[0].sla_met or 0
    prev_percent = round((prev_sla_met / prev_total) * 100, 2) if prev_total else 0

    return {
        "title": "Resolution Rating",
        "value": score,
        "delta": percent - prev_percent,
        "deltaSuffix": "%",
        "tooltip": f"{sla_met} of {total} tickets met SLA Resolution Percent {round(percent, 2)}",
    }

def calculate_score(percent):
    """
    Convert % into score based on KRA rules
    """
    if percent > 95:
        return 5
    elif percent > 90:
        return 4
    elif percent > 85:
        return 3
    elif percent > 80:
        return 2
    elif percent > 70:
        return 1
    else:
        return 0

# ---------------- Existing helper functions (unchanged) -----------------
# get_ticket_count, get_sla_fulfilled_count, get_avg_first_response_time,
# get_avg_resolution_time, get_avg_feedback_score, get_master_dashboard_data,
# get_team_chart_data, get_ticket_type_chart_data, get_ticket_priority_chart_data,
# get_ticket_channel_chart_data, get_trend_data, get_ticket_trend_data,
# get_feedback_trend_data, get_pie_chart_config, get_bar_chart_config,
# get_conditions_from_filters, get_avg_tickets_per_day


def get_ticket_count(from_date, to_date, conds="", return_result=False):
    """
    Get ticket data for the dashboard.
    """
    diff = frappe.utils.date_diff(to_date, from_date)
    if diff == 0:
        diff = 1

    result = frappe.db.sql(
        f"""
		SELECT
            COUNT(CASE
                WHEN creation >= %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
                {conds}
                THEN name
                ELSE NULL
            END) as current_month_tickets,

            COUNT(CASE
                WHEN creation >= %(prev_from_date)s AND creation < %(from_date)s 
                {conds}
                THEN name
                ELSE NULL
            END) as prev_month_tickets
		FROM `tabHD Ticket`
    """,
        {
            "from_date": from_date,
            "to_date": to_date,
            "prev_from_date": frappe.utils.add_days(from_date, -diff),
        },
        as_dict=1,
    )

    if return_result:
        return result

    current_month_tickets = result[0].current_month_tickets or 0
    prev_month_tickets = result[0].prev_month_tickets or 0

    delta_in_percentage = (
        (current_month_tickets - prev_month_tickets) / prev_month_tickets * 100
        if prev_month_tickets
        else 0
    )

    return {
        "title": "Tickets",
        "value": current_month_tickets,
        "delta": delta_in_percentage,
        "deltaSuffix": "%",
        "negativeIsBetter": True,
        "tooltip": "Total number of tickets created",
    }


def get_sla_fulfilled_count(from_date, to_date, conds=""):
    """
    Get the percent of SLA tickets fulfilled for the dashboard.
    """
    diff = frappe.utils.date_diff(to_date, from_date)
    if diff == 0:
        diff = 1

    result = frappe.db.sql(
        f"""
        SELECT 
            COUNT(CASE 
                WHEN creation >= %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY) AND agreement_status = 'Fulfilled'
                {conds}
                THEN name
                ELSE NULL
            END) as current_month_fulfilled,
            COUNT(CASE 
                WHEN creation >= %(prev_from_date)s AND creation < %(from_date)s AND agreement_status = 'Fulfilled'
                {conds}
                THEN name 
                ELSE NULL
            END) as prev_month_fulfilled
        FROM `tabHD Ticket`
    """,
        {
            "from_date": from_date,
            "to_date": to_date,
            "prev_from_date": frappe.utils.add_days(from_date, -diff),
        },
        as_dict=1,
    )

    current_month_fulfilled = result[0].current_month_fulfilled or 0
    prev_month_fulfilled = result[0].prev_month_fulfilled or 0

    # Only these tickets should be counted
    conds += " AND status in ('Resolved', 'Closed')"

    ticket_count = (
        get_ticket_count(from_date, to_date, conds, True)[0] if len(result) > 0 else 1
    )

    current_month_fulfilled_percentage = (
        current_month_fulfilled / ticket_count.current_month_tickets * 100
        if ticket_count.current_month_tickets
        else 0
    )
    prev_month_fulfilled_percentage = (
        prev_month_fulfilled / ticket_count.prev_month_tickets * 100
        if ticket_count.prev_month_tickets
        else 0
    )
    delta_in_percentage = (
        current_month_fulfilled_percentage - prev_month_fulfilled_percentage
    )
    return {
        "title": "% SLA Fulfilled",
        "value": round(current_month_fulfilled_percentage, 2),
        "suffix": "%",
        "delta": round(delta_in_percentage,2),
        "deltaSuffix": "%",
        "tooltip": "% of tickets created that were resolved within SLA",
    }


def get_avg_first_response_time(from_date, to_date, conds=""):
    """
    first_response_time is the time taken to first respond to a ticket.
    Get average first response time for the dashboard.
    """
    diff = frappe.utils.date_diff(to_date, from_date)
    if diff == 0:
        diff = 1

    result = frappe.db.sql(
        f"""
        SELECT 
            AVG(CASE 
                WHEN creation >= %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY) AND first_responded_on IS NOT NULL
                {conds}
                THEN TIMESTAMPDIFF(SECOND, creation, first_responded_on)
                ELSE NULL
            END) as current_month_avg,
            AVG(CASE 
                When creation >= %(prev_from_date)s AND creation < %(from_date)s AND first_responded_on IS NOT NULL
                {conds}
                THEN TIMESTAMPDIFF(SECOND, creation, first_responded_on)
                ELSE NULL
            END) as prev_month_avg
        FROM `tabHD Ticket`
    """,
        {
            "from_date": from_date,
            "to_date": to_date,
            "prev_from_date": frappe.utils.add_days(from_date, -diff),
        },
        as_dict=1,
    )
    seconds_to_hours = 3600
    current_month_avg = (
        result[0].current_month_avg / seconds_to_hours
        if result[0].current_month_avg
        else 0
    )
    prev_month_avg = (
        result[0].prev_month_avg / seconds_to_hours if result[0].prev_month_avg else 0
    )

    delta = current_month_avg - prev_month_avg if prev_month_avg else 0

    return {
        "title": "Avg. First Response",
        "value": round(current_month_avg,2),
        "suffix": " hrs",
        "delta": round(delta,2),
        "deltaSuffix": " hrs",
        "negativeIsBetter": True,
        "tooltip": "Avg. time taken to first respond to a ticket",
    }


def get_avg_resolution_time(from_date, to_date, conds=""):
    """
    Get average resolution time for the dashboard.
    """
    diff = frappe.utils.date_diff(to_date, from_date)
    if diff == 0:
        diff = 1

    result = frappe.db.sql(
        f"""
        SELECT 
            AVG(CASE 
                WHEN status in ('Resolved', 'Closed') AND creation >= %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
                {conds}
                THEN TIMESTAMPDIFF(DAY, creation, resolution_date)
                ELSE NULL
            END) as current_month_avg,
            AVG(CASE 
                When status in ('Resolved', 'Closed') AND creation >= %(prev_from_date)s AND creation < %(from_date)s
                {conds}
                THEN TIMESTAMPDIFF(DAY, creation, resolution_date)
                ELSE NULL
            END) as prev_month_avg
        FROM `tabHD Ticket`
    """,
        {
            "from_date": from_date,
            "to_date": to_date,
            "prev_from_date": frappe.utils.add_days(from_date, -diff),
        },
        as_dict=1,
    )
    current_month_avg = result[0].current_month_avg or 0
    prev_month_avg = result[0].prev_month_avg or 0

    delta = current_month_avg - prev_month_avg if prev_month_avg else 0
    return {
        "title": "Avg. Resolution",
        "value": round(current_month_avg,2),
        "suffix": " days",
        "delta": round(delta,2),
        "deltaSuffix": " days",
        "negativeIsBetter": True,
        "tooltip": "Avg. time taken to resolve a ticket",
    }


def get_avg_feedback_score(from_date, to_date, conds=""):
    """
    Get average feedback score for the dashboard.
    """
    diff = frappe.utils.date_diff(to_date, from_date)
    if diff == 0:
        diff = 1

    result = frappe.db.sql(
        f"""
        SELECT 
            AVG(CASE 
                WHEN creation >= %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY) AND feedback_rating > 0
                {conds}
                THEN feedback_rating 
                ELSE NULL
            END) as current_month_avg,
            AVG(CASE 
                WHEN creation >= %(prev_from_date)s AND creation < %(from_date)s AND feedback_rating > 0 
                {conds}
                THEN feedback_rating 
                ELSE NULL
            END) as prev_month_avg
        FROM `tabHD Ticket`
    """,
        {
            "from_date": from_date,
            "to_date": to_date,
            "prev_from_date": frappe.utils.add_days(from_date, -diff),
        },
        as_dict=1,
    )

    current_month_avg = result[0].current_month_avg or 0
    prev_month_avg = result[0].prev_month_avg or 0

    delta = current_month_avg - prev_month_avg

    return {
        "title": "Avg. Feedback Rating",
        "value": round((current_month_avg * 5),2),
        "suffix": "/5",
        "delta": round((delta * 5),2),
        "deltaSuffix": " stars",
        "tooltip": "Avg. feedback rating for the tickets resolved",
    }


def get_master_dashboard_data(from_date, to_date, team=None, agent=None):
    filters = {
        "creation": ["between", [from_date, to_date]],
    }
    if team:
        filters["agent_group"] = team
    if agent:
        filters["_assign"] = ["like", f"%{agent}%"]
    team_data = get_team_chart_data(from_date, to_date, filters)
    ticket_type_data = get_ticket_type_chart_data(from_date, to_date, filters)
    ticket_priority_data = get_ticket_priority_chart_data(from_date, to_date, filters)
    sla_chart_data = get_sla_chart_data(from_date, to_date, filters)

    return [team_data, ticket_type_data, ticket_priority_data,sla_chart_data]

def get_sla_chart_data(from_date, to_date, filters=None):
    """
    Get SLA chart data based on agreement_status for the dashboard.
    """
    result = frappe.get_all(
        "HD Ticket",
        fields=["agreement_status as status", "count(name) as count"],
        filters=filters,
        group_by="agreement_status",
        order_by="count desc",
    )
    
    # Based on length, show different charts. If len is greater than 5, show pie chart; else, bar chart
    if len(result) < 7:
        return get_pie_chart_config(
            result,
            "SLA by Agreement Status",
            "Percentage of Tickets by SLA Agreement Status",
            "status",
            "count",
        )
    else:
        return get_bar_chart_config(
            result,
            "SLA by Agreement Status",
            "Total SLA Tickets by Agreement Status",
            {"key": "status", "type": "category", "title": "Status", "timeGrain": "day"},
            "Tickets",
            [{"name": "count", "type": "bar"}],
        )

def get_team_chart_data(from_date, to_date, filters=None):
    """
    Get team chart data for the dashboard.
    """
    result = frappe.get_all(
        "HD Ticket",
        fields=["agent_group as team", "count(name) as count"],
        filters=filters,
        group_by="agent_group",
        order_by="count desc",
    )
    for r in result:
        if not r.team:
            r.team = "No Team"

    if len(result) < 7:
        return get_pie_chart_config(
            result,
            "Tickets by Team",
            "Percentage of Total Tickets by Team",
            "team",
            "count",
        )
    else:
        return get_bar_chart_config(
            result,
            "Tickets by Team",
            "Total Tickets by Team",
            {"key": "team", "type": "category", "title": "Team", "timeGrain": "day"},
            "Tickets",
            [{"name": "count", "type": "bar"}],
        )


def get_ticket_type_chart_data(from_date, to_date, filters=None):
    """
    Get ticket type chart data for the dashboard.
    """
    result = frappe.get_all(
        "HD Ticket",
        fields=["ticket_type as type", "count(name) as count"],
        filters=filters,
        group_by="ticket_type",
        order_by="count desc",
    )
    # based on length show different chart, if len greater than 5 then show pie chart else bar chart
    if len(result) < 7:
        return get_pie_chart_config(
            result,
            "Tickets by Type",
            "Percentage of Total Tickets by Type",
            "type",
            "count",
        )
    else:
        return get_bar_chart_config(
            result,
            "Tickets by Type",
            "Total Tickets by Type",
            {"key": "type", "type": "category", "title": "Type", "timeGrain": "day"},
            "Tickets",
            [{"name": "count", "type": "bar"}],
        )


def get_ticket_priority_chart_data(from_date, to_date, filters=None):
    """
    Get ticket priority chart data for the dashboard.
    """
    result = frappe.get_all(
        "HD Ticket",
        fields=["priority as priority", "count(name) as count"],
        filters=filters,
        group_by="priority",
        order_by="count desc",
    )
    # based on length show different chart, if len greater than 5 then show pie chart else bar chart
    if len(result) < 7:
        return get_pie_chart_config(
            result,
            "Tickets by Priority",
            "Percentage of Total Tickets by Priority",
            "priority",
            "count",
        )
    else:
        return get_bar_chart_config(
            result,
            "Tickets by Priority",
            "Total Tickets by Priority",
            {
                "key": "priority",
                "type": "category",
                "title": "Priority",
                "timeGrain": "day",
            },
            "Tickets",
            [{"name": "count", "type": "bar"}],
        )


def get_ticket_channel_chart_data(from_date, to_date, filters=None):
    """
    Get ticket channel chart data for the dashboard.
    """
    result = frappe.get_all(
        "HD Ticket",
        fields=["via_customer_portal as channel ", "count(name) as count"],
        filters=filters,
        group_by="via_customer_portal",
        order_by="via_customer_portal desc",
    )

    for row in result:
        row.channel = "Portal" if row.channel == 1 else "Email"

    return get_pie_chart_config(
        result,
        "Tickets by Channel",
        "Percentage of Total Tickets by Channel",
        "channel",
        "count",
    )


def get_trend_data(from_date, to_date, conds=""):
    """
    Get trend data for the dashboard.
    """

    ticket_trend_data = get_ticket_trend_data(from_date, to_date, conds)
    #feedback_trend_data = get_feedback_trend_data(from_date, to_date, conds)

    return [
        ticket_trend_data,
        #feedback_trend_data,
    ]

# 👉 Add this new function at the bottom
@frappe.whitelist()
@agent_only
def get_project_pdf_data(deployment_stage=None):
    """
    Get ticket counts based on Deployment Stage.
    - If 'All', return counts grouped by all stages.
    - If specific stage, return only that stage.
    - Tickets with empty or NULL stages are excluded.
    """
    if deployment_stage and deployment_stage != "All":
        data = frappe.db.sql("""
            SELECT 
                custom_deployment_stage AS stage,
                COUNT(*) AS count,
                COALESCE(GROUP_CONCAT(DISTINCT NULLIF(custom_project_task, '')), 'No Project') AS project
            FROM `tabHD Ticket`
            WHERE custom_deployment_stage = %(stage)s
              AND custom_deployment_stage IS NOT NULL
              AND custom_deployment_stage != ''
            GROUP BY custom_deployment_stage
        """, {"stage": deployment_stage}, as_dict=True)
    else:
        data = frappe.db.sql("""
            SELECT 
                custom_deployment_stage AS stage,
                COUNT(*) AS count,
                COALESCE(GROUP_CONCAT(DISTINCT NULLIF(custom_project_task, '')), 'No Project') AS project
            FROM `tabHD Ticket`
            WHERE custom_deployment_stage IS NOT NULL
              AND custom_deployment_stage != ''
            GROUP BY custom_deployment_stage
            ORDER BY stage
        """, as_dict=True)

    return data

@frappe.whitelist()
@agent_only
def get_account_manager_pdf_data(account_manager=None):
    """
    Get ticket counts grouped by Account Manager.
    - If 'All', return counts for all account managers.
    - If specific manager, return only that manager.
    - Tickets with empty or NULL manager are excluded.
    """
    if account_manager and account_manager != "All":
        data = frappe.db.sql("""
            SELECT 
                custom_account_manager_name AS account_manager,
                COALESCE(custom_deployment_stage, 'No Stage') AS stages,
                COUNT(*) AS count,
                COALESCE(GROUP_CONCAT(DISTINCT NULLIF(custom_project_task, '')), 'No Project') AS project
            FROM `tabHD Ticket`
            WHERE custom_account_manager_name = %(manager)s
              AND custom_account_manager_name IS NOT NULL
              AND custom_account_manager_name != ''
            GROUP BY custom_account_manager_name, custom_deployment_stage
        """, {"manager": account_manager}, as_dict=True)
    else:
        data = frappe.db.sql("""
            SELECT 
                custom_account_manager_name AS account_manager,
                COALESCE(custom_deployment_stage, 'No Stage') AS stages,
                COUNT(*) AS count,
                COALESCE(GROUP_CONCAT(DISTINCT NULLIF(custom_project_task, '')), 'No Project') AS project
            FROM `tabHD Ticket`
            WHERE custom_account_manager_name IS NOT NULL
              AND custom_account_manager_name != ''
            GROUP BY custom_account_manager_name, custom_deployment_stage
            ORDER BY account_manager, stages
        """, as_dict=True)

    return data

@frappe.whitelist()
@agent_only
def get_deployed_engineer_pdf_data(deployed_engineer=None):
    """
    Get ticket counts grouped by Deployed Engineer.
    - If 'All', return counts for all engineers.
    - If specific engineer, return only that engineer.
    - Tickets with empty or NULL engineer are excluded.
    """
    if deployed_engineer and deployed_engineer != "All":
        data = frappe.db.sql("""
            SELECT 
                custom_deployed_engineer AS deployed_engineer,
                COALESCE(custom_deployment_stage, 'No Stage') AS stages,
                COUNT(*) AS count,
                COALESCE(GROUP_CONCAT(DISTINCT NULLIF(custom_project_task, '')), 'No Project') AS project
            FROM `tabHD Ticket`
            WHERE custom_deployed_engineer = %(engineer)s
              AND custom_deployed_engineer IS NOT NULL
              AND custom_deployed_engineer != ''
            GROUP BY custom_deployed_engineer, custom_deployment_stage
        """, {"engineer": deployed_engineer}, as_dict=True)
    else:
        data = frappe.db.sql("""
            SELECT 
                custom_deployed_engineer AS deployed_engineer,
                COALESCE(custom_deployment_stage, 'No Stage') AS stages,
                COUNT(*) AS count,
                COALESCE(GROUP_CONCAT(DISTINCT NULLIF(custom_project_task, '')), 'No Project') AS project
            FROM `tabHD Ticket`
            WHERE custom_deployed_engineer IS NOT NULL
              AND custom_deployed_engineer != ''
            GROUP BY custom_deployed_engineer, custom_deployment_stage
            ORDER BY deployed_engineer, stages
        """, as_dict=True)

    return data

@frappe.whitelist()
@agent_only
def get_raw_report_data(filters):
    """
    Generate a raw report with the following columns:
    Ticket ID, Organization Name, Engineer, Created Date, Account Manager, Deployment Stage, Notes

    - Filterable by organization, deployment stage, account manager, deployed engineer, team, agent, and status (multi-select).
    """
    filters = frappe.parse_json(filters)
    deployment_stage = filters.get('deployment_stage')
    account_manager = filters.get('account_manager')
    deployed_engineer = filters.get('deployment_agent')
    team = filters.get('team')
    agent = filters.get('agent')
    status = filters.get('status')
    organization = filters.get('organization')   # ✅ new filter
    ticket_type = filters.get('ticket_type')
    from_date = filters.get('from_date')   # ✅ new
    to_date = filters.get('to_date')

    conditions = []
    filter_values = {}

    if deployment_stage and deployment_stage != "All":
        conditions.append("t.custom_deployment_stage = %(deployment_stage)s")
        filter_values["deployment_stage"] = deployment_stage

    if account_manager and account_manager != "All":
        conditions.append("t.custom_account_manager_name = %(account_manager)s")
        filter_values["account_manager"] = account_manager

    if deployed_engineer and deployed_engineer != "All":
        conditions.append("o.custom_deployment_done_by_engineer = %(deployed_engineer)s")
        filter_values["deployed_engineer"] = deployed_engineer

    if team and team != "All":
        conditions.append("t.agent_group = %(team)s")
        filter_values["team"] = team

    if agent and agent != "All":
        conditions.append("t.custom_assigned_to = %(agent)s")
        filter_values["agent"] = agent

    if organization and organization != "All":   # ✅ new condition
        # supports both `name` and `organization_name`
        if frappe.db.exists("HD Organization", organization):
            conditions.append("o.name = %(organization)s")
        else:
            conditions.append("o.organization_name = %(organization)s")
        filter_values["organization"] = organization
    
    if ticket_type and ticket_type != "All":
        conditions.append("t.ticket_type = %(ticket_type)s")
        filter_values["ticket_type"] = ticket_type
    
    if from_date:
        conditions.append("t.opening_date >= %(from_date)s")
        filter_values["from_date"] = from_date

    if to_date:
        conditions.append("t.opening_date <= %(to_date)s")
        filter_values["to_date"] = to_date

    if status and isinstance(status, list) and len(status) > 0:
        if len(status) == 1:
            conditions.append("t.status = %(status)s")
            filter_values["status"] = status[0]
        else:
            conditions.append("t.status IN %(status)s")
            filter_values["status"] = tuple(status)

    condition_str = " AND ".join(conditions) if conditions else "1=1"

    data = frappe.db.sql(f"""
        SELECT 
            t.name AS ticket_id,
            t.subject AS subject,
            o.organization_name AS org_name,
            t.ticket_type AS ticket_type,
            o.custom_deployment_done_by_engineer AS engineer,
            t.opening_date AS created_date,
            t.custom_account_manager_name AS account_manager,
            o.custom_city AS city,
            o.custom_state AS state,
            o.custom_region AS region,
            t.custom_deployment_stage AS deployment_stage,
            t.custom_note AS notes,
            t.custom_ticket_updates AS ticket_update,
            t.agreement_status AS agreement_status,
            t.status AS status,
            t.custom_assigned_to AS custom_assigned_to
        FROM `tabHD Ticket` t
        LEFT JOIN `tabHD Organization` o ON t.custom_organization = o.name
        WHERE {condition_str}
        ORDER BY t.creation DESC
    """, filter_values, as_dict=True)

    clean_divs = re.compile(r'<div.*?>', re.IGNORECASE)
    clean_breaks = re.compile(r'<br.*?>', re.IGNORECASE)
    clean_tags = re.compile(r'<.*?>')
    clean_amp = re.compile(r'&amp;')

    for row in data:
        if row.get("notes"):
            # Replace <div> and <br> with newline before stripping everything else
            text = clean_divs.sub("\n", row["notes"])
            text = clean_breaks.sub("\n", text)
            text = clean_tags.sub("", text)  # strip remaining HTML
            # Clean up extra spaces / multiple newlines
            text = clean_amp.sub("&", text)
            row["notes"] = [line.strip() for line in text.splitlines() if line.strip()]
        
        if row.get("ticket_update"):
            text = clean_divs.sub("\n", row["ticket_update"])
            text = clean_breaks.sub("\n", text)
            text = clean_tags.sub("", text)
            text = clean_amp.sub("&", text)
            row["ticket_update"] = [line.strip() for line in text.splitlines() if line.strip()]

    return data

def get_ticket_trend_data(from_date, to_date, conds=""):
    """
    Trend data for tickets in the dashboard. Ticket treand +SLA fulfilled
    """
    result = frappe.db.sql(
        f"""
            SELECT 
                DATE(creation) as date,
                COUNT(CASE WHEN status = 'Open' THEN name END) as open,
                COUNT(CASE WHEN status IN ('Resolved', 'Closed') THEN name END) as closed,
                COUNT(CASE WHEN agreement_status = 'Fulfilled' THEN name END) as SLA_fulfilled
            FROM `tabHD Ticket`
            WHERE creation > %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
            {conds}
            GROUP BY DATE(creation)
            ORDER BY DATE(creation)
        """,
        {
            "from_date": from_date,
            "to_date": to_date,
        },
        as_dict=1,
    )
    avg_tickets = get_avg_tickets_per_day(from_date, to_date, conds)
    subtitle = f"Average tickets per day is around {avg_tickets:.0f}"
    return get_bar_chart_config(
        result,
        "Ticket Trend",
        subtitle,
        {"key": "date", "type": "time", "title": "Date", "timeGrain": "day"},
        "Tickets",
        [
            {"name": "closed", "type": "bar"},
            {"name": "open", "type": "bar"},
            {
                "name": "SLA_fulfilled",
                "type": "line",
                "showDataPoints": True,
                "axis": "y2",
            },
        ],
        stacked=True,
        y2Axis={
            "title": "% SLA",
            "yMin": 0,
            "yMax": 100,
        },
    )


def get_feedback_trend_data(from_date, to_date, conds=""):
    """
    Get feedback trend data for the dashboard.
    """
    result = frappe.db.sql(
        f"""
        SELECT 
            DATE(creation) as date,
            AVG(CASE WHEN feedback_rating > 0 THEN feedback_rating END) * 5 as rating,
            COUNT(CASE WHEN feedback_rating > 0 THEN name END) as rated_tickets
        FROM `tabHD Ticket`
        WHERE 
            creation > %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
            {conds}
        GROUP BY DATE(creation)
        ORDER BY DATE(creation)
    """,
        {
            "from_date": from_date,
            "to_date": to_date,
        },
        as_dict=1,
    )

    avg_rating_result = frappe.db.sql(
        f"""
        SELECT 
            AVG(feedback_rating) * 5 as avg_rating
        FROM `tabHD Ticket`
        WHERE 
            creation BETWEEN %(from_date)s AND DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
            {conds}
            AND feedback_rating > 0
    """,
        {
            "from_date": from_date,
            "to_date": to_date,
        },
        pluck=True,
    )
    avg_rating = avg_rating_result[0] if avg_rating_result[0] else 0

    subtitle = f"Average feedback rating per day is around {avg_rating:.1f} stars"

    return get_bar_chart_config(
        result,
        "Feedback Trend",
        subtitle,
        {"key": "date", "type": "time", "title": "Date", "timeGrain": "day"},
        "Rated Tickets",
        [
            {"name": "rated_tickets", "type": "bar"},
            {
                "name": "rating",
                "type": "line",
                "showDataPoints": True,
                "axis": "y2",
                "color": "#48BB74",
            },
        ],
        y2Axis={
            "title": "Rating",
            "yMin": 0,
            "yMax": 5,
        },
    )


def get_pie_chart_config(data, title, subtitle, categoryColumn, valueColumn):
    return {
        "type": "pie",
        "data": data,
        "title": title,
        "subtitle": subtitle,
        "categoryColumn": categoryColumn,
        "valueColumn": valueColumn,
    }


def get_bar_chart_config(
    data, title, subtitle, xAxisConfig, yAxisTitle, series, **kwargs
):
    return {
        "type": "axis",
        "data": data,
        "title": title,
        "subtitle": subtitle,
        "xAxis": xAxisConfig,
        "yAxis": {"title": yAxisTitle},
        "series": series,
        **kwargs,
    }


def get_conditions_from_filters(filters):
    """
    Get conditions from filters.
    """
    conditions = [
        f" AND creation between '{filters['from_date']}' and '{filters['to_date']}'"
    ]

    if filters.get("team"):
        conditions.append(f"agent_group = '{filters['team']}'")
    if filters.get("agent"):
        conditions.append(f"owner = '{filters['agent']}'")

    return " AND ".join(conditions) if conditions else ""


def get_avg_tickets_per_day(from_date, to_date, conds=""):
    """
    Get average tickets per day for the dashboard.
    """
    result = frappe.db.sql(
        f"""
            SELECT 
                COUNT(name) as total_tickets,
                DATEDIFF(DATE_ADD(%(to_date)s, INTERVAL 1 DAY), %(from_date)s) as days
            FROM `tabHD Ticket`
            WHERE creation > %(from_date)s AND creation < DATE_ADD(%(to_date)s, INTERVAL 1 DAY)
            {conds}
        """,
        {
            "from_date": from_date,
            "to_date": to_date,
        },
        as_dict=1,
    )

    total_tickets = result[0].total_tickets or 0
    days = result[0].days or 1  # Avoid division by zero

    avg_tickets_per_day = total_tickets / days

    return avg_tickets_per_day