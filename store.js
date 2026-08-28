/* ============================================================
   TaskOwo — Store (Supabase-backed)
   Real shared database. Wallet math and escrow logic live in
   Postgres functions (see supabase-schema.sql) so they can't be
   tampered with from the browser — this file just calls them.
   ============================================================ */

const SUPABASE_URL = "https://hfafsmefcdgncxirupoz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lzOkhZDd9Qw7bLOUZdIV7A__4MuvbHi";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const Store = (() => {
  const MIN_WITHDRAWAL = 1000;
  const COMMISSION_RATE = 0.20;
  const FUNDING_FEE_RATE = 0.03;
  const WITHDRAWAL_FEE = 100;

  function handleError(error, fallback) {
    if (error) throw new Error(error.message || fallback);
  }

  // ---------- Auth ----------
  async function signup({ name, email, password }) {
    const { data, error } = await sb.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { name: name.trim() } }
    });
    handleError(error, "Could not create account.");
    return data.user;
  }

  async function login(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password
    });
    handleError(error, "Incorrect email or password.");
    const profile = await getProfile(data.user.id);
    return { user: data.user, admin: !!profile.is_admin };
  }

  async function logout() {
    await sb.auth.signOut();
  }

  async function getSessionUser() {
    const { data } = await sb.auth.getUser();
    return data.user || null;
  }

  async function currentProfile() {
    const user = await getSessionUser();
    if (!user) return null;
    return getProfile(user.id);
  }

  async function getProfile(id) {
    const { data, error } = await sb.from("profiles").select("*").eq("id", id).single();
    handleError(error, "Could not load profile.");
    return data;
  }

  async function isAdmin() {
    const profile = await currentProfile();
    return !!(profile && profile.is_admin);
  }

  // ---------- Wallet ----------
  async function fundWallet(amount) {
    const { data, error } = await sb.rpc("fund_wallet", { p_amount: Number(amount) });
    handleError(error, "Funding failed.");
    return data;
  }

  async function requestWithdrawal(amount) {
    const { data, error } = await sb.rpc("request_withdrawal", { p_amount: Number(amount) });
    handleError(error, "Withdrawal failed.");
    return data;
  }

  async function listWithdrawalsForUser(userId) {
    const { data, error } = await sb.from("withdrawals").select("*").eq("user_id", userId).order("requested_at", { ascending: false });
    handleError(error, "Could not load withdrawals.");
    return data;
  }

  // ---------- Tasks ----------
  async function createTask(_posterId, { title, platform, action, link, payPerAction, budget }) {
    const { data, error } = await sb.rpc("create_task", {
      p_title: title, p_platform: platform, p_action: action, p_link: link,
      p_pay_per_action: Number(payPerAction), p_budget: Number(budget)
    });
    handleError(error, "Could not post task.");
    return data;
  }

  async function listOpenTasks(excludePosterId) {
    const { data, error } = await sb.from("tasks")
      .select("*")
      .eq("status", "active")
      .neq("poster_id", excludePosterId)
      .order("created_at", { ascending: false });
    handleError(error, "Could not load tasks.");
    return (data || []).filter(t => t.remaining >= t.pay_per_action)
      .map(t => ({ ...t, payPerAction: t.pay_per_action, posterId: t.poster_id }));
  }

  async function listTasksByPoster(posterId) {
    const { data, error } = await sb.from("tasks").select("*").eq("poster_id", posterId).order("created_at", { ascending: false });
    handleError(error, "Could not load your tasks.");
    return data;
  }

  // ---------- Submissions ----------
  async function submitProof(taskId, _engagerId, proof) {
    const { data, error } = await sb.rpc("submit_proof", { p_task_id: taskId, p_proof: proof });
    handleError(error, "Could not submit proof.");
    return data;
  }

  async function listSubmissionsForPoster(posterId) {
    const { data, error } = await sb.from("submissions")
      .select("*, task:tasks!inner(*), engager:profiles!submissions_engager_id_fkey(*)")
      .eq("task.poster_id", posterId)
      .order("created_at", { ascending: false });
    handleError(error, "Could not load submissions.");
    return (data || []).map(s => ({ ...s, createdAt: new Date(s.created_at).getTime() }));
  }

  async function listSubmissionsForEngager(engagerId) {
    const { data, error } = await sb.from("submissions")
      .select("*, task:tasks(*)")
      .eq("engager_id", engagerId)
      .order("created_at", { ascending: false });
    handleError(error, "Could not load your submissions.");
    return (data || []).map(s => ({ ...s, createdAt: new Date(s.created_at).getTime() }));
  }

  async function approveSubmission(submissionId) {
    const { data, error } = await sb.rpc("approve_submission", { p_submission_id: submissionId });
    handleError(error, "Could not approve submission.");
    return data;
  }

  async function rejectSubmission(submissionId) {
    const { error } = await sb.rpc("reject_submission", { p_submission_id: submissionId });
    handleError(error, "Could not reject submission.");
  }

  async function disputeSubmission(submissionId) {
    const { error } = await sb.rpc("dispute_submission", { p_submission_id: submissionId });
    handleError(error, "Could not raise dispute.");
  }

  // ---------- Admin ----------
  async function listDisputes() {
    const { data, error } = await sb.from("submissions")
      .select("*, task:tasks(*), engager:profiles!submissions_engager_id_fkey(*)")
      .eq("disputed", true)
      .eq("status", "rejected");
    handleError(error, "Could not load disputes.");
    const withPosters = await Promise.all((data || []).map(async d => {
      const poster = d.task ? await getProfile(d.task.poster_id) : null;
      return { ...d, poster };
    }));
    return withPosters;
  }

  async function adminResolveDispute(submissionId, favorEngager) {
    const { error } = await sb.rpc("admin_resolve_dispute", { p_submission_id: submissionId, p_favor_engager: favorEngager });
    handleError(error, "Could not resolve dispute.");
  }

  async function listPendingWithdrawals() {
    const { data, error } = await sb.from("withdrawals")
      .select("*, user:profiles(*)")
      .eq("status", "pending")
      .order("requested_at", { ascending: true });
    handleError(error, "Could not load withdrawals.");
    return data;
  }

  async function adminApproveWithdrawal(id) {
    const { error } = await sb.rpc("admin_approve_withdrawal", { p_id: id });
    handleError(error, "Could not approve withdrawal.");
  }

  async function adminRejectWithdrawal(id) {
    const { error } = await sb.rpc("admin_reject_withdrawal", { p_id: id });
    handleError(error, "Could not reject withdrawal.");
  }

  async function platformStats() {
    const { data, error } = await sb.rpc("get_platform_stats");
    handleError(error, "Could not load stats.");
    const totalRevenue = data.commissionEarned + data.fundingFeesEarned + data.withdrawalFeesEarned;
    return { ...data, totalRevenue };
  }

  return {
    COMMISSION_RATE, FUNDING_FEE_RATE, WITHDRAWAL_FEE, MIN_WITHDRAWAL,
    signup, login, logout, getSessionUser, currentProfile, getProfile, isAdmin,
    fundWallet, requestWithdrawal, listWithdrawalsForUser,
    createTask, listOpenTasks, listTasksByPoster,
    submitProof, listSubmissionsForPoster, listSubmissionsForEngager,
    approveSubmission, rejectSubmission, disputeSubmission,
    listDisputes, adminResolveDispute,
    listPendingWithdrawals, adminApproveWithdrawal, adminRejectWithdrawal,
    platformStats
  };
})();
