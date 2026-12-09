from . import __version__ as app_version

app_name = "sahayog_ticket"
app_title = "Sahayog Ticket"
app_publisher = "Talib Sheikh"
app_description = "Tickets"
app_email = "talib.s@sahayogmultistate.com"
app_license = "MIT"

# # Includes in <head>
# # ------------------

# # include js, css files in header of desk.html
# # app_include_css = "/assets/sahayog_ticket/css/sahayog_ticket.css"
# # app_include_js = "/assets/sahayog_ticket/js/sahayog_ticket.js"

# # include js, css files in header of web template
# # web_include_css = "/assets/sahayog_ticket/css/sahayog_ticket.css"
# # web_include_js = "/assets/sahayog_ticket/js/sahayog_ticket.js"

# # include custom scss in every website theme (without file extension ".scss")
# # website_theme_scss = "sahayog_ticket/public/scss/website"

# # include js, css files in header of web form
# # webform_include_js = {"doctype": "public/js/doctype.js"}
# # webform_include_css = {"doctype": "public/css/doctype.css"}

# # include js in page
# # page_js = {"page" : "public/js/file.js"}

# # include js in doctype views
# # doctype_js = {"doctype" : "public/js/doctype.js"}
# # doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# # doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# # doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# # Home Pages
# # ----------

# # application home page (will override Website Settings)
# # home_page = "login"

# # website user home page (by Role)
# # role_home_page = {
# # 	"Role": "home_page"
# # }

# # Generators
# # ----------

# # automatically create page for each record of this doctype
# # website_generators = ["Web Page"]

# # Jinja
# # ----------

# # add methods and filters to jinja environment
# # jinja = {
# # 	"methods": "sahayog_ticket.utils.jinja_methods",
# # 	"filters": "sahayog_ticket.utils.jinja_filters"
# # }

# # Installation
# # ------------

# # before_install = "sahayog_ticket.install.before_install"
# # after_install = "sahayog_ticket.install.after_install"

after_migrate = [
    # "sahayog_ticket.patches.fixtures.create_departsection_records.execute",
    # "sahayog_ticket.patches.fixtures.create_sahayog_ticket_roles.execute",
    # "sahayog_ticket.patches.fixtures.map_roles_to_departsection.execute",
]



# # Uninstallation
# # ------------

# # before_uninstall = "sahayog_ticket.uninstall.before_uninstall"
# # after_uninstall = "sahayog_ticket.uninstall.after_uninstall"

# # Desk Notifications
# # ------------------
# # See frappe.core.notifications.get_notification_config

# # notification_config = "sahayog_ticket.notifications.get_notification_config"

# # Permissions
# # -----------
# # Permissions evaluated in scripted ways

permission_query_conditions = {
    "Sahayog Ticket": "sahayog_ticket.permission.sahayog_ticket_permission_query",
}

#
# has_permission = {
# 	"Sahayog Ticket": "sahayog_ticket.permission.has_permission",
# 	# "Event": "frappe.desk.doctype.event.event.has_permission",
# }

# # DocType Class
# # ---------------
# # Override standard doctype classes

# # override_doctype_class = {
# # 	"ToDo": "custom_app.overrides.CustomToDo"
# # }

# # Document Events
# # ---------------
# # Hook on document methods and events

doc_events = {
    "Comment": {
        "before_insert": "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.chat_notifications.block_password_comments",
        "after_insert": "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.chat_notifications.send_chat_notification"
    },
    "Version": {
        "before_insert": "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.chat_notifications.mask_password_in_version"
    }
}

# # Scheduled Tasks
# # ---------------

scheduler_events = {
    "cron": {
        "0 0 * * *": [
            "sahayog_ticket.tasks.update_tat_age",
        ],  # Daily at 12 AM
        "0 1 * * *": [
            "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.auto_close_resolved_tickets"
        ],  # Daily at 1 AM
    }
}

# # Testing
# # -------

# # before_tests = "sahayog_ticket.install.before_tests"

# # Overriding Methods
# # ------------------------------
# #
# # override_whitelisted_methods = {
# # 	"frappe.desk.doctype.event.event.get_events": "sahayog_ticket.event.get_events"
# # }
# #
# # each overriding function accepts a `data` argument;
# # generated from the base implementation of the doctype dashboard,
# # along with any modifications made in other Frappe apps
# # override_doctype_dashboards = {
# # 	"Task": "sahayog_ticket.task.get_dashboard_data"
# # }

# # exempt linked doctypes from being automatically cancelled
# #
# # auto_cancel_exempted_doctypes = ["Auto Repeat"]


# # User Data Protection
# # --------------------

# # user_data_fields = [
# # 	{
# # 		"doctype": "{doctype_1}",
# # 		"filter_by": "{filter_by}",
# # 		"redact_fields": ["{field_1}", "{field_2}"],
# # 		"partial": 1,
# # 	},
# # 	{
# # 		"doctype": "{doctype_2}",
# # 		"filter_by": "{filter_by}",
# # 		"partial": 1,
# # 	},
# # 	{
# # 		"doctype": "{doctype_3}",
# # 		"strict": False,
# # 	},
# # 	{
# # 		"doctype": "{doctype_4}"
# # 	}
# # ]

# # Authentication and authorization
# # --------------------------------

# # auth_hooks = [
# # 	"sahayog_ticket.auth.validate"
# # ]
# # Website
# # --------

website_route_rules = [
    {"from_route": "/account_service/<path:app_path>", "to_route": "account_service"},
]

fixtures = [    {"dt": "Custom HTML Block", "filters": [
        [
            "name",
            "in",
            {
				"IT Dashboard",
        "Finacle Dashboard",
        "Tickets Dashboard"
			}
        ]
    ]},
    {"dt": "Workflow State", "filters": [
        ["name", "in", ["Open", "In-Progress", "Resolved"]]
    ]},
    {"dt": "Workflow Action Master", "filters": [
        ["name", "in", ["Send to CPC", "Send to Branch",
                        "Mark Resolved", "Verify & Close", "Reopen"]]
    ]},
    {"dt": "Workflow", "filters": [
        ["name", "in", ["Sahayog Ticket Operations Workflow"]]
    ]},
    {"dt": "Workspace", "filters": [
        ["name", "in", ["Account Service Requests"]]
    ]},
]