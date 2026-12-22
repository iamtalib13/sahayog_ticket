// --- 1. HIDE PRIVACY TOGGLE BUTTONS GLOBALLY FOR TICKET FORM ---
frappe.dom.set_style(`
    /* Hide standard sidebar lock/unlock icons and Make Private actions */
    body.ticket-active-form [data-action="toggle_private"],
    body.ticket-active-form [data-action="make_private"],
    body.ticket-active-form .btn-private,
    body.ticket-active-form .btn-public,
    /* Hide dynamically tagged Vue elements inside the Uploader */
    body.ticket-active-form .force-hide-privacy-btn {
        display: none !important;
        visibility: hidden !important;
        pointer-events: none !important;
    }
    #chat-history-dynamic::-webkit-scrollbar { width: 6px; }
    #chat-history-dynamic::-webkit-scrollbar-track { background: transparent; }
    #chat-history-dynamic::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }
    #chat-history-dynamic::-webkit-scrollbar-thumb:hover { background: #94a3b8; }

    /* Force white color for all content inside own message bubbles (including edited text) */
    #chat-history-dynamic [style*="background:#04665b"] * {
        color: white !important;
    }

    /* Notification dot bounce animation */
    @keyframes chatbot-bounce {
        0%, 100% { transform: translateY(0) scale(1); }
        20%       { transform: translateY(-7px) scale(1.15); }
        40%       { transform: translateY(-3px) scale(1); }
        60%       { transform: translateY(-5px) scale(1.08); }
        80%       { transform: translateY(-1px) scale(1); }
    }
    .chat-notification-dot.chatbot-bouncing {
        animation: chatbot-bounce 0.9s ease-in-out infinite;
        display: block !important;
    }
`, 'ticket-file-privacy-css');

// Comments that mention secrets are hidden from non-viewers on CBS tickets.
const SENSITIVE_COMMENT_KEYWORDS = [
  "password", "passwd", "pwd", "otp", "one-time", "one time", "credential",
];

function is_sensitive_comment_text(text) {
  const value = String(text || "").toLowerCase();
  return SENSITIVE_COMMENT_KEYWORDS.some((keyword) => value.includes(keyword));
}

// --- 2. VUE INTERCEPTOR (MUTATION OBSERVER) ---
// This continuously monitors the File Uploader modal and actively hides the Private toggles
const ticketPrivacyObserver = new MutationObserver((mutations) => {
    // Only run if we are on the Sahayog Ticket form AND a modal is open
    if ($('body').hasClass('ticket-active-form') && $('.modal-dialog').length > 0) {
        
        // Target buttons and checkboxes inside the modal that aren't hidden yet
        $('.modal-dialog label.frappe-checkbox:not(.force-hide-privacy-btn), .modal-dialog button:not(.force-hide-privacy-btn)').each(function() {
            // Clean up the text to match reliably
            let text = $(this).text().toLowerCase().trim().replace(/\s+/g, ' ');
            
            if (text === 'private' || text === 'set all private' || text === 'set all public') {
                $(this).addClass('force-hide-privacy-btn');
            }
        });
    }
});

// Start observing the DOM
ticketPrivacyObserver.observe(document.body, { childList: true, subtree: true });

// Listen to route changes to safely add/remove the CSS scope and disconnect observer when not on form
frappe.router.on('change', () => {
    if (frappe.get_route()[0] === 'Form' && frappe.get_route()[1] === 'Sahayog Ticket') {
        $('body').addClass('ticket-active-form');
    } else {
        $('body').removeClass('ticket-active-form');
        ticketPrivacyObserver.disconnect();
        $(".chatbot-fab, .chatbot-floating-window").remove();
    }
});
// -------------------------------------------------------------

// --- 3. ENFORCE DIGIT LIMITS & NUMERIC VALIDATION FOR ACCOUNT/CONTACT NUMBERS & PAN ---
$(document).on('focus', 'input[data-fieldname="account_number"]', function() {
    $(this).attr('maxlength', 15);
});

$(document).on('focus', 'input[data-fieldname="contact_number"], input[data-fieldname="new_contact_number"]', function() {
    $(this).attr('maxlength', 10);
});

$(document).on('focus', 'input[data-fieldname="new_pan_no"]', function() {
    $(this).attr('maxlength', 10);
});

$(document).on('input', 'input[data-fieldname="account_number"]', function() {
    let val = $(this).val().replace(/\D/g, '');
    if (val.length > 15) {
        val = val.slice(0, 15);
    }
    if ($(this).val() !== val) {
        $(this).val(val).trigger('change');
    }
});

// Agent Account Mapping: same 15-digit typing limit for the dynamic field.
$(document).on('focus', '.agent-val[data-key="new_account_number"]', function() {
    $(this).attr('maxlength', 15);
});

$(document).on('input', '.agent-val[data-key="new_account_number"]', function() {
    let val = $(this).val().replace(/\D/g, '').slice(0, 15);
    if ($(this).val() !== val) {
        $(this).val(val).trigger('change');
    }
});

// Agent Mobile Number Update: same typing limit, 10 digits for mobile.
$(document).on('focus', '.agent-val[data-key="new_mobile"]', function() {
    $(this).attr('maxlength', 10);
});

$(document).on('input', '.agent-val[data-key="new_mobile"]', function() {
    let val = $(this).val().replace(/\D/g, '').slice(0, 10);
    if ($(this).val() !== val) {
        $(this).val(val).trigger('change');
    }
});

$(document).on('input', 'input[data-fieldname="contact_number"], input[data-fieldname="new_contact_number"]', function() {
    let val = $(this).val().replace(/\D/g, '');
    // Handle Indian mobile prefixes (e.g. +91, 91, or 0)
    if (val.length > 10) {
        if (val.startsWith('91') && val.length === 12) {
            val = val.slice(2);
        } else if (val.startsWith('0') && val.length === 11) {
            val = val.slice(1);
        }
    }
    // Limit to 10 digits and ensure it starts with 6-9
    if (val.length > 0 && !/^[6-9]/.test(val)) {
        val = val.slice(1);
    }
    if (val.length > 10) {
        val = val.slice(0, 10);
    }
    if ($(this).val() !== val) {
        $(this).val(val).trigger('change');
    }
});

$(document).on('input', 'input[data-fieldname="new_pan_no"]', function() {
    let val = $(this).val().toUpperCase();
    let cleanVal = "";
    // Enforce PAN format: 5 letters, 4 digits, 1 letter (e.g., ABCDE1234F)
    for (let i = 0; i < val.length; i++) {
        let char = val[i];
        if (i < 5) {
            if (/[A-Z]/.test(char)) cleanVal += char;
        } else if (i >= 5 && i < 9) {
            if (/[0-9]/.test(char)) cleanVal += char;
        } else if (i === 9) {
            if (/[A-Z]/.test(char)) cleanVal += char;
        }
    }
    if (cleanVal.length > 10) {
        cleanVal = cleanVal.slice(0, 10);
    }
    if ($(this).val() !== cleanVal) {
        $(this).val(cleanVal).trigger('change');
    }
});

// Copyright (c) 2023, Sid and contributors

frappe.ui.form.on("Sahayog Ticket", {


  setup: function(frm) {
    // --- CUSTOM FILE UPLOADER OVERRIDE ---
    if (frappe.ui.form.ControlAttach && !frappe.ui.form.ControlAttach.prototype._original_set_upload_options) {
        frappe.ui.form.ControlAttach.prototype._original_set_upload_options = frappe.ui.form.ControlAttach.prototype.set_upload_options;
        
        frappe.ui.form.ControlAttach.prototype.set_upload_options = function() {
            this._original_set_upload_options();
            // Apply this to Sahayog Ticket
            if (this.frm && this.frm.doctype === "Sahayog Ticket") {
                this.upload_options.make_attachments_public = true;
            }
        };
    }

    // --- SET QUERY FOR dept_name TO FILTER OUT STATIONERY ---
    frm.set_query("dept_name", function() {
      return {
        query: "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.get_filtered_departments"
      };
    });

    // --- NEUTER CORE WORKFLOW READ-ONLY HEADLINE ---
    // Core form.js har refresh ke END me "This form is not editable due to a
    // Workflow." headline same box me likhta hai (hamara banner mit jata tha).
    // Sirf is form ke liye us function ko no-op karte hain. Form read-only hi
    // rehta hai (allow_edit All now; Operations edit rule lives in workflow roles), sirf message nahi aayega.
    frm.show_workflow_read_only_banner = function () {};
  },


  // Operations workflow: sirf status dot me holder dikhao
  // (Pending Operations / Pending Branch / Resolved / Closed).
  // Message line user ke kahe pe hatayi — intro box untouched.
  // Only Operations + Account Service.
  ops_holder_banner: function (frm) {
    if (frm.is_new()) {
      return;
    }
    const in_scope =
      frm.doc.dept_name === "Operations" &&
      frm.doc.ticket_type === "Account Service Request";
    if (!in_scope) {
      return;
    }
    // Pehle ki lagayi line bachi ho to hata do.
    if (frm.layout && frm.layout.message) {
      frm.layout.message.find(".ops-holder-intro").remove();
    }
    const rp = frm.doc.response_pending || "";
    const st = frm.doc.status || "";

    // Remove any previously injected dual capsules
    frm.page.wrapper.find(".ops-dual-indicator").remove();

    if (st === "Open") {
      frm.page.set_indicator(__("Open"), "red");
    } else if (st === "In-Progress" && (rp === "Pending Operations" || rp === "Pending Branch")) {
      // Dual capsules: rp pill + In-Progress pill with distinct colors
      frm.page.set_indicator(__("In-Progress"), "blue");

      // Pending Operations → Purple | Pending Branch → Blue
      const rpStyle = rp === "Pending Operations"
        ? "background:#f3e8ff;color:#7e22ce;border:1px solid #d8b4fe;"   // purple
        : "background:#dbeafe;color:#1d4ed8;border:1px solid #93c5fd;";  // blue

      // In-Progress → Amber
      const ipStyle = "background:#fef3c7;color:#b45309;border:1px solid #fcd34d;";

      const capsule = (text, style) =>
        `<span style="display:inline-flex;align-items:center;padding:2px 10px;
          border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap;${style}"
        >${__(text)}</span>`;

      const dualHtml = `
        <span class="ops-dual-indicator" style="display:inline-flex;align-items:center;gap:5px;margin-left:6px;vertical-align:middle;">
          ${capsule(rp, rpStyle)}
          ${capsule("In-Progress", ipStyle)}
        </span>`;

      frm.page.wrapper.find(".title-area .indicator-pill, .page-head .indicator-pill").last().after(dualHtml);
      frm.page.wrapper.find(".indicator-pill").filter(function() {
        return $(this).text().trim() === __("In-Progress");
      }).hide();
    } else if (st === "Resolved") {
      frm.page.set_indicator(__("Resolved"), "green");
    } else if (st === "Closed") {
      frm.page.set_indicator(__("Closed"), "green");
    }
  },

  // Frappe core har workflow ke Actions menu me "Help" item lagata hai
  // (workflow.js setup_help). Core file chhede bina sirf is form se hatate hain.
  // Core Help ko refresh ke baad banata hai, isliye chhota timeout rakha hai.
  remove_workflow_help: function (frm) {
    if (frm.is_new()) {
      return;
    }
    setTimeout(() => {
      if (!frm.page || !frm.page.actions) {
        return;
      }
      frm.page.actions
        .find(".menu-item-label")
        .filter((i, el) => $(el).text().trim() === __("Help"))
        .closest("li")
        .remove();
    }, 100);
  },

  // NON-Operations tickets: Frappe workflow ki Actions menu (poora dropdown)
  // aur setup_btn() ke chhupaye buttons — dono handle karte hain. Status sirf
  // "Status" dropdown se chalega. Operations ka workflow bilkul untouched.
  //
  // Frappe get_transitions() async hai, isliye timeout se race ho sakti thi.
  // Isliye MutationObserver lagaya hai: jab bhi menu me item aaye, cleanup
  // turant chalega. Once per page, cur_frm se department check hota hai.
  //
  // [COMMENTED OUT — purana timeout-based version, reference ke liye]
  // hide_non_ops_workflow_actions: function (frm) {
  //   if (frm.is_new() || frm.doc.dept_name === "Operations") return;
  //   setTimeout(() => { ... }, 100);
  // },
  hide_non_ops_workflow_actions: function (frm) {
    if (!frm || !frm.page) return;

    const clean = () => {
      // Kabhi bhi form refresh ko break mat karna — ye sirf UI cleanup hai.
      try {
        const f = window.cur_frm;
        if (!f || !f.page || f.doctype !== "Sahayog Ticket") return;

        const page = f.page;
        const isOps = f.doc && f.doc.dept_name === "Operations";

        if (isOps) {
          // Pichhle non-Operations ticket se dropdown chhupa ho to wapas dikhao.
          // Buttons/workflow actions Frappe core ki tarah hi rahenge.
          if (page.actions_btn_group) page.actions_btn_group.removeClass("hide");
          return;
        }

        // 1) Workflow ke action items + Help hatate hain.
        if (page.actions && page.actions.length) {
          const $items = page.actions.find(".menu-item-label").filter((i, el) => {
            const t = $(el).text().trim();
            return (
              t === __("In-Progress") ||
              t === __("Resolve") ||
              t === __("Reopen") ||
              t === __("Close") ||
              t === __("Mark Resolved") ||
              t === __("Send to Branch") ||
              t === __("Send to CPC") ||
              t === __("Help")
            );
          });
          if ($items.length) $items.closest("li").remove();
        }

        // 2) Khaali Actions dropdown bhi chhupa dete hain (user ko action
        //    button bilkul dikhe hi nahi). Koi aur action item ho to rahega.
        if (page.actions_btn_group && page.actions_btn_group.length) {
          const left = page.actions && page.actions.length
            ? page.actions.find(".menu-item-label").length
            : 0;
          if (left === 0) {
            page.actions_btn_group.addClass("hide");
          } else {
            page.actions_btn_group.removeClass("hide");
          }
        }

        // 3) setup_btn() in buttons hide kar deta tha jab action add hota tha.
        //    Non-Operations me Status dropdown chalana hai isliye wapas dikhao.
        if (page.btn_primary && page.btn_primary.length) page.btn_primary.removeClass("hide");
        if (page.btn_secondary && page.btn_secondary.length) page.btn_secondary.removeClass("hide");
      } catch (e) {
        // Safety: UI cleanup fail ho to bhi ticket form khula rahe.
        console.warn("Sahayog Ticket: workflow action cleanup skipped", e);
      }
    };

    // Observer sirf ek baar lagao (page object Desk me reuse hota hai).
    if (
      !frm.page.__asrWfCleanupObserver &&
      window.MutationObserver &&
      frm.page.actions &&
      frm.page.actions.length
    ) {
      frm.page.__asrWfCleanupObserver = new MutationObserver(clean);
      frm.page.__asrWfCleanupObserver.observe(frm.page.actions[0], {
        childList: true,
      });
    }

    clean();
    // Core ka promise thoda der me resolve ho to bhi cleanup pakka ho.
    setTimeout(clean, 100);
    setTimeout(clean, 500);
  },

  // Hamara holder banner (set_intro) same box me likha jata hai; refresh ke
  // baad koi aur cheez box overwrite kar jaye to banner dobara laga do.
  // (clear_headline() use NAHI karna — wo shared box khaali karke hamara
  // banner bhi mita deta hai.)
  hide_workflow_readonly_banner: function (frm) {
    if (frm.is_new()) {
      return;
    }
    setTimeout(() => {
      if (!frm.doc || frm.doc.dept_name !== "Operations") {
        return;
      }
      frm.trigger("ops_holder_banner");
    }, 500);
  },

  // Workflow action remarks (mirrors Loan Application before_workflow_action):
  // Frappe Workflow drives status via actions; capture mandatory remarks
  // with the same prompt UX as the old Status buttons.
  before_workflow_action: function (frm) {
    frappe.dom.unfreeze();
    const action = frm.selected_workflow_action;
    // Match the workflow's own condition: the Operations/ASR lane is
    // dept Operations AND ticket_type Account Service Request. Anything
    // else (e.g. Operations + "Others Operations Issue") takes the free
    // lane, whose action names are In-Progress/Resolve/Re-Open/Close.
    const isOps = frm.doc.dept_name === "Operations"
      && (frm.doc.ticket_type === "Account Service Request"
        || frm.doc.ticket_type === "Agent Service Request");
    // Free lane (non Operations+ASR): same moves + remarks as the old
    // Status buttons (In-Progress/Resolve/Re-Open/Close).
    const need = isOps ? {
      "Mark Resolved": { field: "resolved_remark", title: __("Enter Resolve Remark"), label: __("Resolve Remark"), stampResolve: true, forceField: true },
      "Send to Branch": { field: "executive_remark", title: __("Enter Remark for Branch"), label: __("Branch Remark"), setRP: "Pending Branch", commentAfter: true },
      "Send to CPC": { field: "executive_remark", title: __("Enter Info Provided"), label: __("Info for CPC"), setRP: "Pending Operations", noPromptOn: ["Open"], commentAfter: true },
      "Reopen": { field: "reopen_remark", title: __("Enter Re-Open Remark"), label: __("Re-Open Remark"), forceField: true },
    }[action] : {
      "In-Progress": { field: "executive_remark", title: __("Enter In-Progress Remark"), label: __("In-Progress Remark"), assignSelf: true, forceField: true },
      "Resolve": { field: "resolved_remark", title: __("Enter Resolve Remark"), label: __("Resolve Remark"), stampResolve: true, assignSelf: true, forceField: true },
      "Re-Open": { field: "reopen_remark", title: __("Enter Re-Open Remark"), label: __("Re-Open Remark"), clearResolve: true, forceField: true },
      "Close": { field: "close_remark", title: __("Enter Close Remark"), label: __("Close Remark"), forceField: true },
    }[action];

    const confirmOnly = () => {
      // No other workflow actions exist; safety net with confirm.
      return new Promise((resolve, reject) => {
        frappe.confirm(__("Are you sure you want to proceed with {0}?", [action]),
          () => resolve(),
          () => { frappe.validated = false; reject(); });
      });
    };

    if (!need) {
      return confirmOnly();
    }

    const rpDone = !need.setRP || frm.doc.response_pending === need.setRP;
    // Holder guard: ticket already with the target side, nothing to send.
    if (action === "Send to Branch" && frm.doc.response_pending === "Pending Branch") {
      frappe.msgprint(__("Ticket is already with Branch."));
      frappe.validated = false;
      return Promise.reject();
    }
    if (action === "Send to CPC" && frm.doc.status === "In-Progress" && frm.doc.response_pending === "Pending Operations") {
      frappe.msgprint(__("Ticket is already with CPC."));
      frappe.validated = false;
      return Promise.reject();
    }
    if (frm.doc[need.field] && rpDone) {
      return Promise.resolve();
    }
    // First push (Open -> In-Progress) needs no remark; server sets holder.
    if (need.noPromptOn && need.noPromptOn.includes(frm.doc.status)) {
      return confirmOnly();
    }
    return new Promise((resolve, reject) => {
      let done = false;
      // First remark goes to the field; later ones go to timeline Comments
      // so chat history is never overwritten.
      const toComment = need.commentAfter && frm.doc[need.field];
      const d = new frappe.ui.Dialog({
        title: need.title + (toComment ? __(" (Comment)") : ""),
        fields: [
          {
            label: need.label,
            fieldname: "remark",
            fieldtype: "Small Text",
            reqd: 1,
          },
        ],
        size: "small",
        primary_action_label: __("Submit"),
        primary_action: function () {
          const val = d.fields_dict.remark.get_value();
          if (!val) {
            frappe.msgprint(__("Please provide remark."));
            return;
          }
          if (toComment) {
            // Thread continues in Comments (history preserved).
            // Order: save FIRST (holder flip), then comment. Comment insert
            // bumps the ticket timestamp, so saving after it would throw
            // "Document has been modified".
            if (need.setRP) {
              frm.set_value("response_pending", need.setRP);
            }
            done = true;
            d.hide();
            frm.save().then(
              () => {
                frappe.call({
                  method: "frappe.client.insert",
                  args: {
                doc: {
                  doctype: "Comment",
                  comment_type: "Comment",
                  comment_by: frappe.session.user,
                  reference_doctype: frm.doctype,
                  reference_name: frm.docname,
                  content: val,
                },
                  },
                  callback: () => resolve(),
                  error: () => { frappe.validated = false; reject(); },
                });
              },
              () => { frappe.validated = false; reject(); }
            );
            return;
          }
          frm.set_value(need.field, val);
          if (need.setRP) {
            frm.set_value("response_pending", need.setRP);
          }
          if (need.stampResolve) {
            frm.set_value("ticket_resolved_by", frappe.session.user);
            frm.set_value("ticket_resolved_on", frappe.datetime.now_datetime());
          }
          if (need.assignSelf) {
            frm.set_value("assigned_to", frappe.session.user);
          }
          if (need.clearResolve) {
            frm.set_value("ticket_resolved_by", "");
            frm.set_value("ticket_resolved_user", "");
            frm.set_value("ticket_resolved_on", "");
          }
          done = true;
          d.hide();
          // apply_workflow discards unsaved values (load_from_db), so the
          // remark must be saved BEFORE the workflow action runs.
          frm.save().then(
            () => resolve(),
            () => { frappe.validated = false; reject(); }
          );
        },
      });
      d.$wrapper.on("hide.bs.modal", () => {
        if (!done) {
          frappe.validated = false;
          reject();
        }
      });
      d.show();
    });
  },

  refresh: function (frm) {
    // Ensure CSS class is applied on reload
    $('body').addClass('ticket-active-form');

    // Track last saved status (used to revert if Close Remark dialog is cancelled)
    frm._last_status = frm.doc.status;

    // Trigger custom functions
    frm.trigger("common_hidden_fields");
    frm.trigger("set_agent_request_columns");
    frm.trigger("hide_timeline");
    frm.trigger("hide_sidebar_options");
    frm.trigger("custom_buttons");
    frm.trigger("reset_user_password");
    frm.trigger("status");
    frm.trigger("toggle_password_field");
    frm.trigger("ops_holder_banner");
    frm.trigger("remove_workflow_help");
    frm.trigger("hide_workflow_readonly_banner");
    frm.trigger("hide_non_ops_workflow_actions");

    // Check if the user is an employee and has a specific role
    if (frm.doc.status === "Closed") {
      frappe.show_alert("This ticket is closed and cannot be edited.");
      frm.disable_form();
    }

    if (frm.is_new()) {
      frm.trigger("Employee_hidden_fields");
    } else if (!frm.is_new()) {
      if (
        frappe.user.has_role("IT Support Executive") ||
        frappe.user.has_role("Admin Support Executive") ||
        frappe.user.has_role("Stationery Store & Support Manager")
      ) {
        frm.trigger("create_asset_request");
      }

      frm.trigger("it_support_manager_fields_show");
      // frm.trigger("set_intro");
    }

    // Button visibility and form control logic
    if (frm.is_new()) {
      frm.set_df_property("cancel_ticket_btn", "hidden", 1);
    }

    if (!frm.is_new()) {
      // Old Desk flow restored for NON-Operations tickets: the "Status"
      // dropdown buttons are the only way to move status there. Operations
      // tickets keep their Frappe Workflow actions exactly as before.
      const assignRoleOk = (
        frappe.user.has_role("IT Support Executive") ||
        frappe.user.has_role("Admin Support Executive") ||
        frappe.user.has_role("Operations Support Executive") ||
        frappe.user.has_role("HR Support Executive") ||
        frappe.user.has_role("Accounts Support Executive") ||
        frappe.user.has_role("HO Support Executive") ||
        frappe.user.has_role("Facility Support Executive") ||
        frappe.user.has_role("Loan Support Executive") ||
        frappe.user.has_role("CBS Support Executive")
      );
      if (assignRoleOk) {
        // Assign To shows in every state (assignment is not status-bound).
        frm.trigger("assign_to_button");
        if (frm.doc.status === "In-Progress") {
          frm.trigger("executive_remark");
        }
      }

      // Status dropdown: old 9-role flow, NON-Operations only. Operations
      // dept stays on the workflow lane (unchanged).
      const ops_workflow = frm.doc.dept_name === "Operations";
      if (assignRoleOk && !ops_workflow) {
        if (frm.doc.status === "Open") {
          frm.trigger("In_Progress_button");
          frm.trigger("resolve_button");
        } else if (frm.doc.status === "In-Progress") {
          frm.trigger("resolve_button");
        }
      }

      // Re-Open + Close: only the ticket owner, only when Resolved.
      // (Separate buttons, exactly like the old behaviour; Close asks for a
      // Close Remark, Re-Open for a Re-Open Remark.)
      // Non-Operations only — Operations Reopen stays inside its workflow.
      if (
        !ops_workflow &&
        frm.doc.status === "Resolved" &&
        frm.doc.owner === frappe.session.user
      ) {
        frm.trigger("reopen_button");
        frm.trigger("close_button");
      }

      // [COMMENTED OUT — old IT-only restore block, kept for reference]
      // // IT Support Executive only: restore the old "Status" dropdown
      // // (In-Progress + Resolve, with the same remark dialogs as before the
      // // workflow was added). Purely additive — Workflow Actions, the new
      // // Status button and every other role stay exactly as they are.
      // // Old behaviour kept: Operations-dept tickets stay workflow-only.
      // if (frappe.user.has_role("IT Support Executive")) {
      //   const it_ops_workflow = frm.doc.dept_name === "Operations";
      //   if (!it_ops_workflow) {
      //     if (frm.doc.status === "Open") {
      //       frm.trigger("In_Progress_button");
      //       frm.trigger("resolve_button");
      //     } else if (frm.doc.status === "In-Progress") {
      //       frm.trigger("resolve_button");
      //     }
      //   }
      //   if (
      //     frm.doc.status === "Resolved" &&
      //     frm.doc.owner === frappe.session.user
      //   ) {
      //     frm.trigger("reopen_button");
      //     frm.trigger("close_button");
      //   }
      // }
      // Designation top-up (cached per session): designation containing
      // "Support Executive" / "Support Manager" can also assign. Skipped when
      // role gate already fired (no duplicate button).
      if (!assignRoleOk && !frappe.user.has_role("System Manager") && !frappe.user.has_role("CTO")) {
        if (window._asgDesig === true) {
          frm.trigger("assign_to_button");
        } else if (window._asgDesig === undefined) {
          frappe.call({
            method: "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.can_assign_by_designation",
            callback: (r) => {
              window._asgDesig = !!(r && r.message);
              if (window._asgDesig) {
                frm.trigger("assign_to_button");
              }
            },
          });
        }
      }

      if (frappe.user.has_role("System Manager")) {
      } else if (frappe.user.has_role("Employee")) {
      } else {
        if (frappe.user.has_role("CTO")) {
          frm.disable_save();
          frm.disable_form();
        } else {
          frm.set_df_property("cancel_ticket_btn", "hidden", 1);

          if (
            frm.doc.status == "Read" ||
            frm.doc.status == "In-Progress" ||
            frm.doc.status == "On-Hold"
          ) {
            frm.disable_save();
          }

          if (frm.doc.status == "Resolved") {
            frm.disable_save();
          }
        }
      }
    }

    if (frm.doc.dept_name == "" || null) {
      frm.doc.status = "New";
    }

    if (frappe.user.has_role("Stationery Store & Support Manager")) {
      frm.remove_custom_button("Resolved", "Status");
      frm.remove_custom_button("Read", "Status");
      frm.remove_custom_button("On-Hold", "Status");
      frm.remove_custom_button("In-Progress", "Status");
    }

    frm.trigger("hide_additional_details_from_timeline");
    frm.trigger("setup_floating_chatbot");
  },

  setup_floating_chatbot: function (frm) {
    if (frm.is_new()) return;

    // 1. Clean existing elements & clear any old polling timer
    $(".chatbot-wrapper-global").remove();
    if (window._chatbot_poll_timer) {
        clearInterval(window._chatbot_poll_timer);
        window._chatbot_poll_timer = null;
    }

    // 2. Global Wrapper
    let html = `
        <div class="chatbot-wrapper-global" style="
            position: fixed; bottom: 20px; right: 20px; z-index: 9999;
            display: flex; flex-direction: column; align-items: flex-end;
            font-family: 'Inter', sans-serif;
        ">
            <!-- Floating History Window -->
            <div class="chatbot-floating-window" style="
                width: 320px; height: 380px; background: var(--card-bg,white); border-radius: 16px;
                box-shadow: 0 12px 28px rgba(0,0,0,0.12); margin-bottom: 12px;
                display: none; flex-direction: column; overflow: hidden; border: 1px solid var(--border-color,#cbced1);
            ">
                <div class="chat-header" style="
                    padding: 10px 15px; background: linear-gradient(135deg, #00b09b);
                    color: white; display: flex; align-items: center; justify-content: space-between;
                ">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <div>
                            <div style="font-weight: 700; font-size: 12px;">Support Assistant</div>
                        </div>
                    </div>
                    <i class="fa fa-times chat-close-trigger" style="cursor: pointer; opacity: 0.8; font-size: 14px;"></i>
                </div>
                
                <div id="chat-history-dynamic" style="
                    flex-grow: 1; overflow-y: auto; padding: 12px; display: flex;
                    flex-direction: column; gap: 4px; background-color: var(--bg-color,#f8fafc); scroll-behavior: smooth;
                    min-height: 0; overscroll-behavior: contain;
                "></div>

                <!-- Input Container (Inside Floating Window) -->
                <div class="chat-input-container" style="
                    display: flex; background: var(--card-bg,white); border-top: 1px solid var(--border-color,#e2e8f0);
                    padding: 8px 12px; flex-direction: column; gap: 4px; width: 100%;
                ">
                    <!-- Attachment Preview -->
                    <div id="chat-attachment-preview" style="display:none; align-items:center; gap:8px; background:var(--control-bg,#f1f5f9); padding:6px 8px; border-radius:12px; border:1px solid var(--border-color,#e2e8f0); margin-top: 4px;">
                        <div id="chat-attachment-image-wrapper" style="display:none; width:36px; height:36px; flex-shrink:0;">
                            <img id="chat-attachment-image-preview" style="width:100%; height:100%; object-fit:cover; border-radius:4px; border:1px solid var(--border-color,#cbd5e1);" />
                        </div>
                        <i id="chat-attachment-icon-fallback" class="fa fa-paperclip" style="color:var(--text-muted,#64748b); font-size:12px;"></i>
                        <span id="chat-attachment-name" style="flex-grow:1; font-size:11px; color:var(--text-color,#1e293b); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></span>
                        <i class="fa fa-times" id="chat-attachment-clear" style="cursor:pointer; color:var(--text-muted,#94a3b8); font-size:12px;"></i>
                    </div>

                    <div style="display:flex; align-items:center; gap:8px; width: 100%;">
                        <button id="chat-attach-dynamic" style="background: none; border: none; color: var(--text-muted,#94a3b8); font-size: 18px; cursor: pointer; padding: 0;">
                            <i class="fa fa-paperclip"></i>
                        </button>
                        <textarea id="chat-input-dynamic" placeholder="Type a message..." style="
                            flex-grow: 1; border: none; padding: 8px 0; font-size: 13px; color: var(--text-color,inherit);
                            outline: none; resize: none; height: 36px; background: transparent;
                            max-height: 100px;
                        "></textarea>
                        <input type="file" id="chat-file-input-dynamic" style="display:none;">
                        
                        <!-- Send Button -->
                        <button id="chat-send-btn" style="
                            background: linear-gradient(135deg, #00b09b);
                            border: none;
                            color: white;
                            width: 32px;
                            height: 32px;
                            border-radius: 50%;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            cursor: pointer;
                            font-size: 14px;
                            box-shadow: 0 2px 6px rgba(0,0,0,0.1);
                            flex-shrink: 0;
                        ">
                            <i class="fa fa-paper-plane"></i>
                        </button>
                    </div>
                </div>
            </div>

            <!-- Bottom Row (Circular FAB) -->
            <div style="display: flex; align-items: flex-end; gap: 10px; width: 100%; justify-content: flex-end;">
                <!-- Circular FAB -->
                <div class="chatbot-fab" style="
                    position: relative;
                    width: 60px; height: 60px; background: linear-gradient(135deg, #00b09b);
                    color: white; border-radius: 50%; display: flex; align-items: center;
                    justify-content: center; font-size: 20px; cursor: pointer;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.15); flex-shrink: 0;
                    transition: transform 0.2s;
                ">
                    <img src="/assets/sahayog_ticket/images/chatbot2.png" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;" />
                    <!-- Count Badge (hidden by default, shown only on unread msgs) -->
                    <div class="chat-notification-dot" style="
                        position: absolute; top: -5px; right: -5px;
                        min-width: 18px; height: 18px;
                        background: #ff4d4f;
                        border-radius: 9px; border: 2px solid white;
                        display: none; align-items: center; justify-content: center;
                        font-size: 10px; font-weight: 700; color: white;
                        padding: 0 4px; line-height: 1;
                        font-family: 'Inter', sans-serif;
                    "></div>
                </div>
            </div>
        </div>
    `;

    $("body").append(html);

    let fab = $(".chatbot-fab");
    let win = $(".chatbot-floating-window");
    let input = $("#chat-input-dynamic");
    let file_input = $("#chat-file-input-dynamic");
    let selected_file = null;

    // Attachment Click -> Trigger Native File Browser
    $("#chat-attach-dynamic").on('click', () => file_input.click());

    file_input.on('change', function() {
        if (this.files && this.files[0]) {
            selected_file = this.files[0];
            $("#chat-attachment-name").text(selected_file.name);
            $("#chat-attachment-preview").css('display', 'flex');

            // Show image thumbnail if file is an image
            if (selected_file.type.startsWith('image/')) {
                let reader = new FileReader();
                reader.onload = function(e) {
                    $("#chat-attachment-image-preview").attr('src', e.target.result);
                    $("#chat-attachment-image-wrapper").show();
                    $("#chat-attachment-icon-fallback").hide();
                }
                reader.readAsDataURL(selected_file);
            } else {
                $("#chat-attachment-image-wrapper").hide();
                $("#chat-attachment-icon-fallback").show();
            }
            input.focus();
        }
    });

    $("#chat-attachment-clear").on('click', function() {
        selected_file = null;
        file_input.val('');
        $("#chat-attachment-preview").hide();
        $("#chat-attachment-image-preview").attr('src', '');
        $("#chat-attachment-image-wrapper").hide();
        $("#chat-attachment-icon-fallback").show();
    });

    // --- Notification Helpers ---
    const _ticket_seen_key = () => `chatbot_last_seen_${frm.docname}`;

    function mark_messages_seen() {
        // Store current UTC timestamp as last-seen for this ticket (local)
        localStorage.setItem(_ticket_seen_key(), new Date().toISOString());
        // Remove bounce and hide dot
        $(".chat-notification-dot").removeClass('chatbot-bouncing').fadeOut(200);
        // Also persist seen time on server (for WhatsApp tick rendering)
        frappe.call({
            method: "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.chat_utils.mark_ticket_chat_seen",
            args: { docname: frm.docname },
            freeze: false
        });
    }

    function check_unread_messages() {
        // Fetch ALL comments from others to count unread ones
        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "Comment",
                filters: {
                    reference_doctype: frm.doctype,
                    reference_name: frm.docname,
                    comment_type: ["in", ["Comment", "Attachment"]],
                    owner: ["!=", frappe.session.user]
                },
                fields: ["creation"],
                order_by: "creation desc",
                limit_page_length: 100
            },
            callback: function(r) {
                let dot = $(".chat-notification-dot");
                if (r.message && r.message.length > 0) {
                    let last_seen = localStorage.getItem(_ticket_seen_key());
                    // Count how many messages are newer than last_seen
                    let unread_count = last_seen
                        ? r.message.filter(c => new Date(c.creation) > new Date(last_seen)).length
                        : r.message.length;

                    if (unread_count > 0) {
                        // Show badge with count + bounce
                        dot.text(unread_count > 99 ? '99+' : unread_count);
                        dot.css('display', 'flex').addClass('chatbot-bouncing');
                    } else {
                        dot.removeClass('chatbot-bouncing');
                        if (dot.is(':visible')) dot.fadeOut(200);
                    }
                } else {
                    // No messages from others at all
                    dot.removeClass('chatbot-bouncing');
                    if (dot.is(':visible')) dot.fadeOut(200);
                }
            }
        });
    }

    // Initial check on load
    check_unread_messages();

    // Background poll every 15s, pause when tab is hidden
    window._chatbot_poll_timer = setInterval(function() {
        if (document.hidden) return;
        if ($(".chatbot-floating-window").is(':visible')) {
            frm.trigger("render_floating_chat_content");
        } else {
            check_unread_messages();
        }
    }, 15000);

    // FAB Action -> Click to Open Chat, Hide FAB
    fab.on('click', function() {
        mark_messages_seen(); // Mark as seen when opening
        fab.fadeOut(200, function() {
            win.css('display', 'flex').hide().fadeIn(200);
            // Force scroll to bottom on open
            setTimeout(() => chat_history.scrollTop(999999), 300);
            frm.trigger("render_floating_chat_content");
            input.focus();
        });
    });

    // Close Button -> Hide Chat, Show FAB
    $(".chat-close-trigger").on('click', () => {
        win.fadeOut(200, function() {
            fab.fadeIn(200);
        });
    });

    // Send Button Click
    $("#chat-send-btn").on('click', function() {
        send_chat_message();
    });

    // Enter to Send
    input.on('keydown', function(e) {
        if (e.key === 'Enter' && !e.shiftKey) { 
            e.preventDefault(); 
            send_chat_message(); 
        }
    });

    // Auto-resize Input
    input.on('input', function() {
        this.style.height = '36px';
        this.style.height = (this.scrollHeight) + 'px';
    });

    // Function to send message
    function send_chat_message() {
        let message = input.val().trim();
        if (!message && !selected_file) return;

        let send_btn = $("#chat-send-btn");
        input.prop('disabled', true);
        send_btn.css('opacity', '0.5').css('pointer-events', 'none');

        if (selected_file) {
            // Silent upload using XMLHttpRequest
            let xhr = new XMLHttpRequest();
            let formData = new FormData();
            formData.append("file", selected_file);
            formData.append("doctype", frm.doctype);
            formData.append("docname", frm.docname);
            formData.append("is_private", 0); // Public attachment

            xhr.open("POST", "/api/method/upload_file", true);
            xhr.setRequestHeader("X-Frappe-CSRF-Token", frappe.csrf_token);
            
            xhr.onload = function () {
                if (xhr.status === 200) {
                    if (message) {
                        send_comment(message);
                    } else {
                        finalize_send();
                    }
                } else {
                    frappe.show_alert({message: __("Upload failed"), indicator: "red"});
                    input.prop('disabled', false);
                    send_btn.css('opacity', '1').css('pointer-events', 'auto');
                }
            };

            xhr.onerror = function () {
                frappe.show_alert({message: __("Network error"), indicator: "red"});
                input.prop('disabled', false);
                send_btn.css('opacity', '1').css('pointer-events', 'auto');
            };

            xhr.send(formData);
        } else {
            send_comment(message);
        }

        function send_comment(content) {
            frappe.call({
                method: "frappe.desk.form.utils.add_comment",
                args: {
                    reference_doctype: frm.doctype, reference_name: frm.docname,
                    content: content, comment_by: frappe.session.user, comment_email: frappe.session.user
                },
                callback: function() {
                    finalize_send();
                }
            });
        }

        function finalize_send() {
            input.val('').prop('disabled', false).css('height', '36px');
            send_btn.css('opacity', '1').css('pointer-events', 'auto');
            selected_file = null;
            file_input.val('');
            $("#chat-attachment-preview").hide();
            $("#chat-attachment-image-preview").attr('src', '');
            $("#chat-attachment-image-wrapper").hide();
            $("#chat-attachment-icon-fallback").show();
            // User is active in chat — mark as seen so dot stays hidden
            localStorage.setItem(`chatbot_last_seen_${frm.docname}`, new Date().toISOString());
            frm.trigger("render_floating_chat_content");
            input.focus();
        }
    }

    // Click Outside to Close
    $(document).on('mousedown.chat_outside', function(e) {
        let wrapper = $(".chatbot-wrapper-global");
        // Don't close if clicking inside chatbot or any modal/overlay
        if (win.is(":visible") && 
            !wrapper.is(e.target) && wrapper.has(e.target).length === 0 &&
            !$(e.target).closest('.modal, .modal-backdrop, .frappe-control-popup, .file-uploader').length
        ) {
            $(".chat-close-trigger").click();
        }
    });

    // Navigation Cleanup
    frappe.router.on('change', () => {
        if (frappe.get_route()[0] !== 'Form' || frappe.get_route()[1] !== 'Sahayog Ticket') {
            $(".chatbot-wrapper-global").remove();
            $(document).off('mousedown.chat_outside');
            if (window._chatbot_poll_timer) {
                clearInterval(window._chatbot_poll_timer);
                window._chatbot_poll_timer = null;
            }
        }
    });
  },

  render_floating_chat_content: function (frm) {
    let chat_history = $("#chat-history-dynamic");
    
    frappe.call({
      method: "frappe.client.get_list",
      args: {
        doctype: "Comment",
        filters: { reference_doctype: frm.doctype, reference_name: frm.docname, comment_type: ["in", ["Comment", "Attachment", "Info"]] },
        fields: ["content", "owner", "creation", "comment_by", "comment_type"],
        order_by: "creation asc",
        limit_page_length: 200  // Limit to last 200 comments
      },
      callback: function (r) {
        // Skip re-render if message count hasn't changed
        if (frm._last_chat_count && r.message && r.message.length === frm._last_chat_count) {
          return;
        }
        if (r.message) frm._last_chat_count = r.message.length;
        
        let history = [];
        let senders = new Set();
        if (r.message) {
          r.message.forEach((c) => {
            let content = c.content;
            if (c.comment_type === "Attachment" && content) {
              let file_url = "";
              if (content.includes("<a")) {
                  let match = content.match(/href="([^"]+)"/);
                  if (match) file_url = match[1];
              } else if (content.trim().startsWith("/") || content.trim().startsWith("http")) {
                  file_url = content.trim();
              }

              if (file_url) {
                  let filename = decodeURIComponent(file_url.split("/").pop().split("?")[0]);
                  let file_ext = filename.split('.').pop().toLowerCase();
                  
                  // Truncate long filename (keep first 20 chars + ... + extension)
                  let display_name = filename;
                  if (filename.length > 30) {
                    let name_without_ext = filename.substring(0, filename.lastIndexOf('.'));
                    display_name = name_without_ext.substring(0, 20) + '...' + file_ext;
                  }
                  
                  let image_exts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];
                  
                  if (image_exts.includes(file_ext)) {
                      // IMAGE PREVIEW (WhatsApp style)
                      content = `<div style="margin: 4px 0;">
                                    <a href="${file_url}" target="_blank" style="display: block;">
                                        <img src="${file_url}" style="max-width: 100%; max-height: 180px; border-radius: 8px; border: 1px solid #e2e8f0; display: block; object-fit: cover;" onerror="this.src='/assets/frappe/images/default-image.svg'; this.style.opacity=0.5;"/>
                                    </a>
                                 </div>`;
                  } else {
                      // DOCUMENT CARD
                      let icon = "fa-file";
                      let icon_color = "#00b09b";
                      if (file_ext === 'pdf') { icon = "fa-file-pdf-o"; icon_color = "#e11d48"; }
                      else if (['doc', 'docx'].includes(file_ext)) { icon = "fa-file-word-o"; icon_color = "#2563eb"; }
                      else if (['xls', 'xlsx'].includes(file_ext)) { icon = "fa-file-excel-o"; icon_color = "#16a34a"; }
                      else if (['zip', 'rar', '7z'].includes(file_ext)) { icon = "fa-file-archive-o"; icon_color = "#7c3aed"; }

                      content = `<div style="display:flex; align-items:center; gap:8px; padding:6px; background: rgba(0,0,0,0.03); border-radius:10px; border: 1px solid rgba(0,0,0,0.05); margin: 4px 0;">
                                    <div style="width: 36px; height: 36px; background: white; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: ${icon_color}; font-size: 18px; box-shadow: 0 1px 2px rgba(0,0,0,0.08);">
                                        <i class="fa ${icon}"></i>
                                    </div>
                                    <div style="flex:1; overflow: hidden;">
                                        <a href="${file_url}" target="_blank" style="font-weight: 600; color: #1e293b; font-size: 12px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-decoration: none;" title="${filename}">
                                            ${display_name}
                                        </a>
                                        <div style="display: flex; gap: 6px; align-items: center; margin-top: 2px;">
                                            <span style="font-size: 9px; color: #64748b; text-transform: uppercase; font-weight: 700;">${file_ext}</span>
                                            <span style="width: 3px; height: 3px; background: #cbd5e1; border-radius: 50%;"></span>
                                            <span style="font-size: 9px; color: #94a3b8; cursor: pointer;" onclick="event.stopPropagation(); window.open('${file_url}', '_blank');">Click to open</span>
                                        </div>
                                    </div>
                                 </div>`;
                  }
              }
            }
            let sender = c.comment_by || c.owner;
            
            // Parse Info type for Re-open status
            if (c.comment_type === "Info" && content.includes("Re-open Remark")) {
              let reopenMatch = content.match(/Ticket Status from (\w+) to (\w+)/);
              let remarkMatch = content.match(/Re-open Remark from .*? to (.+?)(?:,|·|$)/s);
              
              if (reopenMatch && remarkMatch) {
                let fromStatus = reopenMatch[1];
                let toStatus = reopenMatch[2];
                let remark = remarkMatch[1].replace(/\.+$/, '').trim(); // Remove trailing dots
                content = `<b>Status Re-opened:</b> ${fromStatus} → ${toStatus}<br><b>Remark:</b> ${remark}`;
              }
            }
            
            history.push({ 
              type: c.comment_type, 
              content: content, 
              by: sender, 
              date: c.creation, 
              is_system: c.comment_type === "Info" 
            });
            if (sender && sender !== 'Administrator' && sender !== frappe.session.user) senders.add(sender);
          });
        }
        if (frm.doc.status_log) {
          frm.doc.status_log.forEach((log) => {
            if (log.status_remark) {
              let statusMsg = `<b>Status Changed:</b> ${log.from_status} → ${log.to_status}`;
              
              // Get actual remark from parent doc based on status type
              let actualRemark = '';
              if (log.to_status === 'In-Progress' && frm.doc.executive_remark) {
                actualRemark = frm.doc.executive_remark;
              } else if (log.to_status === 'Resolved' && frm.doc.resolved_remark) {
                actualRemark = frm.doc.resolved_remark;
              } else if (log.to_status === 'Open' && log.from_status === 'Resolved' && frm.doc.reopen_remark) {
                actualRemark = frm.doc.reopen_remark;
              }
              
              if (actualRemark) {
                statusMsg += `<br><b>Remark:</b> ${actualRemark}`;
              }
              
              history.push({ 
                type: "Status", 
                content: statusMsg, 
                by: log.status_change_by, 
                date: log.status_change_on, 
                is_system: true 
              });
              if (log.status_change_by && log.status_change_by !== 'Administrator' && log.status_change_by !== frappe.session.user) senders.add(log.status_change_by);
            }
          });
        }
        history.sort((a, b) => new Date(a.date) - new Date(b.date));

        // Helper: fetch seen_map then render
        function fetch_seen_and_render(history, emp_map) {
          frappe.call({
            method: "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.chat_utils.get_ticket_chat_seen",
            args: { docname: frm.docname },
            freeze: false,
            callback: function(seen_res) {
              let seen_map = seen_res.message || {};
              render_history(history, emp_map, seen_map);
            }
          });
        }

        // Fetch Employee details for senders
        if (senders.size > 0) {
          frappe.call({
            method: "frappe.client.get_list",
            args: {
              doctype: "Employee",
              filters: { user_id: ["in", Array.from(senders)] },
              fields: ["user_id", "employee_name", "employee_number", "name"]
            },
            callback: function(res) {
              let emp_map = {};
              (res.message || []).forEach(e => {
                emp_map[e.user_id] = { name: e.employee_name, id: e.employee_number || e.name };
              });
              fetch_seen_and_render(history, emp_map);
            }
          });
        } else {
          fetch_seen_and_render(history, {});
        }

        function render_history(history, emp_map, seen_map) {
          seen_map = seen_map || {};
          
          chat_history.empty();
          if (history.length === 0) chat_history.append('<p style="text-align:center; color:var(--text-muted,#94a3b8); font-size:11px; margin-top:10px;">No messages.</p>');
          let last_sender = null;
          history.forEach((item) => {
            let is_me = item.by === frappe.session.user;
            let time = frappe.datetime.get_time(item.date).split(':').slice(0, 2).join(':');
            if (item.is_system) {
              let system_user = '';
              if (item.type === 'Status') {
                if (item.by === frappe.session.user) {
                  system_user = ' by You';
                } else if (item.by === 'Administrator') {
                  system_user = ' by Administrator';
                } else {
                  let emp = emp_map[item.by];
                  let name = emp ? emp.name.split(' ')[0] : (item.by ? item.by.split('@')[0] : '');
                  system_user = name ? ` by ${name}` : '';
                }
              }
              chat_history.append(`<div style="align-self:center; background:var(--control-bg,#eef2f6); color:var(--text-muted,#64748b); padding:6px 12px; border-radius:12px; font-size:10px; text-align:left; max-width:85%; margin:4px 0; border:1px solid var(--border-color,#dfe5ec); word-wrap:break-word; white-space:normal;">${item.content}${system_user} ${time}</div>`);
              last_sender = null;
            } else {
              let show_sender = item.by !== last_sender;
              last_sender = item.by;
              
              let display_name = 'You';
              if (!is_me) {
                if (item.by === 'Administrator') {
                  display_name = 'Administrator';
                } else {
                  let emp = emp_map[item.by];
                  let first_name = emp ? emp.name.split(' ')[0] : (item.by.split('@')[0]);
                  let emp_id = emp ? emp.id : (item.by.split('@')[0]);
                  display_name = `${first_name} (${emp_id})`;
                }
              }

              // --- WhatsApp-style seen tick (only on current user's messages) ---
              let tick_html = '';
              if (is_me) {
                let msg_time = new Date(item.date);
                // Check if any OTHER user has a seen_time AFTER this message was created
                let is_seen_by_other = Object.entries(seen_map).some(([u, seen_time]) => {
                  return u !== frappe.session.user && new Date(seen_time) >= msg_time;
                });
                let tick_color  = is_seen_by_other ? '#2ae9f7' : 'rgba(255,255,255,0.92)';
                let tick_symbol = is_seen_by_other
                  ? '&#10003;&#10003;'   // ✓✓ double tick (seen)
                  : '&#10003;';          // ✓  single tick (sent)
                tick_html = `<span style="font-size:10px; color:${tick_color}; letter-spacing:-1.5px; line-height:1;">${tick_symbol}</span>`;
              }

              chat_history.append(`
                  <div style="display:flex; gap:6px; flex-direction:${is_me ? 'row-reverse' : 'row'}; align-self:${is_me ? 'flex-end' : 'flex-start'}; max-width:90%; ${!show_sender ? 'margin-top:-2px;' : ''}">
                      <div style="display:flex; flex-direction:column; align-items:${is_me ? 'flex-end' : 'flex-start'};">
                          ${show_sender ? `<div style="font-size:9px; font-weight:600; color:var(--text-muted,#64748b); margin:0 4px 1px 4px;">${display_name}</div>` : ''}
                           <div style="background:${is_me ? '#04665b' : 'var(--card-bg,white)'}; color:${is_me ? 'white' : 'var(--text-color,#1e293b)'}; padding:4px 8px; border-radius:${is_me ? '10px 10px 2px 10px' : '10px 10px 10px 2px'}; box-shadow:0 1px 2px rgba(0,0,0,0.05); font-size:11px; line-height:1.4; border:${is_me ? 'none' : '1px solid var(--border-color,#e2e8f0)'}; min-width: 60px;">
                               <div style="word-break:break-word;">
                                   ${item.content}
                                   <span style="display:inline-flex; align-items:center; float:right; margin-left:6px; margin-top:4px; gap:2px; white-space:nowrap;">
                                       <span style="font-size:8px; opacity:0.7; font-weight:500;">${time}</span>
                                       ${tick_html}
                                   </span>
                               </div>
                           </div>
                      </div>
                  </div>
              `);
            }
          });
          setTimeout(() => {
            // Always scroll to bottom (WhatsApp behavior - new messages priority)
            chat_history.scrollTop(chat_history[0].scrollHeight);
          }, 100);
        }
      }
    });
  },

  onload: function (frm) {
    if (!frm.is_new()) {
      // frm.trigger("set_intro");

      delete frm.__intro_shown;
      $("#custom-ticket-intro").remove();

      if (frm.is_new() || frm.is_dirty()) return;

      setTimeout(() => {
        render_safe_intro_always_visible(frm);
      }, 100);
      setup_notify_branch_button(frm);
    }
  },

  before_save: function (frm) {
    // Employee ID is set server-side in set_employee_id()
    if (frm.is_new()) return;

    // Re-sync `modified` with DB so comment/attachment activity bumps
    // (chat_notifications) don't trigger TimestampMismatchError on save
    try {
      const r = frappe.call({
        method: "frappe.client.get_value",
        args: {
          doctype: "Sahayog Ticket",
          filters: { name: frm.doc.name },
          fieldname: "modified",
        },
        async: false,
      }).r;
      if (r && r.message && r.message.modified) {
        frm.doc.modified = r.message.modified;
      }
    } catch (e) {
      // ignore - save proceeds with existing modified
    }
  },

  assigned_to: function (frm) {
    frm.trigger("hide_sensitive_timeline_comments");
    if (!frm.doc.assigned_to) return;

    frappe.db.get_value("User", frm.doc.assigned_to, "full_name", (r) => {
      if (r && r.full_name) {
        frm.set_value("assigned_to_name", r.full_name);
      }
    });

    if (frm.is_new()) return;

    frappe.call({
      method: "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.send_assignment_email",
      args: {
        ticket_name: frm.doc.name,
        assigned_to: frm.doc.assigned_to
      }
    });
  },

  show_password_to_employee: function (frm) {
    frm.trigger("hide_sensitive_timeline_comments");
  },

  dept_name: function (frm) {
    frm.trigger("hide_sensitive_timeline_comments");
    frm.refresh_field("ticket_type");
    frm.set_query("ticket_type", function () {
      return {
        filters: {
          department: frm.doc.dept_name,
          enable: "1",
        },
      };
    });
  },

  status: function (frm) {
    if (!frm.is_new() && ["Open", "In-Progress", "Resolved", "Closed"].includes(frm.doc.status)) {
      frm.set_df_property("description", "read_only", 1);
    } else {
      frm.set_df_property("description", "read_only", 0);
    }

    // Closing Remark is mandatory when status is set to Closed directly
    // (the Close button flow already collects it before changing status)
    if (
      !frm.is_new() &&
      frm.doc.status === "Closed" &&
      !(frm.doc.close_remark || "").trim()
    ) {
      const prev_status = frm._last_status || "Open";
      const d = new frappe.ui.Dialog({
        title: __("Enter Close Remark"),
        fields: [
          {
            label: "Close Remark",
            fieldname: "close_remark",
            fieldtype: "Small Text",
            reqd: 1,
          },
        ],
        primary_action_label: __("Submit"),
        primary_action: function () {
          const values = d.get_values();
          if (!values) return;
          frm.set_value("close_remark", values.close_remark);
          d.hide();
        },
      });
      d.onhide = function () {
        if (frm.doc.status === "Closed" && !(frm.doc.close_remark || "").trim()) {
          frm.set_value("status", prev_status);
        }
      };
      d.show();
    }

    frm._last_status = frm.doc.status;
  },

  priority: function (frm) {
    frm.trigger("priority_for_it");
  },

  // Custom methods
  create_asset_request: function (frm) {
    if (frm.doc.asset_request_id) {
      frm.add_custom_button(__("View Asset Request"), function () {
        frappe.set_route("Form", "Asset Request", frm.doc.asset_request_id);
      });
    } else if (
      frm.doc.status === "On-Hold" ||
      frm.doc.status === "In-Progress" ||
      (frm.doc.status === "Open" &&
        (frappe.user.has_role("IT Support Executive") ||
          frappe.user.has_role("Admin Support Executive") ||
          frappe.user.has_role("Stationery Store & Support Manager")))
    ) {
      frm.add_custom_button(__("Create Material Request"), function () {
        frappe.call({
          method: "frappe.client.get_value",
          args: {
            doctype: "Sahayog Settings",
            filters: { name: "Sahayog Settings" },
            fieldname: ["create_stockio_request"],
          },
          callback: function (r) {
            if (r.message && r.message.create_stockio_request == 1) {
              const dept_map = { IT: "it", Stationery: "Stationery", Admin: "Asset" };
              const mapped_dept = dept_map[frm.doc.dept_name] || "Purchase";
              const remark = frm.doc.description || "";

              const d = new frappe.ui.Dialog({
                title: "Create Employee Material Request",
                fields: [
                  {
                    fieldname: "info_section",
                    fieldtype: "HTML",
                    options: `
                      <p><b>Employee:</b> ${frm.doc.employee_id || "N/A"}</p>
                      <p><b>Department:</b> ${mapped_dept}</p>
                      <p><b>Remark:</b> ${remark ? "[Remark: " + remark + "]" : "N/A"}</p>
                    `,
                  },
                  {
                    fieldname: "items_table",
                    fieldtype: "Table",
                    label: "Items",
                    cannot_add_rows: false,
                    in_place_edit: true,
                    reqd: 1,
                    data: [{ item_code: "", quantity: 1 }],
                    fields: [
                      {
                        fieldname: "item_code",
                        fieldtype: "Link",
                        label: "Item Code",
                        options: "Item",
                        in_list_view: 1,
                        reqd: 1,
                        columns: 3,
                      },
                      {
                        fieldname: "quantity",
                        fieldtype: "Float",
                        label: "Qty",
                        default: 1,
                        in_list_view: 1,
                        reqd: 1,
                        columns: 1,
                      },
                    ],
                  },
                ],
                primary_action_label: "Create",
                primary_action() {
                  const items_data = d.get_values().items_table;
                  if (!items_data || !items_data.length) {
                    frappe.msgprint("Please add at least one item");
                    return;
                  }

                  d.hide();
                  frappe.call({
                    method: "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.create_emmr_from_ticket",
                    args: {
                      ticket_id: frm.doc.name,
                      items: JSON.stringify(items_data),
                    },
                    freeze: true,
                    freeze_message: "Creating Employee Material Request...",
                    callback: function (res) {
                      if (res.message && res.message.emmr_id) {
                        // status / close_remark / asset_request_id are now
                        // set server-side inside create_emmr_from_ticket
                        frm.reload_doc();
                        frappe.show_alert({
                          message: __("EMMR created: " + res.message.emmr_id),
                          indicator: "green",
                        }, 5);
                      } else {
                        frappe.show_alert({
                          message: __("Please Try Again"),
                          indicator: "red",
                        }, 5);
                      }
                    },
                  });
                },
              });
              d.show();
              return;
            }

            let request_department = "";
            if (frappe.user.has_role("IT Support Executive")) {
              request_department = "IT";
            } else if (frappe.user.has_role("Admin Support Executive")) {
              request_department = "Admin";
            } else if (frappe.user.has_role("Stationery Store & Support Manager")) {
              request_department = "Stationery";
            }

            frappe.confirm(
              __("Are you sure you want to create Asset Request?"),
              function () {
                frm.call({
                  method: "create_asset_request",
                  freeze: true,
                  freeze_message: "Internet Not Stable, Please Wait...",
                  args: {
                    ticket_id: frm.doc.name,
                    employee_id: frm.doc.employee_id,
                    request_to: request_department,
                  },
                  callback: function (response) {
                    if (response.message && response.message.asset_request_id) {
                      // status / close_remark / asset_request_id are now
                      // set server-side inside create_asset_request
                      frm.reload_doc();
                      frappe.show_alert(
                        {
                          message: __("Asset Request created successfully"),
                          indicator: "green",
                        },
                        5,
                      );
                    } else {
                      frappe.show_alert(
                        {
                          message: __("Please Try Again"),
                          indicator: "red",
                        },
                        5,
                      );
                    }
                  },
                });
              },
            );
          },
        });
      });
    }
  },
  //  custom buttons for assign to with search and bar chart representation[assign to the executive with least tickets pending]
  custom_buttons: function (frm) {
    // Only support-side managers get the pending-count assign dialog.
    // (Branch/Audit/Sales/etc. Manager roles no longer see it.)
    let hasSupportManagerRole = frappe.user_roles.some((role) =>
      role.toLowerCase().includes("support manager"),
    );

    if (hasSupportManagerRole) {
      frm.add_custom_button(__("Assign to"), function () {
        let assignedUser = frm.doc.assigned_to || "";
        frappe.call({
          method:
            "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.get_it_support_executives",
          args: { filters: JSON.stringify({ dept_name: frm.doc.dept_name }) },
          callback: function (r) {
            if (r.message && r.message.length) {
              // Convert r.message to array of objects for sorting
              let users = r.message.map((u) => {
                let match = u[1].match(/^(.*) \((\d+) tickets assigned\)$/);
                let name = match ? match[1].trim() : u[1];
                let count = match ? parseInt(match[2], 10) : 0;
                return { id: u[0], label: u[1], name: name, count: count };
              });

              // Sort: assigned user first, then ascending ticket count
              users.sort((a, b) => {
                if (a.id === assignedUser && b.id !== assignedUser) return -1;
                if (b.id === assignedUser && a.id !== assignedUser) return 1;
                return a.count - b.count;
              });

              // Calculate max count for scaling bars
              let maxCount = Math.max(...users.map((u) => u.count));

              // Build HTML header
              let html = `<div style="display:flex; font-weight:700; font-size:13px; color:#087b74; padding-left:29px; background:#e3f3f3; border-radius:11px 11px 0 0; border:1.5px solid #e0e3e7; margin-bottom:2px;">
                          <div style="width:32px; padding-right:54px;">#</div>
                          <div style="flex:1;">Executive</div>
                          <div style="width:110px; text-align:right; padding-right:53px;">Pending</div>
                        </div>`;

              // Build rows
              let index = 1;
              users.forEach((u) => {
                let barWidth = maxCount ? (u.count / maxCount) * 60 : 0;
                let isAssigned = u.id === assignedUser;

                html += `<div style="
                        display:flex; align-items:center; background:#f3f6f9; border-radius:0 0 11px 11px; 
                        border:1.5px solid #e0e3e7; margin:2px 0 10px 0; padding:0 18px;">
                        <div style="width:32px; text-align:center; color:#6c757d; font-size:12px; font-weight:600; margin-right:10px;">
                          ${index++}
                        </div>
                        <input type="radio" name="assigned_to" value="${
                          u.id
                        }" ${
                          isAssigned ? "checked" : ""
                        } style="margin-right:15px; accent-color:#087b74; width:18px;height:18px;">
                        <span style="flex:1; color:#087b74; font-size:12px; font-weight:600; display:flex; align-items:center;">
                          ${u.name}
                          ${
                            isAssigned
                              ? `<span style="background:#ff8f00; color:#fff; font-size:10px; padding:2px 6px; border-radius:8px; margin-left:10px;">Assigned</span>`
                              : ""
                          }
                        </span>
                        <span style="
                          width:110px; text-align:right;
                          display:flex; justify-content:flex-end; align-items:center;
                          background:#e3f3f3;color:#107561;
                          border-radius:10px; padding:0 15px;
                          font-size:15px; font-weight:600; border:1.2px solid #c0ebe9;">
                          ${u.count}
                          <span style="
                            display:inline-block; height:7px; border-radius:4px;
                            width:${barWidth}px; background:#2cbfae; margin-left:9px; transition:width .3s;">
                          </span>
                          <span style="font-weight:400; font-size:13px; color:#43786d; margin-left:4px;">Tickets</span>
                        </span>
                      </div>`;
              });

              let d = new frappe.ui.Dialog({
                title: __("Select Executive to Assign ticket"),
                fields: [
                  {
                    fieldtype: "HTML",
                    fieldname: "search_input",
                    options: `<input type="text" id="exec_search" placeholder="Search executives..." style="width: 100%; padding: 6px 8px; margin-bottom: 8px; font-size: 14px;">`,
                  },
                  {
                    fieldtype: "HTML",
                    fieldname: "user_html",
                    options: `<div id="exec_list_wrapper" style="max-height: 300px; overflow-y: auto;">${html}</div>`,
                  },
                ],
                primary_action_label: __("Assign"),
                primary_action: function () {
                  // Scope selection to dialog to avoid clashes with other dialogs/pages
                  let selected = d.$wrapper
                    .find("input[name='assigned_to']:checked")
                    .val();
                  if (!selected) {
                    frappe.msgprint(__("Please select a user."));
                    return;
                  }

                  // Set and save, then refresh the form once save completes
                  frm.set_value("assigned_to", selected);
                  frm.save().then(() => {
                    d.hide();
                    // Refresh current document instead of a full page reload
                    try {
                      frm.reload_doc();
                    } catch (e) {
                      // fallback to full reload if reload_doc isn't available
                      location.reload();
                    }
                  });
                },
              });

              // Show the dialog
              d.show();

              // Add search functionality scoped to the dialog wrapper to avoid global handlers
              d.$wrapper.on("input", "#exec_search", function () {
                let query = $(this).val().toLowerCase();
                d.$wrapper.find("#exec_list_wrapper > div").each(function () {
                  let text = $(this).text().toLowerCase();
                  $(this).toggle(text.indexOf(query) !== -1);
                });
              });
            }
          },
        });
      });
    } else {
    }
  },

  common_hidden_fields: function (frm) {
    frm.toggle_display("status", false);
    frm.toggle_display("assigned_it", false);
  },

  // password is visible only to the selected employee for one 15-minute
  // window (started when they open the ticket) and to admins.
  toggle_password_field: function (frm) {
    const set_hidden = (hidden) => frm.set_df_property("password", "hidden", hidden);
    const set_read_only = (ro) =>
      frm.set_df_property("password", "read_only", ro ? 1 : 0);

    if (frm._password_hide_timer) {
      clearTimeout(frm._password_hide_timer);
      frm._password_hide_timer = null;
    }

    if (frm.is_new()) {
      set_hidden(0);
      set_read_only(0);
      return;
    }

    set_hidden(1);
    frappe.call({
      method:
        "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.get_password_field_visibility",
      args: { ticket_name: frm.doc.name },
      freeze: false,
      callback: function (r) {
        const msg = r.message || {};
        const visible = !!msg.visible;

        if (visible) {
          set_hidden(0);
          set_read_only(0);
          if (msg.password) {
            frm.doc.password = msg.password;
            frm.refresh_field("password");
          }
        } else if (msg.expired) {
          // Window over: keep the field visible, but not the value.
          set_hidden(0);
          set_read_only(1);
          frm.doc.password = "********";
          frm.refresh_field("password");
        } else {
          set_hidden(1);
        }

        if (visible && msg.seconds_remaining > 0) {
          frm._password_hide_timer = setTimeout(function () {
            frm._password_hide_timer = null;
            set_read_only(1);
            frm.doc.password = "********";
            frm.refresh_field("password");
            frappe.show_alert(
              {
                message: __("Password visibility window expired"),
                indicator: "orange",
              },
              5
            );
          }, msg.seconds_remaining * 1000);
        }
      },
    });
  },

  hide_timeline: function (frm) {
    const hasSystemManagerRole = frappe.user_roles.includes("System Manager");
    let timeline_items = frm.timeline.wrapper.find(".timeline-item");

    timeline_items.each(function () {
      let item = $(this);
      let itemText = item.text();

      if (
        !hasSystemManagerRole &&
        (itemText.includes("OTP") ||
          itemText.includes("New Email") ||
          itemText.includes("Notification sent to"))
      ) {
        item.hide();
      }
    });

    frm.trigger("hide_sensitive_timeline_comments");
  },

  timeline_refresh: function (frm) {
    frm.trigger("hide_sensitive_timeline_comments");
    frm.trigger("hide_password_changes_from_timeline");
  },

  // Hide Password-field history entries (the old/new value) from the timeline
  // for every user, without changing any saved record.
  hide_password_changes_from_timeline: function (frm) {
    if (!frm.timeline || !frm.timeline.wrapper) return;
    frm.timeline.wrapper.find(".timeline-item").each(function () {
      const text = $(this).text();
      if (
        text.includes("Show Password to Employee") ||
        text.includes("changed the value of Password")
      ) {
        $(this).hide();
      }
    });
  },

  // CBS tickets: password/OTP comments only for assigned_to, the employee in
  // Show Password to Employee, and admins (System Manager / Administrator).
  hide_sensitive_timeline_comments: function (frm) {
    if (!frm.timeline || !frm.timeline.wrapper || frm.is_new()) return;
    if ((frm.doc.dept_name || "") !== "CBS") return;
    if (
      frappe.session.user === "Administrator" ||
      frappe.user_roles.includes("System Manager")
    ) {
      return;
    }

    const apply = function (visible) {
      frm.timeline.wrapper
        .find('.timeline-item[data-doctype="Comment"]')
        .each(function () {
          const item = $(this);
          if (!visible && is_sensitive_comment_text(item.text())) {
            item.hide();
            // Tag only the items hidden by this rule, so showing them again
            // later does not override hide_timeline's own OTP hiding.
            item.attr("data-pwd-comment-hidden", "1");
          } else if (visible && item.attr("data-pwd-comment-hidden") === "1") {
            item.show();
            item.removeAttr("data-pwd-comment-hidden");
          }
        });
    };

    frappe.call({
      method:
        "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.get_password_comment_visibility",
      args: { ticket_name: frm.doc.name },
      callback: function (r) {
        apply(!!(r.message && r.message.visible));
      },
      error: function () {
        // Fail closed: if visibility cannot be checked, hide the comments.
        apply(false);
      },
    });
  },

  Employee_hidden_fields: function (frm) {
    frm.trigger("common_hidden_fields");
    let user = frappe.session.user;
    let employee_user = frm.doc.employee_user_id;

    if (user == employee_user) {
    }
  },

  it_support_manager_fields_show: function (frm) {
    if (frappe.user.has_role("IT Support Manager")) {
      frm.toggle_display("assigned_it", true);
    }
  },

  // assign to button with user fetch from server side based on department & roles
  assign_to_button: function (frm) {
    const btn = frm.add_custom_button(__("Assign to"), async function () {
      if (!frm.doc.dept_name) {
        frappe.msgprint(__("Please select a Department first."));
        return;
      }

      // Get matching users from server
      frm.call({
        method: "get_users_by_departsection_roles",
        args: {
          departsection: frm.doc.dept_name,
        },
        callback: function (r) {
          if (r.message && r.message.length > 0) {
            frappe.prompt(
              {
                label: __("Assign to"),
                fieldname: "assigned_to",
                fieldtype: "Link",
                options: "User",
                reqd: 1,
                get_query: () => {
                  return {
                    filters: {
                      name: ["in", r.message], // r.message is an array of user emails
                    },
                  };
                },
              },
              function (values) {
                if (values.assigned_to) {
                  frm.set_value("assigned_to", values.assigned_to);

                  frm.save();
                } else {
                  frappe.msgprint(__("Please select a user to assign."));
                }
              },
            );
          } else {
            frappe.msgprint(__("No eligible users found for this department."));
          }
        },
      });
    });
    // Show first in its button group (minimal move, nothing else touched).
    try {
      const $b = $(btn);
      $b.prependTo($b.parent());
    } catch (e) {}
  },

  // in progress button : sets the status to In-Progress (NO remark prompt).
  // [COMMENTED OUT — mandatory-remark version, kept for reference only]
  // In_Progress_button: function (frm) {
  //   frm.add_custom_button(
  //     __("In-Progress"),
  //     function () {
  //       let currentOnHoldRemark = frm.doc.on_hold_remark || "";
  //       frappe.confirm(__("Do you want to set In-Progress "), function () {
  //         let d = new frappe.ui.Dialog({
  //           title: "Enter In-Progress Remarks",
  //           fields: [{ label: "In-Progress Remark", fieldname: "executive_remark",
  //                      fieldtype: "Small Text", reqd: 1,
  //                      default: currentOnHoldRemark }],
  //           size: "small",
  //           primary_action_label: "Submit",
  //           primary_action: function () {
  //             if (!d.fields_dict.executive_remark.get_value()) {
  //               frappe.msgprint(__("Please provide In-Progress remark."));
  //               return;
  //             }
  //             frm.set_value("executive_remark", d.fields_dict.executive_remark.get_value());
  //             frm.set_value("status", "In-Progress");
  //             frm.refresh_field("status");
  //             frm.set_value("assigned_to", frappe.session.user);
  //             frm.save();
  //             d.hide();
  //           },
  //         });
  //         d.show();
  //       });
  //     },
  //     __("Status"),
  //   );
  // },
  In_Progress_button: function (frm) {
    frm.add_custom_button(
      __("In-Progress"),
      function () {
        frappe.confirm(__("Do you want to set In-Progress "), function () {
          frm.set_value("status", "In-Progress");
          frm.refresh_field("status");
          frm.set_value("assigned_to", frappe.session.user);
          frm.save();
        });
      },
      __("Status"),
    );
  },

  // below function is for resolve button with remark dialog box : it will set the status to resolved with resolved remark
  resolve_button: function (frm) {
    frm.add_custom_button(
      __("Resolve"),
      function () {
        let user = frappe.session.user;
        frappe.confirm(__("Do you want to Resolve the Ticket "), function () {
          let d = new frappe.ui.Dialog({
            title: "Enter Resolve Remark",
            fields: [
              {
                label: "Resolve Remark",
                fieldname: "resolved_remark",
                fieldtype: "Small Text",
                reqd: 1,
              },
            ],
            size: "small",
            primary_action_label: "Submit",
            primary_action: function () {
              if (!d.fields_dict.resolved_remark.get_value()) {
                frappe.msgprint(__("Please provide Resolve remark."));
                return;
              }

              frm.set_value(
                "resolved_remark",
                d.fields_dict.resolved_remark.get_value(),
              );
              frm.set_value("status", "Resolved");
              frm.refresh_field("status");
              frm.set_value("ticket_resolved_by", user);
              frm.set_value(
                "ticket_resolved_on",
                frappe.datetime.now_datetime(),
              );
              frm.set_value("assigned_to", user);
              frm.save();
              d.hide();
            },
          });
          d.show();
        });
      },
      __("Status"),
    );
  },

  // below function is for reopen button with remark dialog box : it will set the status to open with reopen remark
  reopen_button: function (frm) {
    frm
      .add_custom_button(__("Re-Open"), function () {
        frappe.confirm(__("Do you want to Re-Open the Ticket?"), function () {
          const d = new frappe.ui.Dialog({
            title: __("Enter Re-Open Remark"),
            fields: [
              {
                label: "Re-Open Remark",
                fieldname: "reopen_remark",
                fieldtype: "Small Text",
                reqd: 1,
              },
            ],
            primary_action_label: __("Submit"),
            primary_action: function () {
              const values = d.get_values();
              if (!values) return;

              frm.set_value("reopen_remark", values.reopen_remark);
              frm.set_value("status", "Open");
              frm.refresh_field("status");
              frm.set_value("ticket_resolved_by", "");
              frm.set_value("ticket_resolved_user", "");
              frm.set_value("ticket_resolved_on", "");
              frm.save().then(() => {
                frappe.msgprint(__("Ticket has been re-opened."));
              });
              d.hide();
            },
          });
          d.show();
        });
      })
      .css({
        "background-color": "#FFA500",
        color: "white",
        "border-color": "#FF8C00",
      });
  },

  // below function is for close button with remark dialog box : it will set the status to closed with close remark
  close_button: function (frm) {
    frm
      .add_custom_button(__("Close"), function () {
        frappe.confirm(
          __(
            "Do you want to Close the Ticket? Once it is closed, it cannot be re-opened.",
          ),
          function () {
            const d = new frappe.ui.Dialog({
              title: __("Enter Close Remark"),
              fields: [
                {
                  label: "Close Remark",
                  fieldname: "close_remark",
                  fieldtype: "Small Text",
                  reqd: 1,
                },
              ],
              primary_action_label: __("Submit"),
              primary_action: function () {
                const values = d.get_values();
                if (!values) return;

                frm.set_value("close_remark", values.close_remark);
                frm.set_value("status", "Closed");
                frm.refresh_field("status");
                frm.save();
                d.hide();
              },
            });
            d.show();
          },
        );
      })
      .css({
        "background-color": "#DC143C",
        color: "white",
        "border-color": "#B22222",
      });
  },

  // below function is for executive remark button with remark dialog box : it will set the executive remark field
  executive_remark: function (frm) {
    frm.add_custom_button(
      __("Set Executive Remark"),
      function () {
        let currentRemark = frm.doc.executive_remark || "";

        let d = new frappe.ui.Dialog({
          title: "Executive Remark",
          fields: [
            {
              label: "Executive Remark",
              fieldname: "executive_remark",
              fieldtype: "Small Text",
              reqd: 1,
              default: currentRemark,
            },
          ],
          primary_action_label: "Save",
          primary_action: function () {
            let remark = d.get_value("executive_remark");

            if (!remark) {
              frappe.msgprint(__("Please enter the Executive Remark."));
              return;
            }

            frm.set_value("executive_remark", remark);
            frm.save();
            d.hide();
          },
        });

        d.show();
      },
      __("Actions"),
    );
  },

  // below function is for reset user password button with dialog box : it will allow manager or executive to reset password of any user
  // by entering user id usiing server side method
  reset_user_password: function (frm) {
    let hasManagerRole = frappe.user_roles.some(
      (role) =>
        role.toLowerCase().includes("manager") ||
        role.toLowerCase().includes("executive"),
    );

    if (hasManagerRole) {
      frm.add_custom_button(
        __("Reset User Password"),
        function () {
          let d = new frappe.ui.Dialog({
            title: __("Reset User Password"),
            fields: [
              {
                fieldtype: "Data",
                label: "User ID",
                fieldname: "user_id",
                reqd: 1,
              },
              {
                fieldtype: "Section Break",
              },
              {
                fieldtype: "HTML",
                fieldname: "user_info_html",
              },
            ],
            primary_action_label: __("Check"),
            primary_action(values) {
              if (!values.user_id) {
                frappe.msgprint(__("Please enter a User ID."));
                return;
              }

              frappe.call({
                method:
                  "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.get_user_details",
                args: { username: values.user_id },
                callback: function (r) {
                  if (r.message) {
                    // Show user info
                    d.set_value(
                      "user_info_html",
                      `<b>Full Name:</b> ${r.message.full_name}<br/>
                   <b>USER ID:</b> ${r.message.email}`,
                    );

                    // Change button to Reset Password
                    d.set_primary_action(
                      __("Reset Password"),
                      function (values) {
                        if (!values.user_id) {
                          frappe.msgprint(__("Please enter a new password."));
                          return;
                        }
                        frappe.call({
                          method:
                            "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.sahayog_ticket.reset_user_password",
                          args: {
                            email: r.message.email,
                            new_password: values.user_id,
                          },
                          callback: function (res) {
                            if (
                              res.message &&
                              res.message.message === "success"
                            ) {
                              frappe.show_alert(
                                __(
                                  "Password reset successfully for " +
                                    r.message.full_name,
                                ),
                              );
                              d.hide();
                            } else {
                              frappe.msgprint(
                                __(
                                  "Failed to reset password. Please try again.",
                                ),
                              );
                            }
                          },
                        });
                      },
                    );
                  } else {
                    // If user not found
                    d.set_value(
                      "user_info_html",
                      `<span style="color:red;">User not found.</span>`,
                    );
                    d.get_field("new_password").$wrapper.hide();
                    d.set_primary_action(__("Check"), d.primary_action);
                  }
                },
              });
            },
          });

          // Hide password field initially after dialog is rendered
          d.on_page_show = () => {
            d.get_field("new_password").$wrapper.hide();
          };

          // For older Frappe versions, use a timeout as fallback
          setTimeout(() => {
            d.get_field("new_password").$wrapper.hide();
          }, 300);

          d.show();
        },
        __("Actions"),
      );
    }
  },

  // hide sidebar options for non system manager users
  hide_sidebar_options(frm) {
    if (!frappe.user.has_role("System Manager")) {
      $(".form-assignments").hide();
      //$(".form-attachments").hide();
      $(".form-shared").hide();
      $(".form-tags").hide();
      //$(".form-sidebar-stats").hide();
      //$(".list-unstyled.sidebar-menu.text-muted").hide();
    }
  },

  // function to hide additional details from timeline for non system manager users hide details like OTP ,
  // email notification , viewed this etc
  hide_additional_details_from_timeline: function (frm) {
    const printButton = document.querySelector(
      'button[data-original-title="Print"]',
    );
    if (printButton) {
      printButton.style.display = "none";
    }

    // Hide the menu button
    const menuButton = document.querySelector(
      'button[data-original-title="Menu"]',
    );
    if (menuButton) {
      menuButton.style.display = "none";
    }
    // Check if the user has the "System Manager" role
    const hasSystemManagerRole = frappe.user_roles.includes("System Manager");

    // Get all timeline items
    let timeline_items = frm.timeline.wrapper.find(".timeline-item");

    // Iterate through timeline items and hide entries based on conditions
    timeline_items.each(function () {
      let item = $(this);
      let text = item.text();

      // Hide entries containing 'OTP' if the user is not a System Manager
      if (text.includes("OTP") && !hasSystemManagerRole) {
        item.hide();
      }

      // Hide entries containing 'Notification sent to'
      if (text.includes("Notification sent to") && !hasSystemManagerRole) {
        item.hide();
      }

      // Hide entries containing 'New Email'
      if (text.includes("New Email") && !hasSystemManagerRole) {
        item.hide();
      }

      // Hide entries containing 'viewed this'
      if (text.includes("viewed this") && !hasSystemManagerRole) {
        item.hide();
      }

      // Hide entries containing 'viewed this'
      if (text.includes("added rows") && !hasSystemManagerRole) {
        item.hide();
      }

      if (text.includes("last edited this") && !hasSystemManagerRole) {
        item.hide();
      }

      if (text.includes("created this") && !hasSystemManagerRole) {
        item.hide();
      }

      if (
        text.includes("changed the value of Employee Name from") &&
        !hasSystemManagerRole
      ) {
        item.hide();
      }

      if (text.includes("Notification sent") && !hasSystemManagerRole) {
        item.hide();
      }

      if (text.includes("added rows for Status Log") && !hasSystemManagerRole) {
        item.hide();
      }

      if (
        text.includes("Impersonated by ADMINISTRATOR") &&
        !hasSystemManagerRole
      ) {
        item.hide();
      }

      if (text.includes("added rows for Status Log") && !hasSystemManagerRole) {
        item.hide();
      }

      // Always hide sensitive password field changes from timeline (all users including admin)
      if (
        text.includes("Show Password to Employee") ||
        (text.includes("changed the value of Password") && text.includes("from"))
      ) {
        item.hide();
      }
    });
  },
});

//  iniate Notify Branch Button[send email to branch and employee get email data from employee doctype & sahayog branch doctype]
function setup_notify_branch_button(frm) {
  if (frm.is_new()) return;
  if (frm.is_disabled) return;

  frm.remove_custom_button(__("Reply to Ticket"));
  frm.remove_custom_button(__("Status"));

  // Status button (always visible, not dependent on Employee lookup)
  // For IT department tickets, hide the Status action button.
  if ((frm.doc.dept_name || "").trim().toLowerCase() !== "it") {
    frm.add_custom_button(__("Status"), async () => {
      // Get available statuses excluding current
      const allStatuses = ["Open", "In-Progress", "Resolved", "Closed"];
      const currentStatus = frm.doc.status || "Open";
      const otherStatuses = allStatuses.filter((s) => s !== currentStatus);

      const d = new frappe.ui.Dialog({
        title: __("Change Ticket Status"),
        fields: [
          {
            fieldname: "new_status",
            fieldtype: "Select",
            label: __("New Status"),
            options: otherStatuses.join("\n"),
            reqd: 1,
            default: otherStatuses[0],
            onchange: function () {
              // Update remark label based on selected status
              const status = d.get_value("new_status");
              if (status) {
                d.set_df_property("remark", "label", __("Remark for {0}", [status]));
              }
            },
          },
          {
            fieldname: "remark",
            fieldtype: "Small Text",
            label: __("Remark"),
            reqd: 1,
          },
        ],
        size: "small",
        primary_action_label: __("Update"),
        async primary_action(values) {
          const newStatus = values?.new_status;
          const remark = values?.remark;

          if (!newStatus || !remark) {
            frappe.msgprint(__("Please select status and enter remark."));
            return;
          }

          // Apply status change with remark
          frm.set_value("status", newStatus);
          frm.refresh_field("status");

          if (newStatus === "In-Progress") {
            frm.set_value("executive_remark", remark);
            frm.set_value("assigned_to", frappe.session.user);
          } else if (newStatus === "Resolved") {
            frm.set_value("resolved_remark", remark);
            frm.set_value("ticket_resolved_by", frappe.session.user);
            frm.set_value("ticket_resolved_on", frappe.datetime.now_datetime());
            frm.set_value("assigned_to", frappe.session.user);
          } else if (newStatus === "Closed") {
            frm.set_value("close_remark", remark);
          } else if (newStatus === "Open") {
            frm.set_value("reopen_remark", remark);
            frm.set_value("ticket_resolved_by", "");
            frm.set_value("ticket_resolved_user", "");
            frm.set_value("ticket_resolved_on", "");
          }

          frm.save();

          await frappe.call({
            method: "frappe.desk.form.utils.add_comment",
            args: {
              reference_doctype: frm.doctype,
              reference_name: frm.docname,
              content: remark,
              comment_by: frappe.session.user,
              comment_email: frappe.session.user,
            },
          });

          d.hide();
          frappe.show_alert(
            { message: __("Status updated successfully"), indicator: "green" },
            5,
          );
        },
      });

      // Set initial remark label
      if (otherStatuses.length) {
        d.set_df_property("remark", "label", __("Remark for {0}", [otherStatuses[0]]));
      }
      d.show();
    });
  }

  // Reply to Ticket button (depends on Employee lookup for prefill)
  frappe.db
    .get_value("Employee", { user_id: frm.doc.owner }, [
      "branch",
      "company_email",
      "name",
    ])
    .then(async (r) => {
      if (!r.message) return;

      const emp_branch = r.message.branch || "";
      const emp_email = r.message.company_email || "";
      const emp_id = r.message.name || "";

      frm.add_custom_button(__("Reply to Ticket"), async () => {
        const d = new frappe.ui.Dialog({
          title: __("Reply via Email"),
          fields: [
            {
              fieldname: "use_employee",
              fieldtype: "Check",
              label: __("Send to Employee Email"),
            },
            {
              fieldname: "use_branch",
              fieldtype: "Check",
              label: __("Send to Branch Email"),
            },

            {
              fieldname: "employee_id",
              fieldtype: "Data",
              label: __("Employee ID"),
              read_only: 1,
              hidden: 1,
            },
            {
              fieldname: "employee_email",
              fieldtype: "Data",
              label: __("Employee Email"),
              hidden: 1,
            },

            {
              fieldname: "branch_name",
              fieldtype: "Data",
              label: __("Branch"),
              read_only: 1,
              hidden: 1,
            },
            {
              fieldname: "branch_email",
              fieldtype: "Data",
              label: __("Branch Email"),
              hidden: 1,
            },

            {
              fieldname: "comment",
              fieldtype: "Small Text",
              label: __("Comment"),
              reqd: 1,
            },
          ],

          primary_action_label: __("Send"),
          async primary_action(values) {
            const recipients = [];

            // 🔹 EMPLOYEE → manual ONLY if email NOT in master
            if (values.use_employee && !emp_email && values.employee_email) {
              recipients.push(values.employee_email);
            }

            // 🔹 BRANCH → always manual
            if (values.use_branch && values.branch_email) {
              recipients.push(values.branch_email);
            }

            // ✅ ALWAYS CREATE COMMENT
            await frappe.call({
              method: "frappe.desk.form.utils.add_comment",
              args: {
                reference_doctype: frm.doctype,
                reference_name: frm.docname,
                content: values.comment,
                comment_by: frappe.session.user,
                comment_email: frappe.session.user,
              },
            });

            // Refresh History
            if($(".chatbot-floating-window").is(":visible")) {
                frm.trigger("render_floating_chat_content");
            }

            // ✅ SEND MANUAL EMAIL ONLY IF NEEDED
            if (recipients.length) {
              await frappe.call({
                method:
                  "sahayog.sahayog.api.comment_email.send_manual_ticket_notification",
                args: {
                  reference_name: frm.docname,
                  comment: values.comment,
                  recipient_emails: recipients,
                },
              });
            }

            d.hide();
            frappe.show_alert(
              { message: __("Reply added successfully"), indicator: "green" },
              5,
            );
          },
        });

        /* ================= EMPLOYEE PREFILL ================= */
        if (emp_email) {
          d.set_value("use_employee", 1);
          d.set_df_property("employee_id", "hidden", 0);
          d.set_df_property("employee_email", "hidden", 0);

          d.set_value("employee_id", emp_id);
          d.set_value("employee_email", emp_email);
          d.set_df_property("employee_email", "read_only", 1);
        }

        /* ================= BRANCH PREFILL ================= */
        let branch_email = "";
        let branch_name = "";

        if (emp_branch) {
          const key = emp_branch.toLowerCase().replace("branch", "").trim();

          const res = await frappe.call({
            method: "frappe.client.get_list",
            args: {
              doctype: "Sahayog Branch",
              fields: ["branch", "email"],
              filters: [["branch", "like", `%${key}%`]],
              limit_page_length: 1,
            },
          });

          if (res.message?.length) {
            branch_name = res.message[0].branch;
            branch_email = res.message[0].email || "";
          }
        }

        if (branch_email) {
          d.set_value("use_branch", 1);
          d.set_df_property("branch_name", "hidden", 0);
          d.set_df_property("branch_email", "hidden", 0);

          d.set_value("branch_name", branch_name);
          d.set_value("branch_email", branch_email);
          d.set_df_property("branch_email", "read_only", 1);
        }

        /* ================= TOGGLES ================= */
        d.fields_dict.use_employee.df.onchange = () => {
          const on = d.get_value("use_employee");
          d.set_df_property("employee_id", "hidden", !on);
          d.set_df_property("employee_email", "hidden", !on);

          if (on) {
            d.set_value("employee_id", emp_id || frm.doc.owner);
          }
          d.refresh();
        };

        d.fields_dict.use_branch.df.onchange = () => {
          const on = d.get_value("use_branch");
          d.set_df_property("branch_name", "hidden", !on);
          d.set_df_property("branch_email", "hidden", !on);
          d.refresh();
        };

        d.show();
      });
    });
}

// SAHAYOG TICKET INTRO RENDERING
function render_safe_intro_always_visible(frm) {
  if (!frm || !frm.doc || frm.__intro_shown || !frm.doc.employee_id) {
    return;
  }

  frm.__intro_shown = true;

  // ✅ REST API - Direct Employee Doctype query (WORKS EVERYWHERE)
  frappe.call({
    method: "frappe.client.get",
    args: {
      doctype: "Employee",
      filters: { employee_number: frm.doc.employee_id }, // Standard Employee field
    },
    freeze: false,
    callback: function (r) {
      if (r.message) {
        let data = r.message;

        // ✅ REAL EMPLOYEE FIELDS (standard Employee doctype)
        const emp_id = frm.doc.employee_id || "N/A";
        const full_name = data.employee_name || "Not specified";
        const emp_designation = data.designation || "Not specified";
        const emp_branch = data.branch || "Not specified";
        const emp_department = data.department || "Not specified";
        const emp_phone = data.cell_number || data.phone || "Not available";
        const emp_division = data.custom_division || "Not available";
        const emp_email = data.company_email || "Not available";

        // ✅ TICKET DATA (unchanged)
        const ticket_department = frm.doc.dept_name || "Not specified";
        const ticket_type = frm.doc.ticket_type || "Not specified";
        const ticket_tat = frm.doc.tat || "N/A";
        const is_resolved_or_closed = ["Resolved", "Closed"].includes(
          frm.doc.status || "",
        );
        const ticket_assigned_label = is_resolved_or_closed
          ? "Resolved by:"
          : "Assigned to:";
        let ticket_assigned_to = is_resolved_or_closed
          ? frm.doc.ticket_resolved_user || ""
          : frm.doc.assigned_to_name || "";

        if (!ticket_assigned_to) {
          ticket_assigned_to = "Executive will be assigned shortly.";
        }

        // ✅ YOUR EXACT SAME DESIGN
        const intro_html = `
          <div id="custom-ticket-intro" style="margin:20px 0">
            <div style="display:flex;align-items:center;padding:15px;background:var(--card-bg,#ededed);border-radius:8px;color:#006767;border:1px solid var(--border-color,#d3d3d3)">
              <img src="/assets/sahayog_ticket/images/profile.png"
                  style="width:60px;height:60px;border-radius:50%;margin-right:15px" />
              <div>
                <div style="font-size:16px;font-weight:bold">
                  ${full_name} - ${emp_id}
                </div>
                <div style="font-size:13px">
                  ${emp_designation}, ${emp_department}, ${emp_branch}, ${emp_division}<br>
                  Phone : ${emp_phone}, Email : ${emp_email}
                </div>
              </div>
            </div>

            <div style="margin-top:1px;border:1px solid var(--border-color,#d3d3d3);padding:10px;border-radius:6px;background:var(--card-bg,#ededed);font-family:Courier New">
              <div style="display:flex;flex-wrap:wrap;gap:20px;font-size:13px">
                <div><strong>Request To:</strong> ${ticket_department}</div>
                <div><strong>Issue:</strong> ${ticket_type}</div>
                <div><strong>TAT:</strong> ${ticket_tat}</div>
              </div>
              <div style="margin-top:8px">
                <strong>${ticket_assigned_label}</strong> 
                <span style="background:var(--control-bg,rgba(0,103,103,0.1));padding:4px 8px;border-radius:4px">${ticket_assigned_to}</span>
              </div>
            </div>
          </div>
        `;

        insert_intro_perfectly(intro_html);
      } else {
        render_safe_intro_fallback(frm);
      }
    },
    error: function () {
      render_safe_intro_fallback(frm);
    },
  });
}
// ✅ YOUR ORIGINAL FALLBACK (form data)
function render_safe_intro_fallback(frm) {
  const emp_id = frm.doc.employee_id || "N/A";
  const full_name =
    [frm.doc.emp_first_name, frm.doc.emp_last_name].filter(Boolean).join(" ") ||
    "Not specified";
  const emp_designation = frm.doc.designation || "Not specified";
  const emp_branch = frm.doc.branch_name || "Not specified";
  const emp_department = frm.doc.emp_department || "Not specified";
  const emp_phone = frm.doc.phone1 || "Not available";
  const emp_division = frm.doc.division || "Not available";
  const emp_email = frm.doc.company_email || "Not available";

  const ticket_department = frm.doc.dept_name || "Not specified";
  const ticket_type = frm.doc.ticket_type || "Not specified";
  const ticket_tat = frm.doc.tat || "N/A";
  const is_resolved_or_closed = ["Resolved", "Closed"].includes(
    frm.doc.status || "",
  );
  const ticket_assigned_label = is_resolved_or_closed
    ? "Resolved by:"
    : "Assigned to:";
  let ticket_assigned_to = is_resolved_or_closed
    ? frm.doc.ticket_resolved_user || ""
    : frm.doc.assigned_to_name || "";

  if (!ticket_assigned_to) {
    ticket_assigned_to = "Executive will be assigned shortly.";
  }

  const intro_html = `
    <div id="custom-ticket-intro" style="margin:20px 0">
      <div style="display:flex;align-items:center;padding:15px;background:var(--card-bg,#ededed);border-radius:8px;color:#006767;border:1px solid var(--border-color,#d3d3d3)">
        <img src="/assets/sahayog_ticket/images/profile.png"
            style="width:60px;height:60px;border-radius:50%;margin-right:15px" />
        <div>
          <div style="font-size:16px;font-weight:bold">
            ${full_name} - ${emp_id}
          </div>
          <div style="font-size:13px">
            ${emp_designation}, ${emp_department}, ${emp_branch}, ${emp_division}<br>
            Phone : ${emp_phone}, Email : ${emp_email}
          </div>
        </div>
      </div>
      <div style="margin-top:1px;border:1px solid var(--border-color,#d3d3d3);padding:10px;border-radius:6px;background:var(--card-bg,#ededed);font-family:Courier New">
        <div style="display:flex;flex-wrap:wrap;gap:20px;font-size:13px">
          <div><strong>Request To:</strong> ${ticket_department}</div>
          <div><strong>Issue:</strong> ${ticket_type}</div>
          <div><strong>TAT:</strong> ${ticket_tat}</div>
        </div>
        <div style="margin-top:8px">
          <strong>${ticket_assigned_label}</strong> 
          <span style="background:var(--control-bg,rgba(0,103,103,0.1));padding:4px 8px;border-radius:4px">${ticket_assigned_to}</span>
        </div>
      </div>
    </div>
  `;

  insert_intro_perfectly(intro_html);
}

function insert_intro_perfectly(html) {
  // ✅ CLEAN FIRST
  $("#custom-ticket-intro").remove();

  // ✅ MOST RELIABLE TARGETS
  const targets = [
    $(".form-wrapper").first(),
    $(".layout-wrapper").first(),
    $(".form-body").first(),
    $(".form-layout").first(),
    $(".page-content").first(),
    $("form").first(),
  ];

  let inserted = false;
  for (let target of targets) {
    if (target.length) {
      target.prepend(html);
      inserted = true;
      break;
    }
  }

  if (!inserted) {
    $("body").prepend(html);
  }

  // ✅ FORCE VISIBILITY
  setTimeout(() => {
    const intro = $("#custom-ticket-intro");
    if (intro.length) {
      intro
        .css({
          display: "block !important",
          visibility: "visible !important",
          opacity: "1 !important",
          position: "relative !important",
          "z-index": "9999 !important",
        })
        .show();
    } else {
    }
  }, 200);
}
// introZ

// --- end of sahayog_ticket.js ---

// Agent Service Request: Request Detail grid me sirf agent columns dikhao.
// Frappe grid columns ko depends_on nahi, DOM hidden control karta hai
// (setup_visible_columns ek baar compute hokar cache ho jata hai), isliye
// class-based CSS use kar rahe hain — header aur dono tarah ki rows par kaam karta hai.
frappe.ui.form.on("Sahayog Ticket", {
  ticket_type: function (frm) {
    frm.trigger("set_agent_request_columns");
  },
  set_agent_request_columns: function (frm) {
    const grid = frm.fields_dict.request_detail && frm.fields_dict.request_detail.grid;
    if (!grid) return;
    const is_agent = frm.doc.ticket_type === "Agent Service Request";
    const is_account = frm.doc.ticket_type === "Account Service Request";
    const account_cols = ["request_type", "request_status", "account_number", "account_type",
      "cif", "customer_name", "contact_number", "email"];
    const agent_cols = ["sub_type", "agent_code", "agent_name", "branch_code", "branch_name"];

    const safe_disp = function (fields, show) {
      fields.forEach(function (f) {
        try { grid.set_column_disp(f, show); } catch (e) { /* field not in this grid */ }
      });
    };
    const apply = function () {
      if (is_agent) {
        safe_disp(account_cols, false);
        safe_disp(agent_cols, true);
      } else if (is_account) {
        safe_disp(agent_cols, false);
        safe_disp(account_cols, true);
      } else {
        safe_disp(account_cols, true);
        safe_disp(agent_cols, true);
      }

      // Debug: recompute which fields pass the visible filter

      $(grid.wrapper)
        .toggleClass("agent-request-grid", is_agent)
        .toggleClass("account-request-grid", is_account);

      // Invalidate the cached visible_columns and rebuild the grid so the
      // header and rows reflect the new hidden flags immediately.
      try { grid.reset_grid(); } catch (e) { /* grid not ready */ }
      setTimeout(function () { sync_agent_authorizer_grid(frm); }, 0);
    };

    if (grid.wrapper) {
      apply();
    } else {
      // Grid not rendered yet; retry shortly.
      setTimeout(apply, 300);
    }

    if (!frappe._agent_grid_cols_css) {
      const sel = (cols, cls) => cols.map(f => `.${cls} [data-fieldname="${f}"]`).join(",");
      const hideSel = (prefix, cols) => cols.map(f => `${prefix} [data-fieldname="${f}"]`).join(",");
      frappe._agent_grid_cols_css = $("<style>")
        .text(
          sel(account_cols, "agent-request-grid") + "{display:none!important}" +
          sel(agent_cols, "account-request-grid") + "{display:none!important}" +
          hideSel(".agent-request-grid .agent-authorizer-row", AGENT_AUTHORIZER_GRID_FIELDS) +
            "{display:none!important}" +
          hideSel(".agent-request-grid.agent-authorizer-only .grid-heading-row",
            AGENT_AUTHORIZER_GRID_FIELDS) + "{display:none!important}"
        )
        .appendTo("head");
    }
  }
});

// start of ticket_item.js we are adding a button to fetch account details from external API
frappe.ui.form.on("Ticket Item", {
  get_account_details: function (frm, cdt, cdn) {
    let row = frappe.get_doc(cdt, cdn);

    if (!row.account_number) {
      frappe.msgprint({
        title: __("Validation Error"),
        message: __("Please enter Account Number first."),
        indicator: "red",
      });
      return;
    }

    frappe.call({
      method:
        "sahayog_ticket.sahayog_ticket.doctype.sahayog_ticket.account_api.get_account_details",
      args: {
        account_number: row.account_number,
      },
      freeze: true,
      freeze_message: __("Fetching Account Details..."),

      callback: function (r) {
        if (r.message) {
          // Update only UI fields (Not DB)
          frappe.model.set_value(cdt, cdn, "cif", r.message.cif);
          frappe.model.set_value(
            cdt,
            cdn,
            "customer_name",
            r.message.customer_name,
          );
          let contact_number = r.message.contact_number || "";
          // Strip +91 prefix if present
          if (contact_number.startsWith("+91")) {
            contact_number = contact_number.substring(3);
          }
          frappe.model.set_value(cdt, cdn, "contact_number", contact_number);
          frappe.model.set_value(
            cdt,
            cdn,
            "account_type",
            r.message.account_type,
          );
          frappe.model.set_value(cdt, cdn, "email", r.message.email);

          frm.refresh_field("ticket_items");

          frappe.show_alert({
            message: __("Account details fetched"),
            indicator: "green",
          });
        }
      },
    });
  },

  // File attach auto-posts a timeline comment which bumps the ticket's
  // modified timestamp; a later Save would throw "Document has been
  // modified". Sync only the timestamp (all unsaved edits preserved).
  attatchment: function (frm) {
    if (frm.is_new() || !frm.docname) return;
    frappe.db.get_value("Sahayog Ticket", frm.docname, "modified", (r) => {
      const m = r && r.message;
      const fresh = m && typeof m === "object" ? m.modified : m;
      if (fresh) frm.doc.modified = fresh;
    });
  },
});

// --- Agent Service Request: Agent Code -> Request Type -> dynamic update fields ---
// The child row uses a dedicated section (see ticket_item.json) so the fields
// actually render. Master-defined fields are rendered into the HTML field and
// their typed values are kept in the hidden request_values child table.
const AGENT_FIELDS_API =
  "sahayog_ticket.sahayog_ticket.page.agent_service.agent_service_api.get_fields";

function agent_row(frm, cdt, cdn) {
  return (locals[cdt] && locals[cdt][cdn]) || null;
}

function agent_dynamic_ctrl(frm, cdn) {
  const grid = frm.fields_dict.request_detail && frm.fields_dict.request_detail.grid;
  const row = grid && grid.grid_rows_by_docname[cdn];
  return row && row.grid_form && row.grid_form.fields_dict.agent_dynamic_fields;
}

function agent_item_key(row) {
  if (row && !row.item_key) {
    row.item_key = Math.random().toString(36).substring(2, 14);
  }
}

function agent_escape_html(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

// Fields whose value comes from the Agent master. When the agent changes,
// old prefilled values must go away just like Agent Name / Branch Code do.
const AGENT_PREFILL_KEYS = [
  "existing_account_number", "account_holder_name", "existing_mobile",
  "existing_authorizer_id", "existing_sol_id", "existing_branch",
  "operative_account", "savings_account", "security_account", "cif",
];

// Link field -> [doctype, field to read, target field to fill]
const AGENT_LINK_FILL = {
  // Authorizer ID fields are Data again; Employee link auto-fill disabled.
  // existing_authorizer_id: ["Employee", "employee_name", "existing_authorizer_name"],
  // new_authorizer_id: ["Employee", "employee_name", "new_authorizer_name"],
  new_sol_id: ["Sahayog Branch", "branch", "new_branch"],
};

// Auto-filled from a Link field, so the user should not type over it.
const AGENT_READONLY_KEYS = ["new_branch_code", "new_branch_name"];

// Authorizer ID stays a plain Data field (editable), but the matching name is
// auto-filled from Employee. The lookup is soft: an unknown code only shows a
// warning and never blocks saving, because legacy IDs are not in Employee.
const AGENT_AUTHORIZER_NAME_KEYS = {
  existing_authorizer_id: "existing_authorizer_name",
  new_authorizer_id: "new_authorizer_name",
};
const AGENT_AUTHORIZER_LOOKUP_API =
  "sahayog_ticket.sahayog_ticket.page.agent_service.agent_service_api.lookup_authorizer";
const AGENT_AUTHORIZER_SEARCH_API =
  "sahayog_ticket.sahayog_ticket.page.agent_service.agent_service_api.search_authorizers";


// Columns hidden only for Authorizer Mapping rows in the Request Detail grid.
const AGENT_AUTHORIZER_GRID_FIELDS = [
  "agent_code", "agent_name", "branch_code", "branch_name",
];

// One optional attachment is available for every Agent request type.
const AGENT_ATTACH_KEY = "attachment";

function agent_clear_prefill_values(frm, row) {
  const before = (frm.doc.request_values || []).length;
  frm.doc.request_values = (frm.doc.request_values || []).filter(function (v) {
    return v.item_key !== row.item_key || AGENT_PREFILL_KEYS.indexOf(v.field_key) === -1;
  });
  if ((frm.doc.request_values || []).length !== before) frm.dirty();
}

function agent_prefill_value(info, key, values) {
  const prefill = (info && info.prefill) || {};
  if (key === "existing_account_number") {
    const type = String((values && values.account_type) || "").trim();
    return ((info && info.account_numbers) || {})[type] || "";
  }
  return prefill[key] || "";
}

// ---------------------------------------------------------------------------
// Authorizer ID -> Employee Name (soft link)
// ---------------------------------------------------------------------------

function agent_authorizer_hint(input, message, isError) {
  const $input = $(input);
  const $hint = $input.closest(".agent-field").find(".agent-authorizer-hint");
  if ($hint.length) {
    $hint.text(message || "").toggle(!!message);
    $hint.css("color", isError ? "#d9534f" : "#6c757d");
  }
  $input.css("border-color", isError ? "#d9534f" : "");
  if (isError && message) $input.attr("title", message);
  else $input.removeAttr("title");
}

function agent_fill_authorizer_name(frm, cdt, cdn, ctrl, input, opts) {
  const key = $(input).data("key");
  const nameKey = AGENT_AUTHORIZER_NAME_KEYS[key];
  if (!nameKey) return;

  const raw = ($(input).val() || "").trim();
  const nameInput = $(ctrl.wrapper).find('.agent-val[data-key="' + nameKey + '"]');
  const silent = !!(opts && opts.silent);
  // Silent lookups run on render (prefilled / saved values). Do not mark an
  // untouched existing ticket dirty just because a name was auto-resolved.
  const shouldSync = function () {
    return !silent || frm.is_new() || frm.doc.__unsaved;
  };

  if (!raw) {
    nameInput.val("");
    agent_authorizer_hint(input, "", false);
    if (shouldSync()) sync_agent_values(frm, cdt, cdn);
    return;
  }

  frappe.call({
    method: AGENT_AUTHORIZER_LOOKUP_API,
    args: { code: raw },
    callback: function (r) {
      // Ignore a stale response if the user typed something else meanwhile.
      if (($(input).val() || "").trim() !== raw) return;
      const d = r.message || {};
      if (d.employee_name) {
        nameInput.val(d.employee_name);
        const info = [];
        if (d.branch_code || d.branch_name) {
          info.push("Branch: " + [d.branch_code, d.branch_name].filter(Boolean).join(" - "));
        }
        if (d.status && d.status !== "Active") info.push("Status: " + d.status);
        agent_authorizer_hint(input, info.join("  |  "), false);
      } else {
        nameInput.val("");
        agent_authorizer_hint(input, silent ? "" : "Employee not found for " + raw, true);
      }
      if (shouldSync()) sync_agent_values(frm, cdt, cdn);
    },
  });
}

function agent_setup_authorizer_input(frm, cdt, cdn, ctrl, input) {
  const $input = $(input);
  $input.attr("autocomplete", "off");

  if (typeof Awesomplete === "undefined") return;

  const aw = new Awesomplete(input, {
    minChars: 2,
    maxItems: 8,
    autoFirst: true,
    list: [],
    // Server already filtered the list; do not filter again client-side
    // (a "sah0951" query would otherwise drop the "9510" suggestions).
    filter: function () { return true; },
    item: function (item) {
      const li = document.createElement("li");
      li.textContent = item.label;
      return li;
    },
  });

  let seq = 0;
  const search = frappe.utils.debounce(function () {
    const text = ($input.val() || "").trim();
    if (text.length < 2) {
      aw.list = [];
      aw.evaluate();
      return;
    }
    const mySeq = ++seq;
    frappe.call({
      method: AGENT_AUTHORIZER_SEARCH_API,
      args: { txt: text, limit: 8 },
      callback: function (r) {
        if (mySeq !== seq) return;
        aw.list = (r.message || []).map(function (row) {
          return { label: row.label, value: row.value };
        });
        aw.evaluate();
        if (aw.list.length) aw.open();
      },
    });
  }, 250);

  $input.on("input.agent-authorizer", search);
  $input.on("awesomplete-selectcomplete", function () {
    agent_fill_authorizer_name(frm, cdt, cdn, ctrl, input);
  });
}

// Row-wise grid flags: Authorizer Mapping rows hide Agent Code/Name/Branch
// cells, and the column header hides too when every row is authorizer mapping.
function sync_agent_authorizer_grid(frm) {
  if (frm.doc.ticket_type !== "Agent Service Request") return;
  const grid = frm.fields_dict.request_detail && frm.fields_dict.request_detail.grid;
  if (!grid || !grid.wrapper) return;
  const rows = frm.doc.request_detail || [];
  const onlyAuthorizer = rows.length > 0 && rows.every(function (row) {
    return row.sub_type === "Agent Authorizer Mapping";
  });
  $(grid.wrapper).toggleClass("agent-authorizer-only", onlyAuthorizer);
  rows.forEach(function (row) {
    const gr = grid.grid_rows_by_docname && grid.grid_rows_by_docname[row.name];
    if (gr && gr.wrapper) {
      $(gr.wrapper).toggleClass(
        "agent-authorizer-row",
        row.sub_type === "Agent Authorizer Mapping"
      );
    }
  });
}

// Section labels "Old Agent Details" / "New Agent Details" should show only
// for Agent Customer Mapping. The section breaks stay for the other request
// types (layout/spacing unchanged); only their heading text is hidden.
function sync_agent_section_labels(frm, cdt, cdn) {
  if (frm.doc.ticket_type !== "Agent Service Request") return;
  const row = agent_row(frm, cdt, cdn);
  const grid = frm.fields_dict.request_detail && frm.fields_dict.request_detail.grid;
  const gr = grid && grid.grid_rows_by_docname && grid.grid_rows_by_docname[cdn];
  const form = gr && gr.grid_form;
  if (!row || !form || !form.wrapper) return;

  const show = row.sub_type === "Agent Customer Mapping";
  ["agent_old_details_section", "agent_new_details_section"].forEach(function (fieldname) {
    $(form.wrapper)
      .find('[data-fieldname="' + fieldname + '"] .section-head')
      .toggle(show);
  });
}

function render_agent_dynamic_fields(frm, cdt, cdn) {
  if (frm.doc.ticket_type !== "Agent Service Request") return;
  sync_agent_authorizer_grid(frm);
  const row = agent_row(frm, cdt, cdn);
  const ctrl = agent_dynamic_ctrl(frm, cdn);
  if (!row || !ctrl) return;
  agent_item_key(row);
  sync_agent_section_labels(frm, cdt, cdn);
  if (!row.sub_type) {
    ctrl._agent_fields = [];
    ctrl.html('<div class="text-muted small">Please select a Request Type.</div>');
    return;
  }
  frappe.call({
    method: AGENT_FIELDS_API,
    args: { sub_type: row.sub_type },
    callback: function (r) {
      const fields = r.message || [];
      ctrl._agent_fields = fields;

      // Request Type badla to purane field keys ki values hata do, warna
      // stale rows save ho jayengi.
      const allowedKeys = new Set(fields.map(function (f) { return f.field_key; }));
      allowedKeys.add(AGENT_ATTACH_KEY);
      const before = (frm.doc.request_values || []).length;
      frm.doc.request_values = (frm.doc.request_values || []).filter(function (v) {
        return v.item_key !== row.item_key || allowedKeys.has(v.field_key);
      });
      if ((frm.doc.request_values || []).length !== before) frm.dirty();

      if (!fields.length) {
        ctrl.html('<div class="text-muted small">Is Request Type ke liye koi field configure nahi hai.</div>');
        return;
      }
      const saved = {};
      (frm.doc.request_values || []).forEach(function (v) {
        if (v.item_key === row.item_key) {
          saved[v.field_key] = v.value_display || v.value_data || v.value_text || v.value_date || "";
        }
      });
      const prefillInfo = ctrl._agent_info || null;
      let appliedPrefill = false;
      let html = '<div class="agent-dynamic-fields" style="display:grid;' +
        'grid-template-columns:repeat(2,minmax(0,1fr));column-gap:12px;">';
      fields.forEach(function (f) {
        const key = f.field_key;
        let val = saved[key] || "";
        if (!val) {
          val = agent_prefill_value(prefillInfo, key, saved);
          if (val) appliedPrefill = true;
        }
        if (key === "action_type" && row.sub_type === "Agent Customer Mapping") {
          // Desk shows this as a static control beside Request Type. Keep a
          // hidden input so existing sync/validation code stays unchanged.
          html += '<input type="hidden" class="agent-val" data-key="action_type"' +
            ' value="' + agent_escape_html(val) + '">';
          return;
        }
        const condRequired = key === "new_agent_code" &&
          String(saved.action_type || "").trim().toLowerCase() === "modify";
        const star = (f.reqd || condRequired) ? ' <span class="text-danger">*</span>' : "";
        const fullWidth = f.field_type === "Small Text";
        html += '<div class="frappe-control agent-field" style="margin-bottom:10px;' +
          (fullWidth ? "grid-column:1 / -1;" : "") + '">';
        html += '<label class="control-label">' + agent_escape_html(f.label || key) + star + "</label>";
        if (f.field_type === "Small Text") {
          html += '<textarea class="form-control agent-val" data-key="' + agent_escape_html(key) +
            '" rows="2">' + agent_escape_html(val) + "</textarea>";
        } else if (f.field_type === "Select") {
          html += '<select class="form-control agent-val" data-key="' + agent_escape_html(key) + '"><option value=""></option>';
          String(f.options || "").split("\n").forEach(function (o) {
            o = o.trim();
            if (!o) return;
            html += '<option value="' + agent_escape_html(o) + '"' + (o === val ? " selected" : "") +
              ">" + agent_escape_html(o) + "</option>";
          });
          html += "</select>";
        } else if (f.field_type === "Link") {
          // Keep a hidden agent-val input so validation / sync stay unchanged.
          html += '<input type="hidden" class="agent-val" data-key="' + agent_escape_html(key) +
            '" value="' + agent_escape_html(val) + '">';
          // Authorizer ID fields are Data again; SAH0 link display disabled.
          // if (key === "existing_authorizer_id" || key === "new_authorizer_id") {
          //   html += '<div class="agent-link-control agent-sah0-field" data-key="' + agent_escape_html(key) +
          //     '" data-options="' + agent_escape_html(f.options || "Employee") + '"></div>';
          // } else {
          html += '<div class="agent-link-control" data-key="' + agent_escape_html(key) +
            '" data-options="' + agent_escape_html(f.options || "Employee") + '"></div>';
          // }
        } else if (f.field_type === "Date") {
          html += '<input type="date" class="form-control agent-val" data-key="' + agent_escape_html(key) +
            '" value="' + agent_escape_html(val) + '">';
        } else {
          const readonly = AGENT_READONLY_KEYS.indexOf(key) !== -1 ? " readonly" : "";
          const isAuthorizer = !!AGENT_AUTHORIZER_NAME_KEYS[key];
          html += '<input type="text" class="form-control agent-val' +
            (isAuthorizer ? " agent-authorizer-id" : "") +
            '" data-key="' + agent_escape_html(key) +
            '" value="' + agent_escape_html(val) + '"' + readonly + ">";
          if (isAuthorizer) {
            html += '<div class="agent-authorizer-hint" style="display:none;color:#d9534f;font-size:11px;margin-top:2px;"></div>';
          }
        }
        html += "</div>";
      });

      // Attachment (same for all request types).
      html += '<div class="frappe-control agent-field" style="margin-bottom:10px;grid-column:1 / -1;">';
      html += '<label class="control-label">Attachment</label>';
      html += '<input type="hidden" class="agent-val" data-key="' + AGENT_ATTACH_KEY +
        '" value="' + agent_escape_html(saved[AGENT_ATTACH_KEY] || "") + '">';
      html += '<div class="agent-attach-control" data-key="' + AGENT_ATTACH_KEY + '"></div>';
      html += "</div>";
      html += "</div>";
      ctrl.html(html);
      $(ctrl.wrapper).find(".agent-val.agent-authorizer-id").each(function () {
        agent_setup_authorizer_input(frm, cdt, cdn, ctrl, this);
        // Prefilled / saved value: resolve the name quietly (legacy IDs may
        // not exist in Employee, so no red warning on load).
        agent_fill_authorizer_name(frm, cdt, cdn, ctrl, this, { silent: true });
      });
      if (row.sub_type === "Agent Customer Mapping") {
        const actionVal = $(ctrl.wrapper).find('.agent-val[data-key="action_type"]').val() || "";
        frappe.model.set_value(cdt, cdn, "agent_action_type", actionVal);
      }
      $(ctrl.wrapper).find(".agent-attach-control").each(function () {
        const holder = $(this);
        const hidden = $(ctrl.wrapper).find('.agent-val[data-key="' + AGENT_ATTACH_KEY + '"]');
        let control;
        let initializing = true;
        control = frappe.ui.form.make_control({
          df: {
            fieldname: AGENT_ATTACH_KEY,
            fieldtype: "Attach",
            label: "Attachment",
            make_attachment_public: 1,
            options: {
              make_attachments_public: 1,
              allow_toggle_private: false,
              on_success: function (file) {
                if (!file || !file.file_url) return;
                control.set_value(file.file_url);
                hidden.val(file.file_url);
                sync_agent_values(frm, cdt, cdn);
              },
            },
          },
          parent: holder,
          only_input: true,
          render_input: 1,
          change: function () {
            if (initializing) return;
            hidden.val(control.value || control.get_value() || "");
            sync_agent_values(frm, cdt, cdn);
          },
        });
        const ready = function () { initializing = false; };
        $.when(control.set_value(hidden.val() || "")).then(ready, ready);
      });
      $(ctrl.wrapper).find(".agent-link-control").each(function () {
        const holder = $(this);
        const key = holder.data("key");
        const hidden = $(ctrl.wrapper).find('.agent-val[data-key="' + key + '"]');
        let control;
        let initializing = true;
        control = frappe.ui.form.make_control({
          df: {
            fieldname: key,
            fieldtype: "Link",
            options: holder.data("options") || "Employee",
            change: function () {
              if (initializing) return;
              const emp = control.get_value() || "";
              hidden.val(emp);
              // Display-only: field me SAH0 + employee ID dikhao.
              // Disabled: Authorizer ID fields are Data again.
              // if (holder.hasClass("agent-sah0-field")) {
              //   control.title_value_map = control.title_value_map || {};
              //   if (emp) control.title_value_map["SAH0" + emp] = emp;
              //   $(control.wrapper).find("input").val(emp ? ("SAH0" + emp) : "");
              // }
              // New Agent Code: agent details auto-fetch (name + branch).
              if (key === "new_agent_code") {
                const nameInput = function () {
                  return $(ctrl.wrapper).find('.agent-val[data-key="new_agent_name"]');
                };
                const branchCodeInput = function () {
                  return $(ctrl.wrapper).find('.agent-val[data-key="new_branch_code"]');
                };
                const branchNameInput = function () {
                  return $(ctrl.wrapper).find('.agent-val[data-key="new_branch_name"]');
                };
                if (!emp) {
                  nameInput().val("");
                  branchCodeInput().val("");
                  branchNameInput().val("");
                  sync_agent_values(frm, cdt, cdn);
                  return;
                }
                frappe.call({
                  method: "sahayog_ticket.sahayog_ticket.page.agent_service.agent_service_api.get_agent_details",
                  args: { agent_code: emp },
                  callback: function (r) {
                    if (hidden.val() !== emp) return;
                    const d = r.message || {};
                    nameInput().val(d.agent_name || "");
                    branchCodeInput().val(d.branch_code || "");
                    branchNameInput().val(d.branch_name || "");
                    sync_agent_values(frm, cdt, cdn);
                  },
                });
                return;
              }

              const fill = AGENT_LINK_FILL[key];
              if (fill) {
                const nameInput = function () {
                  return $(ctrl.wrapper).find('.agent-val[data-key="' + fill[2] + '"]');
                };
                if (!emp) {
                  nameInput().val("");
                } else {
                  frappe.call({
                    method: "frappe.client.get_value",
                    args: {
                      doctype: fill[0],
                      fieldname: fill[1],
                      filters: { name: emp },
                    },
                    callback: function (r) {
                      if (hidden.val() !== emp) return;
                      nameInput().val((r.message && r.message[fill[1]]) || "");
                      sync_agent_values(frm, cdt, cdn);
                    },
                  });
                }
              }
              sync_agent_values(frm, cdt, cdn);
            },
          },
          parent: holder,
          only_input: true,
          render_input: 1,
        });
        // SAH0 prefix display disabled; Authorizer ID fields are Data again.
        // control.is_title_link = function () { return false; };
        // const showSah0 = function () {
        //   if (!holder.hasClass("agent-sah0-field")) return;
        //   const v = hidden.val() || "";
        //   control.title_value_map = control.title_value_map || {};
        //   if (v) control.title_value_map["SAH0" + v] = v;
        //   $(control.wrapper).find("input").val(v ? ("SAH0" + v) : "");
        // };
        const ready = function () { initializing = false; };
        $.when(control.set_value(hidden.val() || "")).then(ready, ready);
      });
      $(ctrl.wrapper).find(".agent-val").off("change.agent").on("change.agent", function () {
        const changedKey = $(this).data("key");
        if (changedKey === "account_type") {
          const num = ((ctrl._agent_info && ctrl._agent_info.account_numbers) || {})[$(this).val()] || "";
          $(ctrl.wrapper).find('.agent-val[data-key="existing_account_number"]').val(num);
        }
        if (AGENT_AUTHORIZER_NAME_KEYS[changedKey]) {
          agent_fill_authorizer_name(frm, cdt, cdn, ctrl, this);
        }
        sync_agent_values(frm, cdt, cdn);
        if (changedKey === "action_type") {
          render_agent_dynamic_fields(frm, cdt, cdn);
        }
      });
      // Prefilled values never fire a change event; persist them explicitly.
      if (appliedPrefill) sync_agent_values(frm, cdt, cdn);
    },
  });
}

function sync_agent_values(frm, cdt, cdn) {
  const row = agent_row(frm, cdt, cdn);
  const ctrl = agent_dynamic_ctrl(frm, cdn);
  if (!row || !ctrl) return;
  // Ensure the row has an item_key before syncing, otherwise value rows
  // would be saved with a blank key and fail the mandatory check.
  agent_item_key(row);
  if (!row.item_key) {
    row.item_key = Math.random().toString(36).substring(2, 14);
  }
  const fields = ctrl._agent_fields || [];
  const values = {};
  $(ctrl.wrapper).find(".agent-val").each(function () {
    values[$(this).data("key")] = $(this).val() || "";
  });
  // Use Frappe's child-table API (clear + add_child) instead of direct
  // assignment, so the hidden request_values table stays in sync with the
  // form and no stale/blank rows are sent to the server.
  // Keep only valid rows belonging to OTHER items; drop blank/stale rows.
  const otherRows = (frm.doc.request_values || []).filter(function (v) {
    return v.item_key !== row.item_key
      && (v.item_key || "").trim() !== ""
      && (v.field_key || "").trim() !== "";
  });
  frm.clear_table("request_values");
  otherRows.forEach(function (v) {
    frm.add_child("request_values", {
      item_key: v.item_key || "",
      field_key: v.field_key || "",
      value_data: v.value_data,
      value_text: v.value_text,
      value_date: v.value_date,
      value_display: v.value_display || "",
    });
  });
  Object.keys(values).forEach(function (key) {
    const raw = values[key];
    if (!String(raw || "").trim()) return;
    const def = fields.find(function (f) { return f.field_key === key; }) || {};
    const ft = def.field_type || "Data";
    const child = frm.add_child("request_values", {
      item_key: row.item_key,
      field_key: key,
      value_data: null,
      value_text: null,
      value_date: null,
      value_display: String(raw),
    });
    if (ft === "Small Text") child.value_text = raw;
    else if (ft === "Date") child.value_date = raw || null;
    else child.value_data = raw;
  });
  frm.refresh_field("request_values");
  frm.dirty();
}

frappe.ui.form.on("Sahayog Ticket", {
  setup: function (frm) {
    frm.set_query("sub_type", "request_detail", function () {
      return { filters: { ticket_type: "Agent Service Request", is_active: 1 } };
    });
  },
  validate: function (frm) {
    if (frm.doc.ticket_type !== "Agent Service Request") return;
    const rows = frm.doc.request_detail || [];
    if (!rows.length) {
      frappe.throw("Please add one Request Detail for Agent Service Request.");
    }
    rows.forEach(function (row) {
      if (row.sub_type !== "Agent Authorizer Mapping" && !row.agent_code) {
        frappe.throw("Row #" + row.idx + ": Agent Code is required.");
      }
      if (!row.sub_type) {
        frappe.throw("Row #" + row.idx + ": Request Type is required.");
      }
      const ctrl = agent_dynamic_ctrl(frm, row.name);
      const readValue = function (key) {
        if (ctrl) {
          return $(ctrl.wrapper).find('.agent-val[data-key="' + key + '"]').val() || "";
        }
        const saved = (frm.doc.request_values || []).find(function (v) {
          return v.item_key === row.item_key && v.field_key === key;
        });
        return saved
          ? (saved.value_display || saved.value_data || saved.value_text || saved.value_date || "")
          : "";
      };
      if (row.sub_type === "Agent Customer Mapping" &&
          String(readValue("action_type") || "").trim().toLowerCase() === "modify" &&
          !String(readValue("new_agent_code") || "").trim()) {
        frappe.throw("Row #" + row.idx + ": New Agent Code is required.");
      }
      const fields = (ctrl && ctrl._agent_fields) || [];
      fields.forEach(function (f) {
        if (!f.reqd) return;
        let val = "";
        if (ctrl) {
          val = $(ctrl.wrapper)
            .find('.agent-val[data-key="' + f.field_key + '"]')
            .val() || "";
        } else {
          const saved = (frm.doc.request_values || []).find(function (v) {
            return v.item_key === row.item_key && v.field_key === f.field_key;
          });
          val = saved
            ? (saved.value_display || saved.value_data || saved.value_text || saved.value_date || "")
            : "";
        }
        if (!String(val || "").trim()) {
          frappe.throw(
            "Row #" + row.idx + ": " + (f.label || f.field_key) + " is required."
          );
        }
      });
    });
  },
});

frappe.ui.form.on("Ticket Item", {
  new: function (frm, cdt, cdn) {
    const row = agent_row(frm, cdt, cdn);
    if (frm.doc.ticket_type === "Agent Service Request" && row) {
      agent_item_key(row);
      frm.dirty();
    }
  },
  form_render: function (frm, cdt, cdn) {
    setTimeout(function () { render_agent_dynamic_fields(frm, cdt, cdn); }, 80);
  },
  agent_code: function (frm, cdt, cdn) {
    const row = agent_row(frm, cdt, cdn);
    if (!row || frm.doc.ticket_type !== "Agent Service Request") return;
    const ctrl = agent_dynamic_ctrl(frm, cdn);
    if (!row.agent_code) {
      if (ctrl) ctrl._agent_info = null;
      frappe.model.set_value(cdt, cdn, "agent_name", "");
      frappe.model.set_value(cdt, cdn, "branch_code", "");
      frappe.model.set_value(cdt, cdn, "branch_name", "");
      agent_clear_prefill_values(frm, row);
      render_agent_dynamic_fields(frm, cdt, cdn);
      return;
    }
    frappe.call({
      method:
        "sahayog_ticket.sahayog_ticket.page.agent_service.agent_service_api.get_agent_details",
      args: { agent_code: row.agent_code },
      callback: function (r) {
        const d = r.message || {};
        frappe.model.set_value(cdt, cdn, "agent_name", d.agent_name || "");
        frappe.model.set_value(cdt, cdn, "branch_code", d.branch_code || "");
        frappe.model.set_value(cdt, cdn, "branch_name", d.branch_name || "");
        if (ctrl) ctrl._agent_info = d;
        agent_clear_prefill_values(frm, row);
        render_agent_dynamic_fields(frm, cdt, cdn);
      },
    });
  },
  sub_type: function (frm, cdt, cdn) {
    const row = agent_row(frm, cdt, cdn);
    if (row && frm.doc.ticket_type === "Agent Service Request") {
      agent_item_key(row);
      frm.dirty();
      if (row.sub_type !== "Agent Customer Mapping" && row.agent_action_type) {
        frappe.model.set_value(cdt, cdn, "agent_action_type", "");
      }
    }
    render_agent_dynamic_fields(frm, cdt, cdn);
  },
  agent_action_type: function (frm, cdt, cdn) {
    const row = agent_row(frm, cdt, cdn);
    if (!row || row.sub_type !== "Agent Customer Mapping") return;
    const ctrl = agent_dynamic_ctrl(frm, cdn);
    const hidden = ctrl && $(ctrl.wrapper).find('.agent-val[data-key="action_type"]');
    if (!hidden || !hidden.length) return;
    const value = row.agent_action_type || "";
    if ((hidden.val() || "") === value) return;
    hidden.val(value).trigger("change");
  },
});
