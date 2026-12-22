/* Staff sign-in and sign-out. console.js passes two callbacks: what to do when the session ends (stop refreshing)
   and when it starts (draw the current view). */
import { api, setAuthHandler } from '../../shared/api.js';
import { $, toast, setBadge } from '../state.js';

let signedIn = false;
export const isSignedIn = () => signedIn;

export function initAuth({ onSignedOut, onSignedIn }) {
  function showSignin() {
    signedIn = false; onSignedOut();
    $('#signin').hidden = false; $('#sUser').focus();
  }
  function startConsole(user) {
    signedIn = true; $('#signin').hidden = true;
    $('#who').textContent = user; $('#signOut').hidden = false; $('#signOut').title = 'Signed in as ' + user;
    api('/api/reports?status=open&limit=500').then(r => setBadge('reports', r.length)).catch(() => {});
    onSignedIn();
  }
  async function checkSession() {
    try { startConsole((await api('/api/me')).username); }
    catch (e) { if (e.status !== 401) toast(e.message, true); showSignin(); }
  }
  async function signIn(e) {
    e.preventDefault();
    const err = $('#sErr'); err.hidden = true;
    try {
      const me = await api('/api/login', { method: 'POST', body: { username: $('#sUser').value.trim(), password: $('#sPass').value } });
      $('#sPass').value = ''; startConsole(me.username);
    } catch (x) { err.textContent = x.message; err.hidden = false; $('#sPass').select(); }
  }
  async function signOut() {
    await api('/api/logout', { method: 'POST', body: {} }).catch(() => {});
    location.reload();
  }
  setAuthHandler(showSignin);
  $('#signinForm').onsubmit = signIn;
  $('#signOut').onclick = signOut;
  return checkSession;
}
