let me = null;

function naira(n){ return '₦' + Number(n).toLocaleString(); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function boot(){
  const user = await Store.getSessionUser();
  if(!user){ window.location.href = 'login.html'; return; }
  me = await Store.currentProfile();
  if(!me){ window.location.href = 'login.html'; return; }
  document.getElementById('welcomeName').textContent = 'Hi, ' + me.name.split(' ')[0];
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await Store.logout();
    window.location.href = 'index.html';
  });
  await renderAll();
}

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('panel-' + tab.dataset.tab).classList.add('active');
    renderAll();
  });
});

async function refreshWallet(){
  const fresh = await Store.getProfile(me.id);
  document.getElementById('walletBal').textContent = naira(fresh.wallet_balance);
}

// ---------- Browse / Earn ----------
async function renderFeed(){
  const feed = document.getElementById('taskFeed');
  feed.innerHTML = '<div class="empty">Loading tasks…</div>';
  let tasks;
  try{ tasks = await Store.listOpenTasks(me.id); }
  catch(err){ feed.innerHTML = '<div class="error-box">'+err.message+'</div>'; return; }

  if(tasks.length === 0){
    feed.innerHTML = '<div class="empty"><b>No open tasks right now</b>Check back soon, or post your own task to get the marketplace moving.</div>';
    return;
  }
  feed.innerHTML = tasks.map(t => {
    const payout = Math.round(t.pay_per_action * (1 - Store.COMMISSION_RATE));
    return `
      <div class="card">
        <span class="badge badge-gold">${t.platform}</span>
        <span class="badge badge-muted">${t.action}</span>
        <div class="card-title" style="margin-top:8px;">${escapeHtml(t.title)}</div>
        <p style="margin-bottom:8px;"><a href="${escapeHtml(t.link)}" target="_blank" rel="noopener">Open link ↗</a></p>
        <div class="ledger-row">
          <span class="ledger-label">You earn</span>
          <span class="ledger-value teal">${naira(payout)}</span>
        </div>
        <form class="proofForm" data-task="${t.id}">
          <label>Proof (screenshot link or short description)</label>
          <textarea rows="2" required placeholder="e.g. link to screenshot, or your username used"></textarea>
          <button type="submit" class="btn btn-primary btn-sm" style="margin-top:8px;">Submit proof</button>
        </form>
      </div>`;
  }).join('');

  document.querySelectorAll('.proofForm').forEach(f => {
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const taskId = f.dataset.task;
      const proof = f.querySelector('textarea').value;
      try{
        await Store.submitProof(taskId, me.id, proof);
        await renderAll();
      }catch(err){
        alert(err.message);
      }
    });
  });
}

// ---------- Post task ----------
document.getElementById('postForm').addEventListener('submit', async function(e){
  e.preventDefault();
  const msg = document.getElementById('postMsg');
  msg.innerHTML = '';
  try{
    await Store.createTask(me.id, {
      title: document.getElementById('title').value,
      platform: document.getElementById('platform').value,
      action: document.getElementById('action').value,
      link: document.getElementById('link').value,
      payPerAction: document.getElementById('payPerAction').value,
      budget: document.getElementById('budget').value
    });
    msg.innerHTML = '<div class="success-box">Task posted and funded from your wallet.</div>';
    e.target.reset();
    await renderAll();
  }catch(err){
    msg.innerHTML = '<div class="error-box">'+err.message+'</div>';
  }
});

async function renderPosterSubs(){
  const box = document.getElementById('posterSubs');
  box.innerHTML = '<div class="empty">Loading…</div>';
  let subs;
  try{ subs = await Store.listSubmissionsForPoster(me.id); }
  catch(err){ box.innerHTML = '<div class="error-box">'+err.message+'</div>'; return; }

  if(subs.length === 0){
    box.innerHTML = '<div class="empty">No submissions yet on your tasks.</div>';
    return;
  }
  box.innerHTML = subs.map(s => {
    let statusBadge = s.status === 'pending' ? '<span class="badge badge-gold">Pending</span>'
      : s.status === 'approved' ? '<span class="badge badge-teal">Approved</span>'
      : '<span class="badge badge-red">Rejected</span>' + (s.disputed ? ' <span class="badge badge-muted">Disputed → Admin</span>' : '');
    const actions = s.status === 'pending' ? `
      <div class="row-actions">
        <button class="btn btn-teal btn-sm" onclick="approveSub('${s.id}')">Approve</button>
        <button class="btn btn-danger btn-sm" onclick="rejectSub('${s.id}')">Reject</button>
      </div>` : '';
    return `
      <div class="card">
        <div class="card-title">${escapeHtml(s.task ? s.task.title : 'Task')}</div>
        <p style="margin-bottom:6px;">By ${escapeHtml(s.engager ? s.engager.name : 'user')} — proof: ${escapeHtml(s.proof)}</p>
        ${statusBadge}
        ${actions}
      </div>`;
  }).join('');
}

window.approveSub = async function(id){
  try{ await Store.approveSubmission(id); await renderAll(); }catch(err){ alert(err.message); }
};
window.rejectSub = async function(id){
  try{ await Store.rejectSubmission(id); await renderAll(); }catch(err){ alert(err.message); }
};
window.disputeSub = async function(id){
  try{ await Store.disputeSubmission(id); await renderAll(); }catch(err){ alert(err.message); }
};

// ---------- My work ----------
async function renderMySubs(){
  const box = document.getElementById('mySubs');
  box.innerHTML = '<div class="empty">Loading…</div>';
  let subs;
  try{ subs = await Store.listSubmissionsForEngager(me.id); }
  catch(err){ box.innerHTML = '<div class="error-box">'+err.message+'</div>'; return; }

  if(subs.length === 0){
    box.innerHTML = '<div class="empty"><b>No submissions yet</b>Head to the Earn tab to find open tasks.</div>';
    return;
  }
  box.innerHTML = subs.map(s => {
    let statusBadge = s.status === 'pending' ? '<span class="badge badge-gold">Pending review</span>'
      : s.status === 'approved' ? '<span class="badge badge-teal">Approved — paid</span>'
      : '<span class="badge badge-red">Rejected</span>';
    const disputeBtn = (s.status === 'rejected' && !s.disputed)
      ? `<div class="row-actions"><button class="btn btn-ghost btn-sm" onclick="disputeSub('${s.id}')">Dispute — send to Admin</button></div>` : '';
    const disputedTag = s.disputed ? '<span class="badge badge-muted">Under Admin review</span>' : '';
    return `
      <div class="card">
        <div class="card-title">${escapeHtml(s.task ? s.task.title : 'Task')}</div>
        ${statusBadge} ${disputedTag}
        ${disputeBtn}
      </div>`;
  }).join('');
}

// ---------- Wallet ----------
document.getElementById('fundForm').addEventListener('submit', async function(e){
  e.preventDefault();
  const msg = document.getElementById('fundMsg');
  msg.innerHTML = '';
  try{
    const amt = document.getElementById('fundAmount').value;
    const result = await Store.fundWallet(amt);
    msg.innerHTML = `<div class="success-box">Credited ${naira(result.credited)} to your wallet (fee: ${naira(result.fee)}).</div>`;
    e.target.reset();
    await renderAll();
  }catch(err){
    msg.innerHTML = '<div class="error-box">'+err.message+'</div>';
  }
});

document.getElementById('withdrawForm').addEventListener('submit', async function(e){
  e.preventDefault();
  const msg = document.getElementById('wdMsg');
  msg.innerHTML = '';
  try{
    const amt = document.getElementById('wdAmount').value;
    const w = await Store.requestWithdrawal(amt);
    msg.innerHTML = `<div class="success-box">Withdrawal requested: ${naira(w.net)} net (after ${naira(w.fee)} fee). Status: pending admin payout.</div>`;
    e.target.reset();
    await renderAll();
  }catch(err){
    msg.innerHTML = '<div class="error-box">'+err.message+'</div>';
  }
});

async function renderWithdrawHistory(){
  const box = document.getElementById('wdHistory');
  box.innerHTML = '<div class="empty">Loading…</div>';
  let list;
  try{ list = await Store.listWithdrawalsForUser(me.id); }
  catch(err){ box.innerHTML = '<div class="error-box">'+err.message+'</div>'; return; }

  if(list.length === 0){
    box.innerHTML = '<div class="empty">No withdrawals yet.</div>';
    return;
  }
  box.innerHTML = list.map(w => {
    const badge = w.status === 'pending' ? '<span class="badge badge-gold">Pending</span>'
      : w.status === 'paid' ? '<span class="badge badge-teal">Paid</span>'
      : '<span class="badge badge-red">Rejected — refunded</span>';
    return `<div class="card"><div class="ledger-row"><span class="ledger-label">${naira(w.amount)} requested</span>${badge}</div><div class="ledger-row"><span class="ledger-label">Net to bank</span><span class="ledger-value">${naira(w.net)}</span></div></div>`;
  }).join('');
}

async function renderAll(){
  await refreshWallet();
  const activeTab = document.querySelector('.tab.active').dataset.tab;
  if(activeTab === 'browse') await renderFeed();
  if(activeTab === 'post'){ await renderPosterSubs(); }
  if(activeTab === 'submissions') await renderMySubs();
  if(activeTab === 'wallet') await renderWithdrawHistory();
}

boot();
