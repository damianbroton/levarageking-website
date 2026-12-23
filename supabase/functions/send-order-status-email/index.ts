import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import nodemailer from "npm:nodemailer@10.6.10";

const allowedOrigins = new Set([
  "https://damianbroton.github.io",
]);

const getCorsHeaders = (origin: string | null) => ({
  ...(origin && allowedOrigins.has(origin)
    ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
    : {}),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
});

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c] as string));

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}") as Record<string, string>;
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}") as Record<string, string>;
    const anonKey = publishableKeys.default || Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const gmailUser = Deno.env.get("GMAIL_USER");
    const gmailPassword = Deno.env.get("GMAIL_APP_PASSWORD");
    const emailFrom = Deno.env.get("EMAIL_FROM") || "LevarageKing <damianbroton386@gmail.com>";
    if (!supabaseUrl || !anonKey || !serviceKey || !gmailUser || !gmailPassword) {
      throw new Error("Email function is missing one or more required Supabase/Gmail secrets.");
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return new Response(JSON.stringify({ error: "Invalid session." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const body = await req.json();
    if (body?.event === "new_order_admin") {
      const orderId = String(body?.order_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
        return new Response(JSON.stringify({ error: "Invalid order reference." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: order, error: orderError } = await adminClient.from("lk_orders")
        .select("id,order_number,user_id,customer_name,customer_email,status,total_gbp,payment_method,transfer_reference,created_at")
        .eq("id", orderId).single();
      if (orderError || !order || order.user_id !== userData.user.id) {
        return new Response(JSON.stringify({ error: "You can only notify LevarageKing about your own order." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (!order.customer_email) throw new Error("The customer's email address is missing from this order.");
      if (!["pending_payment", "payment_submitted"].includes(String(order.status))) {
        throw new Error("The order is not in an awaiting-payment status, so the order confirmation emails were not sent.");
      }
      const { data: items, error: itemsError } = await adminClient.from("lk_order_items")
        .select("account_type,account_size,quantity,unit_price_gbp,line_total_gbp")
        .eq("order_id", orderId);
      if (itemsError || !items?.length) throw new Error("The order was saved, but its items could not be loaded for the notification.");

      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: gmailUser, pass: gmailPassword },
      });
      const customerName = order.customer_name || "Customer";
      const orderNumber = order.order_number || order.id;
      const amount = Number(order.total_gbp).toLocaleString("en-GB", { style: "currency", currency: "GBP" });
      const itemText = items.map((item) => `${Number(item.quantity || 1)} × ${item.account_size} ${item.account_type} — £${Number(item.line_total_gbp || 0).toFixed(2)}`).join("\\n");
      const itemHtml = items.map((item) => `<tr><td style="padding:9px;border-bottom:1px solid #342a45">${escapeHtml(item.quantity)} × ${escapeHtml(item.account_size)} ${escapeHtml(item.account_type)}</td><td style="padding:9px;border-bottom:1px solid #342a45;text-align:right">${escapeHtml(Number(item.line_total_gbp || 0).toLocaleString("en-GB", { style: "currency", currency: "GBP" }))}</td></tr>`).join("");
      const method = escapeHtml(order.payment_method || "Not recorded");
      const reference = escapeHtml(order.transfer_reference || "Not provided");
      const submitted = new Date(order.created_at).toLocaleString("en-GB", { timeZone: "Europe/Gibraltar" });

      // Send and record each message independently. If one send fails, its log is removed
      // so a retry can send the missing message without duplicating the one already sent.
      const sendOnce = async (statusKey: string, message: { to: string; subject: string; text: string; html: string }) => {
        const { error: logError } = await adminClient.from("lk_email_notifications")
          .insert({ order_id: orderId, status: statusKey });
        if (logError?.code === "23505") return "already_sent";
        if (logError) throw logError;
        try {
          await transporter.sendMail({ from: emailFrom, ...message });
          return "sent";
        } catch (sendError) {
          await adminClient.from("lk_email_notifications").delete().eq("order_id", orderId).eq("status", statusKey);
          throw sendError;
        }
      };

      const adminEmail = Deno.env.get("ADMIN_ORDER_EMAIL") || "damianbroton386@gmail.com";
      const adminSubject = `New LevarageKing order ${orderNumber}`;
      const adminText = `A new order has been submitted on LevarageKing.\\n\\nOrder: ${orderNumber}\\nCustomer: ${customerName}\\nEmail: ${order.customer_email}\\nItems:\\n${itemText}\\nTotal: ${amount}\\nPayment method: ${order.payment_method || "Not recorded"}\\nPayment reference: ${order.transfer_reference || "Not provided"}\\nStatus: Awaiting payment confirmation\\nSubmitted: ${submitted}\\n\\nIMPORTANT: This is an order notification, not confirmation that payment has cleared.\\n\\nOpen Admin Panel: https://damianbroton.github.io/levarageking-website/admin.html`;
      const adminHtml = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;background:#100d18;color:#f8f5ff;padding:28px;border-radius:14px"><div style="color:#b58aff;font-weight:800;letter-spacing:2px">LEVARAGEKING</div><div style="display:inline-block;margin-top:16px;padding:7px 11px;border:1px solid #8a6ac0;border-radius:30px;background:#241936;color:#d9c4ff;font-size:11px;font-weight:bold">NEW ORDER RECEIVED</div><h1 style="color:#fff;margin:18px 0 8px">New customer order</h1><p style="color:#ddd4e8">A customer has submitted an order. Payment has <b>not</b> been confirmed by this notification.</p><div style="padding:15px;border:1px solid #49385e;border-radius:12px;background:#191426"><p><b>Order:</b> ${escapeHtml(orderNumber)}<br><b>Customer:</b> ${escapeHtml(customerName)}<br><b>Email:</b> ${escapeHtml(order.customer_email)}<br><b>Payment method:</b> ${method}<br><b>Payment reference:</b> ${reference}<br><b>Status:</b> Awaiting payment confirmation<br><b>Submitted:</b> ${escapeHtml(submitted)}</p><table style="width:100%;border-collapse:collapse"><tbody>${itemHtml}</tbody></table><p style="font-size:20px"><b>Total: ${escapeHtml(amount)}</b></p></div><p style="color:#b8abc9">Open the LevarageKing admin panel to review the order and verify payment before approving it.</p><p style="margin-top:22px"><a href="https://damianbroton.github.io/levarageking-website/admin.html" style="display:inline-block;padding:13px 20px;border-radius:10px;background:#8d55ff;color:#ffffff;text-decoration:none;font-weight:800">Open Admin Panel →</a></p><p style="color:#81778e;font-size:11px">If the button does not open, use this link: https://damianbroton.github.io/levarageking-website/admin.html</p></div>`;

      const customerSubject = `We have received your LevarageKing order ${orderNumber}`;
      const customerText = `Hello ${customerName},\\n\\nThank you for choosing LevarageKing. We have received your order and are waiting for your payment to arrive on our end.\\n\\nOnce the payment has been received and confirmed, you will receive another email confirming whether your account has been activated. If we do not receive the funds, your order will be rejected and you will be notified by email.\\n\\nIt is important that you keep all proof of payment, receipts and transaction confirmations until your payment has been confirmed.\\n\\nThank you for choosing us!\\n\\nLevarageKing`;
      const customerHtml = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#100d18;color:#f8f5ff;padding:30px;border-radius:16px"><div style="color:#b58aff;font-weight:800;letter-spacing:2px">LEVARAGEKING</div><div style="display:inline-block;margin-top:18px;padding:7px 11px;border:1px solid #8a6ac0;border-radius:30px;background:#241936;color:#d9c4ff;font-size:11px;font-weight:bold">ORDER RECEIVED</div><h1 style="margin:18px 0 8px;color:#fff">Thank you for your order, ${escapeHtml(customerName)}.</h1><p style="color:#ddd4e8;line-height:1.7">We have received your order and are waiting for your payment to arrive on our end.</p><div style="margin:22px 0;padding:16px;border:1px solid #49385e;border-radius:12px;background:#191426"><p><b>Order:</b> ${escapeHtml(orderNumber)}<br><b>Total:</b> ${escapeHtml(amount)}</p><p style="line-height:1.7">Once the payment has been received and confirmed, you will receive another email confirming whether your account has been activated. If we do not receive the funds, your order will be rejected and you will be notified by email.</p></div><div style="margin:22px 0;padding:16px;border:1px solid #8a6ac0;border-radius:12px;background:#241936"><b style="color:#d9c4ff">Important — keep your payment proof</b><p style="margin:8px 0 0;color:#ddd4e8;line-height:1.7">Please keep all proof of payment, receipts and transaction confirmations until your payment has been confirmed.</p></div><p style="color:#ddd4e8;line-height:1.7">Thanks for choosing us!</p><p style="color:#81778e;font-size:12px">LevarageKing</p></div>`;

      const results = await Promise.all([
        sendOnce("payment_submitted", { to: adminEmail, subject: adminSubject, text: adminText, html: adminHtml }),
        sendOnce("pending_payment", { to: order.customer_email, subject: customerSubject, text: customerText, html: customerHtml }),
      ]);
      return new Response(JSON.stringify({ ok: true, admin_email: results[0], customer_email: results[1] }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { data: admin, error: adminError } = await userClient.from("lk_admins").select("user_id").eq("user_id", userData.user.id).maybeSingle();
    if (adminError || !admin) {
      console.error("Email function admin lookup failed:", adminError?.message || "Admin record missing.");
      return new Response(JSON.stringify({ error: "Administrator access required." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (body?.event === "account_breached") {
      const accountId = String(body?.account_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(accountId)) {
        return new Response(JSON.stringify({ error: "Invalid trading account." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: account, error: accountError } = await adminClient.from("lk_trading_accounts")
        .select("id,order_id,account_size,client_name,account_status,breach_reason,breach_notice_id")
        .eq("id", accountId).single();
      if (accountError || !account || account.account_status !== "breached" ||
          !account.breach_reason?.trim() || !/^[0-9a-f-]{36}$/i.test(String(account.breach_notice_id || ""))) {
        throw new Error("The account breach and customer explanation could not be verified.");
      }
      const { data: order, error: orderError } = await adminClient.from("lk_orders")
        .select("customer_name,customer_email")
        .eq("id", account.order_id).single();
      if (orderError || !order?.customer_email) throw new Error("The customer's email address could not be verified.");

      const eventKey = "account_breached:" + account.breach_notice_id;
      const { error: logError } = await adminClient.from("lk_account_email_notifications")
        .insert({ account_id: account.id, event: eventKey });
      if (logError?.code === "23505") {
        return new Response(JSON.stringify({ ok: true, duplicate: true, message: "The customer breach notice was already sent." }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (logError) throw logError;

      try {
        const transporter = nodemailer.createTransport({
          service: "gmail",
          auth: { user: gmailUser, pass: gmailPassword },
        });
        const customerName = order.customer_name || account.client_name || "Customer";
        const name = escapeHtml(customerName);
        const accountSize = escapeHtml(account.account_size || "trading");
        const reason = escapeHtml(account.breach_reason.trim()).replace(/\r?\n/g, "<br>");
        const accountUrl = "https://damianbroton.github.io/levarageking-website/customer-dashboard.html#my-accounts";
        const subject = "Update about your LevarageKing trading account";
        const text = "Hello " + customerName + ",\n\nYour " + (account.account_size || "trading") + " account has been marked breached. Trading access to this account is now disabled.\n\nReason from our team:\n" + account.breach_reason.trim() + "\n\nView your account: " + accountUrl + "\n\nLevarageKing. Trading involves risk.";
        const html = '<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#100d18;color:#f8f5ff;padding:30px;border-radius:16px"><div style="color:#b58aff;font-weight:800;letter-spacing:2px">LEVARAGEKING</div><div style="display:inline-block;margin-top:18px;padding:7px 11px;border:1px solid #8a4052;border-radius:30px;background:#351722;color:#ffb4c0;font-size:11px;font-weight:bold">ACCOUNT BREACHED</div><h1 style="margin:18px 0 8px;color:#fff">Your trading account is closed</h1><p style="color:#ddd4e8;line-height:1.6">Hello ' + name + ', your ' + accountSize + ' account has been marked breached. Trading access to this account is now disabled.</p><div style="margin:22px 0;padding:16px;border:1px solid #69404d;border-radius:12px;background:#21131a"><strong style="color:#ffb4c0">Reason from our team</strong><p style="margin:8px 0 0;color:#eadde1;line-height:1.6">' + reason + '</p></div><p style="color:#b8abc9;line-height:1.6">You can see this explanation in your LevarageKing account.</p><p style="margin:24px 0"><a href="' + accountUrl + '" style="display:inline-block;padding:13px 18px;border-radius:10px;background:#8151df;color:#fff;text-decoration:none;font-weight:bold">View my account</a></p><p style="color:#81778e;font-size:12px">Trading involves risk. LevarageKing</p></div>';
        await transporter.sendMail({ from: emailFrom, to: order.customer_email, subject, text, html });
      } catch (sendError) {
        await adminClient.from("lk_account_email_notifications").delete().eq("account_id", account.id).eq("event", eventKey);
        throw sendError;
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (body?.event === "instant_funding_activated") {
      const accountId = String(body?.account_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(accountId)) {
        return new Response(JSON.stringify({ error: "Invalid trading account." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: account, error: accountError } = await adminClient.from("lk_trading_accounts")
        .select("id,order_id,account_type,account_size,client_name,starting_balance,current_balance,challenge_source_account_id")
        .eq("id", accountId).single();
      if (accountError || !account || account.account_type !== "Instant Funding" || !account.challenge_source_account_id) {
        throw new Error("The confirmed Instant Funding account could not be verified.");
      }
      const { data: source, error: sourceError } = await adminClient.from("lk_trading_accounts")
        .select("id,challenge_pass_status,instant_funding_account_id,instant_funding_approved_at")
        .eq("id", account.challenge_source_account_id).single();
      if (sourceError || !source || source.challenge_pass_status !== "approved" ||
          source.instant_funding_account_id !== account.id || !source.instant_funding_approved_at) {
        throw new Error("The prop firm pass has not been confirmed by the admin team.");
      }
      const { data: order, error: orderError } = await adminClient.from("lk_orders")
        .select("customer_name,customer_email,order_number")
        .eq("id", account.order_id).single();
      if (orderError || !order?.customer_email) throw new Error("The customer's email address could not be verified.");

      const { error: logError } = await adminClient.from("lk_account_email_notifications")
        .insert({ account_id: account.id, event: "instant_funding_activated" });
      if (logError?.code === "23505") {
        return new Response(JSON.stringify({ ok: true, duplicate: true, message: "The Instant Funding welcome email was already sent." }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (logError) throw logError;

      try {
        const transporter = nodemailer.createTransport({
          service: "gmail",
          auth: { user: gmailUser, pass: gmailPassword },
        });
        const customerName = order.customer_name || account.client_name || "Customer";
        const name = escapeHtml(customerName);
        const accountSize = escapeHtml(account.account_size || "Instant Funding");
        const accountUrl = "https://damianbroton.github.io/levarageking-website/customer-dashboard.html#my-accounts";
        const subject = "Congratulations — your LevarageKing Instant Funding account is active";
        const text = "Hello " + customerName + ",\n\nCongratulations! The prop firm has confirmed that you met the 1-Step Challenge profit target. Your " + (account.account_size || "Instant Funding") + " Instant Funding account is now active.\n\nPayouts use a 50/50 profit split and are processed every two weeks when eligible. Sign in to your LevarageKing account to see your balance and total profit or loss.\n\nView your account: " + accountUrl + "\n\nLevarageKing. Trading involves risk.";
        const html = '<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#100d18;color:#f8f5ff;padding:30px;border-radius:16px"><div style="color:#b58aff;font-weight:800;letter-spacing:2px">LEVARAGEKING</div><div style="display:inline-block;margin-top:18px;padding:7px 11px;border:1px solid #3c795d;border-radius:30px;background:#123425;color:#94efc5;font-size:11px;font-weight:bold">INSTANT FUNDING ACTIVE</div><h1 style="margin:18px 0 8px;color:#fff">Congratulations, ' + name + '!</h1><p style="color:#ddd4e8;line-height:1.6">The prop firm has confirmed your 1-Step Challenge pass. Your ' + accountSize + ' Instant Funding account is now active.</p><div style="margin:22px 0;padding:16px;border:1px solid #4b3b64;border-radius:12px;background:#191426"><strong style="color:#caaaff">How payouts work</strong><p style="margin:8px 0 0;color:#ddd4e8;line-height:1.6">Payouts are a 50/50 profit split, processed every two weeks when you are eligible.</p></div><p style="color:#b8abc9;line-height:1.6">Your account page shows your current balance, total profit or loss, and today\'s result.</p><p style="margin:24px 0"><a href="' + accountUrl + '" style="display:inline-block;padding:13px 18px;border-radius:10px;background:#8151df;color:#fff;text-decoration:none;font-weight:bold">View my account</a></p><p style="color:#81778e;font-size:12px">Trading involves risk. LevarageKing</p></div>';
        await transporter.sendMail({ from: emailFrom, to: order.customer_email, subject, text, html });
      } catch (sendError) {
        await adminClient.from("lk_account_email_notifications").delete().eq("account_id", account.id).eq("event", "instant_funding_activated");
        throw sendError;
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const orderId = String(body?.order_id || "");
    const status = String(body?.status || "");
    if (!/^[0-9a-f-]{36}$/i.test(orderId) || !["approved", "rejected", "pending_payment"].includes(status)) {
      return new Response(JSON.stringify({ error: "Invalid order or status." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { data: order, error: orderError } = await adminClient.from("lk_orders")
      .select("id,order_number,customer_name,customer_email,status,total_gbp,admin_note")
      .eq("id", orderId).single();
    if (orderError || !order || order.status !== status) throw new Error("The order could not be verified against its current database status.");

    const subjectByStatus: Record<string, string> = {
      approved: `Your LevarageKing order ${order.order_number} is approved`,
      rejected: `Update regarding your LevarageKing order ${order.order_number}`,
      pending_payment: `Payment awaiting confirmation for your LevarageKing order ${order.order_number}`,
    };
    const headingByStatus: Record<string, string> = {
      approved: "Your order has been approved",
      rejected: "Your order has been rejected",
      pending_payment: "Your payment is awaiting confirmation",
    };
    const messageByStatus: Record<string, string> = {
      approved: "Your payment has been verified and your order has been approved. Sign in to your LevarageKing account to view your order.",
      rejected: "Your order has been rejected. Please sign in to your LevarageKing account to review the order details or contact support if you believe this is incorrect.",
      pending_payment: "Thank you for placing your order with LevarageKing. Your order has been received and is awaiting payment confirmation. We will verify the payment once it arrives in our bank account. Once confirmed, your order will be processed and you will receive another email. Your account will not be activated until payment has been received and verified.",
    };

    const { error: logError } = await adminClient.from("lk_email_notifications")
      .insert({ order_id: orderId, status });
    if (logError?.code === "23505") {
      return new Response(JSON.stringify({ ok: true, duplicate: true, message: "This status email has already been sent for this order." }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (logError) throw logError;

    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: gmailUser, pass: gmailPassword },
      });
      const name = escapeHtml(order.customer_name);
      const orderNumber = escapeHtml(order.order_number);
      const amount = Number(order.total_gbp).toLocaleString("en-GB", { style: "currency", currency: "GBP" });
      const note = status === "rejected" && order.admin_note ? `<p><b>Admin note:</b> ${escapeHtml(order.admin_note)}</p>` : "";
      await transporter.sendMail({
        from: emailFrom,
        to: order.customer_email,
        subject: subjectByStatus[status],
        text: `Hello ${order.customer_name},\n\n${messageByStatus[status]}\nOrder: ${order.order_number}\nTotal: ${amount}\n\nLevarageKing`,
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#100d18;color:#f8f5ff;padding:28px;border-radius:14px"><h1 style="color:#b58aff">LevarageKing</h1><h2>${headingByStatus[status]}</h2><p>Hello ${name},</p><p>${messageByStatus[status]}</p><p><b>Order:</b> ${orderNumber}<br><b>Total:</b> ${escapeHtml(amount)}</p>${note}<p style="color:#b8abc9">You can sign in to your account on the LevarageKing website to view your order.</p></div>`,
      });
    } catch (sendError) {
      await adminClient.from("lk_email_notifications").delete().eq("order_id", orderId).eq("status", status);
      throw sendError;
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Email sending failed." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
