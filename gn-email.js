/* Email and password form for the sign-in sheets.
   mountEmailForm(host, { add, onDone }):
     add false: Sign in / Create account / Forgot password (guest).
     add true:  one "Add" button that puts email sign-in on this account. */
import { emailSignIn, emailCreate, emailReset, signInMessage } from "./auth.js";

export function mountEmailForm(host, options) {
  const opts = options || {};
  host.innerHTML =
    '<form class="email-form" novalidate>' +
      '<input class="email-in" type="email" name="email" autocomplete="username" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Email" aria-label="Email">' +
      '<input class="email-in" type="password" name="password" autocomplete="' + (opts.add ? "new-password" : "current-password") + '" placeholder="Password" aria-label="Password">' +
      (opts.add
        ? '<button type="submit" class="btn btn-gold" data-act="add">Add</button>'
        : '<button type="submit" class="btn btn-gold" data-act="in">Sign in</button>' +
          '<button type="button" class="btn btn-ghost" data-act="new">Create account</button>' +
          '<button type="button" class="text-btn" data-act="reset">Forgot password</button>') +
      '<p class="error email-msg" role="alert"></p>' +
    "</form>";
  const form = host.querySelector("form");
  const email = form.elements.email;
  const password = form.elements.password;
  const msg = form.querySelector(".email-msg");
  const buttons = form.querySelectorAll("button");

  function busy(on) {
    for (let i = 0; i < buttons.length; i += 1) buttons[i].disabled = on;
  }

  async function run(act) {
    msg.classList.remove("is-ok");
    msg.textContent = "";
    if (act === "reset") {
      if (!email.value.trim()) { msg.textContent = signInMessage({ code: "auth/missing-email" }); return; }
      busy(true);
      try {
        await emailReset(email.value);
        msg.classList.add("is-ok");
        msg.textContent = "Check your email.";
      } catch (error) {
        msg.textContent = signInMessage(error);
      }
      busy(false);
      return;
    }
    if (!email.value.trim()) { msg.textContent = signInMessage({ code: "auth/missing-email" }); return; }
    if (!password.value) { msg.textContent = signInMessage({ code: "auth/missing-password" }); return; }
    busy(true);
    try {
      if (act === "in") await emailSignIn(email.value, password.value);
      else await emailCreate(email.value, password.value);
    } catch (error) {
      msg.textContent = signInMessage(error);
      busy(false);
      return;
    }
    busy(false);
    if (opts.onDone) opts.onDone();
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    run(opts.add ? "add" : "in");
  });
  Array.prototype.forEach.call(form.querySelectorAll("[data-act]"), function (btn) {
    if (btn.type === "submit") return;
    btn.addEventListener("click", function () { run(btn.getAttribute("data-act")); });
  });
  return { focus: function () { try { email.focus(); } catch (e) {} } };
}
