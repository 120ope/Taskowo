function naira(n){ return '₦' + Number(n).toLocaleString(); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function boot(){
  const user = await Store.getSessionUser();
  if(!user){ window.location.href = 'login.html'; return; }
  const admin = await Store.isAdmin();
  if(!admin){ window.location.href = 'login.html'; return; }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await Store.logout();
    window.location.href = 'index.html';
  });

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('panel-' + tab.dataset.tab).classList.add('active');
    });
  });

  await renderAll();
}

async function renderStats(){
  try{
    const s = await Store.platformStats();
    document.getElementById('stat-revenue').textContent = naira(s.totalRevenue);
    document.getElementById('stat-liability').textContent = naira(s.totalWalletLiability);
    document.getElementById('stat-commission').textContent = naira(s.commissionEarned);
    document.getElementById('stat-funding').textContent = naira(s.fundingFeesEarned);
    document.getElementById('stat-wdfees').textContent = naira(s.withdrawalFeesEarned);
    document.getElementById('stat-users').textContent = s.totalUsers;
  }catch(err){
    console.error(err);
  }
}

async function renderDisputes(){
  const box = document.getElementById('disputeList');
  box.innerHTML = '<div class="empty">Loading…</div>';
  let disputes;
  try{ disputes = await Store.listDisputes(); }
  catch(err){ box.innerHTML = '<div class="error-box">'+err.message+'</div>'; return; }

  if(disputes.length === 0){
    box.innerHTML = '<div class="empty"><b>No disputes right now</b>This is where you\'ll settle poster vs. engager disagreements.</div>';
    return;
  }
  box.innerHTML = disputes.map(d => `
    <div class="card">
      <div class="card-title">${escapeHtml(d.task ? d.task.title : 'Task')}</div>
      <p style="margin-bottom:4px;">Poster: ${escapeHtml(d.poster ? d.poster.name : '—')} · Engager: ${escapeHtml(d.engager ? d.engager.name : '—')}</p>
      <p style="margin-bottom:8px;">Proof submitted: ${escapeHtml(d.proof)}</p>
      <div class="row-actions">
        <button class="btn btn-teal btn-sm" onclick="resolveDispute('${d.id}', true)">Side with engager — pay out</button>
        <button class="btn btn-danger btn-sm" onclick="resolveDispute('${d.id}', false)">Side with poster — no pay</button>
      </div>
    </div>`).join('');
}

window.resolveDispute = async function(id, favorEngager){
  try{ await Store.adminResolveDispute(id, favorEngager); await renderAll(); }
  catch(err){ alert(err.message); }
};

async function renderWithdrawals(){
  const box = document.getElementById('withdrawalList');
  box.innerHTML = '<div class="empty">Loading…</div>';
  let list;
  try{ list = await Store.listPendingWithdrawals(); }
  catch(err){ box.innerHTML = '<div class="error-box">'+err.message+'</div>'; return; }

  if(list.length === 0){
    box.innerHTML = '<div class="empty">No pending withdrawal requests.</div>';
    return;
  }
  box.innerHTML = list.map(w => `
    <div class="card">
      <div class="card-title">${escapeHtml(w.user ? w.user.name : 'User')}</div>
      <div class="ledger-row"><span class="ledger-label">Requested</span><span class="ledger-value">${naira(w.amount)}</span></div>
      <div class="ledger-row"><span class="ledger-label">Fee</span><span class="ledger-value">${naira(w.fee)}</span></div>
      <div class="ledger-row"><span class="ledger-label">Send to bank</span><span class="ledger-value teal">${naira(w.net)}</span></div>
      <div class="row-actions">
        <button class="btn btn-teal btn-sm" onclick="approveWd('${w.id}')">Mark as paid</button>
        <button class="btn btn-danger btn-sm" onclick="rejectWd('${w.id}')">Reject &amp; refund</button>
      </div>
    </div>`).join('');
}

window.approveWd = async function(id){
  try{ await Store.adminApproveWithdrawal(id); await renderAll(); }
  catch(err){ alert(err.message); }
};
window.rejectWd = async function(id){
  try{ await Store.adminRejectWithdrawal(id); await renderAll(); }
  catch(err){ alert(err.message); }
};

async function renderAll(){
  await renderStats();
  await renderDisputes();
  await renderWithdrawals();
}

boot();
