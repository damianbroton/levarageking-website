(() => {
  "use strict";

  const SUPABASE_URL = "https://nkxlinsuqypxwztsykpq.supabase.co";
  const SUPABASE_KEY = "sb_publishable_icNM84RMFTDk-uXVi3Fh_Q_XKRDK7uG";
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: window.lkAuthStorage || window.localStorage }
  });
  const $ = (id) => document.getElementById(id);
  try { $("email").value = localStorage.getItem("lkAdminEmail") || ""; } catch {}
  const state = { session: null, role: "admin", page: "overview", navigationReady: false, orders: [], accounts: [], customers: [], products: [], activity: [], orderPage: 1, busy: false };
  const ORDER_PAGE_SIZE = 12;
  const TITLES = {
    overview: ["Overview", "Your orders, customers, and operations at a glance."],
    orders: ["Orders", "Review payments, update customers, and assign accounts."],
    accounts: ["Trading accounts", "Enter today’s net profit or loss. The current balance updates automatically."],
    customers: ["Customers", "Verified customer accounts and order history."],
    products: ["Products & prices", "Control storefront prices and availability."],
    team: ["Team access", "Manage who can work in the admin panel."],
    activity: ["Activity log", "A record of recent changes by your team."]
  };
  const STATUS_LABELS = {
    payment_submitted: "Payment submitted",
    pending_payment: "Awaiting payment",
    approved: "Approved",
    fulfilled: "Fulfilled",
    rejected: "Rejected"
  };
  const ORDER_STATUS_VALUES = ["payment_submitted", "pending_payment", "approved", "fulfilled", "rejected"];

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }
  function money(value) {
    return "£" + Number(value || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function dateTime(value) {
    if (!value) return "—";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  }
  function statusClass(status) {
    if (["approved", "fulfilled", "active", "completed"].includes(status)) return "green";
    if (["rejected", "breached"].includes(status)) return "red";
    if (["payment_submitted", "pending_payment", "awaiting_assignment"].includes(status)) return "amber";
    return "blue";
  }
  function statusPill(status) {
    return '<span class="pill ' + statusClass(status) + '">' + esc(STATUS_LABELS[status] || String(status || "Unknown").replaceAll("_", " ")) + "</span>";
  }
  function showMessage(message, type = "", target = "globalMessage") {
    const el = $(target);
    if (!el) return;
    el.textContent = message || "";
    el.className = "message" + (type ? " " + type : "");
  }
  let toastTimer;
  function toast(message, type = "success") {
    const el = $("toast");
    el.textContent = message;
    el.className = "toast " + type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 5200);
  }
  function setBusy(busy, text = "Connected") {
    state.busy = busy;
    $("syncText").textContent = busy ? text : "Connected";
  }
  function setPage(name, options = {}) {
    if (!TITLES[name] || (name === "team" && state.role !== "owner")) return;
    if (name !== state.page && options.history !== false) {
      window.history.pushState({ adminPage: name }, "", window.location.pathname + window.location.search + "#" + name);
    }
    state.page = name;
    document.querySelectorAll(".page").forEach((el) => el.classList.toggle("active", el.id === "page-" + name));
    document.querySelectorAll(".nav-button[data-page]").forEach((el) => el.classList.toggle("active", el.dataset.page === name));
    $("pageTitle").textContent = TITLES[name][0];
    $("pageSubtitle").textContent = TITLES[name][1];
    $("sidebar").classList.remove("open");
    if (name === "orders") renderOrders();
    if (name === "accounts") renderAccounts();
    if (name === "customers") renderCustomers();
    if (name === "products") renderProducts();
    if (name === "team") loadTeam().catch((error) => { $("teamList").innerHTML = '<div class="empty">Could not load team access: ' + esc(error.message) + '</div>'; });
    if (name === "activity") renderActivity();
  }
  function initializeNavigation() {
    if (state.navigationReady) return;
    const requested = window.location.hash.slice(1);
    state.page = TITLES[requested] && (requested !== "team" || state.role === "owner") ? requested : "overview";
    window.history.replaceState({ adminPage: state.page }, "", window.location.pathname + window.location.search + "#" + state.page);
    state.navigationReady = true;
  }
  async function checkSession() {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    if (!data.session) return showLogin();
    state.session = data.session;
    const { data: membership, error: roleError } = await db.from("lk_admins").select("user_id,role").eq("user_id", data.session.user.id).maybeSingle();
    if (roleError) throw new Error("Could not check admin access: " + roleError.message);
    if (!membership) {
      await db.auth.signOut();
      showLogin("This account has not been granted admin access.", true);
      return;
    }
    state.role = membership.role || "admin";
    initializeNavigation();
    showApp();
    await refreshAll();
  }
  function showLogin(message = "", isError = false) {
    $("loginShell").classList.remove("hidden");
    $("appShell").classList.add("hidden");
    if (message) showMessage(message, isError ? "error" : "", "loginMessage");
  }
  function showApp() {
    $("loginShell").classList.add("hidden");
    $("appShell").classList.remove("hidden");
    const email = state.session?.user?.email || "Signed in";
    $("sidebarEmail").textContent = email;
    $("topEmail").textContent = email;
    $("roleBadge").textContent = state.role.toUpperCase();
    $("teamNav").classList.toggle("hidden", state.role !== "owner");
  }
  async function refreshAll() {
    setBusy(true, "Refreshing workspace…");
    try {
      await Promise.all([loadOrders(), loadAccounts(), loadCustomers(), loadProducts(), loadActivity()]);
      renderOverview();
      setPage(state.page, { history: false });
      showMessage("");
    } catch (error) {
      showMessage(error.message || "Some workspace information could not be refreshed.", "error");
    } finally {
      setBusy(false);
    }
  }
  async function loadOrders() {
    const { data, error } = await db.from("lk_orders").select("*,lk_order_items(*)").order("created_at", { ascending: false }).limit(1000);
    if (error) throw new Error("Orders: " + error.message);
    state.orders = data || [];
  }
  async function loadAccounts() {
    const cols = "id,order_id,order_item_id,user_id,account_number_in_order,account_type,account_size,client_name,account_status,breach_reason,breach_notice_id,starting_balance,current_balance,daily_profit_loss,daily_profit_date,profit_target_text,daily_loss_limit_text,max_loss_limit_text,challenge_pass_status,challenge_target_reached_at,instant_funding_account_id,instant_funding_approved_at,instant_funding_approved_by,challenge_source_account_id,assigned_at,created_at,daily_updated_at,performance_updated_at,updated_at";
    const { data, error } = await db.from("lk_trading_accounts").select(cols).order("updated_at", { ascending: false }).limit(1000);
    if (error) throw new Error("Trading accounts: " + error.message);
    state.accounts = data || [];
  }
  async function loadCustomers() {
    const { data, error } = await db.rpc("lk_admin_verified_users");
    if (error) throw new Error("Customers: " + error.message);
    state.customers = data || [];
  }
  async function loadProducts() {
    const { data, error } = await db.from("lk_products").select("id,account_type,account_size,unit_price_gbp,active,updated_at").order("account_type").order("unit_price_gbp");
    if (error) throw new Error("Products: " + error.message);
    state.products = data || [];
  }
  async function loadActivity() {
    const { data, error } = await db.from("lk_admin_audit_log").select("id,actor_email,action,entity_type,entity_id,summary,created_at").order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error("Activity log: " + error.message);
    state.activity = data || [];
  }

  function renderOverview() {
    const orders = state.orders;
    const pending = orders.filter((o) => ["payment_submitted", "pending_payment"].includes(o.status));
    const revenue = orders.filter((o) => ["approved", "fulfilled"].includes(o.status)).reduce((sum, o) => sum + Number(o.total_gbp || 0), 0);
    const activeRows = state.accounts.filter((a) => String(a.account_status || "").toLowerCase() === "active");
    const activeAccounts = activeRows.length;
    const orderMap = new Map(orders.map((order) => [order.id, order]));
    $("metricOrders").textContent = orders.length.toLocaleString("en-GB");
    $("metricReview").textContent = pending.length.toLocaleString("en-GB");
    $("metricRevenue").textContent = money(revenue);
    $("metricAccounts").textContent = activeAccounts.toLocaleString("en-GB");
    const nav = $("navPending");
    nav.textContent = String(pending.length);
    nav.classList.toggle("hidden", !pending.length);
    const queue = $("overviewQueue");
    queue.innerHTML = pending.length ? pending.slice(0, 6).map((o) =>
      '<button class="queue-row" type="button" data-open-order="' + esc(o.id) + '"><span><strong>' + esc(o.order_number) + ' · ' + esc(o.customer_name) + '</strong><small>' + esc(o.customer_email) + ' · ' + dateTime(o.created_at) + '</small></span><span>' + statusPill(o.status) + '</span></button>'
    ).join("") : '<div class="empty">No orders need payment review right now.</div>';
    const recentPurchases = $("overviewPurchases");
    const latestPurchases = [...orders].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 8);
    recentPurchases.innerHTML = latestPurchases.length ? latestPurchases.map((o) => {
      const items = (o.lk_order_items || []).map((item) => {
        const quantity = Math.max(1, Number(item.quantity || 1));
        return quantity + " × " + (item.account_size || "Account") + (item.account_type ? " " + item.account_type : "");
      }).join(" · ") || "Account details unavailable";
      return '<button class="queue-row purchase-row" type="button" data-open-order="' + esc(o.id) + '"><span><strong>' + esc(o.customer_name || "Customer name not provided") + '</strong><small>' + esc(o.customer_email || "No email recorded") + '</small><small>' + esc(o.order_number || "Order") + ' · ' + esc(items) + ' · ' + dateTime(o.created_at) + '</small></span><span class="purchase-meta"><strong>' + money(o.total_gbp) + '</strong>' + statusPill(o.status) + '<small>View order →</small></span></button>';
    }).join("") : '<div class="empty">No customer purchases yet.</div>';
    const activity = $("overviewActivity");
    activity.innerHTML = state.activity.length ? state.activity.slice(0, 5).map((a) =>
      '<div class="queue-row"><span><strong>' + esc(a.summary) + '</strong><small>' + esc(a.actor_email || "System") + ' · ' + dateTime(a.created_at) + '</small></span>' + statusPill(a.action) + '</div>'
    ).join("") : '<div class="empty">New team and order actions will appear here.</div>';
    $("activeAccountPreview").textContent = activeRows.length ? activeRows.slice(0, 2).map((account) => (account.client_name || orderMap.get(account.order_id)?.customer_name || "Client name needed") + " · " + account.account_size).join(" · ") + (activeRows.length > 2 ? " · +" + (activeRows.length - 2) + " more" : "") : "No active client right now";
    $("activeAccountSummary").textContent = activeAccounts + (activeAccounts === 1 ? " active account" : " active accounts") + " · use Quick edit to update it";
    $("overviewAccounts").innerHTML = activeRows.length ? activeRows.slice(0, 5).map((account) => {
      const order = orderMap.get(account.order_id);
      return '<div class="overview-account-row"><span><strong>' + esc(account.client_name || order?.customer_name || "Client name needed") + ' · ' + esc(account.account_size) + '</strong><small>' + esc(order?.order_number || "Account") + ' · ' + esc(order?.customer_email || "") + '</small></span><span class="overview-account-meta"><span>Balance ' + money(account.current_balance) + ' · Today ' + money(account.daily_profit_loss) + '</span><button class="primary" type="button" data-edit-account="' + esc(account.id) + '">Quick edit</button></span></div>';
    }).join("") : '<div class="empty">No active trading accounts right now.</div>';
    const newest = [...state.customers].sort((a, b) => new Date(b.registered_at) - new Date(a.registered_at))[0];
    $("customerCount").textContent = state.customers.length.toLocaleString("en-GB");
    $("latestCustomer").textContent = newest?.full_name || newest?.email || "—";
    $("latestCustomerDate").textContent = newest ? dateTime(newest.registered_at) : "No verified registrations yet";
  }

  function filteredOrders() {
    const search = $("orderSearch").value.trim().toLowerCase();
    const status = $("orderStatusFilter").value;
    const days = $("orderDateFilter").value;
    const minDate = days === "all" ? null : Date.now() - Number(days) * 86400000;
    return state.orders.filter((order) => {
      if (status === "awaiting" && !["payment_submitted", "pending_payment"].includes(order.status)) return false;
      if (status === "approved" && !["approved", "fulfilled"].includes(order.status)) return false;
      if (status === "rejected" && order.status !== "rejected") return false;
      if (minDate && new Date(order.created_at).getTime() < minDate) return false;
      if (!search) return true;
      const items = (order.lk_order_items || []).map((item) => item.account_type + " " + item.account_size).join(" ");
      return [order.order_number, order.customer_name, order.customer_email, order.status, items].join(" ").toLowerCase().includes(search);
    });
  }
  function renderOrders() {
    const filtered = filteredOrders();
    const pages = Math.max(1, Math.ceil(filtered.length / ORDER_PAGE_SIZE));
    state.orderPage = Math.min(state.orderPage, pages);
    const start = (state.orderPage - 1) * ORDER_PAGE_SIZE;
    const visible = filtered.slice(start, start + ORDER_PAGE_SIZE);
    $("ordersSummary").textContent = filtered.length + " order(s) · showing " + (filtered.length ? start + 1 : 0) + "–" + Math.min(start + ORDER_PAGE_SIZE, filtered.length);
    $("ordersPageLabel").textContent = "Page " + state.orderPage + " of " + pages;
    $("ordersPrev").disabled = state.orderPage <= 1;
    $("ordersNext").disabled = state.orderPage >= pages;
    if (!visible.length) {
      $("ordersList").innerHTML = '<div class="empty">No orders match those filters.</div>';
      return;
    }
    $("ordersList").innerHTML = visible.map((order) => {
      try { return renderOrder(order); }
      catch (error) {
        console.error("Could not render order", order?.id, error);
        return '<article class="order-card"><div class="order-top"><div class="order-title"><strong>' + esc(order?.order_number || "Order") + ' · ' + esc(order?.customer_name || "Customer") + '</strong><small>' + esc(order?.customer_email || "") + '</small></div><div class="order-meta">' + money(order?.total_gbp) + '<small>' + dateTime(order?.created_at) + '</small></div></div><p class="status-text">This order was loaded but could not be displayed fully. Refresh the page or contact support if this continues.</p></article>';
      }
    }).join("");
  }
  function renderOrder(order) {
    const selectedAwaiting = ["payment_submitted", "pending_payment"].includes(order.status) ? order.status : "pending_payment";
    const selectedApproved = ["approved", "fulfilled"].includes(order.status) ? order.status : "approved";
    const statusOptions = [
      '<option value="' + selectedApproved + '" ' + (["approved", "fulfilled"].includes(order.status) ? "selected" : "") + '>Approved</option>',
      '<option value="rejected" ' + (order.status === "rejected" ? "selected" : "") + '>Rejected</option>',
      '<option value="' + selectedAwaiting + '" ' + (["payment_submitted", "pending_payment"].includes(order.status) ? "selected" : "") + '>Awaiting payment</option>'
    ].join("");
    const items = order.lk_order_items || [];
    const details = items.map((item) =>
      '<div class="item-line"><span>' + esc(item.account_type) + ' · ' + esc(item.account_size) + ' × ' + Number(item.quantity || 1) + '</span><strong>' + money(item.line_total_gbp) + '</strong></div>' + renderAssignments(order, item)
    ).join("");
    const open = ["payment_submitted", "pending_payment"].includes(order.status) ? " open" : "";
    return '<article class="order-card" id="order-' + esc(order.id) + '"><div class="order-top"><div class="order-title"><strong>' + esc(order.order_number) + ' · ' + esc(order.customer_name) + '</strong><small>' + esc(order.customer_email) + ' · ' + dateTime(order.created_at) + '</small></div><div class="order-meta">' + money(order.total_gbp) + '<small>' + esc(order.payment_method || "Payment method not recorded") + (order.transfer_reference ? " · Ref: " + esc(order.transfer_reference) : "") + '</small></div><div class="order-actions"><span>' + statusPill(order.status) + '</span><button class="secondary" data-toggle-details="' + esc(order.id) + '" type="button">Details</button></div></div><div class="order-details" data-details="' + esc(order.id) + '"' + (open ? "" : ' style="display:none"') + '><div class="detail-grid"><section class="detail-box"><h4>Items and account assignments</h4>' + (details || '<div class="muted-text">No line items found.</div>') + '</section><section class="detail-box order-control-box"><h4>Order controls</h4><div class="toolbar order-control-actions"><select class="control" id="status-' + esc(order.id) + '" aria-label="Order status for ' + esc(order.order_number) + '">' + statusOptions + '</select><button class="primary" type="button" data-save-order="' + esc(order.id) + '">Save status & notify</button></div><div class="field"><label for="note-' + esc(order.id) + '">CUSTOMER MESSAGE / ORDER NOTE</label><textarea class="control" id="note-' + esc(order.id) + '" rows="3" placeholder="Add a useful note for the customer">' + esc(order.admin_note || "") + '</textarea></div><p class="status-text">A customer email is sent only when the status changes. Editing the note alone will not send another status email.</p></section></div></div></article>';
  }
  function accountSizeAmount(value) {
    const parsed = Number(String(value || "").replace(/[^0-9.]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  function fixedAccountRules(accountType, accountSize, account = null) {
    const instant = String(accountType || "").toLowerCase().includes("instant");
    return {
      starting: account?.starting_balance ?? accountSizeAmount(accountSize),
      target: account?.profit_target_text || (instant ? "None" : "10%"),
      daily: account?.daily_loss_limit_text || "3%",
      maximum: account?.max_loss_limit_text || "10%"
    };
  }
  function challengeTargetAmount(account) {
    const raw = String(account?.profit_target_text || "").replace(/[^0-9.]/g, "");
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) return 0;
    return String(account.profit_target_text).includes("%") ? Number(account.starting_balance || 0) * value / 100 : value;
  }
  function challengeTargetMet(account) {
    return Boolean(account && String(account.account_type || "").toLowerCase().includes("challenge") &&
      account.challenge_pass_status !== "approved" && Number(account.current_balance || 0) >= Number(account.starting_balance || 0) + challengeTargetAmount(account));
  }
  function passAction(account) {
    if (account.instant_funding_account_id) return '<button class="quiet" type="button" data-email-stage="' + esc(account.instant_funding_account_id) + '">Send welcome email</button>';
    if (challengeTargetMet(account)) return '<button class="primary" type="button" data-confirm-pass="' + esc(account.id) + '">Confirm firm pass</button>';
    if (account.challenge_pass_status === "target_reached") return '<span class="pill amber">Target reached · awaiting firm confirmation</span>';
    return "";
  }
  function renderAssignments(order, item) {
    const approved = ["approved", "fulfilled"].includes(order.status);
    const units = Math.max(1, Math.min(5, Number(item.quantity || 1)));
    return Array.from({ length: units }, (_, index) => {
      const unit = index + 1;
      const account = state.accounts.find((a) => a.order_item_id === item.id && Number(a.account_number_in_order) === unit);
      const key = esc(order.id + "|" + item.id + "|" + unit);
      const status = account?.account_status || "awaiting_assignment";
      const editable = (approved || Boolean(account)) && status !== "breached";
      const disabled = editable ? "" : " disabled";
      const rules = fixedAccountRules(item.account_type, item.account_size, account);
      const currentBalance = account?.current_balance ?? rules.starting;
      const statusChoices = status === "breached" ? ["breached"] : ["awaiting_assignment", "active", "paused", "completed"];
      const statusControl = '<div class="field"><label>STATUS</label><select class="control" data-field="status"' + (status === "breached" ? " disabled" : disabled) + '>' + statusChoices.map((value) => '<option value="' + value + '" ' + (status === value ? 'selected' : '') + '>' + esc(STATUS_LABELS[value] || value.replaceAll("_", " ")) + '</option>').join("") + '</select>' + (status === "breached" ? '<small class="status-text">Edit breach reason in Trading Accounts Quick edit.</small><button class="quiet" type="button" data-edit-account="' + esc(account.id) + '">Edit breach message</button>' : '') + '</div>';
      return '<div class="assignment" data-assignment="' + key + '"><h4>Account ' + unit + ' of ' + units + ' · ' + esc(item.account_size) + ' ' + (account ? statusPill(status) : '<span class="pill amber">Awaiting assignment</span>') + '</h4><div class="assignment-grid"><div class="field"><label>CLIENT NAME</label><input class="control" data-field="client" value="' + esc(account?.client_name || order.customer_name || "") + '" placeholder="Customer name"' + disabled + '></div>' + statusControl + '</div><div class="assignment-rules"><div class="assignment-rule"><small>STARTING BALANCE · LOCKED</small><strong>' + money(rules.starting) + '</strong></div><div class="assignment-rule"><small>CURRENT BALANCE</small><strong>' + money(currentBalance) + '</strong></div><div class="assignment-rule"><small>PROFIT TARGET · LOCKED</small><strong>' + esc(rules.target) + '</strong></div><div class="assignment-rule"><small>DAILY LOSS · LOCKED</small><strong>' + esc(rules.daily) + '</strong></div><div class="assignment-rule"><small>MAX LOSS · LOCKED</small><strong>' + esc(rules.maximum) + '</strong></div></div><p class="status-text">Today’s P/L: ' + (Number(account?.daily_profit_loss || 0) > 0 ? "+" : "") + money(account?.daily_profit_loss || 0) + ' · use Quick edit to update performance.</p>' + (editable ? '<button class="primary" type="button" data-save-account="' + key + '">Save client and status</button>' : status === "breached" ? '<p class="status-text">Use Quick edit to manage this breach message.</p>' : '<p class="status-text">Approve payment before assigning this account.</p>') + (account ? passAction(account) : '') + '</div>';
    }).join("");
  }

  async function saveOrder(id) {
    const order = state.orders.find((item) => item.id === id);
    const status = $("status-" + id)?.value;
    const note = $("note-" + id)?.value || "";
    if (!order || !ORDER_STATUS_VALUES.includes(status)) return toast("Choose a valid order status.", "error");
    const changed = status !== order.status;
    const button = document.querySelector('[data-save-order="' + CSS.escape(id) + '"]');
    if (button) { button.disabled = true; button.textContent = "Saving…"; }
    try {
      const { error } = await db.from("lk_orders").update({ status, admin_note: note }).eq("id", id);
      if (error) throw error;
      let result = "Order saved.";
      if (changed) {
        const { data, error: emailError } = await db.functions.invoke("send-order-status-email", { body: { order_id: id, to: order.customer_email, customer_name: order.customer_name, order_number: order.order_number || id, total: order.total_gbp, admin_note: note, status } });
        if (emailError || (data?.ok !== true && data?.success !== true)) {
          result = "Order saved, but the customer email failed: " + await emailFailureMessage(emailError, data);
          toast(result, "error");
        } else if (data?.duplicate) {
          result = "Order saved. This status email was already sent for this order.";
          toast(result);
        } else {
          result = "Order updated and customer email accepted by the email service.";
          toast(result);
        }
      } else {
        result = "Order note saved. Status did not change, so no duplicate email was sent.";
        toast(result);
      }
      await Promise.all([loadOrders(), loadActivity()]);
      renderOverview(); renderOrders(); renderActivity();
    } catch (error) {
      toast("Could not save order: " + (error.message || "Please try again."), "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Save status & notify"; }
    }
  }
  async function saveTradingAccount(key) {
    const [orderId, itemId, unitRaw] = key.split("|");
    const order = state.orders.find((item) => item.id === orderId);
    const item = order?.lk_order_items?.find((line) => line.id === itemId);
    const unit = Number(unitRaw);
    const old = state.accounts.find((a) => a.order_item_id === itemId && Number(a.account_number_in_order) === unit);
    if (!order || !item || (!old && !["approved", "fulfilled"].includes(order.status))) return toast("Approve the payment before assigning a new account. Existing assignments can still be updated.", "error");
    const holder = [...document.querySelectorAll("[data-assignment]")].find((el) => el.dataset.assignment === key);
    if (!holder) return;
    const get = (name) => holder.querySelector('[data-field="' + name + '"]')?.value ?? "";
    const button = document.querySelector('[data-save-account="' + CSS.escape(key) + '"]');
    if (button) { button.disabled = true; button.textContent = "Saving…"; }
    try {
      const { error } = await db.rpc("lk_admin_save_trading_account", {
        p_order_id: order.id,
        p_order_item_id: item.id,
        p_account_number: unit,
        p_client_name: get("client").trim() || order.customer_name || "Customer",
        p_account_status: get("status") || "awaiting_assignment"
      });
      if (error) throw error;
      await Promise.all([loadAccounts(), loadActivity()]);
      renderAccounts(); renderActivity(); renderOrders(); renderOverview();
      toast(old ? "Client and account status saved. Locked account rules were not changed." : "Trading account created with the published locked rules.");
    } catch (error) {
      toast("Could not save account: " + (error.message || "Please try again."), "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Save client and status"; }
    }
  }

  function renderAccounts() {
    const search = $("accountSearch").value.trim().toLowerCase();
    const filter = $("accountStatusFilter").value;
    const orderMap = new Map(state.orders.map((o) => [o.id, o]));
    const rows = state.accounts.filter((a) => {
      const order = orderMap.get(a.order_id);
      if (filter !== "all" && String(a.account_status || "").toLowerCase() !== filter) return false;
      const haystack = [a.client_name, a.account_size, a.account_type, order?.order_number, order?.customer_email].join(" ").toLowerCase();
      return !search || haystack.includes(search);
    });
    $("accountsList").innerHTML = rows.length ? '<table class="data-table"><thead><tr><th>Client / Order</th><th>Account</th><th>Status</th><th>Starting · locked</th><th>Current</th><th>Total P/L</th><th>Today P/L</th><th>Last updated</th><th></th></tr></thead><tbody>' + rows.map((a) => {
      const order = orderMap.get(a.order_id);
      const pnl = Number(a.daily_profit_loss || 0);
      const total = Number(a.current_balance || 0) - Number(a.starting_balance || 0);
      const stage = a.instant_funding_account_id ? '<small>Instant Funding account created</small>' : a.challenge_pass_status === "target_reached" ? '<small>Target reached · awaiting firm confirmation</small>' : "";
      return '<tr><td><strong>' + esc(a.client_name || order?.customer_name || "Client name needed") + '</strong><small>' + esc(order?.order_number || "Order") + ' · ' + esc(order?.customer_email || "") + '</small></td><td>' + esc(a.account_size) + '<small>' + esc(a.account_type) + ' · #' + Number(a.account_number_in_order || 1) + '</small>' + stage + '</td><td>' + statusPill(String(a.account_status || "unknown").toLowerCase()) + '</td><td>' + money(a.starting_balance) + '</td><td>' + money(a.current_balance) + '</td><td class="' + (total >= 0 ? "success" : "error") + '">' + (total > 0 ? "+" : "") + money(total) + '</td><td class="' + (pnl >= 0 ? "success" : "error") + '">' + (pnl > 0 ? "+" : "") + money(pnl) + '</td><td>' + dateTime(a.daily_updated_at || a.performance_updated_at || a.updated_at) + '</td><td><div class="account-table-actions"><button class="primary" type="button" data-edit-account="' + esc(a.id) + '">Quick edit</button>' + passAction(a) + '<button class="quiet" type="button" data-open-order="' + esc(a.order_id) + '">Open order</button></div></td></tr>';
    }).join("") + '</tbody></table>' : '<div class="empty">No trading accounts match those filters.</div>';
  }

  function openAccountEditor(id) {
    const account = state.accounts.find((row) => row.id === id);
    if (!account) return toast("That account is no longer in the list. Refresh and try again.", "error");
    const order = state.orders.find((row) => row.id === account.order_id);
    $("accountEditId").value = account.id;
    $("accountEditTitle").textContent = "Quick edit " + (account.account_size || "trading account");
    $("accountEditSubtitle").textContent = [account.account_type, order?.order_number, order?.customer_email].filter(Boolean).join(" · ");
    $("accountEditClient").value = account.client_name || order?.customer_name || "";
    $("accountEditStatus").value = String(account.account_status || "awaiting_assignment").toLowerCase();
    $("accountEditStarting").value = account.starting_balance ?? "";
    $("accountEditBalance").value = account.current_balance ?? "";
    $("accountEditDaily").value = account.daily_profit_loss ?? 0;
    $("accountEditDaily").dataset.dirty = "false";
    $("accountEditTarget").value = account.profit_target_text || "";
    $("accountEditDailyLimit").value = account.daily_loss_limit_text || "";
    $("accountEditMaxLoss").value = account.max_loss_limit_text || "";
    $("accountEditBreachReason").value = account.breach_reason || "";
    $("sendBreachNotice").classList.add("hidden");
    updateBreachEditor();
    $("confirmAccountPass").classList.toggle("hidden", !challengeTargetMet(account));
    updateBalancePreview(account);
    showMessage("", "", "accountEditMessage");
    $("accountEditModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
    $("accountEditClient").focus();
  }
  function closeAccountEditor() {
    $("accountEditModal").classList.add("hidden");
    document.body.style.overflow = "";
  }
  function updateBreachEditor() {
    const account = state.accounts.find((row) => row.id === $("accountEditId").value);
    const breached = $("accountEditStatus").value === "breached";
    const hasSavedReason = Boolean(account?.breach_reason?.trim());
    const reasonIsSaved = hasSavedReason && $("accountEditBreachReason").value.trim() === account.breach_reason.trim();
    $("breachReasonField").classList.toggle("hidden", !breached && !hasSavedReason);
    $("accountEditBreachReason").required = breached;
    $("sendBreachNotice").classList.toggle("hidden", !breached || !reasonIsSaved);
  }
  function updateBalancePreview(account) {
    if (!account) return;
    const entered = Number($("accountEditDaily").value || 0);
    const today = new Date().toISOString().slice(0, 10);
    const priorToday = account.daily_profit_date === today ? Number(account.daily_profit_loss || 0) : 0;
    const nextBalance = Number(account.current_balance ?? account.starting_balance ?? 0) + entered - priorToday;
    $("accountEditBalance").value = nextBalance.toFixed(2);
  }
  async function saveAccountEditor(event) {
    event.preventDefault();
    const account = state.accounts.find((row) => row.id === $("accountEditId").value);
    if (!account) return showMessage("Account not found. Refresh the workspace and try again.", "error", "accountEditMessage");
    const daily = $("accountEditDaily").value === "" ? 0 : Number($("accountEditDaily").value);
    if (!Number.isFinite(daily)) {
      return showMessage("Enter a valid daily profit or loss. Use a negative number for a loss.", "error", "accountEditMessage");
    }
    const accountStatus = $("accountEditStatus").value;
    const breachReason = $("accountEditBreachReason").value.trim();
    if (accountStatus === "breached" && !breachReason) {
      updateBreachEditor();
      return showMessage("Add a clear breach reason for the customer before saving this status.", "error", "accountEditMessage");
    }
    const applyDaily = $("accountEditDaily").dataset.dirty === "true";
    const button = $("saveAccountEditor");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const { error } = await db.rpc("lk_admin_update_account_performance", {
        p_account_id: account.id,
        p_client_name: $("accountEditClient").value.trim() || "Customer",
        p_account_status: accountStatus,
        p_daily_profit_loss: daily,
        p_apply_daily_profit_loss: applyDaily,
        p_breach_reason: breachReason
      });
      if (error) throw error;
      await Promise.all([loadAccounts(), loadActivity()]);
      renderAccounts();
      renderOverview();
      renderActivity();
      const updated = state.accounts.find((row) => row.id === account.id);
      if (accountStatus === "breached") {
        $("accountEditBreachReason").value = updated?.breach_reason || breachReason;
        updateBreachEditor();
        const sent = await sendAccountBreachEmail(account.id);
        if (!sent) return showMessage("The breach and customer message were saved, but the email did not send. Check the email service, then use Send breach notice to retry.", "error", "accountEditMessage");
      }
      closeAccountEditor();
      toast(accountStatus === "breached" ? "Account breach saved and the customer notice was accepted by the email service." : updated?.challenge_pass_status === "target_reached" ? "Account updated. The profit target is met; confirm the prop firm pass when you have their approval." : "Account updated. Fixed challenge rules stayed locked.");
    } catch (error) {
      showMessage("Could not save this account: " + (error.message || "Please try again."), "error", "accountEditMessage");
    } finally {
      button.disabled = false;
      button.textContent = "Save account";
    }
  }

  async function emailFailureMessage(error, data) {
    if (data?.error) return String(data.error);
    const response = error?.context;
    if (response && typeof response.clone === "function") {
      try {
        const payload = await response.clone().json();
        if (payload?.error) return String(payload.error);
        if (payload?.message) return String(payload.message);
      } catch {}
    }
    return error?.message || "The email service did not return a reason. Check Supabase Edge Function logs.";
  }

  async function sendInstantFundingEmail(accountId) {
    const { data, error } = await db.functions.invoke("send-order-status-email", { body: { event: "instant_funding_activated", account_id: accountId } });
    if (error || (data?.ok !== true && data?.success !== true)) {
      toast("Instant Funding account is active, but the welcome email failed: " + await emailFailureMessage(error, data), "error");
      return false;
    }
    toast(data?.duplicate ? "The Instant Funding welcome email was already sent." : "Instant Funding welcome email sent.");
    return true;
  }
  async function sendAccountBreachEmail(accountId) {
    const { data, error } = await db.functions.invoke("send-order-status-email", { body: { event: "account_breached", account_id: accountId } });
    if (error || (data?.ok !== true && data?.success !== true)) {
      toast("Account was saved, but the breach email failed: " + await emailFailureMessage(error, data), "error");
      return false;
    }
    toast(data?.duplicate ? "The customer breach notice was already sent." : "Customer breach notice sent.");
    return true;
  }
  async function confirmChallengePass(accountId, explicitButton = null) {
    const account = state.accounts.find((row) => row.id === accountId);
    if (!account || !challengeTargetMet(account)) return toast("The saved balance has not reached the locked profit target yet.", "error");
    if (!window.confirm("Confirm that the prop firm has verified this challenge pass? This creates the Instant Funding account and emails the client.")) return;
    const button = explicitButton || document.querySelector('[data-confirm-pass="' + CSS.escape(accountId) + '"]') || $("confirmAccountPass");
    if (button) { button.disabled = true; button.textContent = "Creating Instant Funding…"; }
    try {
      const { data, error } = await db.rpc("lk_admin_confirm_challenge_pass", { p_account_id: accountId });
      if (error) throw error;
      const instantFundingId = Array.isArray(data) ? data[0] : data;
      if (typeof instantFundingId !== "string") throw new Error("The Instant Funding account was not returned by the database.");
      await Promise.all([loadAccounts(), loadActivity()]);
      renderAccounts(); renderActivity(); renderOverview(); renderOrders();
      closeAccountEditor();
      await sendInstantFundingEmail(instantFundingId);
    } catch (error) {
      toast("Could not confirm the challenge pass: " + (error.message || "Please try again."), "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Confirm prop firm pass & create Instant Funding account"; }
    }
  }

  function renderCustomers() {
    const search = $("customerSearch").value.trim().toLowerCase();
    const rows = [...state.customers].sort((a, b) => new Date(b.registered_at) - new Date(a.registered_at)).filter((u) => [u.full_name, u.email].join(" ").toLowerCase().includes(search));
    const count = $("customerCount");
    if (count) count.textContent = state.customers.length.toLocaleString("en-GB");
    $("customersList").innerHTML = rows.length ? '<table class="data-table"><thead><tr><th>Customer</th><th>Verified email</th><th>Registered</th><th>Email verified</th><th>Orders</th><th>Actions</th></tr></thead><tbody>' + rows.map((u) => {
      const orderCount = state.orders.filter((o) => o.user_id === u.user_id).length;
      return '<tr><td><strong>' + esc(u.full_name || "Customer") + '</strong></td><td>' + esc(u.email || "—") + '</td><td>' + dateTime(u.registered_at) + '</td><td>' + dateTime(u.email_verified_at) + '</td><td>' + orderCount + '</td><td><button class="quiet" type="button" data-customer-orders="' + esc(u.email || "") + '">View orders</button> <button class="quiet" type="button" data-copy-email="' + esc(u.email || "") + '">Copy email</button></td></tr>';
    }).join("") + '</tbody></table>' : '<div class="empty">No verified customers match that search.</div>';
  }

  function renderProducts() {
    if (!state.products.length) return $("productsList").innerHTML = '<div class="empty">No catalogue products were found.</div>';
    const groups = [...new Set(state.products.map((p) => p.account_type))];
    $("productsList").innerHTML = groups.map((group) => {
      const products = state.products.filter((p) => p.account_type === group);
      return '<section class="card product-group"><h3>' + esc(group) + '</h3><div class="data-table-wrap"><table class="data-table"><thead><tr><th>Account size</th><th>Price (GBP)</th><th>Storefront</th><th>Last changed</th><th></th></tr></thead><tbody>' + products.map((p) => '<tr><td><strong>' + esc(p.account_size) + '</strong></td><td><input aria-label="Price for ' + esc(p.account_size) + '" data-product-price="' + esc(p.id) + '" type="number" min="0" step="0.01" value="' + Number(p.unit_price_gbp).toFixed(2) + '"></td><td><label class="user-pill"><input data-product-active="' + esc(p.id) + '" type="checkbox" ' + (p.active ? "checked" : "") + '> <span>' + (p.active ? 'Visible' : 'Hidden') + '</span></label></td><td>' + dateTime(p.updated_at) + '</td><td><button class="primary" type="button" data-save-product="' + esc(p.id) + '">Save</button></td></tr>').join("") + '</tbody></table></div></section>';
    }).join("");
  }

  async function saveProduct(id) {
    const product = state.products.find((p) => p.id === id);
    const priceValue = document.querySelector('[data-product-price="' + CSS.escape(id) + '"]')?.value;
    const active = document.querySelector('[data-product-active="' + CSS.escape(id) + '"]')?.checked;
    const price = Number(priceValue);
    if (!product || !Number.isFinite(price) || price < 0) return toast("Enter a valid non-negative price.", "error");
    try {
      const { error } = await db.from("lk_products").update({ unit_price_gbp: price, active: Boolean(active), updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      await loadProducts(); renderProducts();
      toast("Storefront catalogue updated.");
    } catch (error) {
      toast("Could not update product: " + (error.message || "Please try again."), "error");
    }
  }

  async function loadTeam() {
    const { data, error } = await db.rpc("lk_admin_list_team");
    if (error) throw new Error(error.message);
    $("teamList").innerHTML = (data || []).map((member) => '<article class="card team-card"><div><strong>' + esc(member.full_name || member.email) + ' ' + (member.role === "owner" ? '<span class="pill blue">OWNER</span>' : '<span class="pill green">ADMIN</span>') + '</strong><small>' + esc(member.email) + ' · Added ' + dateTime(member.created_at) + '</small></div>' + (member.role === "admin" ? '<button class="danger" type="button" data-remove-member="' + esc(member.user_id) + '" data-member-email="' + esc(member.email) + '">Remove access</button>' : '<span class="muted">Owner account</span>') + '</article>').join("") || '<div class="empty">No team members have admin access.</div>';
  }
  async function addTeamMember(event) {
    event.preventDefault();
    const button = $("addTeamButton"); button.disabled = true; button.textContent = "Adding…";
    showMessage("", "", "teamMessage");
    try {
      const email = $("teamEmail").value.trim().toLowerCase();
      const { error } = await db.rpc("lk_admin_add_team_member", { p_email: email });
      if (error) throw error;
      $("teamEmail").value = "";
      await Promise.all([loadTeam(), loadActivity()]); renderActivity();
      showMessage("Admin access granted to " + email + ".", "success", "teamMessage");
      toast("Team member added.");
    } catch (error) {
      showMessage(error.message || "Could not add that team member.", "error", "teamMessage");
    } finally { button.disabled = false; button.textContent = "Grant admin access"; }
  }
  async function removeTeamMember(id, email) {
    if (!window.confirm("Remove admin access for " + email + "? Their customer account will stay active.")) return;
    try {
      const { error } = await db.rpc("lk_admin_remove_team_member", { p_user_id: id });
      if (error) throw error;
      await Promise.all([loadTeam(), loadActivity()]); renderActivity();
      toast("Admin access removed.");
    } catch (error) { toast("Could not remove access: " + (error.message || "Please try again."), "error"); }
  }

  function renderActivity() {
    const rows = state.activity;
    $("activityList").innerHTML = rows.length ? '<table class="data-table"><thead><tr><th>When</th><th>Team member</th><th>Action</th><th>Summary</th><th>Record</th></tr></thead><tbody>' + rows.map((a) => '<tr><td>' + dateTime(a.created_at) + '</td><td>' + esc(a.actor_email || "System") + '</td><td>' + statusPill(a.action) + '</td><td>' + esc(a.summary) + '</td><td>' + esc(a.entity_type) + (a.entity_id ? '<small>' + esc(a.entity_id) + '</small>' : "") + '</td></tr>').join("") + '</tbody></table>' : '<div class="empty">No activity has been recorded yet.</div>';
  }

  function downloadCsv(filename, rows) {
    if (!rows.length) return toast("There is nothing to export.", "error");
    const csv = rows.map((row) => row.map((cell) => '"' + String(cell ?? "").replaceAll('"', '""') + '"').join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    link.download = filename; link.click(); URL.revokeObjectURL(link.href);
  }
  function exportOrders() {
    const rows = [["Order number","Customer","Email","Status","Total GBP","Payment method","Transfer reference","Created"]];
    filteredOrders().forEach((o) => rows.push([o.order_number,o.customer_name,o.customer_email,o.status,o.total_gbp,o.payment_method,o.transfer_reference,o.created_at]));
    downloadCsv("levarageking-orders.csv", rows);
  }
  function exportCustomers() {
    const search = $("customerSearch").value.trim().toLowerCase();
    const rows = [["Name","Email","Registered","Email verified"]];
    state.customers.filter((u) => [u.full_name,u.email].join(" ").toLowerCase().includes(search)).forEach((u) => rows.push([u.full_name,u.email,u.registered_at,u.email_verified_at]));
    downloadCsv("levarageking-customers.csv", rows);
  }

  document.addEventListener("click", async (event) => {
    const nav = event.target.closest("[data-page]");
    if (nav) return setPage(nav.dataset.page);
    const go = event.target.closest("[data-go]");
    if (go) return setPage(go.dataset.go);
    const editAccount = event.target.closest("[data-edit-account]");
    if (editAccount) return openAccountEditor(editAccount.dataset.editAccount);
    const orderOpen = event.target.closest("[data-open-order]");
    if (orderOpen) {
      setPage("orders");
      const target = $("order-" + orderOpen.dataset.openOrder);
      if (target) { target.scrollIntoView({ behavior: "smooth", block: "start" }); const details = target.querySelector(".order-details"); if (details) details.style.display = "block"; }
      return;
    }
    const detailsButton = event.target.closest("[data-toggle-details]");
    if (detailsButton) {
      const section = document.querySelector('[data-details="' + CSS.escape(detailsButton.dataset.toggleDetails) + '"]');
      if (section) section.style.display = section.style.display === "none" ? "block" : "none";
      return;
    }
    const saveOrderButton = event.target.closest("[data-save-order]");
    if (saveOrderButton) return saveOrder(saveOrderButton.dataset.saveOrder);
    const saveAccountButton = event.target.closest("[data-save-account]");
    if (saveAccountButton) return saveTradingAccount(saveAccountButton.dataset.saveAccount);
    const confirmPassButton = event.target.closest("[data-confirm-pass]");
    if (confirmPassButton) return confirmChallengePass(confirmPassButton.dataset.confirmPass);
    const emailStageButton = event.target.closest("[data-email-stage]");
    if (emailStageButton) return sendInstantFundingEmail(emailStageButton.dataset.emailStage);
    const saveProductButton = event.target.closest("[data-save-product]");
    if (saveProductButton) return saveProduct(saveProductButton.dataset.saveProduct);
    const removeButton = event.target.closest("[data-remove-member]");
    if (removeButton) return removeTeamMember(removeButton.dataset.removeMember, removeButton.dataset.memberEmail);
    const customerOrders = event.target.closest("[data-customer-orders]");
    if (customerOrders) { setPage("orders"); $("orderSearch").value = customerOrders.dataset.customerOrders; state.orderPage = 1; renderOrders(); return; }
    const copy = event.target.closest("[data-copy-email]");
    if (copy) { try { await navigator.clipboard.writeText(copy.dataset.copyEmail); toast("Customer email copied."); } catch { toast("Clipboard access is unavailable in this browser.", "error"); } }
  });
  $("backPage").addEventListener("click", () => {
    if (window.history.length > 1) window.history.back();
    else window.location.href = "./index.html";
  });
  window.addEventListener("popstate", () => {
    const page = window.location.hash.slice(1);
    setPage(TITLES[page] ? page : "overview", { history: false });
  });
  $("accountEditForm").addEventListener("submit", saveAccountEditor);
  $("accountEditDaily").addEventListener("input", () => {
    $("accountEditDaily").dataset.dirty = "true";
    updateBalancePreview(state.accounts.find((row) => row.id === $("accountEditId").value));
  });
  $("accountEditStatus").addEventListener("change", updateBreachEditor);
  $("accountEditBreachReason").addEventListener("input", updateBreachEditor);
  $("sendBreachNotice").addEventListener("click", async () => {
    const account = state.accounts.find((row) => row.id === $("accountEditId").value);
    if (!account || account.account_status !== "breached" || !account.breach_reason?.trim() || $("accountEditBreachReason").value.trim() !== account.breach_reason.trim()) {
      return showMessage("Save the breach status and customer message before sending the notice.", "error", "accountEditMessage");
    }
    const button = $("sendBreachNotice");
    button.disabled = true;
    button.textContent = "Sending notice…";
    try { if (await sendAccountBreachEmail(account.id)) closeAccountEditor(); }
    finally { button.disabled = false; button.textContent = "Send breach notice"; }
  });
  $("confirmAccountPass").addEventListener("click", () => confirmChallengePass($("accountEditId").value, $("confirmAccountPass")));
  $("closeAccountEditor").addEventListener("click", closeAccountEditor);
  $("cancelAccountEditor").addEventListener("click", closeAccountEditor);
  $("accountEditModal").addEventListener("click", (event) => { if (event.target === $("accountEditModal")) closeAccountEditor(); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("accountEditModal").classList.contains("hidden")) closeAccountEditor(); });
  $("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault(); const button = $("signInButton"); button.disabled = true; button.textContent = "Signing in…";
    showMessage("Signing in…", "", "loginMessage");
    try {
      const { data, error } = await db.auth.signInWithPassword({ email: $("email").value.trim().toLowerCase(), password: $("password").value });
      if (error) throw error;
      if (!data.session) throw new Error("Sign-in completed but no session was returned.");
      try { localStorage.setItem("lkAdminEmail", $("email").value.trim().toLowerCase()); } catch {}
      $("password").value = "";
      state.session = data.session;
      await checkSession();
    } catch (error) { showMessage(error.message || "Unable to sign in.", "error", "loginMessage"); }
    finally { button.disabled = false; button.textContent = "Sign in"; }
  });
  $("logout").addEventListener("click", async () => { await db.auth.signOut(); state.session = null; showLogin(); });
  $("mobileMenu").addEventListener("click", () => $("sidebar").classList.toggle("open"));
  $("refreshPage").addEventListener("click", refreshAll);
  $("orderSearch").addEventListener("input", () => { state.orderPage = 1; renderOrders(); });
  $("orderStatusFilter").addEventListener("change", () => { state.orderPage = 1; renderOrders(); });
  $("orderDateFilter").addEventListener("change", () => { state.orderPage = 1; renderOrders(); });
  $("ordersPrev").addEventListener("click", () => { state.orderPage = Math.max(1, state.orderPage - 1); renderOrders(); });
  $("ordersNext").addEventListener("click", () => { state.orderPage += 1; renderOrders(); });
  $("accountSearch").addEventListener("input", renderAccounts);
  $("accountStatusFilter").addEventListener("change", renderAccounts);
  $("customerSearch").addEventListener("input", renderCustomers);
  $("refreshCustomers").addEventListener("click", async () => { try { await loadCustomers(); renderCustomers(); renderOverview(); toast("Customers refreshed."); } catch (e) { toast(e.message, "error"); } });
  $("refreshProducts").addEventListener("click", async () => { try { await loadProducts(); renderProducts(); toast("Catalogue refreshed."); } catch (e) { toast(e.message, "error"); } });
  $("refreshTeam").addEventListener("click", async () => { try { await loadTeam(); toast("Team refreshed."); } catch (e) { toast(e.message, "error"); } });
  $("refreshActivity").addEventListener("click", async () => { try { await loadActivity(); renderActivity(); renderOverview(); toast("Activity refreshed."); } catch (e) { toast(e.message, "error"); } });
  $("addTeamForm").addEventListener("submit", addTeamMember);
  $("exportOrders").addEventListener("click", exportOrders);
  $("exportCustomers").addEventListener("click", exportCustomers);

  db.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) { state.session = null; showLogin(); }
  });
  checkSession().catch((error) => showLogin(error.message || "Could not open the admin workspace.", true));
})();

